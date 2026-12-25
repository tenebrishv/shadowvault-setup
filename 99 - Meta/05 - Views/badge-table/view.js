// SPDX-License-Identifier: AGPL-3.0-only
/*
 * badge-table — the vault's one renderer for the dashboard columns that need
 * shared knowledge: the growth/status/type emoji badges, and the creator and
 * published date of a source, whose field depends on the source type.
 *
 * Invoked from a ```dataviewjs block as:
 *
 *   dv.view("99 - Meta/05 - Views/badge-table", {
 *     pages: dv.pages('"00 - Inbox"').sort(p => p.file.mtime, "desc").limit(20),
 *     columns: ["growth", "type", ["Created", p => p.created]],
 *   })
 *
 * Named columns: "growth", "status", "type", "creator", "published".
 *
 * WHY THIS FILE EXISTS
 * The badge mapping's human-readable source of truth is METADATA.md#visual-badges.
 * It used to be re-encoded as inline Dataview `choice(…)` cascades in eight
 * places across the two dashboards, which is how the `type: daily` arm went
 * stale unnoticed for two minor versions. DQL has no user-function seam — a
 * `choice()` chain cannot call out to shared code — so concentrating the map
 * requires the call sites to be DataviewJS. See docs/adr/0004.
 *
 * WHY IT IS NOT IN "02 - Scripts"
 * That folder is Templater's User Scripts folder; Templater loads every .js in
 * it and requires each export to be a function, so a Dataview view dropped there
 * breaks template loading (the same failure 2.2.0 hit with PERIOD_PRESETS).
 *
 * WHY THE GUARD KEYS ON `dv`, NOT `module`
 * The guard exists so the test suite can require() this file and read the maps
 * directly instead of regex-parsing it — the maps stay the single definition in
 * both environments.
 *
 * It MUST test for `dv`. The obvious `typeof module !== "undefined"` does not
 * work: Obsidian's desktop renderer runs with Node integration, so `module` is
 * a global inside a dataviewjs block too. Guarding on it took the export branch
 * in BOTH environments — the view assigned its maps to a stray global and
 * rendered nothing at all, with no error, because nothing threw. `dv` is passed
 * only by Dataview's view evaluator, so it is the one binding that actually
 * distinguishes the two callers.
 */

// Must match METADATA.md#visual-badges exactly; the test asserts both directions.
const GROWTH_BADGES = {
    seedling: "🌱 Seedling",
    fern: "🌿 Fern",
    incubator: "🔆 Incubator",
    evergreen: "🌲 Evergreen",
};

const STATUS_BADGES = {
    inbox: "📥 Inbox",
    processing: "⚙️ Processing",
    active: "🟢 Active",
    completed: "✅ Completed",
    archived: "🗄️ Archived",
};

const TYPE_BADGES = {
    permanent: "💡 Permanent",
    literature: "📝 Literature",
    source: "📚 Source",
    fleeting: "🌫️ Fleeting",
    moc: "🗺️ MOC",
    thought: "💭 Thought",
    periodic: "📆 Periodic",
    entity: "🧩 Entity",
};

const BADGE_COLUMNS = {
    growth: { header: "Growth", map: GROWTH_BADGES, field: "growth" },
    status: { header: "Status", map: STATUS_BADGES, field: "status" },
    type: { header: "Type", map: TYPE_BADGES, field: "type" },
};

// Columns whose field differs per source type; the first field present wins. No
// capture type emits two fields of one list, so order decides nothing. A new
// type whose field is not listed fails badgeTable.test.js.
const FIELD_COLUMNS = {
    creator: {
        header: "Creator",
        fields: [
            "authors",  // book, article, paper
            "channel",  // youtube, video
            "host",     // podcast
            "account",  // tweet
            "lecturer", // lecture
            "director", // movie
            "series",   // episode: it has no creator field, so its show stands in
        ],
    },
    published: {
        header: "Published",
        fields: ["publish_date", "released", "date_given"],
    },
};

if (typeof dv === "undefined") {
    // Node (the test suite) — no `dv` binding exists here.
    module.exports = { GROWTH_BADGES, STATUS_BADGES, TYPE_BADGES, BADGE_COLUMNS, FIELD_COLUMNS };
} else {
    // --- Dataview render path -------------------------------------------
    //
    // `columns` is an ordered list. A string names a badge or field column; a
    // [header, fn] pair is any other column. Order is exactly as given, so a
    // call site can put its own column before the badges — which the Due for
    // Review section needs, and which a fixed "badges always first" layout
    // would have quietly reordered.
    const pages = input.pages;
    const columns = input.columns ?? ["growth", "type"];

    // An unmapped value renders as itself, matching the old choice() cascades'
    // final fallback: a note with a typo'd growth shows the typo rather than a
    // blank cell, which is what makes the bad value findable.
    const badge = (map, value) => map[value] ?? value;

    // Read off file.frontmatter, not the page: Dataview merges a frontmatter
    // field with a same-named inline `field::` in the body into one array, so on
    // a note that has both, `p.channel` renders the channel twice. Frontmatter
    // values are raw, so a wikilink arrives as the string "[[Name]]"; Dataview
    // renders string cells as Markdown, which makes it a link.
    const firstField = (p, fields) => {
        const frontmatter = p.file.frontmatter ?? {};
        return fields.map(f => frontmatter[f]).find(value => value != null);
    };

    const headers = ["File"];
    const cells = [];

    for (const col of columns) {
        if (typeof col === "string") {
            const spec = BADGE_COLUMNS[col] ?? FIELD_COLUMNS[col];
            if (!spec) throw new Error(`badge-table: unknown column "${col}"`);
            headers.push(spec.header);
            cells.push(spec.map
                ? p => badge(spec.map, p[spec.field])
                : p => firstField(p, spec.fields));
        } else {
            headers.push(col[0]);
            cells.push(col[1]);
        }
    }

    dv.table(headers, pages.map(p => [p.file.link, ...cells.map(fn => fn(p))]));
}
