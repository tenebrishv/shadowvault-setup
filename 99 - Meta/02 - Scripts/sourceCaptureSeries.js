// SPDX-License-Identifier: AGPL-3.0-only
/*
 * Series (TV) capture: a Series -> Season -> Episode hierarchy that mirrors the
 * existing Course -> Unit -> Lecture flow, with a keyless TVmaze fetch that
 * cascades to all three levels. Returns { noteTitle, fields, body }, or null if
 * cancelled.
 *
 * A Series is anything with EPISODES — a docuseries is a Series. The
 * discriminator is the structure of the work, not the platform and not the
 * runtime. See CONTEXT.md, "Movie / Series / Video".
 *
 * No `media` / `mx-uid`, for the same reason sourceCaptureMovie.js has none:
 * MX cannot play what these notes point at, so a minted uid would be an orphan
 * (issue #48).
 */

// The container levels, as tp.user.stubNotes describes them. Seasons are only
// ever born, never picked: the season number is prompted for.
const SERIES = {
    label: "Series",
    folder: "04 - MOCS/Series",
    template: "(TEMPLATE) Series MOC",
};

const SEASON = {
    label: "Season",
    folder: "04 - MOCS/Seasons",
    template: "(TEMPLATE) Season MOC",
};

// TVmaze is keyless and CC BY-SA — attribution is satisfied by storing the
// canonical TVmaze URL in `url` — and rate limited to 20 calls / 10 s. Three
// GETs at most per capture.
const TVMAZE = "https://api.tvmaze.com";

// Season notes are SERIES-QUALIFIED — "Severance S02", never "S02". Every
// series has an S02, and in the flat Seasons folder a bare one would silently
// adopt another series' note. See ADR 0013 §3.
const pad2 = (n) => String(n).padStart(2, "0");
const seasonNoteName = (series, season) => `${series} S${pad2(season)}`;

// Streaming services populate `webChannel` and broadcasters populate `network`;
// Severance returns network: null with webChannel: {name: "Apple TV"}. Read
// BOTH, preferring whichever is non-null, or most modern shows get an empty
// `publisher`.
const channelName = (show) =>
    (show && ((show.network && show.network.name) || (show.webChannel && show.webChannel.name))) || "";

const imageUrl = (image) => (image && (image.original || image.medium)) || "";

module.exports = async function sourceCaptureSeries(tp, helpers) {
    const { requiredPrompt, optionalPrompt, sanitizeTitle, recapBlock } = helpers;
    const { stubNotes, catalogueLookup } = tp.user;
    const { link, wholeNumber } = tp.user.captureFrontmatter;

    const pickedSeries = await stubNotes.pick(tp, SERIES);
    if (!pickedSeries) return null;

    // Re-asks rather than aborting on a non-numeric answer: these two are the
    // note's identity (they build its filename and both wikilinks), so a typo
    // must not quietly become an empty field.
    const numberPrompt = async (label) => {
        for (;;) {
            const raw = await requiredPrompt(tp, label);
            if (!raw) return null;
            const n = wholeNumber(raw);
            // Not a truth test: season 0 is where TVmaze files the specials.
            if (n !== "") return n;
            new Notice("Enter a whole number.", 2000);
        }
    };

    const seasonNum = await numberPrompt("Season Number");
    if (seasonNum === null) return null;
    const episodeNum = await numberPrompt("Episode Number");
    if (episodeNum === null) return null;

    const data = await catalogueLookup.lookup(tp, {
        label: "series data from TVmaze",
        search: async () => {
            const hits = await catalogueLookup.getJson(tp,
                `${TVMAZE}/search/shows?q=${encodeURIComponent(pickedSeries.name)}`);
            return hits.map(hit => hit.show).filter(Boolean);
        },
        describe: (show) => show.name
            + (show.premiered ? ` (${show.premiered.slice(0, 4)})` : "")
            + (channelName(show) ? ` — ${channelName(show)}` : ""),
        question: "Which series?",
        enrich: async (show) => {
            const d = {
                // A brand-new series takes TVmaze's canonical name; an existing
                // one keeps the note name it already has, or the wikilink the
                // episode emits would point at nothing.
                seriesName: (pickedSeries.created && sanitizeTitle(show.name)) || pickedSeries.name,
                seriesGenres: Array.isArray(show.genres) ? show.genres.join(", ") : "",
                seriesPublisher: channelName(show),
                seriesReleased: show.premiered || "",
                seriesThumbnail: imageUrl(show.image),
                seriesUrl: show.url || "",
                seasonReleased: "",
                episodeCount: "",
                title: "",
                released: "",
                runtime: "",
                url: "",
            };

            // Seasons: free metadata for the Season MOC, and the only place
            // episodeOrder is available — a Dataview count can only ever see
            // the episodes already captured.
            const seasons = await catalogueLookup.tryGetJson(tp, `${TVMAZE}/shows/${show.id}/seasons`);
            const season = Array.isArray(seasons) && seasons.find(s => Number(s.number) === seasonNum);
            if (season) {
                d.seasonReleased = season.premiereDate || "";
                d.episodeCount = wholeNumber(season.episodeOrder);
            }

            // The episode itself. Unlike the seasons this one carries the
            // fields the Source note is actually about, so a failure here is
            // worth telling the reader about before prompting for them.
            const ep = await catalogueLookup.tryGetJson(tp,
                `${TVMAZE}/shows/${show.id}/episodebynumber?season=${seasonNum}&number=${episodeNum}`);
            if (ep) {
                d.title = ep.name || "";
                d.released = ep.airdate || "";
                d.runtime = wholeNumber(ep.runtime);
                d.url = ep.url || "";
            } else {
                new Notice("Could not fetch that episode. Enter its details manually.", 3000);
            }

            d.title = d.title || await optionalPrompt(tp, "Episode Title (if missing)");
            d.released = d.released || await optionalPrompt(tp, "Air Date (if missing)  e.g. 2025-01-31");
            if (d.runtime === "") {
                d.runtime = wholeNumber(await optionalPrompt(tp, "Runtime (if missing)  (whole minutes)"));
            }
            return d;
        },
        manual: async () => ({
            seriesName: pickedSeries.name,
            seriesGenres: "",
            seriesPublisher: await optionalPrompt(tp, "Network / Streaming service"),
            seriesReleased: "",
            seriesThumbnail: "",
            seriesUrl: "",
            seasonReleased: "",
            episodeCount: "",
            title: await optionalPrompt(tp, "Episode Title"),
            released: await optionalPrompt(tp, "Air Date  e.g. 2025-01-31"),
            runtime: wholeNumber(await optionalPrompt(tp, "Runtime  (whole minutes)")),
            url: await optionalPrompt(tp, "URL  e.g. the TVmaze episode page"),
        }),
    });
    if (!data) return null;

    const seriesName = data.seriesName;
    // Cleaned here as well as in `birth`, because this name is also linked to: a
    // picked series may hold characters that the season's filename would lose.
    const seasonName = sanitizeTitle(seasonNoteName(seriesName, seasonNum));

    // Cascade on first capture: when the picker births a Series or Season note
    // that does not yet exist, fill it from the fetch rather than leaving a
    // bare stub. Existing notes are never rewritten.
    await stubNotes.birth(tp, SERIES, seriesName, {
        publisher: data.seriesPublisher,
        general_subject: data.seriesGenres,
        released: data.seriesReleased,
        thumbnail: data.seriesThumbnail,
        url: data.seriesUrl,
    });
    await stubNotes.birth(tp, SEASON, seasonName, {
        series: stubNotes.wikilink(seriesName),
        released: data.seasonReleased,
        // A number, not a string: the Season MOC is where "how many are there
        // still to watch" gets answered, and that is arithmetic.
        episode_count: data.episodeCount,
    });

    // "Severance S02E03 – Who Is Alive?" — the "» " prefix is added by the
    // orchestrator, so noteTitle covers only the code/title portion, which is
    // also reused as nothing else here (the body opens with the meta callout).
    // The title is kept in the filename rather than pushed to `aliases`: it is
    // how a reader recognises an episode in a file list. It can be spoilery for
    // an unwatched episode, which is the known cost.
    const code = `${seriesName} S${pad2(seasonNum)}E${pad2(episodeNum)}`;
    const noteTitle = sanitizeTitle(data.title ? `${code} – ${data.title}` : code);

    const watched = tp.date.now("YYYY-MM-DD");

    const fields = {
        // FLAT POINTERS TO BOTH LEVELS, never a chain. `season:` alone would
        // force every series-level query through two hops; chaining was
        // rejected in ADR 0011 as "option A" because it breaks one-hop
        // metadata traversal.
        series: link(seriesName),
        season: link(seasonName),
        // Numbers, because the Season MOC sorts on `episode`: as text, episode
        // 10 would come before episode 9.
        episode: episodeNum,
        released: data.released,
        runtime: data.runtime,
        url: data.url,
        watched,
    };

    // Plain markdown, never `key::` inline fields — every value here is already
    // in the frontmatter above. See docs/adr/0005.
    let body = "> [!meta]- Metadata\n";
    body += `> **Series:** [[${seriesName}]]\n`;
    body += `> **Season:** [[${seasonName}]]\n`;
    body += `> **Episode:** ${episodeNum}\n`;
    if (data.released) body += "> **Aired:** " + data.released + "\n";
    if (data.runtime !== "") body += "> **Runtime:** " + data.runtime + " min\n";
    body += "> **Watched:** " + watched + "\n";
    body += "\n";

    body += "## Quotes & Moments\n\n";
    body += "| Time | Quote / What happens |\n";
    body += "|------|----------------------|\n";
    body += "|      |                      |\n\n";

    body += recapBlock("episode");

    return { noteTitle, fields, body };
};

// Exposed so the test suite's guard test can verify these template files
// actually exist in the vault without restating the names. A function (not a
// plain object) because Templater's User Scripts loader rejects modules with
// non-function exports (see CHANGELOG 2.2.0, periodicNoteHelpers).
module.exports.stubTemplates = function stubTemplates() {
    return { series: SERIES.template, season: SEASON.template };
};
