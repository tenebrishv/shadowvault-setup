// SPDX-License-Identifier: AGPL-3.0-only
/*
 * Tests for stubNotes.js — picking a container note (Course, Unit, Series,
 * Podcast Show, Person) or birthing it from its template file.
 *
 * The levels below mirror the ones the capture modules own, so each caller's
 * needs are exercised here through the interface it will use.
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const stubNotes = require("../02 - Scripts/stubNotes.js");
const helpers = require("../02 - Scripts/sourceCaptureHelpers.js");
const { createMockTp, installMockNotice, installMockApp } = require("./_testUtils.js");

const CREATE_NEW = "➕ Create New";

const COURSE = { label: "Course", folder: "04 - MOCS/Courses", template: "(TEMPLATE) Course MOC" };
const SEASON = { label: "Season", folder: "04 - MOCS/Seasons", template: "(TEMPLATE) Season MOC" };
const PERSON = {
    label: "Lecturer",
    folder: "09 - Entities/Agents",
    template: "(TEMPLATE) Person",
    accepts: (file, fm) => [fm.tags].flat().includes("agent/person"),
};
const unitsOf = (course) => ({
    label: "Unit",
    folder: "04 - MOCS/Units",
    template: "(TEMPLATE) Unit MOC",
    accepts: (file, fm) => stubNotes.linkTargetName(fm.course) === course,
    qualify: (unit) => (unit.startsWith(`${course} – `) ? unit : `${course} – ${unit}`),
});
const TEMPLATES = [COURSE, SEASON, PERSON, unitsOf("")].map(level => level.template);

// `notes`: { "<folder>/<name>": frontmatter | null }, null meaning a note the
// metadata cache holds no frontmatter for.
function setup({ notes = {}, suggestions = [], prompts = [], templates = TEMPLATES } = {}) {
    const notices = installMockNotice();
    const folders = {};
    const files = {};
    for (const [key, frontmatter] of Object.entries(notes)) {
        const slash = key.lastIndexOf("/");
        (folders[key.slice(0, slash)] ??= []).push(key.slice(slash + 1));
        files[`${key}.md`] = frontmatter ? { frontmatter } : {};
    }
    const mock = installMockApp({ folders, files });
    const tp = createMockTp({
        suggestions, prompts, templates, vaultState: mock.state,
        user: { sourceCaptureHelpers: helpers },
    });
    return { tp, notices, ...mock };
}

test("every export is a function, or Templater refuses to load the script", () => {
    for (const [name, value] of Object.entries(stubNotes)) {
        assert.equal(typeof value, "function", name);
    }
});

// --- pick ---

test("pick lists the level's notes sorted, with Create New last, and returns the pick untouched", async () => {
    const { tp } = setup({
        notes: { "04 - MOCS/Courses/Zoology": {}, "04 - MOCS/Courses/Algebra": {} },
        suggestions: ["Zoology"],
    });

    assert.deepEqual(await stubNotes.pick(tp, COURSE), { name: "Zoology", created: false });
    assert.deepEqual(tp._calls.suggesterChoices, [["Algebra", "Zoology", CREATE_NEW]]);
    assert.deepEqual(tp._calls.suggestions, ["Course"]);
});

test("pick offers only Create New when the folder does not exist", async () => {
    const { tp } = setup({ suggestions: [null] });
    await stubNotes.pick(tp, COURSE);
    assert.deepEqual(tp._calls.suggesterChoices, [[CREATE_NEW]]);
});

test("pick skips subfolders and files that are not markdown", async () => {
    const { tp } = setup({ suggestions: [null] });
    const lookup = app.vault.getAbstractFileByPath;
    app.vault.getAbstractFileByPath = path => (path === COURSE.folder
        ? { children: [
            { name: "Archive", children: [] },
            { basename: "syllabus", extension: "pdf", path: `${path}/syllabus.pdf` },
            { basename: "Algebra", extension: "md", path: `${path}/Algebra.md` },
        ] }
        : lookup(path));

    await stubNotes.pick(tp, COURSE);
    assert.deepEqual(tp._calls.suggesterChoices, [["Algebra", CREATE_NEW]]);
});

test("pick filters by tag, so only people are offered from the shared Agents folder", async () => {
    const { tp } = setup({
        notes: {
            "09 - Entities/Agents/Dr. Vance": { tags: "agent/person" },
            "09 - Entities/Agents/Ada": { tags: ["x", "agent/person"] },
            "09 - Entities/Agents/UNESCO": { tags: ["agent/organization"] },
            "09 - Entities/Agents/No frontmatter": null,
        },
        suggestions: ["Ada"],
    });
    await stubNotes.pick(tp, PERSON);
    assert.deepEqual(tp._calls.suggesterChoices, [["Ada", "Dr. Vance", CREATE_NEW]]);
});

test("pick filters units by exact course and keeps a picked legacy name unqualified", async () => {
    const { tp } = setup({
        notes: {
            "04 - MOCS/Units/Unit 1": { course: "[[Biología]]" },
            "04 - MOCS/Units/Biología – todas": { course: [["Biología"]] },
            "04 - MOCS/Units/Biología Cognitiva – todas": { course: "[[Biología Cognitiva]]" },
        },
        suggestions: ["Unit 1"],
    });

    assert.deepEqual(await stubNotes.pick(tp, unitsOf("Biología")), { name: "Unit 1", created: false });
    assert.deepEqual(tp._calls.suggesterChoices, [["Biología – todas", "Unit 1", CREATE_NEW]]);
});

test("pick hoists the preferred name above the alphabetical list, once", async () => {
    const { tp } = setup({
        notes: {
            "09 - Entities/Agents/Aaron Early": { tags: "agent/person" },
            "09 - Entities/Agents/Dr. Vance": { tags: "agent/person" },
        },
        suggestions: ["Dr. Vance"],
    });
    await stubNotes.pick(tp, PERSON, { preferred: "Dr. Vance" });
    assert.deepEqual(tp._calls.suggesterChoices, [["Dr. Vance", "Aaron Early", CREATE_NEW]]);
});

test("pick lists a preferred name that has no note yet, already cleaned", async () => {
    // Its name comes from hand-editable frontmatter and is about to become a
    // filename: returned raw, the caller's link would miss the note birth makes.
    const { tp, state } = setup({ suggestions: ["Dr. AB"] });
    const picked = await stubNotes.pick(tp, PERSON, { preferred: "Dr. A/B" });

    assert.deepEqual(tp._calls.suggesterChoices, [["Dr. AB", CREATE_NEW]]);
    assert.equal(await stubNotes.birth(tp, PERSON, picked.name), true);
    assert.ok(state.files[`${PERSON.folder}/${picked.name}.md`]);
});

test("pick leaves a preferred name alone when its note exists", async () => {
    const { tp } = setup({
        notes: { "09 - Entities/Agents/Agent #7": { tags: "agent/person" } },
        suggestions: ["Agent #7"],
    });
    await stubNotes.pick(tp, PERSON, { preferred: "Agent #7" });
    assert.deepEqual(tp._calls.suggesterChoices, [["Agent #7", CREATE_NEW]]);
});

test("pick ignores a preferred name with no usable characters", async () => {
    const { tp } = setup({ suggestions: [null] });
    await stubNotes.pick(tp, PERSON, { preferred: "???" });
    assert.deepEqual(tp._calls.suggesterChoices, [[CREATE_NEW]]);
});

test("pick cleans a typed name", async () => {
    const { tp } = setup({ suggestions: [CREATE_NEW], prompts: ["  AC/DC: a history?  "] });
    assert.deepEqual(await stubNotes.pick(tp, COURSE), { name: "ACDC a history", created: true });
    assert.deepEqual(tp._calls.prompts, ["REQUIRED: New Course"]);
});

test("pick qualifies a typed name after cleaning it, and never twice", async () => {
    for (const typed of ["Unit: 1", "Biología – Unit 1"]) {
        const { tp } = setup({ suggestions: [CREATE_NEW], prompts: [typed] });
        assert.deepEqual(
            await stubNotes.pick(tp, unitsOf("Biología")),
            { name: "Biología – Unit 1", created: true },
        );
    }
});

test("pick returns the very name birth will file under, even when the qualifier is dirty", async () => {
    // An existing course may be called "C# Basics"; its picked name is not
    // cleaned, so it reaches the unit through `qualify`.
    const { tp, state } = setup({ suggestions: [CREATE_NEW], prompts: ["Unit 1"] });
    const level = unitsOf("C# Basics");
    const { name } = await stubNotes.pick(tp, level);
    await stubNotes.birth(tp, level, name);
    assert.ok(state.files[`${level.folder}/${name}.md`]);
});

test("pick rejects a typed name with no usable characters, and says so", async () => {
    // With a qualifier too: "Biología – " must not pass for a usable name.
    for (const level of [COURSE, unitsOf("Biología")]) {
        const { tp, notices } = setup({ suggestions: [CREATE_NEW], prompts: ["???"] });
        assert.equal(await stubNotes.pick(tp, level), null);
        assert.deepEqual(notices, [`That ${level.label.toLowerCase()} name has no usable characters.`]);
    }
});

test("pick returns null when the list is cancelled, without prompting", async () => {
    const { tp } = setup({ suggestions: [null] });
    assert.equal(await stubNotes.pick(tp, COURSE), null);
    assert.equal(tp._calls.prompts.length, 0);
});

test("pick returns null when the new name's prompt is cancelled", async () => {
    const { tp } = setup({ suggestions: [CREATE_NEW], prompts: [null] });
    assert.equal(await stubNotes.pick(tp, COURSE), null);
});

test("pick creates nothing by itself", async () => {
    const { tp } = setup({ suggestions: [CREATE_NEW], prompts: ["Algebra"] });
    await stubNotes.pick(tp, COURSE);
    assert.equal(tp._calls.createNew.length, 0);
});

// --- birth ---

test("birth creates the note from its template and applies the fills", async () => {
    const { tp, created, frontmatterEdits } = setup();

    assert.equal(await stubNotes.birth(tp, SEASON, "Severance S02", {
        series: stubNotes.wikilink("Severance"), episode_count: 10,
    }), true);

    assert.deepEqual(tp._calls.createNew, [
        { template: "(TEMPLATE) Season MOC", filename: "Severance S02", folder: "04 - MOCS/Seasons" },
    ]);
    assert.equal(created.length, 0, "no stub content should be written by hand");
    assert.deepEqual(frontmatterEdits, [{
        path: "04 - MOCS/Seasons/Severance S02.md",
        frontmatter: { series: "[[Severance]]", episode_count: 10 },
    }]);
});

test("birth skips blank fills but keeps 0", async () => {
    const { tp, frontmatterEdits } = setup();
    await stubNotes.birth(tp, SEASON, "Severance S00", {
        publisher: "", released: null, url: undefined, episode_count: 0,
    });
    assert.deepEqual(frontmatterEdits.map(e => e.frontmatter), [{ episode_count: 0 }]);
});

test("birth leaves the frontmatter alone when there is nothing to fill", async () => {
    for (const fills of [undefined, {}, { url: "" }]) {
        const { tp, frontmatterEdits } = setup();
        assert.equal(await stubNotes.birth(tp, COURSE, "Algebra", fills), true);
        assert.equal(frontmatterEdits.length, 0);
    }
});

test("birth cleans the name itself", async () => {
    const { tp } = setup();
    await stubNotes.birth(tp, COURSE, "AC/DC: a history");
    assert.equal(tp._calls.createNew[0].filename, "ACDC a history");
});

test("birth never rewrites an existing note, whether named exactly or once cleaned", async () => {
    for (const name of ["Algebra", "Alge/bra"]) {
        const { tp, frontmatterEdits } = setup({ notes: { "04 - MOCS/Courses/Algebra": { a: 1 } } });
        assert.equal(await stubNotes.birth(tp, COURSE, name, { a: 2 }), false);
        assert.equal(tp._calls.createNew.length, 0);
        assert.equal(frontmatterEdits.length, 0);
    }
});

test("birth recognises an existing note whose own name would not survive cleaning", async () => {
    const { tp } = setup({ notes: { "04 - MOCS/Courses/C# Basics": {} } });
    assert.equal(await stubNotes.birth(tp, COURSE, "C# Basics"), false);
    assert.equal(tp._calls.createNew.length, 0, "no parallel 'C Basics'");
});

test("birth refuses a name with no usable characters", async () => {
    const { tp } = setup();
    await assert.rejects(stubNotes.birth(tp, COURSE, "???"), /course name has no usable characters/);
    assert.equal(tp._calls.createNew.length, 0);
});

test("birth throws on a missing template, naming it", async () => {
    const { tp } = setup({ templates: [] });
    await assert.rejects(
        stubNotes.birth(tp, COURSE, "Algebra"),
        /Missing template: \(TEMPLATE\) Course MOC/,
    );
});

test("birth finds the note by path when create_new returns nothing", async () => {
    const { tp, state, frontmatterEdits } = setup();
    tp.file.create_new = async (template, name, open, folder) => {
        state.files[`${folder}/${name}.md`] = { frontmatter: {} };
    };
    assert.equal(await stubNotes.birth(tp, SEASON, "Severance S02", { url: "u" }), true);
    assert.deepEqual(frontmatterEdits, [
        { path: "04 - MOCS/Seasons/Severance S02.md", frontmatter: { url: "u" } },
    ]);
});

test("birth reports false when create_new returns nothing and no note appeared", async () => {
    const { tp, frontmatterEdits } = setup();
    tp.file.create_new = async () => undefined;
    assert.equal(await stubNotes.birth(tp, SEASON, "Severance S02", { url: "u" }), false);
    assert.equal(frontmatterEdits.length, 0);
});

// --- read / fill / links ---

test("read returns the note's frontmatter, or null without a note or without frontmatter", () => {
    setup({ notes: { "04 - MOCS/Courses/Algebra": { a: 1 }, "04 - MOCS/Courses/Bare": null } });
    assert.deepEqual(stubNotes.read(COURSE, "Algebra"), { a: 1 });
    assert.equal(stubNotes.read(COURSE, "Bare"), null);
    assert.equal(stubNotes.read(COURSE, "Missing"), null);
});

test("fill updates an existing note under the same blank rule", async () => {
    const { state } = setup({ notes: { "04 - MOCS/Courses/Algebra": { code: "A1", term: "1C" } } });
    await stubNotes.fill(COURSE, "Algebra", {
        default_lecturer: stubNotes.wikilink("Dr. Smith"), code: "",
    });
    assert.deepEqual(state.files["04 - MOCS/Courses/Algebra.md"].frontmatter,
        { code: "A1", term: "1C", default_lecturer: "[[Dr. Smith]]" });
});

test("fill does nothing when the note does not exist", async () => {
    const { frontmatterEdits } = setup();
    await stubNotes.fill(COURSE, "Missing", { a: 1 });
    assert.equal(frontmatterEdits.length, 0);
});

test("linkTargetName reads every shape a link-valued field takes", () => {
    for (const value of ["Ada", "[[Ada]]", " [[Ada]] ", "[[Ada|the first]]", [["Ada"]], ["[[Ada]]"]]) {
        assert.equal(stubNotes.linkTargetName(value), "Ada", JSON.stringify(value));
    }
    for (const value of ["", null, undefined, []]) {
        assert.equal(stubNotes.linkTargetName(value), "");
    }
});
