// SPDX-License-Identifier: AGPL-3.0-only
/*
 * Lecture capture: validated Course -> Unit -> Lecturer picker, creating
 * stub notes for any that don't exist yet, then the lecture details.
 * Returns { noteTitle, fields, body }, or null if cancelled.
 */

const PERSON_TAG = "agent/person";

// The container levels, as tp.user.stubNotes describes them.
const COURSE = {
    label: "Course",
    folder: "04 - MOCS/Courses",
    template: "(TEMPLATE) Course MOC",
};

const UNIT = {
    label: "Unit",
    folder: "04 - MOCS/Units",
    template: "(TEMPLATE) Unit MOC",
};

// The Agents folder also holds organizations, countries and synthetic agents.
const LECTURER = {
    label: "Lecturer",
    folder: "09 - Entities/Agents",
    template: "(TEMPLATE) Person",
    accepts: (file, frontmatter) =>
        [frontmatter.tags ?? []].flat().some(tag => String(tag).trim() === PERSON_TAG),
};

// Unit notes are COURSE-QUALIFIED — "Cognitive Psychology – Unit 1", never
// "Unit 1" — because unit names are generic by design ("Unidad 1", "todas").
// The separator is the en dash the vault already uses inside lecture titles.
//
// Already-qualified input is passed through untouched, so re-typing the name
// the picker showed you cannot build "Course – Course – Unit 1".
const UNIT_SEPARATOR = " – ";
const unitNoteName = (course, unit) =>
    unit.startsWith(course + UNIT_SEPARATOR) ? unit : `${course}${UNIT_SEPARATOR}${unit}`;

// The Unit level as seen from one course.
const unitsOf = (course, { linkTargetName }) => ({
    ...UNIT,
    // Exact match on the normalized `course:` link, NOT a substring test, which
    // would let "Biología" pull in every unit of "Biología Cognitiva II".
    accepts: (file, frontmatter) => linkTargetName(frontmatter.course) === course,
    qualify: (unit) => unitNoteName(course, unit),
});

module.exports = async function sourceCaptureLecture(tp, helpers) {
    const { requiredPrompt, optionalPrompt, datePrompt } = helpers;
    const { stubNotes } = tp.user;
    const { link } = tp.user.captureFrontmatter;
    const data = {};

    const course = await stubNotes.pick(tp, COURSE);
    if (!course) return null;
    data.course = course.name;
    const courseBorn = await stubNotes.birth(tp, COURSE, data.course);

    const unitLevel = unitsOf(data.course, stubNotes);
    const unit = await stubNotes.pick(tp, unitLevel);
    if (!unit) return null;
    data.unit = unit.name;
    await stubNotes.birth(tp, unitLevel, data.unit, { course: stubNotes.wikilink(data.course) });

    // Offered first, so the suggester lands on the course's usual lecturer.
    const preferred = stubNotes.linkTargetName(stubNotes.read(COURSE, data.course)?.default_lecturer);
    const lecturer = await stubNotes.pick(tp, LECTURER, { preferred });
    if (!lecturer) return null;
    data.lecturer = lecturer.name;
    await stubNotes.birth(tp, LECTURER, data.lecturer);

    // A brand-new course self-populates its default lecturer from the first
    // capture, so the picker pre-selects them next time without hand-editing.
    if (courseBorn) {
        await stubNotes.fill(COURSE, data.course, { default_lecturer: stubNotes.wikilink(data.lecturer) });
    }

    data.title = await requiredPrompt(tp, "Lecture Title");
    if (!data.title) return null;
    data.lecture_num = await optionalPrompt(tp, "Lecture Number");
    data.date_given = await datePrompt(tp, "Lecture Date");
    data.url = await optionalPrompt(tp, "Recording URL");
    data.keywords = await optionalPrompt(tp, "Keywords");

    // "§ YYYY-MM-DD – CourseCode – Lecture Title" (roadmap naming convention).
    // The "§ " prefix is added by the orchestrator template; noteTitle only
    // covers the date/course/title portion, since it's also reused as the
    // in-body heading (see sourceCaptureTweet.js for the same pattern).
    const datePart = data.date_given || tp.date.now("YYYY-MM-DD");
    const noteTitle = helpers.sanitizeTitle(`${datePart} – ${data.course} – ${data.title}`);

    const fields = {
        course: link(data.course),
        unit: link(data.unit),
        lecturer: link(data.lecturer),
        lecture_num: data.lecture_num,
        date_given: data.date_given,
        url: data.url,
        keywords: data.keywords,
    };

    let body = `# ${noteTitle}\n\n`;
    // Plain markdown, not `key::` inline fields — see docs/adr/0005. Dataview
    // canonicalises inline keys case-insensitively, so `Course::` collided with
    // the frontmatter `course` field above; `Date::`/`Lecture::`/`Recording::`
    // restated `date_given`/`lecture_num`/`url` under second names.
    body += `> [!meta]- Metadata\n`;
    body += `> **Course:** [[${data.course}]]\n`;
    body += `> **Unit:** [[${data.unit}]]\n`;
    body += `> **Lecturer:** [[${data.lecturer}]]\n`;
    if (data.date_given) body += `> **Date:** ${data.date_given}\n`;
    if (data.lecture_num) body += `> **Lecture:** ${data.lecture_num}\n`;
    if (data.url) body += `> **Recording:** ${data.url}\n`;
    body += `\n---\n\n`;

    body += `## Learning Objectives\n\n- \n\n`;
    body += `## Pre-Lecture Notes\n\n- \n\n`;
    body += `## In-Lecture Notes\n\n- \n\n`;

    body += `## Key Concepts\n\n`;
    body += `| Concept | Explanation |\n`;
    body += `|----------|-------------|\n`;
    body += `| | |\n\n`;

    body += `## Questions Raised\n\n- \n\n`;

    body += `## Follow-Up Tasks\n\n`;
    body += `- [ ] Review lecture\n`;
    body += `- [ ] Extract permanent notes\n`;
    body += `- [ ] Update MOCs\n\n`;

    body += `---\n\n`;
    body += `## Extracted Permanent Notes\n\n`;
    body += "```dataview\n";
    body += "LIST\n";
    body += "FROM [[]] AND !#source\n";
    body += "SORT file.name ASC\n";
    body += "```\n\n";

    body += `---\n\n`;
    body += `## Related Lectures\n\n`;
    body += "```dataview\n";
    body += "LIST\n";
    body += `FROM #source/lecture\n`;
    body += `WHERE contains(course, [[${data.course}]])\n`;
    body += `AND file.name != this.file.name\n`;
    body += `SORT date_given ASC\n`;
    body += "```\n";

    return { noteTitle, fields, body };
};

// Exposed so the test suite's guard test can verify these template files
// actually exist in the vault without restating the names. A function (not
// a plain object) because Templater's User Scripts loader rejects modules
// with non-function exports (see CHANGELOG 2.2.0, periodicNoteHelpers).
module.exports.stubTemplates = function stubTemplates() {
    return { course: COURSE.template, unit: UNIT.template, person: LECTURER.template };
};
