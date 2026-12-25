// SPDX-License-Identifier: AGPL-3.0-only
/*
 * Turns captured values into frontmatter text.
 * Exposed to user scripts as tp.user.captureFrontmatter.<fn>
 *
 * Capture modules return a plain `fields` object; the kind of each value, not
 * the module, decides how it is written:
 *
 *   text               key: "escaped"
 *   number             key: 12
 *   link(name)         key: "[[escaped name]]"
 *   blank              key:          ("", null or undefined)
 *
 * Numbers must be bare. Dataview compares a quoted number as text, so
 * `WHERE runtime < 100` would silently miss "90". The reverse also holds: a
 * value that only looks numeric (an ISBN, `lecture_num`) stays a string, and
 * stays quoted, or it would lose its leading zeros.
 */

class Link {
    constructor(name) { this.name = name; }
}

// A wikilink to a note. A blank name gives a blank value rather than "[[]]".
function link(name) {
    const text = String(name ?? "");
    return text.trim() ? new Link(text) : "";
}

// The whole number a value starts with, or "" when it starts with none. For
// prompts and APIs that answer in text ("155", "42 min", "90.0").
function wholeNumber(raw) {
    const digits = /^\s*(\d+)/.exec(String(raw ?? ""));
    return digits ? Number(digits[1]) : "";
}

// Escapes text for a double-quoted YAML scalar. One bad character makes
// Obsidian reject the whole frontmatter block, not just the field it is in.
//
// Backslash goes first, or it would double the ones added after it. Line breaks
// are folded to a space, as sanitizeTitle does; U+0085, U+2028 and U+2029 count
// because YAML 1.1 parsers break lines on them.
function escapeText(text) {
    return text
        .replace(/\\/g, "\\\\")
        .replace(/"/g, '\\"')
        .replace(/[\s\u0085]*[\n\r\u0085\u2028\u2029][\s\u0085]*/g, " ")
        .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/g, c => "\\x" + hex(c, 2))
        .replace(/[\uFFFE\uFFFF]/g, c => "\\u" + hex(c, 4));
}

function hex(char, width) {
    return char.charCodeAt(0).toString(16).toUpperCase().padStart(width, "0");
}

function emitField(key, value) {
    if (value === "" || value === null || value === undefined) return `${key}:\n`;
    if (typeof value === "string") return `${key}: "${escapeText(value)}"\n`;
    if (Number.isFinite(value)) return `${key}: ${value}\n`;
    if (value instanceof Link) return `${key}: "[[${escapeText(value.name)}]]"\n`;
    throw new Error(`Frontmatter field "${key}" must be text, a finite number, a link or blank.`);
}

// The YAML lines for `fields`, in the order given, without fences.
function emit(fields) {
    return Object.entries(fields).map(([key, value]) => emitField(key, value)).join("");
}

// The YAML lines every captured note starts with, without fences. Text rather
// than a fields object, because this block is not emit()'s shape: its scalars
// are unquoted and `aliases` is a list.
function baseFields(tp, { tag, typeName, noteTitle }) {
    return `tags: ${tag}\n`
        + "publish: true\n"
        + `aliases:\n  - "${escapeText(String(noteTitle || ""))}"\n`
        + `created: ${tp.date.now("YYYY-MM-DDTHH:mm")}\n`
        + `id: ${tp.date.now("YYYYMMDDHHmm")}\n`
        + `type: ${typeName === "Thought" ? "thought" : "source"}\n`
        + `review: ${tp.date.now("YYYY-MM-DD", 14)}\n`
        + "status: inbox\n"
        + "growth: seedling\n";
}

// The complete text of a captured note. `type` is the orchestrator's registry
// row; `result` is what the capture module returned.
function compose(tp, type, { noteTitle, fields, body }) {
    return "---\n"
        + baseFields(tp, { tag: type.tag, typeName: type.name, noteTitle })
        + emit(fields)
        + "---\n\n"
        + body;
}

module.exports = { link, wholeNumber, emit, baseFields, compose };
