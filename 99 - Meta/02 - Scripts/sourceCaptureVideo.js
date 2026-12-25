// SPDX-License-Identifier: AGPL-3.0-only
/*
 * Video capture (non-YouTube, e.g. Vimeo/Nebula): fully manual.
 * Returns { noteTitle, fields, body }, or null if cancelled.
 */
module.exports = async function sourceCaptureVideo(tp, helpers) {
    const { requiredPrompt, optionalPrompt, datePrompt } = helpers;
    const data = {};

    data.title = await requiredPrompt(tp, "Video Title");
    if (!data.title) return null;
    data.platform = await optionalPrompt(tp, "Platform  e.g. Vimeo, Nebula");
    data.channel = await optionalPrompt(tp, "Channel / Creator");
    data.url = await optionalPrompt(tp, "URL");
    data.released = await datePrompt(tp, "Release Date");
    const noteTitle = data.title;

    const fields = {
        platform: data.platform,
        channel: data.channel,
        url: data.url,
        released: data.released,
        watched: tp.date.now("YYYY-MM-DD"),
    };

    // Plain markdown, not `key::` inline fields — see docs/adr/0005. The
    // frontmatter field is `platform` (issue #22): `source` collided with the
    // core `type: source` vocabulary, and the body already called it Platform.
    let body = "> [!meta]- Metadata\n";
    body += "> **Source:** " + (data.url || "") + "\n";
    body += "> **Channel:** " + (data.channel || "") + "\n";
    body += "> **Platform:** " + (data.platform || "") + "\n";
    body += "> **Released:** " + (data.released || "") + "\n";
    body += "> **Watched:** " + tp.date.now("YYYY-MM-DD") + "\n\n";
    body += "---\n\n- \n";

    return { noteTitle, fields, body };
};
