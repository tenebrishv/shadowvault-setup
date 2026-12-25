// SPDX-License-Identifier: AGPL-3.0-only
/*
 * Shared test doubles for the sourceCapture<Type>.js and
 * periodicNoteHelpers.js unit tests.
 * Not a test file itself (no ".test.js" suffix) so `node --test` won't try
 * to run it directly.
 *
 * They cover only the surface each module touches, but that much behaves as
 * Obsidian and Templater do, so a test cannot pass on a path the app never
 * takes:
 *   - tp.system.prompt / tp.system.suggester (scripted answers, in call order)
 *   - tp.date.now (returns a deterministic marker instead of a real date)
 *   - tp.file.title / tp.file.rename (periodicNoteHelpers.js only)
 *   - tp.file.find_tfile / tp.file.create_new (Lecture stub creation)
 *   - tp.user (every real user script, as Templater supplies them)
 *   - app.workspace.getActiveFile / app.fileManager.renameFile (orchestrator)
 *   - global Notice (no-op, records messages)
 *   - global requestUrl (scripted per test)
 *   - a fake app.vault / app.metadataCache, with file contents
 *   - Templater's own write of the finished note (insertTemplate, below)
 *   - global moment (periodicNoteHelpers.js only — a chainable spy, not real
 *     calendar arithmetic; see installMockMoment)
 */

const fs = require("node:fs");
const path = require("node:path");

const SCRIPTS_DIR = path.join(__dirname, "..", "02 - Scripts");

// Loads one user script under the rule Templater's own loader applies: the
// export is a function, or an object holding nothing but functions.
function loadUserScript(basename) {
    const exported = require(path.join(SCRIPTS_DIR, `${basename}.js`));
    const valid = typeof exported === "function"
        || (exported && typeof exported === "object"
            && Object.values(exported).every(value => typeof value === "function"));
    if (!valid) {
        throw new Error(`${basename}.js must export a function or an object of functions, or Templater rejects it`);
    }
    return exported;
}

// The tp.user surface: every script in "02 - Scripts", with `overrides` on top.
// Each script loads on first use, so one that is broken fails only the tests
// that reach it. An override of undefined stands for a script Templater has not
// loaded.
function userScripts(overrides) {
    const user = {};
    for (const file of fs.readdirSync(SCRIPTS_DIR)) {
        if (!file.endsWith(".js")) continue;
        const basename = file.slice(0, -".js".length);
        Object.defineProperty(user, basename, {
            get: () => loadUserScript(basename),
            enumerable: true,
            configurable: true,
        });
    }
    for (const [name, value] of Object.entries(overrides || {})) {
        Object.defineProperty(user, name, { value, enumerable: true, configurable: true, writable: true });
    }
    return user;
}

// What Templater's prompt and suggester do with a dismissed modal: null, unless
// the caller asked for a throw.
function answer(value, throwOnCancel) {
    if (value === null && throwOnCancel) throw new Error("Cancelled prompt");
    return value;
}

// `templates`: template basenames tp.file.find_tfile should resolve.
// `vaultState`: the `state` handle returned by installMockApp — when given,
// tp.file.create_new registers the new note there so later
// app.vault.getAbstractFileByPath / processFrontMatter calls can find it.
// `user`: tp.user.* entries that replace or add to the real scripts. The
// orchestrator resolves its capturer through tp.user, so tests can hand it a
// stub capturer instead of driving a real module's prompts.
function createMockTp({ prompts = [], suggestions = [], fileTitle, templates = [], vaultState = null, user = null } = {}) {
    const promptQueue = [...prompts];
    const suggestionQueue = [...suggestions];
    // `promptDefaults` runs parallel to `prompts`, recording Templater's second
    // prompt argument (the pre-filled value) per call, so a test can assert
    // that a prefill was *offered* — which is the whole contract for a value
    // the reader is meant to confirm rather than one written silently.
    const calls = { prompts: [], promptDefaults: [], suggestions: [], suggesterChoices: [], renames: [], createNew: [] };

    return {
        user: userScripts(user),
        system: {
            async prompt(message, defaultValue, throwOnCancel = false) {
                calls.prompts.push(message);
                calls.promptDefaults.push(defaultValue);
                if (promptQueue.length === 0) {
                    throw new Error(`tp.system.prompt("${message}") called with no scripted answer left`);
                }
                return answer(promptQueue.shift(), throwOnCancel);
            },
            async suggester(displayItems, actualValues, throwOnCancel = false, placeholder = "") {
                calls.suggestions.push(placeholder);
                calls.suggesterChoices.push(displayItems);
                if (suggestionQueue.length === 0) {
                    throw new Error(`tp.system.suggester(${placeholder}) called with no scripted answer left`);
                }
                return answer(suggestionQueue.shift(), throwOnCancel);
            },
        },
        date: {
            // Deterministic stand-in: encodes its own arguments so assertions
            // can confirm the right format/offset was requested, without
            // needing to replicate Templater's real date formatting.
            now(format, offset) {
                return offset === undefined ? format : `${format}:${offset}`;
            },
        },
        file: {
            title: fileTitle,
            async rename(newTitle) {
                calls.renames.push(newTitle);
            },
            find_tfile(name) {
                if (!templates.includes(name)) return null;
                return { basename: name, extension: "md", path: `99 - Meta/00 - Templates/${name}.md` };
            },
            async create_new(template, filename, openNew, folder) {
                calls.createNew.push({ template: template.basename, filename, folder });
                const path = `${folder}/${filename}.md`;
                if (vaultState && !vaultState.files[path]) {
                    vaultState.files[path] = { frontmatter: {} };
                }
                return { path, basename: filename, extension: "md" };
            },
        },
        _calls: calls,
    };
}

// A minimal chainable spy standing in for the global `moment` used by
// periodicNoteHelpers.js. It does NOT reimplement real calendar arithmetic
// (trust moment.js for that — verify real dates by running the periodic
// note templates in Obsidian). It only records, as a deterministic marker
// string, which chain of operations (startOf/add/subtract) produced each
// formatted value, so tests can assert *what* the helper asked moment to do.
// `invalid`: input strings that should make `.isValid()` return false (used
// to simulate a filename that doesn't parse as a date, e.g. "Untitled").
function installMockMoment({ invalid = [] } = {}) {
    const constructed = [];
    function makeInstance(log, valid) {
        return {
            clone() { return makeInstance([...log], valid); },
            startOf(unit) { log.push(`startOf:${unit}`); return this; },
            add(amount, unit) { log.push(`add:${amount},${unit}`); return this; },
            subtract(amount, unit) { log.push(`subtract:${amount},${unit}`); return this; },
            format(fmt) { return `${log.join("|")}::${fmt}`; },
            isValid() { return valid; },
        };
    }
    globalThis.moment = (input, format, strict) => {
        constructed.push({ input, format, strict });
        const origin = input === undefined ? "now" : `parsed(${input},${format})`;
        const valid = input === undefined ? true : !invalid.includes(input);
        return makeInstance([origin], valid);
    };
    return constructed;
}

function installMockNotice() {
    const messages = [];
    globalThis.Notice = class {
        constructor(message) { messages.push(message); }
    };
    return messages;
}

// Scripts the network. `handler` gets (url, { headers }) and returns a
// jsonResponse(...), or throws to stand for being offline.
//
// It is installed as Obsidian's requestUrl, whose result differs from fetch's:
// `json` is a property, and a 4xx/5xx throws unless the caller passed
// `throw: false`. The browser fetch is replaced by one that refuses, since in
// Obsidian it is subject to CORS and no script may rely on it.
function installMockFetch(handler) {
    globalThis.requestUrl = async (request) => {
        const { url, headers = {}, throw: throwOnError = true } =
            typeof request === "string" ? { url: request } : request;
        const response = await handler(url, { headers });
        if (throwOnError && response.status >= 400) {
            throw new Error(`Request failed, status ${response.status}`);
        }
        return { status: response.status, json: await response.json() };
    };
    globalThis.fetch = async (url) => {
        throw new Error(`fetch("${url}") called: user scripts must use requestUrl`);
    };
}

function jsonResponse(data, { ok = true, status = ok ? 200 : 500 } = {}) {
    return { ok, status, json: async () => data };
}

function failingFetch() {
    installMockFetch(async () => { throw new Error("network error (mocked)"); });
}

// How long Templater takes to put each half of a note on disk. The second is its
// own hard-coded wait before saving; the first only has to be shorter.
const FRONTMATTER_WRITE_MS = 10;
const BODY_SAVE_MS = 100;

const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

// Fake app.vault / app.metadataCache / app.fileManager for the Lecture module
// and moveSourceNote.js.
// folders: { "04 - MOCS/Courses": ["Existing Course"] } - basenames present in that folder
// files:   { "04 - MOCS/Courses/Existing Course.md": { frontmatter: {...}, content: "..." } }
//          - existence + frontmatter, and optionally the text app.vault.read returns
// Returns { created, createdFolders, frontmatterEdits, renames, state, activeFile,
//           insertTemplate, contentOf }:
//   created         — direct app.vault.create calls (should stay empty now that
//                     stubs are born from template files)
//   createdFolders  — every app.vault.createFolder path, in call order
//   frontmatterEdits — every processFrontMatter application, as { path, frontmatter }
//   renames         — every fileManager.renameFile call, as { from, to }
//   state           — live { folders, files }; pass as createMockTp's vaultState
//   activeFile      — the file getActiveFile() returns; renaming it updates its
//                     path in place, as Obsidian does with a TFile
//   insertTemplate  — runs a template against the active file; see below
//   contentOf       — the text on disk at a path, or undefined
// `activeFile`: what app.workspace.getActiveFile() returns — the note the
// orchestrator renames once capture succeeds, and the note moveSourceNote
// files. Defaults to a note sitting in 00 - Inbox, which is where Source
// Capture is normally run. Carries `name` (basename + extension) as well as
// `basename`, mirroring Obsidian's TFile, since moveSourceNote builds the
// destination path from `name`.
function installMockApp({ folders = {}, files = {}, activeFile } = {}) {
    const created = [];
    const createdFolders = [];
    const frontmatterEdits = [];
    const renames = [];
    const state = { folders, files };
    const contents = new Map(Object.entries(files).map(([p, file]) => [p, file.content ?? ""]));
    const active = activeFile ?? {
        path: "00 - Inbox/Untitled.md",
        basename: "Untitled",
        name: "Untitled.md",
        extension: "md",
        parent: { path: "00 - Inbox" },
    };
    if (!contents.has(active.path)) contents.set(active.path, "");

    // True from the start of a template run until Templater has saved the body.
    let bodyUnsaved = false;
    let bodyLost = false;

    // Runs `template` (async () => tR) and writes its result to the active file
    // the way Templater's append_template_to_active_file does. The template has
    // to return first. Its frontmatter then goes to the file, while its body
    // sits in the editor until a save 100 ms later.
    //
    // Renaming the note before that save makes Obsidian reload the editor from
    // disk, which discards the body and raises no error. The rename need not
    // happen after the template returns: one made during the run is still being
    // processed when the write starts, and has the same effect.
    //
    // Resolves to tR once everything is on disk.
    async function insertTemplate(template) {
        bodyUnsaved = true;
        bodyLost = false;
        const tR = await template();
        const [, frontmatter, body] = /^(---\n[\s\S]*?\n---\n)?([\s\S]*)$/.exec(tR);

        await sleep(FRONTMATTER_WRITE_MS);
        contents.set(active.path, contents.get(active.path) + (frontmatter ?? ""));

        await sleep(BODY_SAVE_MS);
        if (!bodyLost) contents.set(active.path, contents.get(active.path) + body);
        bodyUnsaved = false;
        return tR;
    }

    globalThis.app = {
        workspace: {
            getActiveFile() { return active; },
        },
        vault: {
            getAbstractFileByPath(path) {
                if (folders[path] !== undefined) {
                    return {
                        children: folders[path].map(name => ({
                            basename: name,
                            extension: "md",
                            path: `${path}/${name}.md`,
                        })),
                    };
                }
                if (files[path]) {
                    return {
                        path,
                        basename: path.split("/").pop().replace(/\.md$/, ""),
                        extension: "md",
                    };
                }
                return null;
            },
            async create(path, content) {
                created.push({ path, content });
                contents.set(path, content);
            },
            async read(file) {
                if (contents.has(file.path)) return contents.get(file.path);
                // Notes born through tp.file.create_new are registered in
                // `files` alone; they exist, with nothing scripted to read.
                if (files[file.path]) return "";
                throw new Error(`File not found: ${file.path}`);
            },
            // Registers the folder in `folders` so a following
            // getAbstractFileByPath finds it, the way Obsidian's would.
            async createFolder(path) {
                createdFolders.push(path);
                folders[path] ??= [];
            },
        },
        fileManager: {
            async renameFile(file, newPath) {
                const from = file.path;
                renames.push({ from, to: newPath });
                if (file === active && bodyUnsaved) bodyLost = true;

                if (contents.has(from)) {
                    contents.set(newPath, contents.get(from));
                    contents.delete(from);
                }
                if (files[from]) {
                    files[newPath] = files[from];
                    delete files[from];
                }
                const slash = newPath.lastIndexOf("/");
                file.path = newPath;
                file.name = newPath.slice(slash + 1);
                file.basename = file.name.replace(/\.md$/, "");
                file.parent = { path: newPath.slice(0, slash) };
            },
            async processFrontMatter(file, fn) {
                const entry = (files[file.path] ??= { frontmatter: {} });
                entry.frontmatter ??= {};
                fn(entry.frontmatter);
                frontmatterEdits.push({ path: file.path, frontmatter: { ...entry.frontmatter } });
            },
        },
        metadataCache: {
            getFileCache(file) {
                const meta = files[file.path];
                return meta ? { frontmatter: meta.frontmatter } : null;
            },
        },
    };
    return {
        created, createdFolders, frontmatterEdits, renames, state, activeFile: active,
        insertTemplate, contentOf: (path) => contents.get(path),
    };
}

module.exports = {
    createMockTp,
    installMockNotice,
    installMockFetch,
    jsonResponse,
    failingFetch,
    installMockApp,
    installMockMoment,
};
