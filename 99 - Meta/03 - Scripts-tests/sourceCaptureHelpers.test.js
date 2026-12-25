// SPDX-License-Identifier: AGPL-3.0-only
const test = require("node:test");
const assert = require("node:assert/strict");
const helpers = require("../02 - Scripts/sourceCaptureHelpers.js");
const {
    createMockTp, installMockNotice, installMockFetch, jsonResponse, failingFetch,
} = require("./_testUtils.js");

// Regression: every capture module used the browser `fetch`, which in Obsidian
// runs from origin app://obsidian.md and is therefore subject to CORS. An API
// whose *error* pages omit Access-Control-Allow-Origin (Open Library's 429 is
// one) gets blocked before the response reaches our code, so a rate-limit looks
// identical to being offline. requestUrl goes through Obsidian's main process
// and is not subject to CORS.
test("httpGetJson goes through Obsidian's requestUrl, passing the headers on", async () => {
    const seen = [];
    installMockFetch(async (url, { headers }) => {
        seen.push({ url, headers });
        return jsonResponse({ ok: true });
    });

    const data = await helpers.httpGetJson("https://example.test/thing", { headers: { "User-Agent": "X" } });

    assert.deepEqual(data, { ok: true });
    assert.deepEqual(seen, [{ url: "https://example.test/thing", headers: { "User-Agent": "X" } }]);
});

test("httpGetJson throws its own error, with the status, on a non-2xx response", async () => {
    installMockFetch(async () => jsonResponse(null, { status: 429 }));
    await assert.rejects(() => helpers.httpGetJson("https://example.test/rate-limited"), /^Error: HTTP 429$/);
});

test("httpGetJson lets a network failure through", async () => {
    failingFetch();
    await assert.rejects(() => helpers.httpGetJson("https://example.test/x"), /network error/);
});

test("httpGetJson never uses the browser fetch, even with no requestUrl", async () => {
    delete globalThis.requestUrl;
    let fetched = false;
    globalThis.fetch = async () => { fetched = true; return { ok: true, status: 200, json: async () => ({}) }; };

    await assert.rejects(() => helpers.httpGetJson("https://example.test/x"));
    assert.equal(fetched, false);
});

test("requiredPrompt re-prompts until a non-empty value is given", async () => {
    installMockNotice();
    const tp = createMockTp({ prompts: ["  ", "Real Title"] });
    const val = await helpers.requiredPrompt(tp, "Title");
    assert.equal(val, "Real Title");
});

test("requiredPrompt returns null when the user cancels", async () => {
    installMockNotice();
    const tp = createMockTp({ prompts: [null] });
    const val = await helpers.requiredPrompt(tp, "Title");
    assert.equal(val, null);
});

test("optionalPrompt trims whitespace and passes through null on cancel", async () => {
    const tp = createMockTp({ prompts: ["  Hello  ", null] });
    assert.equal(await helpers.optionalPrompt(tp, "A"), "Hello");
    assert.equal(await helpers.optionalPrompt(tp, "B"), null);
});

// --- sanitizeTitle ---
// Canonical filename cleaner. Before this consolidated, the regex existed in
// five places in two variants: the majority form (orchestrator/Lecture/Tweet)
// and a narrower YouTube form that kept * ? < >. The table below covers the
// characters the two variants disagreed on, so a future drift fails here.

test("sanitizeTitle strips every filename-illegal character", () => {
    const cases = [
        // [input, expected, what it covers]
        ["Plain Title", "Plain Title", "leaves clean titles alone"],
        ["A/B\C", "ABC", "slashes (both variants stripped these)"],
        ['He said: "hi"', "He said hi", "colon and quotes"],
        ["Tag #1 ^ref [x] |y|", "Tag 1 ref x y", "obsidian-hostile chars"],
        // The four the old YouTube variant let through:
        ["What?! Really*", "What! Really", "question mark and asterisk"],
        ["<script>", "script", "angle brackets"],
        ["  padded  ", "padded", "trims surrounding whitespace"],
    ];
    for (const [input, expected, what] of cases) {
        assert.equal(helpers.sanitizeTitle(input), expected, what);
    }
});

test("sanitizeTitle collapses newlines to spaces", () => {
    // Tweet titles could carry newlines from oEmbed text.
    assert.equal(helpers.sanitizeTitle("line one\nline two"), "line one line two");
});

test("sanitizeTitle tolerates empty and missing input", () => {
    assert.equal(helpers.sanitizeTitle(""), "");
    assert.equal(helpers.sanitizeTitle(undefined), "");
    assert.equal(helpers.sanitizeTitle(null), "");
});

// --- fetchWithFallback ---
// The try-fetch -> success Notice / catch -> failure Notice -> manual-prompts
// skeleton that Book, Article, Paper, YouTube and Tweet each hand-rolled.

test("fetchWithFallback returns fetched data and announces success", async () => {
    const notices = installMockNotice();
    const tp = createMockTp();

    const data = await helpers.fetchWithFallback(tp, {
        label: "book data from ISBN",
        fetch: async () => ({ title: "Atomic Habits" }),
        manual: async () => { throw new Error("manual path must not run"); },
    });

    assert.deepEqual(data, { title: "Atomic Habits" });
    assert.ok(notices.some(m => m === "Fetched book data from ISBN"));
});

test("fetchWithFallback falls back to manual prompts when the fetch throws", async () => {
    const notices = installMockNotice();
    const tp = createMockTp();

    const data = await helpers.fetchWithFallback(tp, {
        label: "article metadata",
        fetch: async () => { throw new Error("network error (mocked)"); },
        manual: async () => ({ title: "Typed By Hand" }),
    });

    assert.deepEqual(data, { title: "Typed By Hand" });
    assert.ok(
        notices.some(m => /could not fetch article metadata/i.test(m)),
        "failure Notice names the same label as the success one",
    );
});

test("fetchWithFallback skips the fetch entirely when skip is set", async () => {
    const notices = installMockNotice();
    const tp = createMockTp();
    let fetched = false;

    const data = await helpers.fetchWithFallback(tp, {
        label: "paper metadata from DOI",
        skip: true, // e.g. the user gave no DOI
        fetch: async () => { fetched = true; return {}; },
        manual: async () => ({ title: "Manual Paper" }),
    });

    assert.equal(fetched, false, "no network call without an identifier");
    assert.deepEqual(data, { title: "Manual Paper" });
    assert.deepEqual(notices, [], "no success or failure Notice — nothing was attempted");
});

test("fetchWithFallback runs fillGaps after a successful fetch", async () => {
    installMockNotice();
    const tp = createMockTp();

    const data = await helpers.fetchWithFallback(tp, {
        label: "book data from ISBN",
        fetch: async () => ({ title: "Atomic Habits", general_subject: "" }),
        fillGaps: async (d) => ({ ...d, general_subject: "Habits" }),
        manual: async () => { throw new Error("manual path must not run"); },
    });

    assert.deepEqual(data, { title: "Atomic Habits", general_subject: "Habits" });
});

test("fetchWithFallback does not run fillGaps on the manual path", async () => {
    installMockNotice();
    const tp = createMockTp();

    const data = await helpers.fetchWithFallback(tp, {
        label: "book data from ISBN",
        fetch: async () => { throw new Error("nope"); },
        fillGaps: async () => { throw new Error("fillGaps must not run after a failed fetch"); },
        manual: async () => ({ title: "Manual Book" }),
    });

    assert.deepEqual(data, { title: "Manual Book" });
});

test("fetchWithFallback propagates a cancelled manual path as null", async () => {
    installMockNotice();
    const tp = createMockTp();

    const data = await helpers.fetchWithFallback(tp, {
        label: "tweet metadata",
        fetch: async () => { throw new Error("nope"); },
        manual: async () => null, // user hit Escape on a required prompt
    });

    assert.equal(data, null);
});

test("fetchWithFallback propagates a cancelled fillGaps as null", async () => {
    installMockNotice();
    const tp = createMockTp();

    const data = await helpers.fetchWithFallback(tp, {
        label: "book data from ISBN",
        fetch: async () => ({ title: "Atomic Habits" }),
        fillGaps: async () => null,
        manual: async () => { throw new Error("manual path must not run"); },
    });

    assert.equal(data, null);
});

test("fetchWithFallback does not treat a throw inside fillGaps as a failed fetch", async () => {
    // fillGaps prompts the user. If its throw were caught as a fetch failure,
    // the user would see "could not fetch" and be re-asked everything they
    // had already answered.
    const notices = installMockNotice();
    const tp = createMockTp();

    await assert.rejects(
        helpers.fetchWithFallback(tp, {
            label: "book data from ISBN",
            fetch: async () => ({ title: "Atomic Habits" }),
            fillGaps: async () => { throw new Error("prompt blew up"); },
            manual: async () => { throw new Error("manual path must not run"); },
        }),
        /prompt blew up/,
    );
    assert.ok(!notices.some(m => /could not fetch/i.test(m)), "no spurious failure Notice");
});

// ---------------------------------------------------------------------------
// mxUid — Media Extended's identity key (see helpers.mxUid).
//
// MX will not adopt a note as its media-note without one, so these assertions
// guard an integration that fails SILENTLY: a malformed or duplicated uid does
// not throw, it just makes MX quietly spawn a duplicate note under `media-lib/`
// again, which is exactly the pollution this field exists to prevent.

test("mxUid mints a cuid2-shaped id: 24 chars, leading letter, lowercase alnum", () => {
    for (let i = 0; i < 100; i++) {
        const uid = helpers.mxUid();
        assert.equal(uid.length, 24, `wrong length: ${uid}`);
        assert.match(uid, /^[a-z][a-z0-9]{23}$/, `wrong shape: ${uid}`);
    }
});

test("mxUid does not collide across rapid successive captures", () => {
    // Capturing several videos in one sitting must not hand two notes the same
    // uid — MX indexes by uid, so a collision would silently make one of the
    // notes unreachable as a media-note.
    const uids = new Set(Array.from({ length: 1000 }, () => helpers.mxUid()));
    assert.equal(uids.size, 1000, "mxUid produced a duplicate");
});

// ---------------------------------------------------------------------------
// recapBlock — the Source recap scaffold (issue #44; ADR 0010).
//
// The reader's HOLISTIC response to a source lives on the Source note, once per
// source; the atomic claims drawn from it live in their own literature notes.
// That split is ADR 0010's, and this block is the Source-note half of it — the
// three-part scaffold that used to sit on (TEMPLATE) Literature Note.md.
//
// Parameterised by the medium noun so #41 can roll it out to the other five
// earning types (Book, Article, Paper, Video, Podcast) with a one-line call
// rather than re-deriving the shape. Lecture and Thought already carry a
// reflective scaffold, and a Tweet is too small to warrant one.

test("recapBlock emits the Source Recap heading and its three parts", () => {
    const block = helpers.recapBlock("video");
    assert.match(block, /^## Source Recap$/m);
    assert.match(block, /^### In My Own Words$/m);
    assert.match(block, /^### What This Makes Me Think$/m);
    assert.match(block, /^### Connections$/m);
});

test("recapBlock names the medium it was given", () => {
    assert.match(helpers.recapBlock("video"), /finished the video/);
    assert.match(helpers.recapBlock("book"), /finished the book/);
    assert.match(helpers.recapBlock("episode"), /finished the episode/);
});

// Plain headings, never a callout: headings nested inside a callout do not
// reach Obsidian's outline pane, and the recap is the section written last and
// revisited most, so it is exactly the one that must stay navigable.
test("recapBlock uses plain headings, not a callout", () => {
    const block = helpers.recapBlock("video");
    assert.ok(!/^>/m.test(block), "recap must not be wrapped in a callout");
});

// ADR 0005: a `key::` inline field in the body declares a Dataview field just
// as a YAML key does. The recap is prose scaffolding and must declare none, or
// CAPTURE_INLINE_PLACEHOLDERS.Youtube would have to grow an entry.
test("recapBlock declares no inline Dataview fields", () => {
    assert.ok(!/\w+::/.test(helpers.recapBlock("video")), "recap must not emit `key::` fields");
});

// The recap is appended AFTER the capture bucket, so it has to begin with its
// own separation and end newline-terminated — the module concatenates it raw.
test("recapBlock is self-delimiting so modules can concatenate it directly", () => {
    const block = helpers.recapBlock("video");
    assert.ok(block.startsWith("\n"), "must open with a blank-line separator");
    assert.ok(block.endsWith("\n"), "must end newline-terminated");
});
