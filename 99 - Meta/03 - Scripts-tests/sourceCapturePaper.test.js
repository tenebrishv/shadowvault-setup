// SPDX-License-Identifier: AGPL-3.0-only
const test = require("node:test");
const assert = require("node:assert/strict");
const sourceCapturePaper = require("../02 - Scripts/sourceCapturePaper.js");
const helpers = require("../02 - Scripts/sourceCaptureHelpers.js");
const { createMockTp, installMockNotice, installMockFetch, jsonResponse } = require("./_testUtils.js");

test("Paper: DOI lookup succeeds -> only asks for keywords/abstract fallback", async () => {
    installMockNotice();
    installMockFetch(async () => jsonResponse({
        message: {
            title: ["Attention Is All You Need"],
            author: [{ given: "Ashish", family: "Vaswani" }],
            created: { "date-parts": [[2017]] },
            publisher: "arXiv",
            subject: ["Machine Learning"],
            abstract: "We propose a new network architecture.",
        },
    }));
    const tp = createMockTp({ prompts: ["10.48550/arXiv.1706.03762"] });

    const result = await sourceCapturePaper(tp, helpers);

    assert.equal(result.noteTitle, "Attention Is All You Need");
    assert.equal(result.fields.authors, "Ashish Vaswani");
    assert.equal(result.fields.doi, "10.48550/arXiv.1706.03762");
    assert.equal(result.fields.publish_date, "2017");
    assert.equal(result.fields.keywords, "Machine Learning");
    // Nothing fills these three yet, but the note still carries them, blank.
    for (const key of ["citekey", "url", "general_subject"]) {
        assert.ok(key in result.fields, `${key} must be present`);
        assert.equal(result.fields[key], undefined);
    }
    assert.match(result.body, /We propose a new network architecture\./);
});

test("Paper: no DOI -> manual fallback for every field", async () => {
    installMockNotice();
    installMockFetch(async () => { throw new Error("fetch should not be called without a DOI"); });
    const tp = createMockTp({
        // DOI(skip), Title, Author(s), DOI-again(still skipped, since it's re-asked
        // when falsy), Year, Keywords, Abstract
        prompts: ["", "A Manual Paper", "A. Uthor", "", "2019", "keyword1, keyword2", "An abstract."],
    });

    const result = await sourceCapturePaper(tp, helpers);

    assert.equal(result.noteTitle, "A Manual Paper");
    assert.equal(result.fields.authors, "A. Uthor");
    assert.equal(result.fields.doi, "");
    assert.equal(result.fields.publish_date, "2019");
    assert.equal(result.fields.keywords, "keyword1, keyword2");
    assert.match(result.body, /An abstract\./);
});
