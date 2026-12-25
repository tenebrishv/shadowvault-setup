// SPDX-License-Identifier: AGPL-3.0-only
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const sourceCapturePodcast = require("../02 - Scripts/sourceCapturePodcast.js");
const helpers = require("../02 - Scripts/sourceCaptureHelpers.js");
const {
    createMockTp, installMockNotice, installMockFetch, jsonResponse, failingFetch, installMockApp,
} = require("./_testUtils.js");
const { link, emit } = require("../02 - Scripts/captureFrontmatter.js");

const SHOW_TEMPLATE = "(TEMPLATE) Podcast Show MOC";
const SHOW_FOLDER = "04 - MOCS/Podcasts";
const CREATE_NEW = "➕ Create New";
const SEARCH_BY_TITLE = "🔍 Search by episode title…";
const ENTER_BY_HAND = "✏️ Enter episode details by hand";

// Trimmed to the fields the module reads, but shaped exactly as iTunes returns
// them — including the two asymmetries that motivated the code: the show is
// echoed back as results[0] of the episode lookup with wrapperType "track",
// and show genres are strings while episode genres are objects.
const SHOW = {
    collectionId: 1050462261,
    collectionName: "Acquired",
    artistName: "Ben Gilbert and David Rosenthal",
    genres: ["Technology", "Podcasts", "Business"],
    trackCount: 216,
    collectionViewUrl: "https://podcasts.apple.com/us/podcast/acquired/id1050462261?uo=4",
    artworkUrl600: "https://is1-ssl.mzstatic.com/image/thumb/600x600bb.jpg",
};

const SHOW_ECHO = {
    wrapperType: "track",
    kind: "podcast",
    collectionId: 1050462261,
    collectionName: "Acquired",
    trackName: "Acquired",
    trackViewUrl: "https://podcasts.apple.com/us/podcast/acquired/id1050462261",
    releaseDate: "2026-08-10T04:41:00Z",
};

const EPISODE = {
    wrapperType: "podcastEpisode",
    kind: "podcast-episode",
    collectionId: 1050462261,
    collectionName: "Acquired",
    artistName: null,
    trackName: "Disney: The Renaissance and the Empire",
    trackViewUrl: "https://podcasts.apple.com/us/podcast/disney/id1050462261?i=1000781367915",
    releaseDate: "2026-08-10T04:41:43Z",
    genres: [{ name: "Technology", id: "1318" }],
    artworkUrl600: "https://is1-ssl.mzstatic.com/image/thumb/ep600x600bb.jpg",
    episodeUrl: "https://pscrb.fm/rss/p/media.transistor.fm/4bcdc326/22e5d62f.mp3",
    previewUrl: "https://pscrb.fm/rss/p/media.transistor.fm/4bcdc326/22e5d62f.mp3",
};

const OLD_EPISODE = {
    wrapperType: "podcastEpisode",
    collectionId: 1050462261,
    collectionName: "Acquired",
    trackName: "The Sony Story",
    trackViewUrl: "https://podcasts.apple.com/us/podcast/sony/id1050462261?i=100055",
    releaseDate: "2019-03-04T09:00:00Z",
    genres: [{ name: "Technology", id: "1318" }],
};

// Routes by the query iTunes was asked, the way the real API distinguishes the
// three calls this module can make. `entity=podcastEpisode` is checked before
// the bare podcast search because it is a superstring of it.
function installItunes({ shows = [SHOW], episodes = [SHOW_ECHO, EPISODE], titleHits = [] } = {}) {
    const urls = [];
    installMockFetch(async (url) => {
        urls.push(url);
        if (url.includes("/lookup?")) return jsonResponse({ resultCount: episodes.length, results: episodes });
        if (url.includes("entity=podcastEpisode")) return jsonResponse({ resultCount: titleHits.length, results: titleHits });
        return jsonResponse({ resultCount: shows.length, results: shows });
    });
    return urls;
}

// The vault side: an empty Podcasts folder unless `existing` names Show MOCs.
function installVault({ folders = { [SHOW_FOLDER]: [] }, files = {} } = {}) {
    return installMockApp({ folders, files });
}

function tpFor(app, { prompts = [], suggestions = [] } = {}) {
    return createMockTp({
        prompts, suggestions,
        templates: [SHOW_TEMPLATE],
        vaultState: app.state,
    });
}

test("Podcast: a new show births its MOC and fills the episode from iTunes", async () => {
    installMockNotice();
    installItunes();
    const app = installVault();
    const tp = tpFor(app, {
        // new show name, host (prefill accepted), guest
        prompts: ["Acquired", "Ben Gilbert and David Rosenthal", "Bob Iger"],
        suggestions: [CREATE_NEW, EPISODE],
    });

    const result = await sourceCapturePodcast(tp, helpers);

    assert.equal(result.noteTitle, "Disney: The Renaissance and the Empire");
    assert.deepEqual(result.fields.show, link("Acquired"));
    assert.equal(result.fields.url, "https://podcasts.apple.com/us/podcast/disney/id1050462261?i=1000781367915");
    // Truncated from the full ISO 8601 timestamp iTunes actually returns.
    assert.equal(result.fields.publish_date, "2026-08-10");
    // Episode genres are objects, and the store-wide "Podcasts" genre is noise.
    assert.equal(result.fields.general_subject, "Technology");
    assert.equal(result.fields.guest, "Bob Iger");
    assert.match(result.body, /\*\*Show:\*\* \[\[Acquired\]\]/);

    // The Show MOC was born from the template file, not hand-written.
    assert.deepEqual(tp._calls.createNew, [
        { template: SHOW_TEMPLATE, filename: "Acquired", folder: SHOW_FOLDER },
    ]);
    assert.equal(app.created.length, 0, "stubs must come from the template, never vault.create");
});

test("Podcast: the fields reach the note as valid YAML, in order", async () => {
    installMockNotice();
    installItunes({ episodes: [SHOW_ECHO, { ...EPISODE, genres: [{ name: 'The "Arts"' }] }] });
    const app = installVault();
    const tp = tpFor(app, {
        prompts: ["Acquired", "Ben Gilbert and David Rosenthal", ""],
        suggestions: [CREATE_NEW, { ...EPISODE, genres: [{ name: 'The "Arts"' }] }],
    });

    const result = await sourceCapturePodcast(tp, helpers);

    assert.equal(emit(result.fields), [
        'show: "[[Acquired]]"',
        'host: "Ben Gilbert and David Rosenthal"',
        "guest:",
        'url: "https://podcasts.apple.com/us/podcast/disney/id1050462261?i=1000781367915"',
        'publish_date: "2026-08-10"',
        'general_subject: "The \\"Arts\\""',
        "",
    ].join("\n"));
});

test("Podcast: the show cascade fills the MOC with host, genres, count and url", async () => {
    installMockNotice();
    installItunes();
    const app = installVault();
    const tp = tpFor(app, {
        prompts: ["Acquired", "Ben Gilbert and David Rosenthal", ""],
        suggestions: [CREATE_NEW, EPISODE],
    });

    await sourceCapturePodcast(tp, helpers);

    const moc = app.state.files[`${SHOW_FOLDER}/Acquired.md`].frontmatter;
    assert.equal(moc.host, "Ben Gilbert and David Rosenthal");
    assert.equal(moc.general_subject, "Technology, Business");
    assert.equal(moc.url, SHOW.collectionViewUrl);
    // A NUMBER, not a string: "how many are left" is arithmetic, and a quoted
    // number makes Dataview compare lexically.
    assert.equal(moc.episode_count, 216);
    assert.equal(typeof moc.episode_count, "number");
    // Apple artwork is Promo Content — it must not reach the MOC either.
    assert.ok(!("thumbnail" in moc), "the Show MOC must not carry iTunes artwork");
});

test("Podcast: an existing Show MOC is reused, not duplicated under iTunes' name", async () => {
    installMockNotice();
    // iTunes calls it "Dan Carlin's Hardcore History"; the vault calls it
    // "Hardcore History". The vault's name has to win, or the episode's
    // wikilink points at a note that does not exist.
    const urls = installItunes({
        shows: [{ ...SHOW, collectionName: "Dan Carlin's Hardcore History" }],
    });
    const app = installVault({
        folders: { [SHOW_FOLDER]: ["Hardcore History"] },
        files: { [`${SHOW_FOLDER}/Hardcore History.md`]: { frontmatter: {} } },
    });
    const tp = tpFor(app, {
        prompts: ["", ""],
        suggestions: ["Hardcore History", EPISODE],
    });

    const result = await sourceCapturePodcast(tp, helpers);

    assert.deepEqual(result.fields.show, link("Hardcore History"));
    assert.equal(tp._calls.createNew.length, 0, "an existing Show MOC must not be recreated");
    assert.ok(urls.some(u => u.includes("/search?")), "with no stored id it should still search");
});

test("Podcast: a Show MOC carrying an Apple url skips the show search entirely", async () => {
    installMockNotice();
    const urls = installItunes();
    const app = installVault({
        folders: { [SHOW_FOLDER]: ["Acquired"] },
        files: {
            [`${SHOW_FOLDER}/Acquired.md`]: {
                frontmatter: {
                    url: "https://podcasts.apple.com/us/podcast/acquired/id1050462261?uo=4",
                    host: "Ben Gilbert and David Rosenthal",
                },
            },
        },
    });
    const tp = tpFor(app, {
        prompts: ["", ""],
        suggestions: ["Acquired", EPISODE],
    });

    const result = await sourceCapturePodcast(tp, helpers);

    assert.deepEqual(result.fields.show, link("Acquired"));
    // The id came off the MOC, so only the episode lookup went out — one call
    // instead of two, and no chance of a same-named show winning the search.
    assert.ok(!urls.some(u => u.includes("/search?")), `expected no show search, got ${urls}`);
    assert.ok(urls.some(u => u.includes("/lookup?id=1050462261")));
    // The host recorded on the MOC is the prefill, so a correction made on a
    // previous capture is not silently undone by iTunes' guess.
    assert.ok(tp._calls.promptDefaults.includes("Ben Gilbert and David Rosenthal"));
});

test("Podcast: host is offered as a prefill, never written silently", async () => {
    installMockNotice();
    installItunes();
    const app = installVault();
    const tp = tpFor(app, {
        prompts: ["Acquired", "Ben Gilbert and David Rosenthal", ""],
        suggestions: [CREATE_NEW, EPISODE],
    });

    const result = await sourceCapturePodcast(tp, helpers);

    // The show-level artistName reached the prompt as a default...
    assert.ok(tp._calls.promptDefaults.includes("Ben Gilbert and David Rosenthal"),
        "expected show artistName to be offered as a prompt default");
    // ...and the prompt that carried it said so, rather than "Enter to skip".
    const hostPrompt = tp._calls.prompts.find(p => p.startsWith("Host"));
    assert.match(hostPrompt, /iTunes' guess/);
    assert.match(hostPrompt, /Enter to accept/);
    assert.equal(result.fields.host, "Ben Gilbert and David Rosenthal");
});

test("Podcast: an overwritten host prefill wins over the iTunes guess", async () => {
    installMockNotice();
    installItunes({ shows: [{ ...SHOW, collectionName: "The Daily", artistName: "The New York Times" }] });
    const app = installVault();
    const tp = tpFor(app, {
        // The Daily case: artistName is the publisher, so the reader corrects it.
        prompts: ["The Daily", "Michael Barbaro", ""],
        suggestions: [CREATE_NEW, EPISODE],
    });

    const result = await sourceCapturePodcast(tp, helpers);

    assert.equal(result.fields.host, "Michael Barbaro");
    assert.doesNotMatch(JSON.stringify(result.fields) + result.body, /New York Times/);
    // The correction, not the guess, is what lands on the MOC.
    assert.equal(app.state.files[`${SHOW_FOLDER}/The Daily.md`].frontmatter.host, "Michael Barbaro");
});

test("Podcast: the show echoed back as results[0] is not offered as an episode", async () => {
    installMockNotice();
    installItunes();
    const app = installVault();
    let offered = null;
    const tp = tpFor(app, {
        prompts: ["Acquired", "", ""],
        suggestions: [CREATE_NEW, EPISODE],
    });
    const realSuggester = tp.system.suggester;
    tp.system.suggester = async (display, values, throwOnCancel, placeholder) => {
        if (placeholder.startsWith("Which episode")) offered = values;
        return realSuggester.call(tp.system, display, values, throwOnCancel, placeholder);
    };

    await sourceCapturePodcast(tp, helpers);

    // SHOW_ECHO carries wrapperType "track" and the show's own name/URL; if it
    // survived the filter it would sit at the top of the picker looking like
    // episode one.
    assert.ok(!offered.includes(SHOW_ECHO), "the show echo leaked into the episode picker");
    assert.ok(offered.includes(EPISODE));
});

test("Podcast: no artwork or audio-preview field is ever emitted (Apple Promo Content terms)", async () => {
    installMockNotice();
    installItunes();
    const app = installVault();
    const tp = tpFor(app, {
        prompts: ["Acquired", "", ""],
        suggestions: [CREATE_NEW, EPISODE],
    });

    const result = await sourceCapturePodcast(tp, helpers);

    // Album art and song/video previews are "Promo Content" under Apple's
    // legal notice, which attaches a mandatory "Download on iTunes" badge and
    // an attribution line. Reading them would push that obligation onto every
    // adopter of this framework — the same shape ADR 0014 vetoed TMDb over.
    const note = emit(result.fields) + result.body
        + JSON.stringify(app.state.files[`${SHOW_FOLDER}/Acquired.md`].frontmatter);
    assert.doesNotMatch(note, /mzstatic|artwork/i);
    assert.doesNotMatch(note, /pscrb\.fm|\.mp3/i);
});

test("Podcast: a network failure falls back to the manual prompts and a bare MOC", async () => {
    const notices = installMockNotice();
    failingFetch();
    const app = installVault();
    const tp = tpFor(app, {
        prompts: ["Acquired", "Episode 42", "Host Name", "Guest Name", "https://podcast.example/42", "2022-11-11", "Philosophy"],
        suggestions: [CREATE_NEW],
    });

    const result = await sourceCapturePodcast(tp, helpers);

    assert.equal(result.noteTitle, "Episode 42");
    assert.deepEqual(result.fields.show, link("Acquired"));
    assert.equal(result.fields.host, "Host Name");
    assert.equal(result.fields.guest, "Guest Name");
    assert.equal(result.fields.publish_date, "2022-11-11");
    assert.equal(result.fields.general_subject, "Philosophy");
    assert.ok(notices.some(m => /Could not fetch podcast data from iTunes/.test(m)));
    // The MOC is still born, so the episode's wikilink resolves — it is just thin.
    assert.equal(tp._calls.createNew.length, 1);
});

test("Podcast: a search matching no show falls back to the manual prompts", async () => {
    const notices = installMockNotice();
    installItunes({ shows: [] });
    const app = installVault();
    const tp = tpFor(app, {
        prompts: ["Nonexistent Show", "Episode 42", "", "", "", "", ""],
        suggestions: [CREATE_NEW],
    });

    const result = await sourceCapturePodcast(tp, helpers);

    // resultCount 0 arrives as HTTP 200, so an empty list has to count as a miss.
    assert.equal(result.noteTitle, "Episode 42");
    assert.ok(notices.some(m => /Could not fetch podcast data from iTunes/.test(m)));
});

test("Podcast: cancelling the show picker aborts before any fetch", async () => {
    installMockNotice();
    const urls = installItunes();
    const app = installVault();
    const tp = tpFor(app, { suggestions: [null] });

    assert.equal(await sourceCapturePodcast(tp, helpers), null);
    assert.equal(urls.length, 0, "nothing should be fetched before a show is chosen");
});

test("Podcast: cancelling the disambiguation picker aborts the capture", async () => {
    installMockNotice();
    installItunes({ shows: [SHOW, { ...SHOW, collectionId: 2, collectionName: "Acquired FM", artistName: "" }] });
    const app = installVault();
    const tp = tpFor(app, { prompts: ["Acquired"], suggestions: [CREATE_NEW, null] });

    assert.equal(await sourceCapturePodcast(tp, helpers), null);
    assert.deepEqual(tp._calls.suggesterChoices.at(-1),
        ["Acquired  —  Ben Gilbert and David Rosenthal", "Acquired FM"]);
    assert.equal(tp._calls.createNew.length, 0, "a cancelled capture must not leave a stub behind");
});

test("Podcast: cancelling the episode picker aborts the capture, and says so", async () => {
    const notices = installMockNotice();
    installItunes();
    const app = installVault();
    const tp = tpFor(app, { prompts: ["Acquired"], suggestions: [CREATE_NEW, null] });

    assert.equal(await sourceCapturePodcast(tp, helpers), null);
    assert.equal(notices.filter(m => m === "Cancelled.").length, 1);
});

test("Podcast: choosing hand entry keeps the show's host prefill and genres", async () => {
    installMockNotice();
    installItunes();
    const app = installVault();
    const tp = tpFor(app, {
        prompts: ["Acquired", "Episode 42", "Ben Gilbert and David Rosenthal", "A Guest", "https://x.example", "2024-01-02", "Technology, Business"],
        suggestions: [CREATE_NEW, ENTER_BY_HAND],
    });

    const result = await sourceCapturePodcast(tp, helpers);

    assert.equal(result.noteTitle, "Episode 42");
    assert.equal(result.fields.host, "Ben Gilbert and David Rosenthal");
    assert.ok(tp._calls.promptDefaults.includes("Ben Gilbert and David Rosenthal"));
    // Show genres are plain strings, and "Podcasts" is still stripped.
    assert.ok(tp._calls.promptDefaults.includes("Technology, Business"));
    // Show-level data survives even though no episode matched.
    assert.equal(app.state.files[`${SHOW_FOLDER}/Acquired.md`].frontmatter.episode_count, 216);
});

test("Podcast: the title search reaches a back-catalogue episode the lookup omits", async () => {
    installMockNotice();
    // The lookup returns only recent episodes — OLD_EPISODE is not among them.
    installItunes({ episodes: [SHOW_ECHO, EPISODE], titleHits: [OLD_EPISODE] });
    const app = installVault();
    const tp = tpFor(app, {
        prompts: ["Acquired", "The Sony Story", "", ""],
        suggestions: [CREATE_NEW, SEARCH_BY_TITLE],
    });

    const result = await sourceCapturePodcast(tp, helpers);

    // A single hit skips the second picker entirely.
    assert.equal(result.noteTitle, "The Sony Story");
    assert.equal(result.fields.publish_date, "2019-03-04");
});

test("Podcast: the title search also works for a show recognised by its stored Apple id", async () => {
    installMockNotice();
    installItunes({ titleHits: [OLD_EPISODE] });
    // The id read out of the MOC's url is text, while iTunes answers with a
    // number, so an unconverted comparison rejects every hit.
    const app = installVault({
        folders: { [SHOW_FOLDER]: ["Acquired"] },
        files: { [`${SHOW_FOLDER}/Acquired.md`]: { frontmatter: { url: SHOW.collectionViewUrl } } },
    });
    const tp = tpFor(app, {
        // title search, host, guest
        prompts: ["The Sony Story", "", ""],
        suggestions: ["Acquired", SEARCH_BY_TITLE],
    });

    const result = await sourceCapturePodcast(tp, helpers);

    assert.equal(result.noteTitle, "The Sony Story");
});

test("Podcast: the title search ignores same-titled episodes of other shows", async () => {
    const notices = installMockNotice();
    installItunes({
        titleHits: [{ ...OLD_EPISODE, collectionId: 999, collectionName: "Some Other Podcast" }],
    });
    const app = installVault();
    const tp = tpFor(app, {
        // show, title search, then the six hand-entry prompts
        prompts: ["Acquired", "The Sony Story", "Episode 42", "", "", "", "", ""],
        suggestions: [CREATE_NEW, SEARCH_BY_TITLE],
    });

    const result = await sourceCapturePodcast(tp, helpers);

    // Episode search is store-wide; an unpinned result would have been accepted
    // here and written another podcast's URL into this note.
    assert.equal(result.noteTitle, "Episode 42");
    assert.ok(notices.some(m => /No episode matched that title/.test(m)));
});

test("Podcast: cancelling the new-show name prompt aborts capture", async () => {
    installMockNotice();
    installItunes();
    const app = installVault();
    const tp = tpFor(app, { prompts: [null], suggestions: [CREATE_NEW] });

    assert.equal(await sourceCapturePodcast(tp, helpers), null);
});

test("Podcast: cancelling the required title prompt aborts capture", async () => {
    installMockNotice();
    failingFetch();
    const app = installVault();
    const tp = tpFor(app, { prompts: ["Acquired", null], suggestions: [CREATE_NEW] });

    assert.equal(await sourceCapturePodcast(tp, helpers), null);
});

test("Podcast: the template file stubs are born from exists in the vault", () => {
    const templatesDir = path.join(__dirname, "..", "00 - Templates");
    for (const name of Object.values(sourceCapturePodcast.stubTemplates())) {
        assert.ok(
            fs.existsSync(path.join(templatesDir, `${name}.md`)),
            `${name}.md not found in 00 - Templates — renaming it breaks podcast stub creation`,
        );
    }
});
