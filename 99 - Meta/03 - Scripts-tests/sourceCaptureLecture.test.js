// SPDX-License-Identifier: AGPL-3.0-only
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const sourceCaptureLecture = require("../02 - Scripts/sourceCaptureLecture.js");
const helpers = require("../02 - Scripts/sourceCaptureHelpers.js");
const { emit, link } = require("../02 - Scripts/captureFrontmatter.js");
const { createMockTp, installMockNotice, installMockApp } = require("./_testUtils.js");

const ALL_TEMPLATES = Object.values(sourceCaptureLecture.stubTemplates());

test("Lecture: picking existing Course/Unit/Lecturer creates no new stubs", async () => {
    installMockNotice();
    const { created, frontmatterEdits, state } = installMockApp({
        folders: {
            "04 - MOCS/Courses": ["Cognitive Psychology"],
            "04 - MOCS/Units": ["Unit 1"],
            "09 - Entities/Agents": ["Dr. Vance"],
        },
        files: {
            "04 - MOCS/Courses/Cognitive Psychology.md": { frontmatter: { default_lecturer: "Dr. Vance" } },
            "04 - MOCS/Units/Unit 1.md": { frontmatter: { course: "[[Cognitive Psychology]]" } },
            "09 - Entities/Agents/Dr. Vance.md": { frontmatter: { tags: "agent/person" } },
        },
    });
    const tp = createMockTp({
        suggestions: ["Cognitive Psychology", "Unit 1", "Dr. Vance"],
        prompts: ["Intro to Memory", "3", "2024-03-01", "", "memory, encoding"],
        templates: ALL_TEMPLATES,
        vaultState: state,
    });

    const result = await sourceCaptureLecture(tp, helpers);

    assert.equal(result.noteTitle, "2024-03-01 – Cognitive Psychology – Intro to Memory");
    assert.deepEqual(result.fields.course, link("Cognitive Psychology"));
    assert.deepEqual(result.fields.unit, link("Unit 1"));
    assert.deepEqual(result.fields.lecturer, link("Dr. Vance"));
    assert.equal(result.fields.lecture_num, "3");
    assert.equal(result.fields.date_given, "2024-03-01");
    assert.equal(result.fields.keywords, "memory, encoding");
    assert.match(result.body, /^# 2024-03-01 – Cognitive Psychology – Intro to Memory/);
    assert.equal(tp._calls.createNew.length, 0, "no stubs should be born when everything already exists");
    assert.equal(created.length, 0);
    assert.equal(frontmatterEdits.length, 0, "an existing course must not get its default_lecturer overwritten");
});

test("Lecture: '➕ Create New' at every step births Course, Unit, and Person from their templates", async () => {
    installMockNotice();
    const { created, frontmatterEdits, state } = installMockApp({ folders: {}, files: {} }); // empty vault
    const tp = createMockTp({
        suggestions: ["➕ Create New", "➕ Create New", "➕ Create New"],
        prompts: [
            "Neuroscience 101", // new course name
            "Unit 1",           // new unit name
            "Dr. Smith",        // new lecturer name
            "Synapses",         // lecture title
            "1",                // lecture number
            "2024-01-10",       // lecture date
            "http://example.com", // recording url
            "synapse",          // keywords
        ],
        templates: ALL_TEMPLATES,
        vaultState: state,
    });

    const result = await sourceCaptureLecture(tp, helpers);

    assert.equal(result.noteTitle, "2024-01-10 – Neuroscience 101 – Synapses");
    assert.deepEqual(result.fields.course, link("Neuroscience 101"));
    // COURSE-QUALIFIED unit name (#58) — a bare "Unit 1" would collide with
    // any other course's "Unit 1" in the flat Units folder.
    assert.deepEqual(result.fields.unit, link("Neuroscience 101 – Unit 1"));
    assert.deepEqual(result.fields.lecturer, link("Dr. Smith"));

    // Stubs are born from the template files, never hand-written strings.
    assert.equal(created.length, 0, "no stub content should be written by hand");
    assert.deepEqual(tp._calls.createNew, [
        { template: "(TEMPLATE) Course MOC", filename: "Neuroscience 101", folder: "04 - MOCS/Courses" },
        { template: "(TEMPLATE) Unit MOC", filename: "Neuroscience 101 – Unit 1", folder: "04 - MOCS/Units" },
        { template: "(TEMPLATE) Person", filename: "Dr. Smith", folder: "09 - Entities/Agents" },
    ]);

    // Picker-known fills: the unit learns its course; the brand-new course
    // self-populates default_lecturer from the first capture.
    assert.deepEqual(frontmatterEdits, [
        { path: "04 - MOCS/Units/Neuroscience 101 – Unit 1.md", frontmatter: { course: "[[Neuroscience 101]]" } },
        { path: "04 - MOCS/Courses/Neuroscience 101.md", frontmatter: { default_lecturer: "[[Dr. Smith]]" } },
    ]);
});

test("Lecture: default_lecturer accepts quoted-link and unquoted-link frontmatter forms", async () => {
    for (const storedValue of ["[[Dr. Vance]]", [["Dr. Vance"]]]) {
        installMockNotice();
        const { state } = installMockApp({
            folders: {
                "04 - MOCS/Courses": ["Cognitive Psychology"],
                "04 - MOCS/Units": ["Unit 1"],
                "09 - Entities/Agents": [], // Dr. Vance has no note yet
            },
            files: {
                "04 - MOCS/Courses/Cognitive Psychology.md": { frontmatter: { default_lecturer: storedValue } },
                "04 - MOCS/Units/Unit 1.md": { frontmatter: { course: "[[Cognitive Psychology]]" } },
            },
        });
        const tp = createMockTp({
            suggestions: ["Cognitive Psychology", "Unit 1", "Dr. Vance"],
            prompts: ["Intro to Memory", "", "", "", ""],
            templates: ALL_TEMPLATES,
            vaultState: state,
        });

        const result = await sourceCaptureLecture(tp, helpers);

        // The normalized bare name is offered and used — not "[[Dr. Vance]]".
        assert.deepEqual(result.fields.lecturer, link("Dr. Vance"));
        assert.deepEqual(tp._calls.createNew, [
            { template: "(TEMPLATE) Person", filename: "Dr. Vance", folder: "09 - Entities/Agents" },
        ], `person stub should be born with the bare name for stored value ${JSON.stringify(storedValue)}`);
    }
});

test("Lecture: the course's default_lecturer is offered first in the Lecturer picker", async () => {
    installMockNotice();
    // Agents folder sorts "Aaron Early" ahead of "Dr. Vance" alphabetically;
    // the default lecturer must still be the highlighted (first) row.
    const { state } = installMockApp({
        folders: {
            "04 - MOCS/Courses": ["Cognitive Psychology"],
            "04 - MOCS/Units": ["Unit 1"],
            "09 - Entities/Agents": ["Aaron Early", "Dr. Vance", "Zoe Late"],
        },
        files: {
            "04 - MOCS/Courses/Cognitive Psychology.md": { frontmatter: { default_lecturer: "[[Dr. Vance]]" } },
            "04 - MOCS/Units/Unit 1.md": { frontmatter: { course: "[[Cognitive Psychology]]" } },
            "09 - Entities/Agents/Aaron Early.md": { frontmatter: { tags: "agent/person" } },
            "09 - Entities/Agents/Dr. Vance.md": { frontmatter: { tags: "agent/person" } },
            "09 - Entities/Agents/Zoe Late.md": { frontmatter: { tags: "agent/person" } },
        },
    });
    const tp = createMockTp({
        suggestions: ["Cognitive Psychology", "Unit 1", "Dr. Vance"],
        prompts: ["Intro to Memory", "", "", "", ""],
        templates: ALL_TEMPLATES,
        vaultState: state,
    });

    await sourceCaptureLecture(tp, helpers);

    const lecturerChoices = tp._calls.suggesterChoices[2];
    assert.equal(lecturerChoices[0], "Dr. Vance", "default lecturer must head the list");
    assert.deepEqual(lecturerChoices, ["Dr. Vance", "Aaron Early", "Zoe Late", "➕ Create New"]);
});

test("Lecture: a default_lecturer with no Person note yet still heads the list", async () => {
    installMockNotice();
    const { state } = installMockApp({
        folders: {
            "04 - MOCS/Courses": ["Cognitive Psychology"],
            "04 - MOCS/Units": ["Unit 1"],
            "09 - Entities/Agents": ["Aaron Early"],
        },
        files: {
            "04 - MOCS/Courses/Cognitive Psychology.md": { frontmatter: { default_lecturer: "[[Dr. Vance]]" } },
            "04 - MOCS/Units/Unit 1.md": { frontmatter: { course: "[[Cognitive Psychology]]" } },
            "09 - Entities/Agents/Aaron Early.md": { frontmatter: { tags: "agent/person" } },
        },
    });
    const tp = createMockTp({
        suggestions: ["Cognitive Psychology", "Unit 1", "Dr. Vance"],
        prompts: ["Intro to Memory", "", "", "", ""],
        templates: ALL_TEMPLATES,
        vaultState: state,
    });

    await sourceCaptureLecture(tp, helpers);

    assert.deepEqual(tp._calls.suggesterChoices[2], ["Dr. Vance", "Aaron Early", "➕ Create New"]);
});

test("Lecture: a second course's same-named unit gets its own note, not the first course's (#58)", async () => {
    installMockNotice();
    // "Unit 1" already exists and belongs to Cognitive Psychology. The picker
    // filters it out of the Neuroscience list — which is exactly what used to
    // hide the collision — so the user types the same generic name again.
    const { frontmatterEdits, state } = installMockApp({
        folders: {
            "04 - MOCS/Courses": ["Cognitive Psychology", "Neuroscience 101"],
            "04 - MOCS/Units": ["Unit 1"],
            "09 - Entities/Agents": ["Dr. Smith"],
        },
        files: {
            "04 - MOCS/Courses/Cognitive Psychology.md": { frontmatter: {} },
            "04 - MOCS/Courses/Neuroscience 101.md": { frontmatter: {} },
            "04 - MOCS/Units/Unit 1.md": { frontmatter: { course: "[[Cognitive Psychology]]" } },
            "09 - Entities/Agents/Dr. Smith.md": { frontmatter: { tags: "agent/person" } },
        },
    });
    const tp = createMockTp({
        suggestions: ["Neuroscience 101", "➕ Create New", "Dr. Smith"],
        prompts: ["Unit 1", "Synapses", "1", "2024-01-10", "", ""],
        templates: ALL_TEMPLATES,
        vaultState: state,
    });

    const result = await sourceCaptureLecture(tp, helpers);

    assert.deepEqual(result.fields.unit, link("Neuroscience 101 – Unit 1"),
        "the lecture must not link the other course's unit note");
    assert.deepEqual(tp._calls.createNew, [
        { template: "(TEMPLATE) Unit MOC", filename: "Neuroscience 101 – Unit 1", folder: "04 - MOCS/Units" },
    ], "a distinct unit note is born instead of silently reusing the existing one");
    assert.deepEqual(frontmatterEdits, [
        { path: "04 - MOCS/Units/Neuroscience 101 – Unit 1.md", frontmatter: { course: "[[Neuroscience 101]]" } },
    ], "and Cognitive Psychology's Unit 1 is left untouched");
});

test("Lecture: the Unit picker excludes a course whose name is a prefix of another course", async () => {
    installMockNotice();
    // "prueba curso" and "prueba curso 2" both exist, each with its own units.
    // A substring `course.includes("prueba curso")` filter let course 2's units
    // leak into course 1's picker (the exact vault state from the bug report).
    const { state } = installMockApp({
        folders: {
            "04 - MOCS/Courses": ["prueba curso", "prueba curso 2"],
            "04 - MOCS/Units": ["prueba curso – todas", "prueba curso – uno", "prueba curso 2 – todas"],
            "09 - Entities/Agents": ["Dr. Vance"],
        },
        files: {
            "04 - MOCS/Courses/prueba curso.md": { frontmatter: {} },
            "04 - MOCS/Courses/prueba curso 2.md": { frontmatter: {} },
            "04 - MOCS/Units/prueba curso – todas.md": { frontmatter: { course: "[[prueba curso]]" } },
            "04 - MOCS/Units/prueba curso – uno.md": { frontmatter: { course: "[[prueba curso]]" } },
            "04 - MOCS/Units/prueba curso 2 – todas.md": { frontmatter: { course: "[[prueba curso 2]]" } },
            "09 - Entities/Agents/Dr. Vance.md": { frontmatter: { tags: "agent/person" } },
        },
    });
    const tp = createMockTp({
        suggestions: ["prueba curso", "prueba curso – todas", "Dr. Vance"],
        prompts: ["Intro", "", "", "", ""],
        templates: ALL_TEMPLATES,
        vaultState: state,
    });

    await sourceCaptureLecture(tp, helpers);

    assert.deepEqual(tp._calls.suggesterChoices[1], [
        "prueba curso – todas", "prueba curso – uno", "➕ Create New",
    ], "course 2's unit must not appear in course 1's Unit picker");
});

test("Lecture: picking a unit off the list keeps its existing name, qualified or not", async () => {
    installMockNotice();
    // Vaults captured before #58 hold bare unit names. Picking one must reuse
    // that note as-is, never re-qualify it into a second, parallel note.
    const { state } = installMockApp({
        folders: {
            "04 - MOCS/Courses": ["Cognitive Psychology"],
            "04 - MOCS/Units": ["Unit 1"],
            "09 - Entities/Agents": ["Dr. Vance"],
        },
        files: {
            "04 - MOCS/Courses/Cognitive Psychology.md": { frontmatter: {} },
            "04 - MOCS/Units/Unit 1.md": { frontmatter: { course: "[[Cognitive Psychology]]" } },
            "09 - Entities/Agents/Dr. Vance.md": { frontmatter: { tags: "agent/person" } },
        },
    });
    const tp = createMockTp({
        suggestions: ["Cognitive Psychology", "Unit 1", "Dr. Vance"],
        prompts: ["Intro to Memory", "", "", "", ""],
        templates: ALL_TEMPLATES,
        vaultState: state,
    });

    const result = await sourceCaptureLecture(tp, helpers);

    assert.deepEqual(result.fields.unit, link("Unit 1"));
    assert.equal(tp._calls.createNew.length, 0, "no second note for a unit that already exists");
});

test("Lecture: typing a unit name that already carries its course is not qualified twice", async () => {
    installMockNotice();
    const { state } = installMockApp({
        folders: {
            "04 - MOCS/Courses": ["Cognitive Psychology"],
            "04 - MOCS/Units": [],
            "09 - Entities/Agents": ["Dr. Vance"],
        },
        files: {
            "04 - MOCS/Courses/Cognitive Psychology.md": { frontmatter: {} },
            "09 - Entities/Agents/Dr. Vance.md": { frontmatter: { tags: "agent/person" } },
        },
    });
    const tp = createMockTp({
        suggestions: ["Cognitive Psychology", "➕ Create New", "Dr. Vance"],
        prompts: ["Cognitive Psychology – Unit 1", "Intro to Memory", "", "", "", ""],
        templates: ALL_TEMPLATES,
        vaultState: state,
    });

    const result = await sourceCaptureLecture(tp, helpers);

    assert.deepEqual(result.fields.unit, link("Cognitive Psychology – Unit 1"));
    assert.deepEqual(tp._calls.createNew, [
        { template: "(TEMPLATE) Unit MOC", filename: "Cognitive Psychology – Unit 1", folder: "04 - MOCS/Units" },
    ]);
});

test("Lecture: a new course name that already has a note does not get its default_lecturer set", async () => {
    installMockNotice();
    // Typed rather than picked, but no note was born, so it is not ours to fill.
    const { frontmatterEdits, state } = installMockApp({
        folders: {
            "04 - MOCS/Courses": ["Cognitive Psychology"],
            "04 - MOCS/Units": ["Unit 1"],
            "09 - Entities/Agents": ["Dr. Vance"],
        },
        files: {
            "04 - MOCS/Courses/Cognitive Psychology.md": { frontmatter: {} },
            "04 - MOCS/Units/Unit 1.md": { frontmatter: { course: "[[Cognitive Psychology]]" } },
            "09 - Entities/Agents/Dr. Vance.md": { frontmatter: { tags: ["agent/person"] } },
        },
    });
    const tp = createMockTp({
        suggestions: ["➕ Create New", "Unit 1", "Dr. Vance"],
        prompts: ["Cognitive Psychology", "Intro to Memory", "", "", "", ""],
        templates: ALL_TEMPLATES,
        vaultState: state,
    });

    await sourceCaptureLecture(tp, helpers);

    assert.deepEqual(tp._calls.createNew, []);
    assert.deepEqual(frontmatterEdits, []);
});

test("Lecture: only people are offered as lecturers", async () => {
    installMockNotice();
    const { state } = installMockApp({
        folders: {
            "04 - MOCS/Courses": ["Cognitive Psychology"],
            "04 - MOCS/Units": ["Unit 1"],
            "09 - Entities/Agents": ["Dr. Vance", "MIT", "Untagged", "Zoe Late"],
        },
        files: {
            "04 - MOCS/Courses/Cognitive Psychology.md": { frontmatter: {} },
            "04 - MOCS/Units/Unit 1.md": { frontmatter: { course: "[[Cognitive Psychology]]" } },
            "09 - Entities/Agents/Dr. Vance.md": { frontmatter: { tags: "agent/person" } },
            "09 - Entities/Agents/MIT.md": { frontmatter: { tags: ["agent/organization"] } },
            "09 - Entities/Agents/Untagged.md": { frontmatter: {} },
            "09 - Entities/Agents/Zoe Late.md": { frontmatter: { tags: ["entity", "agent/person"] } },
        },
    });
    const tp = createMockTp({
        suggestions: ["Cognitive Psychology", "Unit 1", null],
        templates: ALL_TEMPLATES,
        vaultState: state,
    });

    assert.equal(await sourceCaptureLecture(tp, helpers), null);
    assert.deepEqual(tp._calls.suggesterChoices[2], ["Dr. Vance", "Zoe Late", "➕ Create New"]);
});

test("Lecture: the emitted frontmatter links all three levels and quotes lecture_num", async () => {
    installMockNotice();
    const { state } = installMockApp({ folders: {}, files: {} });
    const tp = createMockTp({
        suggestions: ["➕ Create New", "➕ Create New", "➕ Create New"],
        prompts: ["Neuroscience 101", "Unit 1", "Dr. Smith", "Synapses", "03", "2024-01-10", "", 'the "gap"'],
        templates: ALL_TEMPLATES,
        vaultState: state,
    });

    const { fields } = await sourceCaptureLecture(tp, helpers);

    assert.equal(emit(fields), [
        'course: "[[Neuroscience 101]]"',
        'unit: "[[Neuroscience 101 – Unit 1]]"',
        'lecturer: "[[Dr. Smith]]"',
        'lecture_num: "03"',
        'date_given: "2024-01-10"',
        "url:",
        'keywords: "the \\"gap\\""',
        "",
    ].join("\n"));
});

test("Lecture: cancelling the course picker aborts capture before any prompts", async () => {
    installMockNotice();
    const { state } = installMockApp({ folders: {}, files: {} });
    const tp = createMockTp({ suggestions: [null], templates: ALL_TEMPLATES, vaultState: state });
    const result = await sourceCaptureLecture(tp, helpers);
    assert.equal(result, null);
});

test("Lecture: the template files stubs are born from exist in the vault", () => {
    const templatesDir = path.join(__dirname, "..", "00 - Templates");
    for (const name of ALL_TEMPLATES) {
        assert.ok(
            fs.existsSync(path.join(templatesDir, `${name}.md`)),
            `${name}.md not found in 00 - Templates — renaming it breaks lecture stub creation`
        );
    }
});
