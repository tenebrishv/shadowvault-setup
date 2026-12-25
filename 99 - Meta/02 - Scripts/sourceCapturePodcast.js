// SPDX-License-Identifier: AGPL-3.0-only
/*
 * Podcast capture: a Show -> Episode hierarchy mirroring the Series flow one
 * level shallower, with a keyless iTunes Search fetch that cascades into the
 * Show MOC, and the original six manual prompts as the floor. Returns
 * { noteTitle, fields, body }, or null if cancelled.
 *
 * Podcasts have no season layer, so this is two levels where TV is three: the
 * episode is the Source note (`source/podcast`) and the show is a MOC in
 * "04 - MOCS/Podcasts". See docs/adr/0022-podcast-containment-hierarchy.md.
 *
 * iTunes Search is ADR 0014 tier 0 — no key, no account, no registration — and
 * it supplies 4 of this type's 5 fields outright (`title`, `url`,
 * `publish_date`, `general_subject`), prefills a 5th (`host`), and cannot
 * supply `guest` at all. See issue #73 for the field-by-field probe.
 *
 * TERMS: Apple's legal notice for this API governs "Promo Content" — defined
 * as "previews of songs and music videos, album art, and App icons" — and
 * nothing else. Every field read below is plain text metadata plus a link into
 * Apple Podcasts, so none of the six obligations attach. That is exactly why
 * `artworkUrl600` is NOT read despite being right there in the response:
 * album art IS Promo Content, and taking it would drag in obligation (ii), a
 * mandatory "Download on iTunes" badge next to the image, propagating to every
 * adopter of a redistributable framework. That is the same shape as the
 * attribution burden ADR 0014 vetoed TMDb over. Do not add a `thumbnail` field
 * here from iTunes; Series gets one from TVmaze because TVmaze is CC BY-SA and
 * asks only for a link. `previewUrl`/`episodeUrl` are likewise left alone.
 */

// The stubNotes level a show belongs to.
const SHOW = {
    label: "Podcast Show",
    folder: "04 - MOCS/Podcasts",
    template: "(TEMPLATE) Podcast Show MOC",
};

const ITUNES = "https://itunes.apple.com";

// Apple documents the Search API at ~20 calls/minute. A capture spends two —
// show search, then episode lookup — or three if the title-search rung is used,
// so the limit is not close to binding.
const SHOW_LIMIT = 15;
// `lookup ... entity=podcastEpisode` returns only the most recent episodes
// whatever limit is asked for, which is the whole reason SEARCH_BY_TITLE below
// exists: a back-catalogue episode simply will not be in this list.
const EPISODE_LIMIT = 200;
const TITLE_SEARCH_LIMIT = 25;

const SEARCH_BY_TITLE = "🔍 Search by episode title…";
const ENTER_BY_HAND = "✏️ Enter episode details by hand";

// A show's `genres` is an array of STRINGS; an episode's `genres` is an array
// of {name, id} OBJECTS. Same key, two shapes, in the same response — read
// both rather than assuming either.
//
// "Podcasts" is dropped because iTunes attaches it to every show in the store,
// so as a `general_subject` it says nothing.
function genreNames(genres) {
    if (!Array.isArray(genres)) return "";
    return genres
        .map(g => (typeof g === "string" ? g : (g && g.name) || ""))
        .filter(name => name && name !== "Podcasts")
        .join(", ");
}

// iTunes returns a full ISO 8601 timestamp ("2026-08-10T04:41:43Z"), but
// `publish_date` is a plain date across every other capture type — and
// datePrompt's own validator accepts only YYYY[-MM[-DD]].
const isoDate = (value) => String(value || "").slice(0, 10);

const episodeLabel = (ep) => {
    const date = isoDate(ep.releaseDate);
    return date ? `${ep.trackName}  (${date})` : String(ep.trackName || "");
};

// The episodes in an iTunes response, or [] when the request failed. Filtered
// on wrapperType because a lookup echoes the SHOW itself back as results[0]
// (wrapperType "track"): unfiltered, the podcast is offered as though it were
// episode one, carrying the show's name and the show's URL.
const episodesIn = (res) => (Array.isArray(res?.results) ? res.results : [])
    .filter(r => r && r.wrapperType === "podcastEpisode");

// `artistName` is SHOW-level and is whatever the feed put in <itunes:author>:
// the host for "99% Invisible" (Roman Mars) and "Acquired" (Ben Gilbert and
// David Rosenthal), the publisher for "The Daily" (The New York Times) and
// "Conversations with Tyler" (Mercatus Center). Roughly half right, sampled
// across 5 shows in issue #73 — and episode objects carry `artistName: null`,
// so there is nothing better to read. It is therefore offered as a prefill the
// reader confirms or overwrites, never written silently.
const hostLabel = (prefill) => (prefill ? "Host  (iTunes' guess — check it)" : "Host");

// Recovers the iTunes collectionId from a stored Apple Podcasts show URL
// ("https://podcasts.apple.com/us/podcast/acquired/id1050462261?uo=4"), or 0.
// A number, because that is what iTunes' own `collectionId` is compared with.
//
// This is why the Show MOC's `url` earns its place beyond being a link: on
// every capture after the first, it lets us skip the show search entirely and
// go straight to the right episode list — one fewer API call, and no chance of
// the search picking a different show with a similar name. Falls back to a
// name search when the MOC predates this, was written by hand, or has no url.
const collectionIdFromUrl = (url) => Number((/\/id(\d+)/.exec(String(url || "")) || [])[1] || 0);

// Picks an episode of `show`, in two rungs because the lookup is capped at
// recent episodes: choose from that list, or search the catalogue by title.
// Either rung can be declined, which drops to hand entry rather than aborting,
// and so does a failed request: the show data is already in hand.
//
// Returns { episode } | { manual: true } | { cancelled: true }.
async function pickEpisode(tp, helpers, show) {
    const { tryGetJson } = tp.user.catalogueLookup;

    const episodes = episodesIn(await tryGetJson(tp,
        `${ITUNES}/lookup?id=${show.collectionId}&entity=podcastEpisode&limit=${EPISODE_LIMIT}`));

    const choices = [...episodes.map(episodeLabel), SEARCH_BY_TITLE, ENTER_BY_HAND];
    const values = [...episodes, SEARCH_BY_TITLE, ENTER_BY_HAND];
    const picked = await tp.system.suggester(
        choices, values, false, `Which episode of ${show.collectionName}?`);

    if (!picked) return { cancelled: true };
    if (picked === ENTER_BY_HAND) return { manual: true };
    if (picked !== SEARCH_BY_TITLE) return { episode: picked };

    const title = await helpers.optionalPrompt(tp, "Episode title to search for");
    if (!title) return { manual: true };

    // Episode search is store-wide, so results must be pinned back to the show
    // the reader already chose or a same-titled episode of some other podcast
    // can win.
    const found = episodesIn(await tryGetJson(tp, `${ITUNES}/search`
        + `?term=${encodeURIComponent(show.collectionName + " " + title)}`
        + `&entity=podcastEpisode&limit=${TITLE_SEARCH_LIMIT}`))
        .filter(r => r.collectionId === show.collectionId);
    if (!found.length) {
        new Notice("No episode matched that title. Enter its details manually.", 3000);
        return { manual: true };
    }

    const hit = found.length === 1 ? found[0] : await tp.system.suggester(
        found.map(episodeLabel), found, false, "Which episode?");
    if (!hit) return { cancelled: true };
    return { episode: hit };
}

module.exports = async function sourceCapturePodcast(tp, helpers) {
    const { requiredPrompt, optionalPrompt, datePrompt, sanitizeTitle } = helpers;
    const { stubNotes, captureFrontmatter, catalogueLookup } = tp.user;

    // The Show MOC picker comes FIRST, so a podcast already in the vault is
    // recognised by the name it already has rather than by whatever iTunes
    // calls it — the same reason sourceCaptureSeries.js picks the Series note
    // before fetching. "Hardcore History" in the vault must not silently become
    // a second MOC called "Dan Carlin's Hardcore History".
    const pickedShow = await stubNotes.pick(tp, SHOW);
    if (!pickedShow) return null;

    // What the vault already knows about an existing show: its Apple id (so the
    // show search can be skipped) and its host. A host already confirmed on the
    // MOC beats re-offering iTunes' guess: last capture's correction should not
    // have to be redone.
    const known = pickedShow.created ? null : stubNotes.read(SHOW, pickedShow.name);
    const knownId = collectionIdFromUrl(known?.url);
    const knownHost = known?.host || "";

    const data = await catalogueLookup.lookup(tp, {
        label: "podcast data from iTunes",
        search: async () => {
            // Second and later captures of the same show: the id is already on
            // the MOC, so there is nothing to search or disambiguate.
            if (knownId) return [{ collectionId: knownId, collectionName: pickedShow.name }];

            const res = await catalogueLookup.getJson(tp, `${ITUNES}/search`
                + `?term=${encodeURIComponent(pickedShow.name)}`
                + `&entity=podcast&limit=${SHOW_LIMIT}`);
            return (res?.results || []).filter(s => s && s.collectionId);
        },
        describe: (s) => s.collectionName + (s.artistName ? "  —  " + s.artistName : ""),
        question: "Which podcast?",
        enrich: async (show) => {
            const prefillHost = knownHost || show.artistName || "";
            // Show-level facts, for the MOC rather than the episode note.
            const showFields = {
                // A brand-new show takes iTunes' canonical name; an existing one
                // keeps the note name it already has, or the wikilink the
                // episode emits would point at nothing.
                showName: (pickedShow.created && sanitizeTitle(show.collectionName)) || pickedShow.name,
                showGenres: genreNames(show.genres),
                // `trackCount` counts the items in the show's FEED, which is the
                // published catalogue for most shows but a rolling window for
                // those that truncate (The Daily publishes ~56). A snapshot
                // either way, exactly like the Season MOC's episode_count.
                showEpisodeCount: captureFrontmatter.wholeNumber(show.trackCount),
                showUrl: show.collectionViewUrl || "",
            };

            const chosen = await pickEpisode(tp, helpers, show);
            if (chosen.cancelled) { new Notice("Cancelled."); return null; }

            // No episode matched, but the show did — so the host prefill and
            // the show's genres are still worth having, and this stays better
            // than the cold manual path.
            if (chosen.manual) {
                const title = await requiredPrompt(tp, "Episode Title");
                if (!title) return null;
                return {
                    ...showFields,
                    title,
                    host: await optionalPrompt(tp, hostLabel(prefillHost), prefillHost),
                    guest: await optionalPrompt(tp, "Guest(s)"),
                    url: await optionalPrompt(tp, "Episode URL"),
                    publish_date: await datePrompt(tp, "Date Published"),
                    general_subject: await optionalPrompt(
                        tp, "Subject / Topic", showFields.showGenres),
                };
            }

            const ep = chosen.episode;
            return {
                ...showFields,
                title: ep.trackName || "",
                host: await optionalPrompt(tp, hostLabel(prefillHost), prefillHost),
                // iTunes has no guest field at either level — not empty, absent.
                // Verified three ways: no key on the episode object, an empty
                // `artistIds`, and Podcasting 2.0's <podcast:person> (the only
                // standard carrier) present in 1 of 12 sampled feeds with zero
                // role="Guest" tags in it. See ADR 0022. Stays a plain prompt.
                guest: await optionalPrompt(tp, "Guest(s)"),
                // The Apple Podcasts episode page, not `episodeUrl` (the raw
                // audio enclosure) — a page a reader can actually open later.
                url: ep.trackViewUrl || "",
                publish_date: isoDate(ep.releaseDate),
                general_subject: genreNames(ep.genres) || showFields.showGenres,
            };
        },
        manual: async () => {
            const title = await requiredPrompt(tp, "Episode Title");
            if (!title) return null;
            return {
                showName: pickedShow.name,
                title,
                // The fully-offline path still benefits from the MOC: a host
                // recorded there is a better prefill than an empty box.
                host: await optionalPrompt(tp, hostLabel(knownHost), knownHost),
                guest: await optionalPrompt(tp, "Guest(s)"),
                url: await optionalPrompt(tp, "Episode URL"),
                publish_date: await datePrompt(tp, "Date Published"),
                general_subject: await optionalPrompt(tp, "Subject / Topic"),
            };
        },
    });
    if (!data) return null;

    const showName = data.showName;

    // Cascade on first capture: a Show MOC that does not exist yet is filled
    // from the fetch rather than left a bare stub. An existing one is never
    // rewritten, so a host the reader corrected by hand survives.
    //
    // No `thumbnail`, deliberately: the Series MOC has one because TVmaze is
    // CC BY-SA, but iTunes artwork is Apple "Promo Content" and carries a badge
    // obligation. See the header comment and ADR 0022.
    await stubNotes.birth(tp, SHOW, showName, {
        host: data.host,
        general_subject: data.showGenres,
        episode_count: data.showEpisodeCount,
        url: data.showUrl,
    });

    const fields = {
        show: captureFrontmatter.link(showName),
        host: data.host,
        guest: data.guest,
        url: data.url,
        publish_date: data.publish_date,
        general_subject: data.general_subject,
    };

    // Plain markdown, not `key::` inline fields — see docs/adr/0005.
    let body = "> [!meta]- Metadata\n";
    body += `> **Show:** ${stubNotes.wikilink(showName)}\n`;
    body += "> **Host:** " + (data.host || "") + "\n";
    body += "> **Guest:** " + (data.guest || "") + "\n";
    body += "> **URL:** " + (data.url || "") + "\n";
    body += "> **Published:** " + (data.publish_date || "") + "\n\n";
    body += "---\n\n## Notes\n\n";
    body += "%% [mm:ss](" + (data.url || "url") + "?t=0) - Timestamp note %%\n\n- \n";

    return { noteTitle: data.title, fields, body };
};

// Exposed so the test suite's guard test can verify this template file actually
// exists in the vault without restating the name. A function (not a plain
// object) because Templater's User Scripts loader rejects modules with
// non-function exports (see CHANGELOG 2.2.0, periodicNoteHelpers).
module.exports.stubTemplates = function stubTemplates() {
    return { show: SHOW.template };
};
