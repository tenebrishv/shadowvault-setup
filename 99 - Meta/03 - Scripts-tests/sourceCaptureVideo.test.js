// SPDX-License-Identifier: AGPL-3.0-only
const test = require("node:test");
const assert = require("node:assert/strict");
const sourceCaptureVideo = require("../02 - Scripts/sourceCaptureVideo.js");
const helpers = require("../02 - Scripts/sourceCaptureHelpers.js");
const { createMockTp, installMockNotice } = require("./_testUtils.js");

test("Video: fully manual capture", async () => {
    installMockNotice();
    const tp = createMockTp({
        prompts: ["A Great Talk", "Vimeo", "Some Creator", "https://vimeo.com/123", "2023-05-01"],
    });

    const result = await sourceCaptureVideo(tp, helpers);

    assert.equal(result.noteTitle, "A Great Talk");
    assert.equal(result.fields.platform, "Vimeo");
    assert.equal(result.fields.channel, "Some Creator");
    assert.equal(result.fields.url, "https://vimeo.com/123");
    assert.equal(result.fields.released, "2023-05-01");
    assert.equal(result.fields.watched, "YYYY-MM-DD");
    assert.match(result.body, /\*\*Platform:\*\* Vimeo/);
});

test("Video: cancelling the required title prompt aborts capture", async () => {
    installMockNotice();
    const tp = createMockTp({ prompts: [null] });
    const result = await sourceCaptureVideo(tp, helpers);
    assert.equal(result, null);
});
