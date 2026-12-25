// SPDX-License-Identifier: AGPL-3.0-only
/*
 * Container notes for the capture modules: pick an existing Course, Unit,
 * Series, Podcast Show or Person, or birth one that does not exist yet.
 *
 * Stubs are born from the real template files via Templater, so the templates
 * stay the single source of note shape; callers only know template names plus
 * the frontmatter the picker or a fetch has already learned.
 *
 * A LEVEL is a plain object owned by the capture module:
 *   label     what the pickers and Notices call it ("Course")
 *   folder    the flat folder its notes live in
 *   template  basename of the template its stubs are born from
 *   accepts   optional (file, frontmatter) => bool, narrowing the list.
 *             `frontmatter` is {} for a note that has none.
 *   qualify   optional (cleanName) => name, for levels whose bare names repeat
 *
 * WHY `qualify` EXISTS: folders are flat and `birth` leaves an existing path
 * alone, so a generic name ("Unit 1", "S02") typed under a second parent would
 * silently adopt the FIRST parent's note. `accepts` hides that collision rather
 * than catching it: the colliding note is filtered out of the list, so "it
 * isn't there" looks like a reason to create it. Names that repeat across
 * parents therefore carry their parent. See #58 and ADR 0013 §3.
 */

const CREATE_NEW = "➕ Create New";

const notePath = (level, name) => `${level.folder}/${name}.md`;
const findNote = (level, name) => app.vault.getAbstractFileByPath(notePath(level, name));
const frontmatterOf = (file) => app.metadataCache.getFileCache(file)?.frontmatter ?? null;

// Blank fills are dropped so the template's own defaults survive. Compared
// one by one because 0 is a real value.
async function applyFills(file, fills) {
    const present = Object.entries(fills).filter(([, v]) => v !== "" && v !== null && v !== undefined);
    if (!present.length) return;
    await app.fileManager.processFrontMatter(file, fm => Object.assign(fm, Object.fromEntries(present)));
}

// Returns { name, created }, or null if cancelled. `created` means the name was
// typed rather than picked off the list; no note exists until `birth` runs, and
// whether one was really made is `birth`'s answer, not this one.
//
// A picked name is an existing basename and is returned untouched, including
// unqualified names from vaults captured before names were qualified.
async function pick(tp, level, { preferred = "" } = {}) {
    const { requiredPrompt, sanitizeTitle } = tp.user.sourceCaptureHelpers;

    const names = (app.vault.getAbstractFileByPath(level.folder)?.children ?? [])
        .filter(file => file.extension === "md")
        .filter(file => !level.accepts || level.accepts(file, frontmatterOf(file) ?? {}))
        .map(file => file.basename)
        .sort();

    // Hoisted because Obsidian's suggester highlights the first row. Without a
    // note, the preferred name is about to become a filename like a typed one.
    const first = findNote(level, preferred) ? preferred : sanitizeTitle(preferred);
    const choices = [...(first ? [first] : []), ...names.filter(name => name !== first), CREATE_NEW];

    const picked = await tp.system.suggester(choices, choices, false, level.label);
    if (!picked) return null;
    if (picked !== CREATE_NEW) return { name: picked, created: false };

    const typed = await requiredPrompt(tp, `New ${level.label}`);
    if (!typed) return null;
    const clean = sanitizeTitle(typed);
    if (!clean) {
        new Notice(`That ${level.label.toLowerCase()} name has no usable characters.`);
        return null;
    }
    // Cleaned again after qualifying: the parent's name was picked, so it may
    // hold characters `birth` would strip, and the caller links to this name.
    return { name: level.qualify ? sanitizeTitle(level.qualify(clean)) : clean, created: true };
}

// Births a stub from the level's template. Returns true if a note was created,
// false if it already existed; existing notes are never rewritten.
async function birth(tp, level, name, fills = {}) {
    // Looked up as given first: an existing note may have a name that cleaning
    // would change, and must not gain a parallel copy.
    if (findNote(level, name)) return false;
    const clean = tp.user.sourceCaptureHelpers.sanitizeTitle(name);
    if (!clean) throw new Error(`That ${level.label.toLowerCase()} name has no usable characters.`);
    if (findNote(level, clean)) return false;

    const template = tp.file.find_tfile(level.template);
    if (!template) throw new Error(`Missing template: ${level.template}`);
    const file = (await tp.file.create_new(template, clean, false, level.folder))
        ?? findNote(level, clean);
    if (!file) return false;

    await applyFills(file, fills);
    return true;
}

// The note's frontmatter, or null when there is no note or no frontmatter.
function read(level, name) {
    const file = findNote(level, name);
    return file ? frontmatterOf(file) : null;
}

// Updates an existing note's frontmatter. Does nothing if there is no note.
async function fill(level, name, fills) {
    const file = findNote(level, name);
    if (file) await applyFills(file, fills);
}

function wikilink(name) {
    return `[[${name}]]`;
}

// Normalizes a link-valued frontmatter field to a bare note name. Accepts
// "Name", "[[Name]]", "[[Name|alias]]", and the nested-array shape YAML
// gives an unquoted [[Name]].
function linkTargetName(value) {
    if (!value) return "";
    const flat = Array.isArray(value) ? (value.flat(Infinity)[0] ?? "") : value;
    return String(flat)
        .replace(/^\s*\[\[/, "")
        .replace(/\]\]\s*$/, "")
        .split("|")[0]
        .trim();
}

module.exports = { pick, birth, read, fill, wikilink, linkTargetName };
