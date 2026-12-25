// SPDX-License-Identifier: AGPL-3.0-only
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const helpers = require("../02 - Scripts/periodicNoteHelpers.js");
const { createMockTp, installMockMoment } = require("./_testUtils.js");

test("weekly: blank prompt defaults to now, computes ISO-week labels, renames to the label", async () => {
    installMockMoment();
    const tp = createMockTp({ prompts: [""] });

    const result = await helpers.resolvePeriod(tp, "weekly");

    assert.match(tp._calls.prompts[0], /current week/);
    assert.equal(result.label, "now|startOf:isoWeek::GGGG-[W]WW");
    assert.equal(result.previous, "now|startOf:isoWeek|subtract:7,days::GGGG-[W]WW");
    assert.equal(result.next, "now|startOf:isoWeek|add:7,days::GGGG-[W]WW");
    assert.equal(result.start.format("X"), "now|startOf:isoWeek::X");
    assert.equal(result.end.format("X"), "now|startOf:isoWeek|add:7,days::X");
    assert.deepEqual(tp._calls.renames, [result.label]);
});

test("weekly: the parent is the month holding the week's first day", async () => {
    installMockMoment();
    const tp = createMockTp({ prompts: ["2025-07-02"] });

    const result = await helpers.resolvePeriod(tp, "weekly");

    assert.equal(result.parent, "parsed(2025-07-02,YYYY-MM-DD)|startOf:isoWeek::YYYY-MMM");
});

test("monthly: explicit input is parsed with the monthly format, stepped by 1 month, parented to the year", async () => {
    const constructed = installMockMoment();
    const tp = createMockTp({ prompts: ["2025-06"] });

    const result = await helpers.resolvePeriod(tp, "monthly");

    assert.deepEqual(constructed[0], { input: "2025-06", format: "YYYY-MM", strict: undefined });
    assert.equal(result.label, "parsed(2025-06,YYYY-MM)|startOf:month::YYYY-MMM");
    assert.equal(result.previous, "parsed(2025-06,YYYY-MM)|startOf:month|subtract:1,month::YYYY-MMM");
    assert.equal(result.next, "parsed(2025-06,YYYY-MM)|startOf:month|add:1,month::YYYY-MMM");
    assert.equal(result.parent, "parsed(2025-06,YYYY-MM)|startOf:month::YYYY-[Y]");
    assert.deepEqual(tp._calls.renames, [result.label]);
});

test("yearly: explicit input is parsed with the yearly format, stepped by 1 year, and has no parent", async () => {
    installMockMoment();
    const tp = createMockTp({ prompts: ["2025"] });

    const result = await helpers.resolvePeriod(tp, "yearly");

    assert.equal(result.label, "parsed(2025,YYYY)|startOf:year::YYYY-[Y]");
    assert.equal(result.previous, "parsed(2025,YYYY)|startOf:year|subtract:1,year::YYYY-[Y]");
    assert.equal(result.next, "parsed(2025,YYYY)|startOf:year|add:1,year::YYYY-[Y]");
    assert.equal(result.parent, null);
    assert.deepEqual(tp._calls.renames, [result.label]);
});

test("daily: a filename that parses as YYYYMMDD sets the date, with no prompt and no rename", async () => {
    const constructed = installMockMoment();
    const tp = createMockTp({ fileTitle: "20250214" });

    const result = await helpers.resolvePeriod(tp, "daily");

    const day = "parsed(20250214,YYYYMMDD)|startOf:day";
    // Strict parsing is what makes "Untitled 3" invalid instead of year 3.
    assert.deepEqual(constructed[0], { input: "20250214", format: "YYYYMMDD", strict: true });
    assert.equal(result.label, `${day}::YYYYMMDD`);
    assert.equal(result.previous, `${day}|subtract:1,day::YYYYMMDD`);
    assert.equal(result.next, `${day}|add:1,day::YYYYMMDD`);
    assert.equal(result.parent, `${day}::GGGG-[W]WW`);
    assert.equal(result.start.format("X"), `${day}::X`);
    assert.equal(result.end.format("X"), `${day}|add:1,day::X`);
    assert.deepEqual(tp._calls.prompts, []);
    assert.deepEqual(tp._calls.renames, []);
});

test("daily: an unparseable filename (e.g. \"Untitled\") falls back to now and renames to the label", async () => {
    installMockMoment({ invalid: ["Untitled"] });
    const tp = createMockTp({ fileTitle: "Untitled" });

    const result = await helpers.resolvePeriod(tp, "daily");

    assert.equal(result.label, "now|startOf:day::YYYYMMDD");
    assert.deepEqual(tp._calls.renames, [result.label]);
});

test("every export is a function, as Templater's user-script loader requires", () => {
    for (const [name, value] of Object.entries(helpers)) {
        assert.equal(typeof value, "function", name);
    }
});

// A filename format repeated in a template breaks links silently when the
// module's copy changes, so templates may only print the labels they are given.
test("the periodic templates spell out no filename format of their own", () => {
    const dir = path.join(__dirname, "..", "00 - Templates");
    for (const name of ["Daily Enhanced", "Weekly", "Monthly", "Yearly"]) {
        const text = fs.readFileSync(path.join(dir, `(TEMPLATE) ${name}.md`), "utf8");
        for (const format of ["YYYYMMDD", "GGGG-[W]WW", "YYYY-MMM", "YYYY-[Y]"]) {
            assert.ok(!text.includes(format), `${name} contains ${format}`);
        }
    }
});
