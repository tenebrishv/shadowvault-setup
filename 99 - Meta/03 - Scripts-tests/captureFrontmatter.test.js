// SPDX-License-Identifier: AGPL-3.0-only
/*
 * Tests for captureFrontmatter.js — the one place field values become YAML.
 *
 * Expected output is spelled out byte for byte. Notes already in the vault were
 * written in exactly this form, so a change here is a change to every capture.
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const frontmatter = require("../02 - Scripts/captureFrontmatter.js");
const { createMockTp } = require("./_testUtils.js");

const { link, wholeNumber, emit, baseFields, compose } = frontmatter;

test("every export is a function, or Templater refuses to load the script", () => {
    for (const [name, value] of Object.entries(frontmatter)) {
        assert.equal(typeof value, "function", name);
    }
});

// --- emit: one line shape per kind of value ---

test("emit quotes text, leaves numbers bare, and brackets links", () => {
    assert.equal(
        emit({ authors: "James Clear", runtime: 155, course: link("Algebra") }),
        'authors: "James Clear"\nruntime: 155\ncourse: "[[Algebra]]"\n',
    );
});

test("emit renders every blank value as an empty key", () => {
    assert.equal(
        emit({ a: "", b: null, c: undefined, d: link(""), e: link(null), f: link(undefined), g: link("  ") }),
        "a:\nb:\nc:\nd:\ne:\nf:\ng:\n",
    );
});

test("emit keeps zero, which is a value and not a blank", () => {
    assert.equal(emit({ season: 0 }), "season: 0\n");
});

test("emit keeps a numeric string quoted", () => {
    assert.equal(emit({ lecture_num: "3", isbn: "0374275637" }), 'lecture_num: "3"\nisbn: "0374275637"\n');
});

test("emit keeps the order the fields were given in", () => {
    assert.equal(emit({ z: "1", a: "2", m: "3" }), 'z: "1"\na: "2"\nm: "3"\n');
});

test("emit returns nothing for no fields", () => {
    assert.equal(emit({}), "");
});

test("emit throws on any other kind of value, naming the key", () => {
    for (const value of [NaN, Infinity, true, false, ["a"], { name: "x" }, new Date(0), () => {}, 1n]) {
        assert.throws(() => emit({ title: "ok", offender: value }), /"offender"/, String(value));
    }
});

// --- escaping ---

test("emit escapes backslashes and double quotes", () => {
    assert.equal(emit({ t: '"HASTA DICIEMBRE" 🗣️ SCALONI' }), 't: "\\"HASTA DICIEMBRE\\" 🗣️ SCALONI"\n');
    assert.equal(emit({ t: "C:\\path\\to" }), 't: "C:\\\\path\\\\to"\n');
    assert.equal(emit({ t: '\\"' }), 't: "\\\\\\""\n');
});

test("emit folds every kind of line break into one space", () => {
    for (const br of ["\n", "\r\n", "\r", "  \n\n\t ", "\r\r", "\u0085", "\u2028", "\u2029", "\n\u0085\n"]) {
        assert.equal(emit({ t: `one${br}two` }), 't: "one two"\n', JSON.stringify(br));
    }
});

test("emit escapes control characters YAML does not allow raw", () => {
    assert.equal(emit({ t: "a\u0000b\u0007c\u001bd\u007fe\u009ff" }), 't: "a\\x00b\\x07c\\x1Bd\\x7Fe\\x9Ff"\n');
    assert.equal(emit({ t: "a\uFFFEb\uFFFFc" }), 't: "a\\uFFFEb\\uFFFFc"\n');
});

test("emit leaves tabs and non-ASCII text alone", () => {
    assert.equal(emit({ t: "a\tb – ñ 日本 🎬" }), 't: "a\tb – ñ 日本 🎬"\n');
});

test("a link's name is escaped inside the brackets", () => {
    assert.equal(emit({ series: link('The "Burbs"\\\nII') }), 'series: "[[The \\"Burbs\\"\\\\ II]]"\n');
});

// --- wholeNumber ---

test("wholeNumber reads leading digits and is blank for anything else", () => {
    const cases = [
        ["155", 155], [" 42 min", 42], ["90.0", 90], ["08", 8], [7, 7],
        ["0", 0], [0, 0],
        ["", ""], ["about 90", ""], ["-3", ""], [null, ""], [undefined, ""],
    ];
    for (const [raw, expected] of cases) {
        assert.equal(wholeNumber(raw), expected, JSON.stringify(raw));
    }
});

// --- the base block and the whole note ---

const BASE = (tag, type, alias) =>
    `tags: ${tag}\npublish: true\naliases:\n  - "${alias}"\n` +
    // The mocked tp.date.now returns the format and offset it was asked for.
    "created: YYYY-MM-DDTHH:mm\nid: YYYYMMDDHHmm\n" +
    `type: ${type}\nreview: YYYY-MM-DD:14\nstatus: inbox\ngrowth: seedling\n`;

test("baseFields emits the lines every captured note starts with", () => {
    assert.equal(
        baseFields(createMockTp(), { tag: "source/book", typeName: "Book", noteTitle: 'A "B"' }),
        BASE("source/book", "source", 'A \\"B\\"'),
    );
});

test("baseFields types a Thought as thought, and everything else as source", () => {
    assert.equal(
        baseFields(createMockTp(), { tag: "note/thought", typeName: "Thought", noteTitle: "X" }),
        BASE("note/thought", "thought", "X"),
    );
});

test("baseFields keeps an empty alias entry when there is no title", () => {
    assert.equal(
        baseFields(createMockTp(), { tag: "source/book", typeName: "Book", noteTitle: undefined }),
        BASE("source/book", "source", ""),
    );
});

test("compose returns the complete note, fences and body included", () => {
    const note = compose(
        createMockTp(),
        { name: "Book", tag: "source/book", prefix: "{" },
        { noteTitle: "Atomic Habits", fields: { authors: "James Clear", url: "" }, body: "## Notes\n\n- \n" },
    );
    assert.equal(
        note,
        "---\n" + BASE("source/book", "source", "Atomic Habits") +
        'authors: "James Clear"\nurl:\n---\n\n## Notes\n\n- \n',
    );
});
