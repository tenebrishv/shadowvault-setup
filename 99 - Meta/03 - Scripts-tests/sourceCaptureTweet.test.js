// SPDX-License-Identifier: AGPL-3.0-only
const test = require("node:test");
const assert = require("node:assert/strict");
const sourceCaptureTweet = require("../02 - Scripts/sourceCaptureTweet.js");
const helpers = require("../02 - Scripts/sourceCaptureHelpers.js");
const { emit } = require("../02 - Scripts/captureFrontmatter.js");
const { createMockTp, installMockNotice, installMockFetch, jsonResponse } = require("./_testUtils.js");

test("Tweet: oEmbed fetch succeeds -> only asks keywords + date afterward", async () => {
    installMockNotice();
    installMockFetch(async () => jsonResponse({ author_name: "@someuser", title: 'A tweet with "quotes" in it.' }));
    const tp = createMockTp({ prompts: ["https://twitter.com/someuser/status/1", "obsidian, pkm", "2023-01-01"] });

    const result = await sourceCaptureTweet(tp, helpers);

    assert.equal(result.noteTitle, "someuser — YYYY-MM-DD");
    assert.equal(result.fields.account, "someuser");
    assert.equal(result.fields.tweet_text, 'A tweet with "quotes" in it.');
    assert.match(result.body, /^# someuser — YYYY-MM-DD/); // Tweet keeps the title heading (unlike most other types)
});

test("Tweet: oEmbed fetch fails -> manual account + text fallback", async () => {
    installMockNotice();
    installMockFetch(async () => { throw new Error("network error (mocked)"); });
    const tp = createMockTp({
        prompts: ["https://twitter.com/someuser/status/2", "someuser", "Manual tweet text", "", ""],
    });

    const result = await sourceCaptureTweet(tp, helpers);

    assert.equal(result.fields.account, "someuser");
    assert.match(result.body, /Manual tweet text/);
});

async function captureText(title) {
    installMockNotice();
    installMockFetch(async () => jsonResponse({ author_name: "@someuser", title }));
    const tp = createMockTp({ prompts: ["https://twitter.com/someuser/status/3", "", ""] });
    return await sourceCaptureTweet(tp, helpers);
}

test("Tweet: backslashes, quotes and line breaks in the text still give valid YAML", async () => {
    const result = await captureText('C:\\new "path"\r\n\r\nline two');

    assert.equal(emit(result.fields),
        'account: "someuser"\n'
        + 'url: "https://twitter.com/someuser/status/3"\n'
        + "keywords:\n"
        + "publish_date:\n"
        + 'tweet_text: "C:\\\\new \\"path\\" line two"\n');
});

test("Tweet: every line of the text stays inside the quote callout", async () => {
    const result = await captureText("one\r\n\r\ntwo\n\nthree\nfour");

    assert.ok(result.body.includes(
        "> [!quote] Tweet\n> one\n> \n> two\n> \n> three\n> four\n\n🔗"), result.body);
});

test("Tweet: no text -> no tweet_text field, and the body says so", async () => {
    const result = await captureText("");

    assert.ok(!("tweet_text" in result.fields));
    assert.match(result.body, /^> \*\(text not available\)\*$/m);
});

test("Tweet: cancelling the URL prompt aborts capture", async () => {
    installMockNotice();
    const tp = createMockTp({ prompts: [null] });
    const result = await sourceCaptureTweet(tp, helpers);
    assert.equal(result, null);
});
