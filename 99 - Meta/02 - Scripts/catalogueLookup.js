// SPDX-License-Identifier: AGPL-3.0-only
/*
 * Catalogue lookup: search a keyless catalogue, let the reader choose a row,
 * enrich it, and fall back to manual entry. Shared by the capture types whose
 * search can match several works (Movie, Series, Podcast).
 * Exposed as tp.user.catalogueLookup.<fn>
 *
 * What these APIs taught us, recorded here once:
 *
 *   - A miss is HTTP 200 with an empty list, never a 4xx (Wikidata, TVmaze and
 *     iTunes all do this), so httpGetJson returns happily. `lookup` turns an
 *     empty list into the manual path.
 *   - Same-titled works are the normal case ("the thing" is 7 films), so a
 *     search is a list to choose from and its first row is not the answer.
 *   - Dismissing the picker means "stop", not "the fetch failed". Treating it
 *     as a failure would announce "Could not fetch" and re-ask by hand for what
 *     the reader had just declined. The same goes for a throw from a prompt or
 *     from enrichment, so only `search` runs inside the fetch guard.
 */

// Wikidata's policy and TVmaze both ask callers to identify themselves.
//
// Open Library answers 429 to any User-Agent matching /obsidian/i, whatever the
// request rate, and requestUrl's default one contains that word. So this must
// be sent explicitly and must never mention Obsidian. It carries no version,
// which nothing would keep up to date.
function userAgent() {
    return "ShadowVault (+https://github.com/tenebrishv/shadowvault-setup)";
}

// Throws on failure, which is what `search` wants.
async function getJson(tp, url) {
    return await tp.user.sourceCaptureHelpers.httpGetJson(url, { headers: { "User-Agent": userAgent() } });
}

// For enrichment: a missing poster or a thin season note is not a failed
// capture. Silent, so a caller that wants to tell the reader checks for null.
async function tryGetJson(tp, url) {
    try {
        return await getJson(tp, url);
    } catch (e) {
        return null;
    }
}

//   label    — noun phrase for the Notices, as in fetchWithFallback.
//   search   — async () => rows. A throw, a non-array or an empty array goes to
//              `manual`. May return a single made-up row when the caller already
//              knows which work it wants; that row is taken without asking.
//   narrow   — optional (rows) => rows, a preference rather than a filter: when
//              it leaves nothing, every row is offered.
//   describe — (row) => the row's text in the picker.
//   question — the picker's title.
//   enrich   — async (row) => data: further requests, and prompts for the gaps.
//   manual   — async () => data, the full hand-entry path.
//
// Returns the data, or null to abort the capture. `enrich` and `manual` return
// null when the reader cancels, and own any Notice about it.
async function lookup(tp, { label, search, narrow, describe, question, enrich, manual }) {
    return await tp.user.sourceCaptureHelpers.fetchWithFallback(tp, {
        label,
        fetch: async () => {
            const rows = await search();
            if (!Array.isArray(rows) || !rows.length) throw new Error("No matches for " + label);
            return rows;
        },
        // Runs outside fetchWithFallback's try.
        fillGaps: async (rows) => {
            const narrowed = narrow ? narrow(rows) : rows;
            const choices = narrowed.length ? narrowed : rows;

            let row = choices[0];
            if (choices.length > 1) {
                row = await tp.system.suggester(choices.map(r => describe(r)), choices, false, question);
                if (!row) { new Notice("Cancelled."); return null; }
            }
            return await enrich(row);
        },
        manual,
    });
}

module.exports = {
    userAgent,
    getJson,
    tryGetJson,
    lookup,
};
