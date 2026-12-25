// SPDX-License-Identifier: AGPL-3.0-only
/*
 * Tweet capture: oEmbed auto-fetch with manual fallback.
 * Returns { noteTitle, fields, body }, or null if cancelled.
 */
module.exports = async function sourceCaptureTweet(tp, helpers) {
    const { requiredPrompt, optionalPrompt, datePrompt, sanitizeTitle, fetchWithFallback } = helpers;
    const url = await requiredPrompt(tp, "Tweet URL");
    if (!url) return null;

    const data = await fetchWithFallback(tp, {
        label: "tweet metadata",
        fetch: async () => {
            const tw = await helpers.httpGetJson(`https://publish.twitter.com/oembed?url=${encodeURIComponent(url)}`);
            return {
                account: tw.author_name.replace(/^@/, ""),
                tweet_text: tw.title, // plain-text tweet content
            };
        },
        manual: async () => {
            const account = await requiredPrompt(tp, "Account (@handle)");
            if (!account) return null;
            return {
                account,
                tweet_text: await optionalPrompt(tp, "Tweet text (for reference)"),
            };
        },
    });
    if (!data) return null;

    data.url = url;
    data.keywords = await optionalPrompt(tp, "Keywords / Topics");
    data.publish_date = await datePrompt(tp, "Tweet Date");

    const noteTitle = sanitizeTitle(data.account + " — " + tp.date.now("YYYY-MM-DD"));

    const fields = {
        account: data.account,
        url: data.url,
        keywords: data.keywords,
        publish_date: data.publish_date,
    };
    if (data.tweet_text) fields.tweet_text = data.tweet_text;

    let body = `# ${noteTitle}\n\n`;
    // Tweet text as a blockquote (always works, searchable, offline). Every line
    // needs its own `> `, or it falls out of the callout.
    if (data.tweet_text) {
        body += `> [!quote] Tweet\n> ${data.tweet_text.replace(/\r\n|\r|\n/g, "\n> ")}\n\n`;
    } else {
        body += `> [!quote] Tweet\n> *(text not available)*\n\n`;
    }
    // Link to the original tweet (opens in browser)
    body += `🔗 [Open original tweet](${data.url})\n\n`;
    body += "---\n\n## Notes\n\n- \n";

    return { noteTitle, fields, body };
};
