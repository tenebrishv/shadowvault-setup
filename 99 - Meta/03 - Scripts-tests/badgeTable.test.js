// SPDX-License-Identifier: AGPL-3.0-only
/*
 * The shared badge-table view, and the dashboards that call it.
 *
 * dashboardEnums.test.js checks the view's badge maps and the TEXT of the
 * queries. This file RUNS them: view.js and each ```dataviewjs block are
 * evaluated the way Dataview evaluates them, against a fake `dv` that records
 * the table it is asked to draw.
 *
 * WHY THIS EXISTS
 * The Creator and Published columns were fallback chains copied into every
 * query that showed them. Movie and Series arrived, no copy was updated, and
 * both types rendered a blank creator with nothing failing. The view now owns
 * those chains, and they are checked here against the capture contracts.
 *
 * What a cell looks like once Obsidian draws it is still a manual check.
 */

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const schema = require("./_frontmatterSchema.js");
const view = require("../05 - Views/badge-table/view.js");

const VIEW_NAME = "99 - Meta/05 - Views/badge-table";
const VIEW_SOURCE = fs.readFileSync(path.join(__dirname, "..", "05 - Views", "badge-table", "view.js"), "utf8");
const NEXUS_DIR = path.join(__dirname, "..", "..", "08 - Nexus");

// ---------------------------------------------------------------------------
// Fake Dataview
// ---------------------------------------------------------------------------

// Dataview's comparator puts null first, so an undated note leads an ascending
// sort. Enough of it for the values used here.
function compare(a, b) {
    if (a == null || b == null) return (a == null ? 0 : 1) - (b == null ? 0 : 1);
    return a < b ? -1 : a > b ? 1 : 0;
}

function dataArray(items) {
    return {
        length: items.length,
        where: fn => dataArray(items.filter(fn)),
        map: fn => dataArray(items.map(fn)),
        limit: n => dataArray(items.slice(0, n)),
        sort: (key, direction) => dataArray([...items].sort((a, b) =>
            (direction === "desc" ? -1 : 1) * compare(key(a), key(b)))),
        array: () => items,
    };
}

function page(name, frontmatter = {}, { folder = "01 - Sources", tags = [], mtime = 0, fields = {} } = {}) {
    return {
        ...frontmatter,
        ...fields,
        file: { name, folder, link: `<link ${name}>`, frontmatter, tags, mtime, ctime: mtime, inlinks: [], outlinks: [] },
    };
}

// Both sources are compiled with `new Function`, as Dataview does, so `dv` and
// `input` are bound exactly as they are in the vault.
function fakeDv(vault = []) {
    const tables = [];
    const dv = {
        tables,
        luxon: { DateTime: { now: () => new Date("2026-01-01") } },
        pages: source => {
            const folder = /^"([^"]+)"$/.exec(source)[1];
            return dataArray(vault.filter(p => p.file.folder === folder));
        },
        table: (headers, rows) => tables.push({ headers, rows: rows.array() }),
        view: (name, input) => {
            assert.equal(name, VIEW_NAME);
            new Function("dv", "input", VIEW_SOURCE)(dv, input);
        },
    };
    return dv;
}

function render(pages, columns) {
    const dv = fakeDv();
    dv.view(VIEW_NAME, { pages: dataArray(pages), columns });
    assert.equal(dv.tables.length, 1, "the view should draw exactly one table");
    return dv.tables[0];
}

// Every ```dataviewjs block under the heading that contains `heading`.
function runSection(dashboard, heading, vault) {
    const text = fs.readFileSync(path.join(NEXUS_DIR, dashboard), "utf8");
    const section = text.split(/^## /m).slice(1).find(s => s.split(/\r?\n/)[0].includes(heading));
    assert.ok(section, `${dashboard} has no "${heading}" section`);
    const block = /```dataviewjs\r?\n([\s\S]*?)```/.exec(section);
    assert.ok(block, `${dashboard} "${heading}" has no dataviewjs block`);
    const dv = fakeDv(vault);
    new Function("dv", block[1])(dv);
    assert.equal(dv.tables.length, 1, `${dashboard} "${heading}" should draw exactly one table`);
    return dv.tables[0];
}

const names = table => table.rows.map(row => row[0].slice("<link ".length, -1));

// ---------------------------------------------------------------------------
// Coverage of the capture contracts
// ---------------------------------------------------------------------------

// Hand-written, like the contracts themselves (ADR 0003): which field answers
// "who made this" and "when did it come out" is a decision per type. `null`
// means the type has none, which has to be said rather than left out.
const EXPECTED_FIELDS = {
    Book:    { creator: "authors",  published: "publish_date" },
    Article: { creator: "authors",  published: "publish_date" },
    Paper:   { creator: "authors",  published: "publish_date" },
    Youtube: { creator: "channel",  published: "released" },
    Video:   { creator: "channel",  published: "released" },
    Podcast: { creator: "host",     published: "publish_date" },
    Tweet:   { creator: "account",  published: "publish_date" },
    Lecture: { creator: "lecturer", published: "date_given" },
    Movie:   { creator: "director", published: "released" },
    // An episode has no creator field; its show is what identifies it.
    Series:  { creator: "series",   published: "released" },
    Thought: { creator: null,       published: null },
};

test("Coverage: every capture type has a decided creator and published field", () => {
    assert.deepEqual(
        Object.keys(schema.CAPTURE).sort(), Object.keys(EXPECTED_FIELDS).sort(),
        "a capture type has no creator/published decision. Add it to EXPECTED_FIELDS and, " +
        "if it uses a new field, to FIELD_COLUMNS in badge-table/view.js",
    );
});

for (const [type, contract] of Object.entries(schema.CAPTURE)) {
    test(`Coverage: ${type} resolves creator and published`, () => {
        const expected = EXPECTED_FIELDS[type] ?? {};
        // Every field the type emits holds its own name, so a cell shows which
        // field it was read from.
        const emitted = [...contract.required, ...(contract.optional ?? [])];
        const note = page(type, Object.fromEntries(emitted.map(f => [f, f])));

        const [[, creator, published]] = render([note], ["creator", "published"]).rows;
        assert.equal(creator ?? null, expected.creator);
        assert.equal(published ?? null, expected.published);

        // Two candidates on one type would make the answer depend on list order.
        for (const [column, { fields }] of Object.entries(view.FIELD_COLUMNS)) {
            const hits = fields.filter(f => emitted.includes(f));
            assert.ok(hits.length <= 1, `${type} emits several ${column} fields: ${hits.join(", ")}`);
        }
    });
}

// ---------------------------------------------------------------------------
// Render path
// ---------------------------------------------------------------------------

test("View: keeps the caller's column order and mixes all three column kinds", () => {
    const note = page("A", { growth: "fern", status: "inbox", type: "source", director: "D", released: "2021" });
    const table = render([note], [["Mine", () => "x"], "published", "status", "creator", "growth", "type"]);
    assert.deepEqual(table.headers, ["File", "Mine", "Published", "Status", "Creator", "Growth", "Type"]);
    assert.deepEqual(table.rows, [["<link A>", "x", "2021", "📥 Inbox", "D", "🌿 Fern", "📚 Source"]]);
});

test("View: takes the frontmatter copy, not Dataview's merged field", () => {
    // A `channel::` in the body turns p.channel into the same value twice.
    const note = page("A", { channel: "Chan" }, { fields: { channel: ["Chan", "[Chan](https://x)"] } });
    assert.equal(render([note], ["creator"]).rows[0][1], "Chan");
});

test("View: hands a wikilink to Dataview whole, and a list as a list", () => {
    // Dataview draws a string cell as Markdown, so the brackets are the link.
    const rows = render([
        page("Ep", { series: "[[Severance]]" }),
        page("Lec", { lecturer: "[[Dr. Vance]]" }),
        page("Book", { authors: ["One", "Two"] }),
    ], ["creator"]).rows;
    assert.deepEqual(rows.map(r => r[1]), ["[[Severance]]", "[[Dr. Vance]]", ["One", "Two"]]);
});

test("View: a note with no frontmatter renders blank cells", () => {
    const note = page("Bare");
    note.file.frontmatter = undefined;
    const [row] = render([note], ["creator", "published"]).rows;
    assert.deepEqual(row, ["<link Bare>", undefined, undefined]);
});

test("View: an unmapped badge value renders as itself", () => {
    assert.equal(render([page("A", { growth: "seedlign" })], ["growth"]).rows[0][1], "seedlign");
});

test("View: an unknown column name throws", () => {
    assert.throws(() => render([page("A")], ["creater"]), /unknown column "creater"/);
});

test("View: renders when `module` is also a global, as it is on desktop Obsidian", () => {
    const had = "module" in globalThis;
    const before = globalThis.module;
    globalThis.module = { exports: {} };
    try {
        assert.equal(render([page("A", { host: "H" })], ["creator"]).rows[0][1], "H");
    } finally {
        if (had) globalThis.module = before;
        else delete globalThis.module;
    }
});

// ---------------------------------------------------------------------------
// The dashboards
// ---------------------------------------------------------------------------

const SOURCES = [
    page("Movie",   { status: "processing", created: 3, director: "Denis", released: "2021", url: "u-movie" }),
    page("Episode", { status: "active",     created: 4, series: "[[Severance]]", released: "2025-01-31" }),
    page("Book",    { status: "inbox",      created: 2, authors: "James", publish_date: "2018" }),
    page("Lecture", { status: "inbox",      created: 1, lecturer: "[[Dr. Vance]]", date_given: "2024-03-01" }),
    page("Done",    { status: "completed",  created: 5, host: "Host", publish_date: "2022", url: "u-done" }),
    page("Shelved", { status: "archived",   created: 6 }),
    page("Typo",    { status: "in",         created: 8, account: "acc" }),
    page("Missing", {                       created: 7, channel: "Chan" }),
];

test("Sources Dashboard: Currently Reading", () => {
    assert.deepEqual(runSection("01 - Sources Dashboard.md", "Currently Reading", SOURCES), {
        headers: ["File", "Creator", "Published", "Link"],
        rows: [
            ["<link Episode>", "[[Severance]]", "2025-01-31", undefined],
            ["<link Movie>", "Denis", "2021", "u-movie"],
        ],
    });
});

test("Sources Dashboard: Queue", () => {
    assert.deepEqual(runSection("01 - Sources Dashboard.md", "Queue", SOURCES), {
        headers: ["File", "Creator", "Published", "Captured"],
        rows: [
            ["<link Lecture>", "[[Dr. Vance]]", "2024-03-01", 1],
            ["<link Book>", "James", "2018", 2],
        ],
    });
});

test("Sources Dashboard: Completed, newest 20", () => {
    assert.deepEqual(runSection("01 - Sources Dashboard.md", "Completed", SOURCES), {
        headers: ["File", "Creator", "Published", "Link"],
        rows: [["<link Done>", "Host", "2022", "u-done"]],
    });
    const many = Array.from({ length: 25 }, (_, i) => page(`N${i}`, { status: "completed", created: i }));
    const shown = names(runSection("01 - Sources Dashboard.md", "Completed", many));
    assert.equal(shown.length, 20);
    assert.equal(shown[0], "N24");
});

test("Sources Dashboard: Unfiled lists a missing status and a mistyped one", () => {
    assert.deepEqual(runSection("01 - Sources Dashboard.md", "Unfiled", SOURCES), {
        headers: ["File", "Raw status", "Creator", "Captured"],
        rows: [
            ["<link Missing>", undefined, "Chan", 7],
            ["<link Typo>", "in", "acc", 8],
        ],
    });
});

test("Main Dashboard: the reading queue resolves every type's creator", () => {
    assert.deepEqual(runSection("09 - Main Dashboard.md", "Reading Queue", SOURCES), {
        headers: ["File", "Status", "Creator", "Published"],
        rows: [
            ["<link Episode>", "🟢 Active", "[[Severance]]", "2025-01-31"],
            ["<link Movie>", "⚙️ Processing", "Denis", "2021"],
            ["<link Book>", "📥 Inbox", "James", "2018"],
            ["<link Lecture>", "📥 Inbox", "[[Dr. Vance]]", "2024-03-01"],
        ],
    });
});

test("Dashboards: no query resolves a creator or date field itself", () => {
    const fields = Object.values(view.FIELD_COLUMNS).flatMap(c => c.fields).join("|");
    const own = new RegExp(`\\b(?:frontmatter|f|p)\\.(?:${fields})\\b`, "g");
    for (const file of fs.readdirSync(NEXUS_DIR).filter(f => f.endsWith(".md"))) {
        const hits = fs.readFileSync(path.join(NEXUS_DIR, file), "utf8").match(own) ?? [];
        assert.deepEqual(hits, [], `${file} should pass "creator" / "published" to badge-table instead`);
    }
});

// ---------------------------------------------------------------------------
// The inbox counts
//
// A note tagged #processed is done and only awaits moving or deleting, so
// nothing that counts the inbox may include it.
// ---------------------------------------------------------------------------

const INBOX = [
    page("Open",  {}, { folder: "00 - Inbox", mtime: 1 }),
    page("Done",  {}, { folder: "00 - Inbox", mtime: 2, tags: ["#processed"] }),
    // Only the exact tag marks a note as processed.
    page("Near",  {}, { folder: "00 - Inbox", mtime: 3, tags: ["#processed-food"] }),
];

for (const [dashboard, heading] of [
    ["00 - Inbox Dashboard.md", "Unprocessed"],
    ["09 - Main Dashboard.md", "Inbox"],
]) {
    test(`Inbox count: ${dashboard} leaves out processed notes`, () => {
        assert.deepEqual(names(runSection(dashboard, heading, INBOX)).sort(), ["Near", "Open"]);
    });
}

test("Inbox count: every DQL query over the inbox leaves out processed notes", () => {
    let checked = 0;
    for (const file of fs.readdirSync(NEXUS_DIR).filter(f => f.endsWith(".md"))) {
        const text = fs.readFileSync(path.join(NEXUS_DIR, file), "utf8");
        for (const [, query] of text.matchAll(/```dataview\r?\n([\s\S]*?)```/g)) {
            if (!query.includes('FROM "00 - Inbox"')) continue;
            checked++;
            // econtains, not contains: contains matches substrings, so it would
            // also drop #processed-food and disagree with the tables.
            assert.match(query, /WHERE !econtains\(file\.tags, "#processed"\)/, file);
        }
    }
    assert.ok(checked > 0, "found no DQL query over the inbox; the check is probably broken");
});
