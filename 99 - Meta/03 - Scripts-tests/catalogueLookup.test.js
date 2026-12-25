// SPDX-License-Identifier: AGPL-3.0-only
/*
 * Tests for catalogueLookup.js — the search -> choose -> enrich flow shared by
 * the Movie, Series and Podcast captures.
 *
 * HTTP is stubbed as `httpGetJson` on the `user` handed to createMockTp, so
 * nothing here depends on which global the shared helpers reach the network by.
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const catalogueLookup = require("../02 - Scripts/catalogueLookup.js");
const sourceCaptureHelpers = require("../02 - Scripts/sourceCaptureHelpers.js");
const { createMockTp, installMockNotice } = require("./_testUtils.js");

const { userAgent, getJson, tryGetJson, lookup } = catalogueLookup;

const FETCHED = "Fetched film data from Wikidata";
const FAILED = "Could not fetch film data from Wikidata. Enter details manually.";

const DUNE_1984 = { title: "Dune", year: "1984" };
const DUNE_2021 = { title: "Dune", year: "2021" };
const DUNE_1989 = { title: "Dune", year: "1989" };

// `httpGetJson` answers every GET; the default refuses, so a test that did not
// expect HTTP finds out.
function setup({ httpGetJson, ...mock } = {}) {
    const requests = [];
    const answer = httpGetJson || (async () => { throw new Error("unexpected HTTP request"); });
    const user = {
        catalogueLookup,
        sourceCaptureHelpers: {
            ...sourceCaptureHelpers,
            async httpGetJson(url, options) {
                requests.push({ url, options });
                return answer(url, options);
            },
        },
    };
    return { tp: createMockTp({ ...mock, user }), notices: installMockNotice(), requests };
}

// A lookup whose steps record that they ran, in order.
function spec(overrides = {}) {
    const ran = [];
    const record = (name, fn) => async (...args) => { ran.push(name); return fn(...args); };
    const { search, enrich, manual, ...rest } = overrides;
    return {
        ran,
        options: {
            label: "film data from Wikidata",
            describe: row => `${row.title} (${row.year})`,
            question: "Which film?",
            ...rest,
            search: record("search", search || (() => [DUNE_1984, DUNE_2021])),
            enrich: record("enrich", enrich || (row => ({ from: "enrich", row }))),
            manual: record("manual", manual || (() => ({ from: "manual" }))),
        },
    };
}

// --- module shape and HTTP ---

test("catalogueLookup: every export is a function, or Templater refuses to load it", () => {
    assert.deepEqual(Object.keys(catalogueLookup).sort(), ["getJson", "lookup", "tryGetJson", "userAgent"]);
    for (const [name, value] of Object.entries(catalogueLookup)) {
        assert.equal(typeof value, "function", name);
    }
});

test("userAgent: identifies the project, without a version or the blocked word", () => {
    assert.equal(userAgent(), "ShadowVault (+https://github.com/tenebrishv/shadowvault-setup)");
    assert.doesNotMatch(userAgent(), /obsidian/i);
});

test("getJson: goes through the shared httpGetJson with the identifying User-Agent", async () => {
    const { tp, requests } = setup({ httpGetJson: async () => ({ ok: 1 }) });
    assert.deepEqual(await getJson(tp, "https://example.org/a"), { ok: 1 });
    assert.deepEqual(requests, [
        { url: "https://example.org/a", options: { headers: { "User-Agent": userAgent() } } },
    ]);
});

test("getJson: lets a failure through, so a search can fall back to manual", async () => {
    const { tp } = setup({ httpGetJson: async () => { throw new Error("HTTP 429"); } });
    await assert.rejects(getJson(tp, "https://example.org/a"), /HTTP 429/);
});

test("tryGetJson: same request, but a failure is null and silent", async () => {
    const good = setup({ httpGetJson: async () => ({ ok: 1 }) });
    assert.deepEqual(await tryGetJson(good.tp, "https://example.org/a"), { ok: 1 });
    assert.equal(good.requests[0].options.headers["User-Agent"], userAgent());

    const bad = setup({ httpGetJson: async () => { throw new Error("HTTP 404"); } });
    assert.equal(await tryGetJson(bad.tp, "https://example.org/a"), null);
    assert.deepEqual(bad.notices, []);
});

// --- choosing a row ---

test("lookup: several rows raise the picker, and the chosen one is enriched", async () => {
    const { tp, notices } = setup({ suggestions: [DUNE_2021] });
    const { options, ran } = spec();
    let args;
    const suggester = tp.system.suggester;
    tp.system.suggester = async (...a) => { args = a; return suggester(...a); };

    assert.deepEqual(await lookup(tp, options), { from: "enrich", row: DUNE_2021 });
    // `false` keeps a dismissed picker a null answer; `true` would throw.
    assert.deepEqual(args, [["Dune (1984)", "Dune (2021)"], [DUNE_1984, DUNE_2021], false, "Which film?"]);
    assert.deepEqual(ran, ["search", "enrich"]);
    assert.deepEqual(notices, [FETCHED]);
});

test("lookup: one row is chosen without asking, and never described", async () => {
    const { tp, notices } = setup();
    const { options } = spec({
        search: () => [DUNE_2021],
        describe: () => { throw new Error("nothing to describe"); },
    });
    assert.deepEqual(await lookup(tp, options), { from: "enrich", row: DUNE_2021 });
    assert.deepEqual(tp._calls.suggestions, []);
    assert.deepEqual(notices, [FETCHED]);
});

test("lookup: a single row made up from known data needs no HTTP and no picker", async () => {
    // Podcast's repeat capture: the show note already holds the Apple id.
    const { tp, requests } = setup();
    const row = { collectionId: "1050462261", collectionName: "Acquired" };
    const { options } = spec({ search: () => [row] });
    assert.deepEqual(await lookup(tp, options), { from: "enrich", row });
    assert.deepEqual(requests, []);
    assert.deepEqual(tp._calls.suggestions, []);
});

test("lookup: dismissing the picker cancels, and never re-asks the manual questions", async () => {
    const { tp, notices } = setup({ suggestions: [null] });
    const { options, ran } = spec();
    assert.equal(await lookup(tp, options), null);
    assert.deepEqual(ran, ["search"]);
    assert.deepEqual(notices, [FETCHED, "Cancelled."]);
});

// --- narrowing ---

test("lookup: narrowing to one row skips the picker", async () => {
    const { tp } = setup();
    const { options } = spec({ narrow: rows => rows.filter(r => r.year === "2021") });
    assert.equal((await lookup(tp, options)).row, DUNE_2021);
    assert.deepEqual(tp._calls.suggestions, []);
});

test("lookup: narrowing to several rows offers only those", async () => {
    const { tp } = setup({ suggestions: [DUNE_1989] });
    const { options } = spec({
        search: () => [DUNE_1984, DUNE_1989, DUNE_2021],
        narrow: rows => rows.filter(r => r.year < "2000"),
    });
    await lookup(tp, options);
    assert.deepEqual(tp._calls.suggesterChoices, [["Dune (1984)", "Dune (1989)"]]);
});

test("lookup: narrowing that leaves nothing falls back to every row", async () => {
    const { tp } = setup({ suggestions: [DUNE_1984] });
    const { options, ran } = spec({ narrow: () => [] });
    await lookup(tp, options);
    assert.deepEqual(tp._calls.suggesterChoices, [["Dune (1984)", "Dune (2021)"]]);
    assert.deepEqual(ran, ["search", "enrich"]);
});

// --- misses ---

for (const [what, answer] of [
    ["an empty list", []],
    ["null", null],
    ["undefined", undefined],
    ["an object that is not a list", { results: [] }],
]) {
    test(`lookup: a search answering ${what} is a miss, though the HTTP succeeded`, async () => {
        const { tp, notices } = setup();
        const { options, ran } = spec({ search: () => answer });
        assert.deepEqual(await lookup(tp, options), { from: "manual" });
        assert.deepEqual(ran, ["search", "manual"]);
        assert.deepEqual(notices, [FAILED]);
    });
}

test("lookup: a failed request goes to manual with the same Notice as a miss", async () => {
    const { tp, notices } = setup({ httpGetJson: async () => { throw new Error("HTTP 500"); } });
    const { options, ran } = spec({ search: () => getJson(tp, "https://example.org/search") });
    assert.deepEqual(await lookup(tp, options), { from: "manual" });
    assert.deepEqual(ran, ["search", "manual"]);
    assert.deepEqual(notices, [FAILED]);
});

// --- what the fetch guard must not cover ---

for (const step of ["narrow", "describe", "enrich"]) {
    test(`lookup: a throw inside ${step} surfaces, and is not reported as a failed fetch`, async () => {
        const { tp, notices } = setup({ suggestions: [DUNE_2021] });
        const { options, ran } = spec({ [step]: () => { throw new Error(`${step} broke`); } });
        await assert.rejects(lookup(tp, options), new RegExp(`${step} broke`));
        assert.ok(!ran.includes("manual"));
        assert.deepEqual(notices, [FETCHED]);
    });
}

test("lookup: a throwing picker or prompt is not reported as a failed fetch either", async () => {
    // Nothing scripted, so the mock's suggester and prompt both throw.
    const picker = setup();
    const first = spec();
    await assert.rejects(lookup(picker.tp, first.options), /no scripted answer left/);
    assert.deepEqual(first.ran, ["search"]);
    assert.deepEqual(picker.notices, [FETCHED]);

    const prompt = setup();
    const second = spec({
        search: () => [DUNE_2021],
        enrich: () => prompt.tp.system.prompt("Genre"),
    });
    await assert.rejects(lookup(prompt.tp, second.options), /no scripted answer left/);
    assert.deepEqual(second.ran, ["search", "enrich"]);
    assert.deepEqual(prompt.notices, [FETCHED]);
});

test("lookup: null from enrich or manual aborts, adding no Notice of its own", async () => {
    const enriched = setup();
    const first = spec({ search: () => [DUNE_2021], enrich: () => null });
    assert.equal(await lookup(enriched.tp, first.options), null);
    assert.deepEqual(first.ran, ["search", "enrich"]);
    assert.deepEqual(enriched.notices, [FETCHED]);

    const byHand = setup();
    const second = spec({ search: () => [], manual: () => null });
    assert.equal(await lookup(byHand.tp, second.options), null);
    assert.deepEqual(byHand.notices, [FAILED]);
});
