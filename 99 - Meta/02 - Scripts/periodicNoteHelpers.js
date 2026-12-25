// SPDX-License-Identifier: AGPL-3.0-only
/*
 * Shared helpers for the Daily/Weekly/Monthly/Yearly periodic note templates.
 * Exposed to templates as tp.user.periodicNoteHelpers.<fn>
 */

// The only place a period's filename format is written down. Templates and
// child periods get finished labels, so a format change cannot leave a link
// pointing at the old name. `parent: null` marks the top of the hierarchy.
const PERIOD_PRESETS = {
    daily: {
        resolveAnchor: resolveDailyAnchor,
        startOfUnit: "day",
        stepAmount: 1,
        stepUnit: "day",
        labelFormat: "YYYYMMDD",
        parent: "weekly",
    },
    weekly: {
        resolveAnchor: promptForAnchor,
        promptText: "Any date within the target week (YYYY-MM-DD) — leave blank for the current week:",
        parseFormat: "YYYY-MM-DD",
        startOfUnit: "isoWeek",
        stepAmount: 7,
        stepUnit: "days",
        labelFormat: "GGGG-[W]WW",
        parent: "monthly",
    },
    monthly: {
        resolveAnchor: promptForAnchor,
        promptText: "Month (YYYY-MM) — leave blank for the current month:",
        parseFormat: "YYYY-MM",
        startOfUnit: "month",
        stepAmount: 1,
        stepUnit: "month",
        labelFormat: "YYYY-MMM",
        parent: "yearly",
    },
    yearly: {
        resolveAnchor: promptForAnchor,
        promptText: "Year (YYYY) — leave blank for the current year:",
        parseFormat: "YYYY",
        startOfUnit: "year",
        stepAmount: 1,
        stepUnit: "year",
        labelFormat: "YYYY-[Y]",
        parent: null,
    },
};

// Resolves the period a note stands for and renames the note to its label when
// needed. `presetName` is "daily", "weekly", "monthly" or "yearly".
// Returns { start, end, label, previous, next, parent }: `start` and `end` are
// moments (`end` is exclusive, the start of the next period), the rest are
// note names. `parent` is null for a year, which has nothing above it.
async function resolvePeriod(tp, presetName) {
    const preset = PERIOD_PRESETS[presetName];
    const { anchor, needsRename } = await preset.resolveAnchor(tp, preset);
    const start = anchor.clone().startOf(preset.startOfUnit);
    const end = start.clone().add(preset.stepAmount, preset.stepUnit);
    const label = start.format(preset.labelFormat);
    if (needsRename) await tp.file.rename(label);
    return {
        start,
        end,
        label,
        previous: start.clone().subtract(preset.stepAmount, preset.stepUnit).format(preset.labelFormat),
        next: end.format(preset.labelFormat),
        // Taken from the period's first day, so a week spanning two months
        // belongs to the month its Monday is in.
        parent: preset.parent === null ? null : start.format(PERIOD_PRESETS[preset.parent].labelFormat),
    };
}

// Weekly/Monthly/Yearly: asks for the period; blank or cancelled means now.
async function promptForAnchor(tp, preset) {
    const input = await tp.system.prompt(preset.promptText, "", false, false);
    return { anchor: input ? moment(input, preset.parseFormat) : moment(), needsRename: true };
}

// Daily: the Daily Notes plugin normally pre-names the file, so the title is
// the date. Falls back to today when it doesn't parse (e.g. the note was
// created as "Untitled" via "Create new note from template").
async function resolveDailyAnchor(tp, preset) {
    const parsed = moment(tp.file.title, preset.labelFormat, true);
    return parsed.isValid()
        ? { anchor: parsed, needsRename: false }
        : { anchor: moment(), needsRename: true };
}

module.exports = {
    resolvePeriod,
};
