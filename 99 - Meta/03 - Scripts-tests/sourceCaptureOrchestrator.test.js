// SPDX-License-Identifier: AGPL-3.0-only
/*
 * Tests for the Source Capture orchestrator — the type picker, registry
 * dispatch, note assembly, and file rename that used to live as untestable
 * Templater JS inside "(TEMPLATE) Source Capture.md".
 *
 * These drive the module through its real interface: script the type pick on
 * the mocked tp, hand it a stub capturer via tp.user, and assert the assembled
 * note plus the rename that came out. No assertions on internal call structure.
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const orchestrator = require("../02 - Scripts/sourceCaptureOrchestrator.js");
const { createMockTp, installMockNotice, installMockApp } = require("./_testUtils.js");

// Builds a tp whose tp.user carries the real shared scripts plus a stub
// capturer standing in for whichever per-type module the registry names.
// stubNotes and catalogueLookup are only checked for presence here; the capture
// modules are what call them. `user` overrides any of this.
function setup({ type, capture, activeFile, user: overrides = {} } = {}) {
    const notices = installMockNotice();
    const app = installMockApp({ activeFile });
    const user = { stubNotes: {}, catalogueLookup: {} };

    // Register the stub under every capturer name the registry knows, so the
    // orchestrator resolves it whichever type the test picks.
    for (const row of orchestrator.typeRegistry()) {
        user[row.capturer] = async () => capture;
    }

    const tp = createMockTp({ suggestions: [type], user: { ...user, ...overrides } });
    return { tp, notices, app };
}

// Runs a capture as the app does: Templater runs the template, writes what it
// returned, and the deferred rename follows. Returns the assembled note.
async function run({ tp, app }) {
    const note = await app.insertTemplate(() => orchestrator(tp));
    await orchestrator.pendingRename();
    return note;
}

const CAPTURE = {
    noteTitle: "Atomic Habits",
    fields: { authors: "James Clear" },
    body: "## Notes\n\n- \n",
};

// --- registry completeness ---

test("registry covers all eleven source types with one row each", () => {
    const rows = orchestrator.typeRegistry();
    const names = rows.map(r => r.name);

    assert.equal(rows.length, 11);
    assert.deepEqual(names, [
        "Book", "Article", "Paper", "YouTube", "Video",
        "Podcast", "Tweet", "Thought", "Lecture", "Movie", "Series",
    ]);
    assert.equal(new Set(names).size, 11, "type names must be unique");
});

test("each type carries the filename prefix its convention specifies", () => {
    // Prefixes are deliberately NOT unique — Video and YouTube share "+" —
    // so uniqueness is the wrong assertion. Pin each type to its documented
    // prefix instead (CLAUDE.md's filename-prefix table), which also catches
    // a row that swapped two valid prefixes.
    const EXPECTED_PREFIX = {
        Book: "{", Article: "(", Paper: "&", YouTube: "+", Video: "+",
        Podcast: "%", Tweet: "!", Thought: "=", Lecture: "§",
        Movie: "~", Series: "»",
    };
    const actual = Object.fromEntries(
        orchestrator.typeRegistry().map(row => [row.name, row.prefix]),
    );
    assert.deepEqual(actual, EXPECTED_PREFIX);
});

test("every registry row is fully populated", () => {
    for (const row of orchestrator.typeRegistry()) {
        assert.ok(row.name, "name");
        assert.match(row.icon, /\S/, `${row.name} icon`);
        assert.match(row.tag, /^(source|note)\//, `${row.name} tag`);
        assert.match(row.capturer, /^sourceCapture\w+$/, `${row.name} capturer name`);
        // `folder` is the one field allowed to be absent — Thought is not a
        // source and has nowhere to be filed to. Everything else must declare
        // a destination, or moveSourceNote would silently exempt it too.
        assert.ok("folder" in row, `${row.name} declares a folder (null is a valid answer)`);
    }
});

test("every registry row names a capture module that exists on disk", () => {
    for (const row of orchestrator.typeRegistry()) {
        const mod = require(`../02 - Scripts/${row.capturer}.js`);
        assert.equal(typeof mod, "function", `${row.capturer} exports a capture function`);
    }
});

test("typeRegistry hands out copies, so callers cannot mutate the registry", () => {
    orchestrator.typeRegistry()[0].prefix = "MUTATED";
    assert.equal(orchestrator.typeRegistry()[0].prefix, "{");
});

// --- dispatch + assembly ---

test("assembles base frontmatter, the type's fields, and the body", async () => {
    const note = await run(setup({ type: "Book", capture: CAPTURE }));

    assert.match(note, /^---\ntags: source\/book\n/);
    assert.match(note, /type: source\n/);
    assert.match(note, /aliases:\n {2}- "Atomic Habits"\n/);
    assert.match(note, /authors: "James Clear"\n/);
    assert.ok(note.endsWith("---\n\n## Notes\n\n- \n"), "body follows the closing fence");
});

test("uses the registry's tag for the picked type", async () => {
    const note = await run(setup({ type: "Thought", capture: CAPTURE }));

    assert.match(note, /tags: note\/thought\n/);
    assert.match(note, /type: thought\n/, "Thought is the one type that isn't a source");
});

test("renames the note to the type prefix plus the sanitized title", async () => {
    const { tp, app } = setup({ type: "Book", capture: CAPTURE });

    await run({ tp, app });

    assert.deepEqual(app.renames, [{
        from: "00 - Inbox/Untitled.md",
        to: "00 - Inbox/{ Atomic Habits.md",
    }]);
});

test("the rename is deferred until after the orchestrator returns", async () => {
    // Templater writes tR only AFTER this module returns, and it writes the
    // frontmatter and the body through two different paths. Renaming the open
    // note inside that window makes Obsidian reload the view from disk and drop
    // the body, leaving a note with properties and nothing else — the bug this
    // deferral exists to prevent. So "no rename yet" at return time is the
    // contract, not an implementation detail.
    const { tp, app } = setup({ type: "Book", capture: CAPTURE });

    await app.insertTemplate(async () => {
        const tR = await orchestrator(tp);
        assert.deepEqual(app.renames, [], "renaming during the template run loses the body");
        return tR;
    });
    await orchestrator.pendingRename();
    assert.equal(app.renames.length, 1, "and it still happens once Templater is done");
});

test("the renamed note keeps its body", async () => {
    // The 2.17.1 regression, checked by its result: whatever the rename's
    // timing, the whole note has to be on disk under its new name.
    const { tp, app } = setup({ type: "Book", capture: CAPTURE });

    const note = await run({ tp, app });

    assert.equal(app.contentOf("00 - Inbox/{ Atomic Habits.md"), note);
    assert.equal(app.contentOf("00 - Inbox/Untitled.md"), undefined, "the note moved, it was not copied");
});

test("a failed read while waiting is retried, not taken as the end of the wait", async () => {
    const { tp, app } = setup({ type: "Book", capture: CAPTURE });
    const read = globalThis.app.vault.read;
    let failures = 0;
    globalThis.app.vault.read = async (file) => {
        if (failures++ === 0) throw new Error("file is being written (mocked)");
        return read(file);
    };

    const note = await run({ tp, app });

    assert.equal(app.contentOf("00 - Inbox/{ Atomic Habits.md"), note);
});

test("a note that never lands on disk is still renamed, after five seconds", async (t) => {
    t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
    const { tp, app } = setup({ type: "Book", capture: CAPTURE });
    const elapse = async (ms) => {
        for (let i = 0; i < ms; i += 50) {
            t.mock.timers.tick(50);
            await new Promise(resolve => setImmediate(resolve));
        }
    };

    await orchestrator(tp); // and nothing writes the result

    await elapse(4900);
    assert.deepEqual(app.renames, [], "still waiting for the body");
    await elapse(200);
    assert.equal(app.renames.length, 1);
});

test("a note with no body is renamed too", async () => {
    const { tp, app } = setup({ type: "Book", capture: { ...CAPTURE, body: "" } });
    await run({ tp, app });
    assert.equal(app.renames.length, 1);
});

test("rename strips filename-illegal characters from the title", async () => {
    const { tp, app } = setup({
        type: "YouTube",
        capture: { ...CAPTURE, noteTitle: 'What?! A "Guide": part 1/2' },
    });

    await run({ tp, app });

    assert.equal(app.renames[0].to, "00 - Inbox/+ What! A Guide part 12.md");
});

test("renames within the folder the note already lives in", async () => {
    const { tp, app } = setup({
        type: "Paper",
        capture: CAPTURE,
        activeFile: {
            path: "01 - Sources/Papers/Untitled.md",
            basename: "Untitled",
            extension: "md",
            parent: { path: "01 - Sources/Papers" },
        },
    });

    await run({ tp, app });

    assert.equal(app.renames[0].to, "01 - Sources/Papers/& Atomic Habits.md");
});

test("skips the rename when the module returns no title", async () => {
    const { tp, app } = setup({ type: "Thought", capture: { ...CAPTURE, noteTitle: "" } });

    const note = await run({ tp, app });

    assert.deepEqual(app.renames, [], "nothing to rename to");
    assert.ok(note.length > 0, "the note is still assembled");
});

// --- cancellation ---

test("cancelling the type picker produces no note and no rename", async () => {
    const { tp, app, notices } = setup({ type: null, capture: CAPTURE });

    const note = await run({ tp, app });

    assert.equal(note, "");
    assert.deepEqual(app.renames, []);
    assert.ok(notices.some(m => /cancel/i.test(m)), "tells the user it cancelled");
});

test("a module returning null (user cancelled mid-capture) produces no note and no rename", async () => {
    const { tp, app } = setup({ type: "Book", capture: null });

    const note = await run({ tp, app });

    assert.equal(note, "");
    assert.deepEqual(app.renames, []);
});

// --- scripts Templater has not loaded ---

for (const missing of ["captureFrontmatter", "stubNotes", "catalogueLookup"]) {
    test(`a vault without ${missing} loaded is told to reload, before any question`, async () => {
        const { tp, app, notices } = setup({
            type: "Book", capture: CAPTURE, user: { [missing]: undefined },
        });

        const note = await run({ tp, app });

        assert.equal(note, "");
        assert.deepEqual(tp._calls.suggestions, [], "no answer is asked for and then thrown away");
        assert.equal(notices.length, 1);
        assert.match(notices[0], new RegExp(`"${missing}" is not loaded.*Reload templates`));
    });
}

test("a capture module that is not loaded gets the same notice", async () => {
    const { tp, app, notices } = setup({
        type: "Book", capture: CAPTURE, user: { sourceCaptureBook: undefined },
    });

    assert.equal(await run({ tp, app }), "");
    assert.match(notices[0], /"sourceCaptureBook" is not loaded.*Reload templates/);
});
