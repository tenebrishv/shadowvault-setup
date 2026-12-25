// SPDX-License-Identifier: AGPL-3.0-only
const test = require("node:test");
const assert = require("node:assert/strict");
const sourceCaptureArticle = require("../02 - Scripts/sourceCaptureArticle.js");
const helpers = require("../02 - Scripts/sourceCaptureHelpers.js");
const { createMockTp, installMockNotice, installMockFetch, jsonResponse } = require("./_testUtils.js");

test("Article: Microlink metadata fetch succeeds", async () => {
    installMockNotice();
    installMockFetch(async () => jsonResponse({
        status: "success",
        data: { title: "How To Take Smart Notes", author: "Sönke Ahrens", publisher: "CreateSpace" },
    }));
    const tp = createMockTp({ prompts: ["https://example.com/smart-notes", "2017-01-01"] });

    const result = await sourceCaptureArticle(tp, helpers);

    assert.equal(result.noteTitle, "How To Take Smart Notes");
    assert.equal(result.fields.authors, "Sönke Ahrens");
    assert.equal(result.fields.url, "https://example.com/smart-notes");
    assert.equal(result.fields.publication, "CreateSpace");
    assert.equal(result.fields.publish_date, "2017-01-01");
    assert.match(result.body, /\*\*Source:\*\* \[How To Take Smart Notes\]\(https:\/\/example\.com\/smart-notes\)/);
});

test("Article: fetch fails -> manual fallback", async () => {
    installMockNotice();
    installMockFetch(async () => { throw new Error("network error (mocked)"); });
    const tp = createMockTp({
        prompts: ["https://example.com/broken", "Fallback Title", "Some Author", "Some Site", "2020"],
    });

    const result = await sourceCaptureArticle(tp, helpers);

    assert.equal(result.noteTitle, "Fallback Title");
    assert.equal(result.fields.authors, "Some Author");
    assert.equal(result.fields.publication, "Some Site");
    assert.equal(result.fields.publish_date, "2020");
});

test("Article: cancelling the URL prompt aborts capture", async () => {
    installMockNotice();
    const tp = createMockTp({ prompts: [null] });
    const result = await sourceCaptureArticle(tp, helpers);
    assert.equal(result, null);
});
