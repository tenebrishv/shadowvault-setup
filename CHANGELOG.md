# Changelog

All notable changes to this vault are documented in this file.  
The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

> **After updating, run Templater's *Reload templates* or restart Obsidian.** Source
> Capture uses three new shared scripts and stops with a notice until they are
> loaded.

### Added
- **Podcast shows get their own note.** Podcast capture now starts by picking a show
  from `04 - MOCS/Podcasts` or creating one from the new
  `(TEMPLATE) Podcast Show MOC.md`, filled with its host, genres, episode count and
  Apple Podcasts page. Each episode links to it through `show:`, so the show note
  lists its episodes, and later captures skip the show search.

### Changed
- **Capture modules return values, not YAML text.** Each `sourceCapture<Type>.js`
  now returns `{ noteTitle, fields, body }`, and `captureFrontmatter.js` writes the
  frontmatter. `yamlField`, `yamlQuote` and `buildBaseYaml` are gone from
  `sourceCaptureHelpers.js`. **A capture module you wrote yourself has to be
  ported**: return `fields` instead of `yamlFields`.
- **Course, Unit, Person, Series, Season and Podcast Show notes are created by one
  script**, `stubNotes.js`, so a typed name is always cleaned before it becomes a
  filename. `catalogueLookup.js` does the same for the search-and-choose step of
  Movie, Series and Podcast.
- **Periodic notes: `periodicNoteHelpers.resolvePeriod` now covers all four
  periods** and returns every label, parent included. `parentLabel` and
  `resolveDailyAnchor` are gone and the returned names changed. **A periodic
  template you customised has to be ported.** The notes it produces are unchanged.
- **The Sources dashboard needs Dataview's *Enable JavaScript Queries***, like the
  Main and Inbox dashboards already did.

### Fixed
- **The dashboards' Creator column is no longer blank for movies and episodes.** A
  movie shows its director and an episode its series.
- **Inbox counts agree.** Notes tagged `#processed` are left out of the Main
  dashboard's Inbox table and the Inbox total, as they already were in the Inbox
  table.
- **Links to periodic notes show their type badge.** `growth-badges.css` still
  looked for `daily`, a type no note has.
- **Tweet capture: a backslash no longer breaks the note's frontmatter, and a tweet
  with line breaks stays inside its quote.**
- **The release manifest describes the files that ship.** It hashed the maintainer's
  Windows checkout (CRLF) while GitHub's zip holds LF, so 65 of 191 hashes in
  2.18.0 were wrong. Files nobody had touched looked modified on the next update:
  they got needless backups, and new settings files were set aside instead of
  installed. `generate-manifest.ps1` now reads committed content, and
  `check-release-zip.ps1` checks a release zip against its manifest. **Your first
  update after 2.18.0 may still show this once**; see `UPDATING.md`.
- **Cloned vaults check out LF on every platform** (`.gitattributes`), so the
  updater does not see an untouched Windows clone as modified.
- **`update-vault.sh` stops when a copy fails.** It used to overwrite your file and
  report success even if the backup had failed. It also no longer runs stray
  commands after replacing itself with a longer version.
- **Cancelling the source type picker shows "Cancelled."** instead of raising a
  Templater error.
- **Lecture capture: the Unit picker no longer shows units from a course whose
  name is a prefix of the one you picked.** `pickUnit` filtered units with a
  substring test (`stripped-course-field.includes(course)`) — so choosing
  "prueba curso" listed "prueba curso 2"'s units too, and "Biología" would
  pull in every unit of "Biología Cognitiva". Now it normalizes the
  unit's `course:` link and compares it for equality. A `course:` field is
  always a single link, so this is a straight `===`.

## [2.18.0] – 2026-08-26

### Changed
- **Glasp is adopted as an optional companion integration for web-highlight
  social sync — never a default, never wired into capture scripts.**
  `EXTERNAL-INTEGRATIONS.md` moves it out of Considered into Planned, framed
  the same way as Snipd/PastReads: its Obsidian community plugin
  (`obsidian-glasp-plugin`) does real scheduled, incremental sync, but two
  caveats gate adoption. The free tier is public-by-default with no private
  opt-out — private highlighting costs Pro ($12.50/mo) or Unlimited
  ($30/mo), so "free account" does not mean "free and private." And every
  re-sync is a full `vault.modify()` overwrite, not a merge — a hand edit
  made inside an already-imported note is silently wiped on the next run.
  `WORKFLOWS.md`'s Article Workflow now notes Glasp as an aside alongside
  Raindrop, and restates that Web Clipper's Highlighter — no account,
  private by default — stays the default way to get web highlights into
  this vault. Closes #70.

- **Mathpix is out; recommend `obsidian-latex-ocr` (or `obsidian-ocrlatex`) in
  local mode for screenshot-to-LaTeX.** Mathpix has no keyless or free-tier
  programmatic path — every call needs `app_id`/`app_key`, and its consumer
  Snip app's free tier has shrunk to 10 images/month — pure ADR 0014 tier 3.
  `pix2tex`/LaTeX-OCR ships its own local API server
  (`pip install "pix2tex[api]"` → `python -m pix2tex.api.run`, `127.0.0.1`,
  zero auth, MIT), and two community Obsidian plugins already wrap it as a
  backend. `EXTERNAL-INTEGRATIONS.md`'s Considered row now points at that local
  path instead of Mathpix, and `PLUGINS.md` adds `obsidian-latex-ocr` to the
  Recommended table as adopter-installed (same shape as Media Extended, since
  it needs a local Python/Docker setup that can't be bundled under
  `.obsidian/plugins/`). No script changes — the adopter can still point
  either plugin at Mathpix or SimpleTex manually with their own key, and
  anyone who installs neither keeps today's manual LaTeX typing / plain
  screenshots.

- **The Zotero highlight-colour convention is now consistent everywhere it's
  written down.** `WORKFLOWS.md` and `EXTERNAL-INTEGRATIONS.md` documented
  Yellow/Green/Pink/Purple/Blue, but `sourceCapturePaper.js`'s shipped Literature
  Note body drifted to Orange/Green/Red/Purple/Blue during the per-type script
  refactor — so every captured paper carried a table that didn't match either
  doc. All three now agree on one colour set and wording (Yellow / Green / Pink
  / Purple / Blue), reconciled during triage on issues #62–#63.

- **Snipd is documented as a companion capture tool, not a pipeline source.**
  `EXTERNAL-INTEGRATIONS.md` said Snipd *"feeds the Podcast source type"* and
  `WORKFLOWS.md` drew `Podcast → Snipd / Airr → Timestamp Notes` with no seam,
  both of which read as an automated hand-off. There is none, and there won't
  be: Snipd's official Obsidian plugin syncs snips into its own `Snipd/` tree
  through a private, undocumented backend behind device-code auth, so
  `sourceCapturePodcast.js` has no contract to fetch from. Carrying host, guest,
  URL, date and quotes into a Podcast source note is a manual step, and both
  docs now say so.

- **Obsidian's core Slash Commands plugin now ships enabled.** It was off in the
  shipped `core-plugins.json`, so typing `/` in the editor did nothing; it now
  opens the command menu inline. Enabled because it is part of the vault
  author's daily editing workflow, and it is inert for adopters who don't use
  it — the menu only appears on an explicit `/`.

- **Web Clipper, not Raindrop, is now documented as the Article capture
  pipeline.** `WORKFLOWS.md`'s Article Workflow read `Article → Raindrop →
  Source Note`, and `EXTERNAL-INTEGRATIONS.md` ranked Web Clipper "Low" on the
  grounds that "Raindrop covers the article path." Neither is installed yet,
  and Web Clipper (tracked as issues #64–#66) is keyless and schema-exact where
  Raindrop is account-gated (ADR 0014 tier 2) — so it's the better default for
  the actual capture step. Raindrop is repositioned as an optional read-later
  queue in front of it, not the pipeline itself.

### Added
- **Podcast capture auto-fetches from Apple's iTunes Search API (keyless).** It
  was the last fully-manual auto-fetchable type — six prompts, no network path.
  Capture now asks for a show name, offers the matching podcasts, then lists
  that show's episodes, filling `title`, `url` (the Apple Podcasts episode
  page), `publish_date` and `general_subject` from the one picked. iTunes is
  ADR 0014 **tier 0** — no key, no account — so this ships on by default and
  needs no adopter setup.

  Two fields stay human on purpose. `host` is **pre-filled for confirmation,
  never written silently**: iTunes only exposes a show-level `artistName`, which
  is the host for *99% Invisible* (Roman Mars) and the publisher for *The Daily*
  (The New York Times) — right about half the time, sampled across five shows.
  `guest` has no source at all in the API and stays a plain prompt.
  `helpers.optionalPrompt` grew an optional `defaultValue` argument to support
  the prefill, and flips its own "Enter to skip" hint to "Enter to accept" when
  one is present.

  Three fallback rungs, so the floor never drops below today's behaviour:
  skipping the show-name prompt, a network failure, or a search matching nothing
  all land on the original six manual prompts, and the episode picker itself
  offers a **title search** (for back-catalogue episodes, which the episode
  lookup truncates away) and a **hand-entry** escape.

  **No artwork is read, and that is a terms decision.** Apple's legal notice
  covers *Promo Content* — "previews of songs and music videos, album art, and
  App icons" — and attaches a mandatory "Download on iTunes" badge to it. The
  text metadata and store link this reads fall outside that definition, which is
  what makes the integration clean; `artworkUrl600` would drag the badge
  obligation onto every adopter of a redistributable framework, the same burden
  ADR 0014 vetoed TMDb over. A regression test asserts no artwork or audio URL
  reaches a captured note. Closes #73.

- **`GLOSSARY.md` in `99 - Meta/01 - Documentation/`** — the vault's vocabulary,
  published for the first time. Every distributed copy shipped fourteen
  documentation files and zero vocabulary reference, for a system whose
  differentiator is a precise note taxonomy: the domain model that pins these
  terms is a local-only working file and never reached a reader. The glossary
  defines source-dependence, Source / Literature / Permanent notes, Promotion,
  the Source recap, Section notes, the four growth stages, and MOC /
  Curriculum MOC, and is linked from the README's documentation table.

- **A "Why AGPL, and why the change" paragraph in `README.md` § Licence.** The
  section already explained what the licence permits; it never said why the
  project moved off PolyForm Noncommercial in 2.16.0. It now names the three
  reasons — copyleft compatibility with the bundled AGPL/GPL plugins that the
  vault's own user scripts run inside, the fact that a noncommercial licence is
  not open source and left the repo displaying no licence name, and that
  restricting private internal use was never the goal.

### Fixed
- **Lecture capture: the course's `default_lecturer` is now pre-selected in the
  Lecturer picker.** `pickLecturer` read the course's `default_lecturer` and
  moved that name to the front of the list, but only when the person had no
  note yet — and `pickOrCreate` then ran an in-place `.sort()` that scattered
  it back into alphabetical order regardless. So after picking a course, the
  Lecturer suggester never landed on that course's usual lecturer. `pickOrCreate`
  takes an optional `preferredFirst` argument that it hoists above the sorted
  rest (Obsidian's suggester auto-highlights the first row), and `pickLecturer`
  passes the resolved default lecturer — kept on the list whether or not they
  have a Person note.
- **Two `README.md` claims that stopped being true when the literature /
  permanent boundary was redefined.** The Knowledge Flow diagram drew the
  pipeline as a linear conveyor, implying every note rides from Source through
  Literature to Permanent; it now shows Permanent Note reachable directly — an
  idea you form yourself is born permanent and never was a literature note —
  with Promotion drawn as the conditional move it is. And the "Atomic notes"
  core principle read *"one idea per permanent note"*, implying atomicity is
  what permanent notes have and literature notes lack; both synthesis layers are
  atomic, and source-dependence is the discriminator.

## [2.17.1] – 2026-08-26

### Fixed
- **Lecture capture: a same-named Unit in a second course no longer hijacks the
  first course's Unit note.** `04 - MOCS/Units` is flat and `createStub` returns
  early when the path already exists, so typing `Unit 1` under a second course
  silently reused the first course's note — which kept pointing at the *other*
  course in its `course:` field, and whose Dataview list then mixed lectures
  from both. `pickUnit`'s course filter actively hid this: the colliding note
  was left out of the list you were shown, so "it isn't there" looked like a
  reason to create it. Newly created Unit notes are now **course-qualified** —
  `Cognitive Psychology – Unit 1` — exactly as Season notes are series-qualified
  (ADR 0013 §3, which recorded this as the open bug it sidestepped). A Unit
  picked off the list keeps whatever it is already called, so vaults captured
  before this fix keep working; a typed name that already carries its course is
  not qualified twice. `(TEMPLATE) Unit MOC.md`'s Lectures query also gained
  `AND (this.course = null OR contains(course, this.course))`, which scopes the
  list correctly even for the bare, already-collided Unit notes an existing
  vault holds. Typed Course/Unit/Lecturer names now go through
  `helpers.sanitizeTitle` as well, since all three become filenames. Closes #58.

- **Captured notes no longer come out with their properties and an empty body.**
  Templater writes the note *after* the orchestrator returns, and it writes it in
  two pieces: `append_template_to_active_file` splits `tR`, pushes the body
  through `editor.replaceSelection`, hands the frontmatter to
  `metadataEditor.insertProperties`, then waits 100 ms and calls `view.save()`.
  Renaming the open note from inside the template landed a file-rename event in
  the middle of that window — Obsidian reloaded the view from disk, the reload
  won over the not-yet-saved editor buffer, and the note kept the properties
  (which went to the file) and lost the body, with no error, because nothing
  threw. Lecture capture was the reliable repro: its three stub creations and
  two `processFrontMatter` writes back up the file-event queue enough to push
  the rename's reload into that 100 ms gap. The rename is now handed to a
  background task that waits for the body to appear on disk (50 ms poll, 5 s
  ceiling) before touching the filename, and reports a failed rename in a Notice
  instead of leaving an unhandled rejection.

## [2.17.0] – 2026-08-12

### Added
- **Plugin health settings tab** in the first-party `shadowvault-property-icons`
  plugin, so a new adopter can confirm the vault's plugin set is intact without
  cross-referencing `PLUGINS.md` against Settings by hand. It verifies the
  shipped set live (installed / enabled / loaded, with versions) behind a
  health banner that scores only what it can judge — Obsidian Git ships
  deliberately off and is never counted against the vault — enables
  installed-but-disabled plugins one at a time or in bulk, explains *why* Media
  Extended has to be installed by hand (it ships no upstream licence, so the
  vault carries its settings but not its code), and on demand compares the
  installed framework version against GitHub's latest release, pointing at
  `update-vault.ps1`/`.sh`. A new `styles.css` paints it entirely from
  Obsidian's own CSS variables, so it follows the user's theme and accent
  colour in both light and dark and reflows on a phone-width pane.
  Presentation is data rather than branching: every string and colour the tab
  shows comes out of a pure function, so `pluginHealth.test.js` covers the
  wording and the state machine (and pins the plugin's registry copy to
  `community-plugins.json`, the bundled plugin folders and
  `framework-manifest.json`) while only DOM assembly needs an eyeball in
  Obsidian.
- **GitHub Sponsors** alongside Ko-fi in `.github/FUNDING.yml`, which puts a
  Sponsor button in the repo header and on release pages. GitHub takes 0% from
  personal-account sponsors. `SUPPORT.md` lists both.
- **A commercial-licensing section in `SUPPORT.md`.** It states plainly that
  AGPL already covers use, modification and internal corporate deployment at no
  cost, and that a separate licence is only relevant for redistributing a
  derivative *without* the source-availability obligation. Commercial licences
  are unenforceable by detection for a local-first vault, so a visible way to
  ask is the only route by which one is ever granted.

### Changed
- **Contributor terms in `CONTRIBUTING.md` hardened from three clauses to six**,
  closing the gaps found by `research/licensing-shortlist.md` §12 against the
  Apache ICLA v2.2 and Harmony HA-CLA-I v1.0: an express patent licence, an
  employer-rights representation, a moral-rights waiver, a grant that runs to
  successors and assigns, the statutory §106 verbs in place of colloquial ones,
  and the third-party-material rule folded into the agreement instead of sitting
  below it as advice. The relicensing grant in clause 2 — the clause that keeps
  dual licensing possible — is unchanged in substance. Done now because the repo
  has no external human contributor yet, so it costs one edit rather than
  chasing past contributors for a re-agreement.

## [2.16.0] - 2026-08-12

### Changed
- **ShadowVault relicensed to the GNU AGPL-3.0 (AGPL-3.0-only), replacing
  PolyForm Noncommercial 1.0.0.** Open source instead of source-available:
  anyone may use, modify and redistribute the vault for any purpose including
  commercial and internal corporate use; redistribution carries the usual AGPL
  source-availability obligation. The scope carve-out for the bundled plugins
  in `NOTICE` is now compatibility rather than a noncommercial boundary — AGPL
  is compatible with the AGPL/GPL plugins ShadowVault ships (Templater,
  Excalidraw, Style Settings), which also resolves the combined-work question
  around the Templater user scripts. All SPDX headers rewritten to
  `AGPL-3.0-only`. `LICENSE` is the canonical GNU text; third-party notices
  are unchanged and still required.

## [2.15.0] – 2026-07-30

### Added
- **Movie and Series (TV) source-capture types**, taking the type registry from
  nine rows to eleven. **Movie** (`~`, `source/movie`) is a standalone cinematic
  work; **Series** (`»`, `source/episode`) is anything with episodes — a
  docuseries is a Series. The discriminator is the *structure of the work*, not
  the platform and not the runtime: a film watched on Stremio, in a cinema, or
  released free on YouTube is a Movie, while a feature-length video essay is
  still a Video.
  - **Both auto-fetch keylessly**, because this repo is public and ships as a
    distributable framework, so no API key can be committed. Movie reads
    Wikidata (one SPARQL GET for title/director/year/runtime/studio, plus an
    optional Wikimedia REST GET for the poster — Wikidata's own film-poster
    property covers 1.2% of films, since posters are not free-licensed). Series
    reads TVmaze, which is CC BY-SA; attribution is satisfied by storing the
    canonical TVmaze URL in `url`. TMDb was declined: it has no keyless read
    path at all, and its attribution clause would propagate to every framework
    user.
  - **Movie raises a disambiguation picker**, auto-skipped when exactly one film
    comes back. Same-titled films are the normal case, not the exception —
    *The Thing* resolves to seven, *Dune* to four, *True Grit* to both 1969 and
    2010 — and an optional year prompt narrows the list before the picker.
  - **Series mirrors the Curriculum MOC exactly**: Series → Season → Episode,
    the same shape as Course → Unit → Lecture, with two new MOC templates
    (`(TEMPLATE) Series MOC.md`, `(TEMPLATE) Season MOC.md`) on the same light
    structural schema. The fetch **cascades**, filling the Series and Season
    MOCs from the same lookup that supplies the episode rather than leaving bare
    stubs. Season notes are **series-qualified** (`Severance S02`, never `S02`),
    which sidesteps a flat-folder name collision that every series would hit.
  - **The episode points at both levels with flat wikilinks, never a chain** —
    `series:` *and* `season:`, exactly as a lecture carries `course:` and
    `unit:`. Chaining was rejected in ADR 0011; it breaks one-hop traversal.
  - **`runtime` and `episode` are emitted UNQUOTED**, which is a first for this
    vault: every other field goes through `helpers.yamlField`, which always
    quotes, and a quoted number makes Dataview compare *lexically* — `WHERE
    runtime < 100` would silently return nonsense (`"90" < "100"` is false) and
    the Season MOC's `SORT episode ASC` would put episode 10 before 9. Both are
    built by hand behind a digits-only guard on the fetched value and the
    prompt.
  - **Studio reuses `publisher`, genre reuses `general_subject`, airdate reuses
    `released`**, so both types inherit the dashboards Book/Paper/Podcast
    already feed. Only `director`, `runtime`, `series`, `season`, `episode` and
    `episode_count` are new vocabulary.
  - **`director` is a plain string, never a wikilink.** A validated picker over
    `09 - Entities/Agents` was costed and declined: directors are long-tail, so
    auto-created Person stubs become a note graveyard. Converting the field
    later is a find-and-replace over one folder.
  - **Neither type emits `media` or `mx-uid`.** Media Extended cannot play what
    these notes point at, so a minted uid would be an orphan — the live bug in
    #48. Both get a Source Recap at birth (`film` / `episode`); #41's backlog
    for the other five types is untouched.
  - Four new folders ship with the framework: `01 - Sources/Movies`,
    `01 - Sources/Series`, `04 - MOCS/Series`, `04 - MOCS/Seasons`. Closes #57.
- **A one-key way to file a captured note out of the Inbox.** New
  `(TEMPLATE) Move Source Note.md` — bind it under Templater's *Template
  Hotkeys* and it moves the active source note into its type folder under
  `01 - Sources`, reading the type from the note's frontmatter tag (filename
  prefix as fallback). Capture still lands everything in `00 - Inbox` on
  purpose; this is the separate, deliberate filing step, not automatic routing.
  It matters more than tidiness since 2.14.0: the Section- and Source-note hub
  queries are folder-scoped, so a note left in the Inbox is invisible to its own
  hub even with correct frontmatter, which reads as a broken query rather than a
  misfiled note. Thought notes are exempt (they aren't sources); an unrecognised
  note, one already filed, or a name collision at the destination each show a
  Notice and move nothing. `01 - Sources/Podcasts` and `01 - Sources/Tweets`
  don't ship — they're created the first time a note is filed into them. Closes #37.
- **Optional emoji icons for every non-core property.** The Properties panel has
  only ever iconned the eleven core schema fields; `isbn`, `doi`, `channel`,
  `role` and the rest kept Obsidian's native icon. Every field declared in
  `METADATA.md` now has a glyph — source, entity, literature, curriculum-MOC and
  periodic alike — behind a new Style Settings switch (*ShadowVault —
  Frontmatter* → *Also icon source & entity fields*) that is **off by default**,
  so an existing vault looks exactly as it did until you flip it. It covers the
  whole schema rather than a curated subset because the rules are pure CSS keyed
  on each row's `data-property-key`, with no runtime cost, and a hand-picked list
  would only make *which fields made the cut* a recurring question. The
  `shadowvault-property-icons` plugin is untouched — it exists solely for the
  per-**value** emoji that CSS cannot read — and *Hide field emoji icons* still
  wins over both tiers. The field→glyph tables in `METADATA.md` are the record
  and stay hand-maintained: these glyphs are decorative and arbitrary, so unlike
  the per-value emoji there is no SSOT to test them against. Closes #36.

### Changed
- `TYPE_REGISTRY` rows in `sourceCaptureOrchestrator.js` gain a **`folder`**
  column — the type→filing-destination mapping, in the same one-row-per-type
  table that already holds the tag, prefix, and capturer, so capture and filing
  cannot disagree about where a type belongs. `moveSourceNote.js` reads it at
  runtime through the existing `typeRegistry()` accessor. Thought's is `null`,
  and the test suite requires every row to state the field either way, so a new
  source type can't silently ship unfileable.

### Fixed
- **`(TEMPLATE) Move Source Note.md` pasted itself into the note instead of
  filing it.** A comment inside the template's leading execution block contained
  a literal Templater closing tag, written there as an illustration. Templater
  stops at the *first* closing tag, so the block ended mid-comment and the rest
  of the file — including the `tp.user.moveSourceNote(tp)` call — was emitted as
  plain text. The command has never run since it shipped; the unit suite could
  not see it, because the suite exercises `moveSourceNote.js` and never parses
  the template. The comment no longer contains a closing tag, and now says why
  one must never be written there.

## [2.14.0] – 2026-07-29

### Added
- **A Source Recap on captured YouTube notes.** Below the `## Notes` bucket, a
  captured video now scaffolds your *holistic* response to the source — restate
  it in your own words, react, connect — the reflection that used to be the whole
  point of a literature note. Atomic claims still go to their own literature
  notes; this is the whole-source take that had nowhere else to live. It ships as
  a shared `helpers.recapBlock(noun)` so the same block can roll out to the other
  earning source types (Book, Article, Paper, Video, Podcast) without re-deriving
  its shape. Part of #26, closes #44.
- **`(TEMPLATE) Section Hub.md`** — an *insertable* block (not a note template)
  that turns a literature note into a **Section note**: a Dataview list of its
  direct children (`contains(section, [[]])`) plus a one-paragraph through-line.
  Reach for it only when a source is long enough that its ideas need an
  intermediate layer between the source and its atomic notes.
- **Coursera-style YouTube capture through Media Extended** (v4.2.7, vendored at
  `.obsidian/plugins/media-extended/`) — a captured YouTube note now renders a
  real MX player, and timestamps and screenshots drop straight into the note as
  you watch. Screenshots land in `07 - Attachments/Screenshots` as WEBP. Capture
  is **view-gated**: it fires only from an open side-pane player view, never
  from the inline embed, so the note's guiding prompt tells you to open the
  player in a side pane rather than right-click the embed. Hotkeys for the
  timestamp and screenshot commands ship in `.obsidian/hotkeys.json`.
  Part of #26, closes #45.

### Changed
- **Literature notes are now atomic, and the literature/permanent line is
  source-dependence, not size.** `(TEMPLATE) Literature Note.md` is reshaped to
  parallel the Permanent template (`One-liner` → `Core Idea` → a required
  `From the Source` anchor → `Evidence` → `Related Notes`), so promotion to a
  permanent note is a near-mechanical transform. A literature note is one that
  *needs its source to be intelligible* — it may be atomic and still be
  literature; a permanent note stands alone. The holistic scaffold that used to
  live here moved to the Source Recap (above). Part of #26, closes #44.
- **`source:` is a list; `section:` and `review:` join the literature schema.**
  `source:` opens to one-or-more links, so a single atomic claim can rest on
  several sources. `section:` carries containment (a note's immediate parent
  Section note) and stays flat-to-the-source for one-hop metadata traversal;
  it is omitted when a note sits directly under its source. `review:` puts
  literature notes into a review queue — a **new** dashboard section,
  `02 - Literature Notes`-scoped, asking *does this still need its source?* —
  which is what gives promotion a trigger. The literature review interval is
  **30 days**, against Permanent's 14, because source-independence changes over
  months.
- **The YouTube note body is rebuilt around the MX player.** The fixed 569×317
  `<iframe>` becomes a bare responsive `![](url)` embed that MX can seek and
  capture from; the in-body thumbnail is dropped (the player shows the poster
  frame itself, and `thumbnail:` stays queryable in frontmatter); and the
  hand-written `%%` seek-link stub is gone — MX writes correctly-formed
  seek-links itself, where the stub's `?t=` was simply wrong.
- **YouTube captures now carry `media:` and a minted `mx-uid:`.** Media Extended
  identifies its media-notes by `mx-uid` *alone* — its parser gives up before it
  ever reads `media:` — and offers no way to adopt an existing note, so the
  capture module mints the id itself. Without it, MX silently creates a duplicate
  note under `media-lib/` for every video. Both fields sit in the schema
  conformance contract precisely because this integration fails quietly rather
  than loudly. Notes captured before this change carry no id and will still
  spawn duplicates; there is no backfill.
- **Excalidraw link clicks: Ctrl/Cmd+click opens the target in the active pane.**
  The `LinkClickAction` rule that previously fired on an unmodified click now
  fires on Ctrl/Cmd+click, so a modified click opens in the active pane while a
  plain click falls through to the default and opens a new tab — the inverse of
  the more common convention, and worth knowing before you wonder why a drawing's
  links behave unlike the rest of the vault. Ships in
  `.obsidian/plugins/obsidian-excalidraw-plugin/data.json`, so vaults taking this
  update inherit it.

### Fixed
- **`captions:` — the third Media Extended key — is documented instead of
  arriving unannounced.** After MX fetches a video's captions it writes a
  `captions:` list back into our frontmatter, and the field appeared in no
  template, no capture module, no `METADATA.md` block and no schema vocabulary.
  The conformance fixture couldn't have caught it: both its directions are
  anchored on what *our* producers declare, so a key a plugin invents at runtime
  sits outside its world entirely and the suite stays green while real notes
  carry an unknown field. `captions` is now documented under *YouTube / Video*
  (value shape included: a list of wikilinks to `.vtt` files in flat
  `07 - Attachments/`, each with a `#lang=…&label=…` fragment, named
  `<mx-uid>.<short>.<lang>.vtt`), marked **plugin-written, do not hand-edit**,
  and carried in a new `PLUGIN_WRITTEN` group in the fixture — separate from the
  producer contracts, with a test that keeps it that way, since listing it as
  something we emit would be a different and false claim. All three MX keys
  (`media`, `mx-uid`, `captions`) are now enumerated as a conformance contract in
  `EXTERNAL-INTEGRATIONS.md`, because this integration fails silently. Closes #49.
- **The Literature template no longer asks for a seek-link shape Media Extended
  never produces.** The required `From the Source` anchor specified
  `[mm:ss](url#t=SECONDS)`; MX actually writes both a `&t=<seconds>` query param
  *and* a clock-time `#t=mm:ss.dd` fragment, on a host-normalised
  `www.youtube.com/watch?v=…` URL. Since the reader pastes the link rather than
  composing it, the template now points at the command instead of a format. The
  real shape — including the host normalisation, which rules out matching an
  anchor to its source by string comparison — is documented in
  `EXTERNAL-INTEGRATIONS.md`. Closes #50.
- **A captured YouTube note now names a Media Extended command that exists.** The
  guiding prompt said to "use **Open media switcher**" — a title that matches
  nothing in the command palette, so a reader following it hit exactly the dead
  end the prompt was written to prevent and reasonably concluded the workflow was
  missing. MX registers the command as **Open media quick switcher**, and mirrors
  it on a play icon in the left ribbon; the prompt now names both, since the
  ribbon works without the palette open. Closes #51.
- **`STRUCTURE.md` no longer contradicts the vault it documents.** It stated the
  flat-attachments rule absolutely while `07 - Attachments/Screenshots/` was
  already shipping. The exception is now carved explicitly, with its reasoning
  (plugin-generated dumps are not hand-curated attachments) and an explicit
  boundary against reading it as licence to sort attachments generally.

## [2.13.0] – 2026-07-21

### Added
- **Per-value emoji in the Properties panel** for `growth`, `status`, and `type`
  — the row now shows 🌱 seedling vs 🌲 evergreen (etc.) on its value side, not
  just a fixed per-field icon. Because CSS can't read the panel's contenteditable
  value, a small **first-party plugin** (`.obsidian/plugins/shadowvault-property-icons/`,
  vendored + manifest-shipped) stamps the value as `data-sv-value` and
  `frontmatter-display.css` paints the emoji from it. The plugin holds no
  vocabulary — it stamps raw text and the CSS is the sole value→emoji filter, so
  a typo just shows as plain text. It's event-driven (no MutationObserver) and
  degrades to plain text if disabled. The CSS map is guarded against the badge
  SSOT (`badge-table/view.js`) in both directions by the new
  `propertyIconsEnums.test.js`, which also pins that the plugin, CSS, and badge
  view agree on the field set. Closes #35.
- **[ADR 0009](docs/adr/0009-property-panel-per-value-icons.md)** records the
  design: the plugin/CSS split (mechanism vs guarded policy), event-driven over
  MutationObserver, and deleting the in-note badge line in favour of the panel.
- **Per-field emoji icons in the Properties panel, plus a collapse/hide control**
  (`.obsidian/snippets/frontmatter-display.css`, new, shipped enabled). Each of
  the 11 core frontmatter fields shows an emoji in its row's icon slot marking
  *which* field it is (🌱 `growth`, ⚙️ `status`, 📅 `created`, …; full table in
  `METADATA.md#property-icons`) — a per-field marker, not per-value, since the
  Properties panel exposes the field key to CSS but not the value. A *Properties
  panel visibility* control switches the block between Always visible / Collapsed
  (reveals on hover/focus) / Hidden. The collapse is hover-reveal rather than
  click-and-stay because pure CSS can't hold a persistent click-toggle on markup
  it doesn't own — a deliberate ceiling taken to avoid vendoring a collapse
  plugin. Closes #6.
- **Style Settings toggles for the internal-link badges** (`growth-badges.css`).
  The existing type / growth+status / underline-tint badges on `[[links]]` gained
  hide switches, so they're adjustable from the UI instead of by editing the
  snippet. growth and status share one `::after` element and so toggle together.
  Closes #7.
- **Style Settings** joins the recommended plugin set (vendored like Metadata
  Menu) as the UI layer for both of the above. Both snippets are written
  base-visible and only ever *add* a hide/collapse class, so a vault without
  Style Settings behaves exactly as before — the plugin is pure enhancement.
- **[ADR 0008](docs/adr/0008-style-settings-frontmatter-display.md)** records the
  design: Style Settings as the shared toggle layer, the base-visible /
  additive-hide invariant that prevents a no-plugin regression, and the
  hover-vs-click collapse ceiling.
- **Validated dropdowns for the four closed-vocabulary frontmatter fields**
  (`growth`, `status`, `type`, `period`), via the newly recommended **Metadata
  Menu** plugin. Until now nothing constrained a hand-typed value — a mistyped
  `growth: seedlings` or a stale `status: reading` doesn't error, it silently
  drops the note out of every badge render and dashboard query that filters on
  the canonical value (the same read-side drift `dashboardEnums.test.js` was
  written for, but on the *human-editing* side the producer tests never covered).
  The plugin ships preconfigured — `.obsidian/plugins/metadata-menu/data.json`
  defines the four as **global "Select" preset fields**, so there is no `fileClass`
  key on any note and the frontmatter schema is untouched. The dropdown is
  opt-in (right-click a property → *Update…*, or the command palette); the native
  Properties panel and source-mode YAML always accept free typing, which is the
  "easy bypass" the request asked for. Metadata Menu is **recommended, not
  required** — the vault works fully without it, since capture already writes
  valid values and the conformance tests hold the line regardless.
- **`metadataMenuEnums.test.js`** — a drift guard that reads the plugin's stored
  option lists and asserts they equal `_frontmatterSchema.js`'s `ENUMS` for all
  four fields, in order, in both directions. The option lists are a third
  transcription of these vocabularies (after the badge view and the dashboards);
  this test makes them impossible to drift silently, exactly as the badge and
  dashboard guards do. Changing an enum value now reds this test until
  `data.json` is reconciled.
- **[ADR 0007](docs/adr/0007-metadata-menu-validated-options.md)** records the
  design: global preset fields over fileClasses (to avoid a per-note `fileClass:`
  key the schema test would reject), opt-in dropdown with free-typing bypass, and
  test-guarded options. Documented in `METADATA.md` and `PLUGINS.md`; closes
  issue #5.

### Changed
- **The `growth`/`type`/`status` per-field panel icons were retuned** (🌱→🪴,
  🧩→🗂️, ⚙️→🚦) so they no longer collide with the per-value emoji now shown on
  the same rows — a vocab row would otherwise render the same glyph on both
  sides (🌱 growth / 🌱 seedling). The other eight field icons are unchanged.

### Removed
- **The in-note `> [!abstract]- Badges` callout** is gone from the Permanent and
  Literature Note templates (and MOC's, whose text wrongly claimed "MOCs don't
  use `growth`"). It was a hand-encoded `choice()` cascade — a fourth, unguarded
  copy of the badge map, the exact drift pattern ADR 0004 was written to kill —
  and the Properties panel now shows the same per-value state directly, with a
  test guarding it. Existing notes keep their rendered line; only new notes from
  these templates omit it.

## [2.12.0] – 2026-07-21

### Changed
- **Permanent Note template — the One-liner, Core Idea, and Why It Matters
  sections no longer collect duplicate content** (`99 - Meta/00 - Templates/(TEMPLATE) Permanent Note.md`).
  The three prompts overlapped by construction: the One-liner and the opening of
  Core Idea both asked for "the core claim," and Why It Matters asked "what does
  it connect to?" — the job of the Related Notes section below it. The sections
  are now cut along distinct axes: the **One-liner** is the compressed *claim*
  (written last, doubling as the atomicity test — if you can't state it in one
  sentence, split the note); **Core Idea** is the *argument* that justifies the
  claim, explicitly not a restatement; and **Why It Matters** is the *stakes*
  alone, demoted to an optional collapsible `> [!note]-` callout with permission
  to delete it when the significance is self-evident. Template copy only — no
  frontmatter or schema change, and existing notes are untouched.

## [2.11.1] – 2026-07-21

### Fixed
- **Lecture capture now uses `##` for its section headings** — the generated
  lecture body (`99 - Meta/02 - Scripts/sourceCaptureLecture.js`) flattened every
  section (Learning Objectives, Pre-Lecture Notes, Key Concepts, …) to `#`, so the
  note title and all eight sections sat at the same heading level and nothing
  nested in Obsidian's outline pane. Only the note title stays `#`; the sections
  drop to `##`, matching the one-H1-title / H2-sections convention every other
  template already follows. New captures only — existing lecture notes are
  untouched.
- **`generate-manifest.ps1` no longer sweeps `.claude/` into the manifest** — the
  `.gitkeep` scaffolding scan excluded only the `.git` directory, so once a git
  worktree existed under the gitignored `.claude/worktrees/` (each a full vault
  copy), every one of its `.gitkeep` files was double-counted as framework content
  — 28 spurious entries in a freshly generated manifest. The scan now skips
  `.claude` alongside `.git`. No downstream vault ever received these (the bug only
  affected manifests generated in a dev repo with live agent worktrees), and the
  updater parity harness confirms the format and behavior are unchanged.

## [2.11.0] – 2026-07-20

### Added
- **Updater parity harness** (issue #14, [ADR 0002](docs/adr/0002-two-updater-implementations.md))
  — the PowerShell and bash updaters are maintained by hand as two copies that
  must stay behaviorally identical, and nothing enforced that: every behavior
  change was a two-file edit where a missed second edit shipped silently.
  `99 - Meta/04 - Tooling/updaterParity.test.mjs` (+ `updaterParityHarness.mjs`)
  now drives BOTH updaters against identical local zip fixtures and asserts they
  produce the same outcome — vault tree, backups, `_new-config` stash, normalized
  update report, and written manifest — across the full scenario matrix
  (bootstrap, clean update, user-modified core, user-modified config,
  older-version skip, forced downgrade, dry run, idempotent re-run, plus a literal
  `diff -r` of the two bootstrap trees). On Windows every scenario additionally
  runs under Windows PowerShell 5.1, proving the `.ps1`'s 5.1 compatibility.
  Offline and Obsidian-free; run it with
  `node --test "99 - Meta/04 - Tooling/updaterParity.test.mjs"`.
- **Manifest-format contract test** — the real `generate-manifest.ps1` output is
  fed to the real `update-vault.sh` manifest parser (`manifest_lines`) and every
  entry must round-trip (path, sha256, class), so a reformat of the generator can
  no longer silently break bash-side parsing. To exercise the real parser rather
  than a copy, `update-vault.sh`'s `main` call is now guarded by a
  sourced-vs-executed check (bash 3.2-safe; no behavior change).
- **`.gitattributes` pinning `*.sh` and `framework-manifest.json` to LF** — a CRLF
  checkout of `update-vault.sh` breaks its shebang on macOS/Linux (the platforms
  the bash updater exists for); the pin stops a Windows contributor's
  `core.autocrlf` from silently committing CRLF.

## [2.10.0] – 2026-07-20

> A batch of schema-shape cleanups taken while the framework still ships with
> **no captured notes** — every field rename/removal/addition below is free now
> and would be a silent-data-loss migration once adopters have real notes. No
> migration is needed for the same reason.

### Added
- **Book captures now write a `url`** (issue #23) — Book was the only source type
  with no link back to anything. The auto-fetch path derives the canonical Open
  Library page URL from the `jscmd=data` response for free; the manual path adds a
  skippable URL prompt, exactly like every other type's manual flow. Reuses the
  existing `url` field, so no vocabulary change — a Nexus "open the source"
  affordance now works for all nine types instead of eight.
- **MOC notes now carry `growth`** (issue #18) — a MOC genuinely ripens from a
  bare stub link-list (`seedling`) to a curated, annotated map (`evergreen`), and
  `WHERE growth` Dataview queries previously excluded every MOC in silence.
  `status` tracks whether a MOC is live; `growth` how developed it is. Curriculum
  MOCs (Course/Unit) remain structural and carry no `growth`.
- **The `METADATA.md` conformance test now binds each per-type field block to its
  heading** (issue #19) — the flat check pooled every yaml block into one set, so
  a field documented under the wrong heading (`isbn` under Podcast) or dropped
  from its own block (Book losing `publisher` while some other block still named
  it) stayed green. `DOC_SECTIONS` in `_frontmatterSchema.js` now maps each source
  and entity heading to the field set it must document, keyed on the type's
  contract. Heading text lives in the fixture, not the parser, so renaming a
  heading is a one-line fixture edit (ADR 0003). Both drift directions are
  mutation-proven.

### Changed
- **Literature Notes now link to their source instead of copying it** (issue #20)
  — the four hand-typed `source-title` / `source-author` / `source-type` /
  `source-url` fields (the only hyphenated names in the schema, and a duplicate of
  the Source Capture vocabulary) collapse to a single `source` wikilink to the
  captured Source note. Author, URL, and medium are read by Dataview traversal
  (`source.authors`, `source.url`, `source.file.tags`), so they live in one place
  and can't drift. The link may dangle — write it before the source note exists
  and traversal lights up once it does — and medium filtering becomes
  `WHERE contains(source.file.tags, "source/paper")`. The body `## Source
  Reference` section keeps only its `Location` anchor; Title/Author are dropped as
  the same copy one surface down. Rationale and the reference-not-value pattern are
  recorded in [ADR 0006](docs/adr/0006-literature-notes-link-to-source.md).
- **Video's `source` frontmatter field is now `platform`** (issue #22) — one word
  meant two unrelated things three lines apart (`type: source` the note-type vs.
  `source: Vimeo` the hosting platform), the same confusion that produced #21. The
  note body already called it "Platform"; the frontmatter now agrees. Video is the
  only module that wrote `source`, and no dashboard ever read it, so the rename is
  query-safe.

### Fixed
- **Fetched Book `publish_date` is floored to a 4-digit year** (issue #25) — Open
  Library returns free text ("Sep 08, 2015", bare "2018", "October 16 2017"), so
  auto-fetched books carried `publish_date` in whatever shape the record happened
  to hold, none of them matching the `YYYY` the manual `datePrompt` enforces. Any
  Dataview sort/filter on `publish_date` saw inconsistent values. It is now
  extracted to the first `\d{4}`. Audited while here: Paper's CrossRef path already
  returns a clean year, and every other type routes its date through the validated
  `datePrompt`, so Book was the sole offender.

### Removed
- **The `title` frontmatter field** (issue #17) — it copied the filename at
  creation time via `title: <% tp.file.title %>` and never updated, so any rename
  left the two silently disagreeing. Dataview already exposes the filename as
  `file.name`, nothing read the copy, and it was the only core field whose sole
  behaviour was to go stale. Removed from the Permanent/Literature/MOC/Fleeting
  templates, the two shipped MOC notes (`Home`, `Entities`), the schema fixture,
  and `METADATA.md`.

## [2.9.0] – 2026-07-20

> [!warning] 
> Upgrade note — run **Templater: Reload templates**
> This moves the Source Capture orchestrator into a new user script. Templater caches loaded user scripts, so after pulling, run the **Templater: Reload templates** command (or restart Obsidian) before the next capture — otherwise `tp.user.sourceCaptureOrchestrator` won't resolve and the template will fail.

### Changed
- **The Source Capture orchestrator moved out of the template and behind the user-script seam** (issue #13). `(TEMPLATE) Source Capture.md` is now a one-line adapter — `tR = await tp.user.sourceCaptureOrchestrator(tp)` — and everything it used to do (type picker, dispatch, frontmatter/body assembly, file rename) lives in `02 - Scripts/sourceCaptureOrchestrator.js`. The vault's most integration-prone logic was previously the only logic with **zero** automated coverage, because the mocked-`tp` suite cannot reach code embedded in a markdown template; it now has end-to-end tests through the same doubles every per-type module already uses. The untestable surface of the vault is one line.
- **The five parallel type tables became one registry.** `TYPE_LABELS`/`TYPE_ICONS`/`TYPE_TAGS`/`TYPE_PREFIX`/`TYPE_CAPTURERS` are now a single `TYPE_REGISTRY`, one row per source type carrying all five values. Adding a source type is one registry row plus one capture module, instead of five edits where forgetting any one shipped a half-registered type. A completeness test covers the nine rows. Note that prefixes are deliberately **not** unique — Video and YouTube both use `+`, as the filename-prefix convention has always specified.
- **One `sanitizeTitle` helper replaces five copies of the filename-cleaning regex.** The regex existed in `(TEMPLATE) Source Capture.md`, `sourceCaptureLecture.js`, `sourceCaptureTweet.js`, and *twice* in `sourceCaptureYoutube.js` — in two incompatible variants. A future rule change now lands once.
- **The repeated fetch-with-fallback skeleton is now `helpers.fetchWithFallback`.** Book, Article, Paper, YouTube and Tweet each hand-rolled the identical try-fetch → success Notice / catch → failure Notice → manual-prompt flow; each now supplies only its genuinely per-type parts (which API, which fields, which prompts). The manual-only types (Video, Podcast, Thought) are untouched. Success and failure Notice wording and timing are defined once and can no longer drift per type.
  - Because that wording is now shared, some Notice **text** changed even though the notes produced did not. The most visible: YouTube's success Notice was `Fetched: <video title>` and is now `Fetched YouTube data`, matching every other type. Notices are transient UI, not capture output — the produced notes stay byte-identical apart from the YouTube filename fix below.

### Fixed
- **YouTube titles are now cleaned by the same rules as every other source type.** The YouTube-only regex variant kept `*`, `?`, `<` and `>` — all illegal in Windows filenames — so a video titled `What?! <Part 1>` produced a filename the vault's own conventions reject. It now strips them like every other type. This is the one user-visible behaviour change in this entry; capture output is otherwise byte-identical.
- **A failed article fetch now tells you so.** Article capture was the only auto-fetching type with no failure Notice — it silently fell through to prompts labelled "(auto-fetch failed)". It now announces the failure like Book, Paper, YouTube and Tweet always did.
- **ISBN lookup works again.** Book capture called `openlibrary.org/isbn/<isbn>.json`, which answers **302**; a redirect is not an ok response, so *every* ISBN fell through to manual entry while Open Library was perfectly healthy. It now calls `/api/books?bibkeys=ISBN:<isbn>&format=json&jscmd=data`, which answers 200. The old endpoint was also hiding a second bug: its author entries are bare `{key}` references with no name, so `authors` would have been `"undefined"` had the fetch ever succeeded — the new endpoint inlines author names. Found during the manual Obsidian pass; the mocked test described a response shape neither endpoint returns, so the suite stayed green against broken behaviour. That fixture is now a trimmed copy of a real response, with a note to re-probe the live API before editing it.
- **ISBN lookup works from inside Obsidian again.** Open Library's API returns **429 to any `User-Agent` matching `/obsidian/i`, regardless of request rate** — and Obsidian's own HTTP clients send a UA containing "obsidian", so every lookup was refused before it began. This was never a rate limit and never tied to a particular ISBN; it failed identically for everyone. Book capture now sends a descriptive non-Obsidian UA (`ShadowVault/…`), which Open Library accepts, identifying the app per their stated policy without tripping the filter.
- **Auto-fetch now uses Obsidian's `requestUrl` instead of the browser `fetch`.** Templater user scripts run in the renderer at origin `app://obsidian.md`, so `fetch` enforces CORS — and an API that sets `Access-Control-Allow-Origin` on success may omit it on its *error* pages (Open Library's 429 did exactly that, so the browser blocked the response before the code could read the status and the real cause never reached the console). `requestUrl` issues the request from Obsidian's main process, where CORS does not apply, and returns the status either way; it also lets a request set its own `User-Agent`, which the ISBN fix above needs. Applied to all five auto-fetching types. Article, Tweet and YouTube also never checked the response status at all — they parsed error pages and failed incidentally; the shared `httpGetJson` helper now raises a real `HTTP <status>` error, which is what the console shows.
- **A quote in a title no longer corrupts the entire frontmatter block.** Quoted YAML scalars were built by raw string concatenation, so a value containing `"` closed the scalar early — a video titled `"HASTA DICIEMBRE VOY A ESTAR" 🗣️ SCALONI` produced `aliases:\n  - ""HASTA DICIEMBRE VOY A ESTAR" 🗣️ SCALONI"`, which is invalid YAML. Obsidian then failed to parse *every* field in the note, not just that one. Values now pass through a `yamlQuote` helper that escapes `\` and `"` and folds newlines, applied at the two shared seams (`yamlField`, `buildBaseYaml`) plus Lecture's hand-built wikilink fields — so all nine types are covered at once. Emoji were never the problem and pass through unchanged.

## [2.8.0] – 2026-07-20

### Added
- **`channel_url` and `thumbnail` frontmatter fields** on YouTube captures. Both values were already fetched from oEmbed but were reachable only inside the body callout — the channel URL buried in a markdown link, the thumbnail behind `thumbnail::`. As frontmatter they are queryable through `file.frontmatter.*` like every other field, so a dashboard can render video cards or group by channel. Net capability is higher than before the fix, not lower.
- **Inline-field conformance check** — `frontmatterSchema.test.js` now reads each capture module's `body` as well as its frontmatter, and enforces two clauses: a module's inline field names must be disjoint from its own frontmatter field names (case-insensitively — Dataview canonicalises inline keys, so `Course::` *is* `course:`), and any `::` field a module writes must be emitted **empty**. The allowlist of legitimate placeholders is hand-transcribed in `CAPTURE_INLINE_PLACEHOLDERS`, so a new `key::` cannot appear without a human writing it down. Both clauses are mutation-tested. Rationale in `docs/adr/0005` (issue #21).

### Fixed
- **Capture modules no longer declare the same field twice** — Article, YouTube, Video, Podcast and Lecture wrote the same key to both frontmatter and an inline `key::` in the body callout. Dataview merges same-named declarations from the two surfaces into one array, so `p.channel` on a YouTube note was `["Some Channel", <link to Some Channel>]` — the same value twice, and a `TABLE channel` rendered it twice. The callouts now use plain markdown (`**Channel:** [Name](url)`), which renders **identically** — the `[text](url)` always made the link; the `::` only ever made the duplicate. This replaces 2.7.0's display-layer workaround at the source; the dashboards' `file.frontmatter.*` accessor stays correct and is now merely belt-and-braces.
  - Issue #21 filed this as 4 keys in 4 modules; it was **18 collisions in 5**. `sourceCaptureLecture.js` was listed as unaffected but collided on `course`/`unit`/`lecturer` through case-insensitive canonicalisation, hidden because its own generated query uses `contains()`, which stays true on a duplicated array. A second category was missing entirely — the same value under two *different* names (`publish_date:`/`published::`, `source:`/`platform::`, `date_given:`/`Date::`), which no name-collision check would ever catch.
  - `sourceCaptureYoutube.js` also emitted `released:` **and** an empty `> released::`. Harmless until someone filled one in, at which point which one they picked decided whether the dashboards saw the value. Removed.
- **No migration needed** — the framework ships with no captured notes, and #21 was found before first use.

## [2.7.0] – 2026-07-20

> [!warning] Upgrade note — enable Dataview's JavaScript Queries
> The Main and Inbox dashboards now render badges through a shared Dataview view, which requires **Settings → Dataview → Enable JavaScript Queries**. Fresh installs get this from the shipped `.obsidian/plugins/dataview/data.json`. **If you already had Dataview settings of your own, the updater keeps them** (`data.json` is `config`-class, so your file wins and the framework's copy goes to `_backup/_new-config/`) — turn the setting on by hand, or those sections will render as raw code. Everything else in the vault is plain DQL and is unaffected.

### Added
- **Shared badge view** — `99 - Meta/05 - Views/badge-table/view.js` is now the vault's one growth/status/type emoji renderer. The eight inline `choice(…)` cascades across the two dashboards are gone; call sites pass `{pages, columns}` and keep their own query. DQL has no user-function seam, so the four badge-bearing queries became `dataviewjs` blocks — the vault's first. Rationale, rejected alternatives, and the ongoing two-query-languages cost are recorded in `docs/adr/0004` (issue #15).
- **Dashboard enum conformance test** — `99 - Meta/03 - Scripts-tests/dashboardEnums.test.js` asserts that every `status`/`growth`/`type`/`period` literal in an `08 - Nexus/` dashboard or periodic-note query is a member of the enums in `_frontmatterSchema.js`, and that the badge view's maps are total over those enums and identical to `METADATA.md`'s badge tables. `frontmatterSchema.test.js` pins what the vault *writes*; this pins what it *reads*. A stale literal now fails the suite instead of silently matching nothing.
- **"⚠️ Unfiled" section on the Sources Dashboard** — catches any source whose `status` falls outside the canonical enum. It should always be empty; anything in it is a typo, a hand-edit, or a query written against a stale vocabulary.

### Changed
- **Sources Dashboard realigned to the canonical schema** — every query on it filtered `status` on `reading`/`unread`/`processed` and displayed `medium`/`author`/`date-added`, none of which any producer has ever written, so the dashboard rendered empty for real vault content. Sections are now keyed on the documented lifecycle (Queue = `inbox`, Currently Reading = `processing` or `active`, Completed = `completed`; `archived` deliberately excluded), and captured sources appear the moment they are captured. **This supersedes the 2.2.0 note calling the Sources Dashboard's non-canonical status schema intentional** — it was drift, not design.
- **Source columns are coalesced by meaning, not by field** — no creator field is common to all eight source types (`authors` for book/article/paper, `channel` for youtube/video, `host` for podcast, `account` for tweet, `lecturer` for lecture), so a literal per-field column set would be mostly blank. The dashboards show a single "Creator" and "Published" column resolved across those fields.
- **"By Medium" → "By Source Type"** — regrouped on the `source/*` tag every capture actually writes, instead of a `medium` field only entity notes have.
- **Main Dashboard's reading queue** now filters on the canonical statuses and shows a Status badge, Creator, and Published.
- **`type != "daily"` → `type != "periodic"`** in `(TEMPLATE) Daily Enhanced.md`, `(TEMPLATE) Weekly.md`, and `(TEMPLATE) Monthly.md`. The old filter excluded nothing after 2.6.0 renamed the value, so every periodic note leaked into every other periodic note's "Notes Created" list. Flagged by #12 and fixed here as a named scope extension.
- **`METADATA.md#visual-badges` propagation list** now points at the shared view rather than the dashboards, and the mapping's agreement with the docs is machine-checked.
- **Source columns read `file.frontmatter.*`, not the bare field** — the Article/YouTube/Video/Podcast capture modules write `authors`/`channel`/`host`/`released` **twice**, once in frontmatter and once as an inline `field::` in the source callout, and Dataview merges same-named inline and frontmatter fields into one array. The bare field therefore renders each value twice, once as a string and once as a link. Going through `file.frontmatter` takes the canonical copy while leaving genuine multi-value lists (a book's several `authors`) intact. This is a display-layer workaround; the underlying double-write is [#21](https://github.com/tenebrishv/shadowvault-setup/issues/21).

### Removed
- **"⭐ Highest Rated" section on the Sources Dashboard** — `rating` appeared nowhere in the vault except that query: no template, no capture module, not in the schema vocabulary. Adding a producer would be a schema change, which belongs to a follow-up rather than a realignment.

## [2.6.0] – 2026-07-18

### Added
- **Frontmatter schema conformance test** — a single fixture (`99 - Meta/03 - Scripts-tests/_frontmatterSchema.js`) now describes core fields, per-type fields, and enum values, and `frontmatterSchema.test.js` checks every producer against it: all 21 templates (enumerated from disk, so a new template cannot opt out by being forgotten), the `buildBaseYaml` helper, all 9 capture modules invoked down their manual-prompt fallback, and `METADATA.md`'s own field tables. Still zero dependencies — `node --test`, no install step (issue #12).
- **`period` frontmatter field** on periodic notes — `daily | weekly | monthly | quarterly | half-yearly | yearly`. Calendar grain now lives in its own field so adding a quarterly or half-yearly note later needs no new `type` value and no badge changes. `quarterly` and `half-yearly` are reserved ahead of their templates so the spelling is inherited, not invented.
- **Course `default_lecturer` self-populates** — when the lecture flow creates a brand-new Course, the lecturer picked for that first capture is written back as `default_lecturer: "[[Name]]"`, so the picker pre-selects them on the next capture without hand-editing YAML. `pickLecturer` also normalizes every form the field is written in (`Name`, `"[[Name]]"`, unquoted `[[Name]]`).

### Changed
- **Lecture stubs are now born from the template files** — `sourceCaptureLecture.js` no longer hand-writes Course/Unit/Person stub content as inline strings; it creates missing notes *from* `(TEMPLATE) Course MOC.md` / `(TEMPLATE) Unit MOC.md` / `(TEMPLATE) Person.md` via Templater (`tp.file.find_tfile` + `tp.file.create_new`), then fills picker-known frontmatter (`course` on new Units) via `processFrontMatter`. The template file is the single source of note shape, so stub-born and manually templated notes are identical by construction (issue: architecture review, candidate 1).
- **Course template reconciled to the union of the two drifted shapes** — `(TEMPLATE) Course MOC.md` keeps `institution`, the Course Info callout, `## Units`, and `## Lectures`, and gains the `## Core Concepts` section that stub-born courses always had.
- **Link-affordance comments** — the unset link-valued fields `default_lecturer` (Course) and `course` (Unit) now carry their hint as a YAML comment (`default_lecturer: # "[[link to an agent/person]]"`) instead of a bare `[[]]` value, which parsed as a truthy nested array and could poison the lecturer picker's default. Documented in `METADATA.md`.
- **`type: periodic` replaces `type: daily`** — the Daily/Weekly/Monthly/Yearly templates never emitted a `type` at all, so periodic notes had no type to query or badge on. All four now emit `type: periodic` plus their `period`. The vestigial `daily` value is dropped from the enum (no producer ever wrote it) and `📆 Periodic` added to the badge table in `METADATA.md`. **The dashboards are not yet updated to match**: the `choice(type=…)` badge cascades in `08 - Nexus/` still have a `daily` arm and no `periodic` arm, so periodic notes continue to render a blank Type badge until the dashboards realignment lands. Likewise the Weekly/Monthly templates still filter `AND type != "daily"`, which no longer excludes anything — both are the dashboards issue's to fix, against the enums this change pins.
- **Course and Unit MOCs now emit `type: moc`** — they previously carried no `type`, so `WHERE type = "moc"` missed them entirely and their Type badge rendered blank.
- **`METADATA.md` reconciled against what the pipeline actually writes.** Nine disagreements fixed: `publish` (emitted, undocumented) and `modified` (emitted by three templates, undocumented) are now documented; `abstract` is removed from the Paper field list (it is written into the body, not the frontmatter); Literature's `source-*` fields, the Course/Unit MOC schema, and the periodic schema all gained sections; the `Weekly`/`Monthly`/`Yearly` tags were added to the tag table. The core-fields heading no longer claims the fields are "present on all notes" — that phrasing was false for every entity, curriculum, and periodic note, and it is what licensed the drift.
- **`title` documented as template-only** — it is written by the Permanent/Literature/MOC/Fleeting templates and never by Source Capture, which carries the title in the filename instead. (Issue #12 assumed nothing emitted it; that was not accurate.)
- **`(TEMPLATE) Natural Entity.md`** now quotes its alias like its ten sibling entity templates.

> **Note:** 2.6.0 also contains the lecture-stub work that was briefly staged as a
> 2.5.0 section (commit `Cut 2.5.0`). That version was never tagged or published —
> its tree predates the manifest-regeneration step, so releasing it would have
> shipped a `framework-manifest.json` claiming 2.4.0 and broken the updater's
> version gate. The entries were folded here instead; no version 2.5.0 exists.

## [2.4.0] – 2026-07-17

### Changed
- **Default file locations** (`.obsidian/app.json`) — new notes now default to `00 - Inbox` (`newFileLocation`/`newFileFolderPath`) and pasted images / new attachments default to `07 - Attachments` (`attachmentFolderPath`), so the capture-then-process flow works without manually moving files. `SETUP.md` documents both under a new "Files & Links" step (issue #2).
- **Attachment organization rule** — `07 - Attachments` is one flat folder: no subfolders by type, source, or date. Attachments are storage found through the embedding note's link, not by browsing, so structure there would be friction with no payoff. Documented in `STRUCTURE.md`'s folder definitions (issue #2).

## [2.3.0] – 2026-07-11

### Added
- **Framework update system** — vaults can now update to new releases without git and without touching the owner's notes:
  - `framework-manifest.json` (vault root, machine-generated) — the versioned list of framework-owned files with SHA-256 hashes; the single source of truth for what an update may touch.
  - `99 - Meta/04 - Tooling/update-vault.ps1` / `update-vault.sh` — cross-platform updater: fetches the latest GitHub release, overwrites only manifest-listed files, backs up user-modified `core` files to `99 - Meta/05 - Backups/` before overwriting, never overwrites user-modified `config` files (`.obsidian` settings — the new version is saved alongside the backups for manual diffing), applies framework deletions, and writes an `update-report.md`. Supports `-DryRun`/`--dry-run`, `-ZipPath`/`--zip-path` (offline), `-Force`, `-Yes`.
  - `99 - Meta/04 - Tooling/generate-manifest.ps1` — dev-side manifest generator with a git drift check, run when cutting a release.
  - `99 - Meta/01 - Documentation/UPDATING.md` — end-user updating guide; `SETUP.md`'s "Updating the Vault" section and the README Quick Start now point to it.

## [2.2.0] – 2026-07-10

### Added
- `semester:` YAML field on `(TEMPLATE) Unit MOC.md` and on the Unit stub `sourceCaptureLecture.js` creates inline.
- **Visual Badges system** — `growth`/`status`/`type` now render as emoji badges instead of plain YAML text, with a single canonical mapping documented in `METADATA.md#visual-badges`:
  - An in-note badge callout (live Dataview `choice()` expressions) under the H1 in the Permanent Note, Literature Note, Fleeting Note, and MOC templates.
  - Emoji-mapped Growth/Type columns in the Main and Inbox Nexus dashboards (Sources Dashboard intentionally left out — it uses a non-canonical status schema). *(Superseded in Unreleased: the Sources Dashboard's schema was drift, not a deliberate exception, and is now realigned. Badges are no longer inline in any dashboard.)*
  - Supercharged Links configured (`.obsidian/plugins/supercharged-links-obsidian/data.json`) plus a hand-authored `.obsidian/snippets/growth-badges.css`: a type badge on every file in the file explorer, and type+growth+status badges on in-text `[[links]]` in both Reading mode and Live Preview — badges on the active editing line collapse back to plain link text via `.cm-active`, so they don't get in the way while typing.
- `.github/FUNDING.yml` — adds a Ko-fi Sponsor button to the repo page.

### Changed
- Lecture notes are now titled `§ YYYY-MM-DD – CourseCode – Lecture Title` instead of just the bare lecture title, per the roadmap's lecture naming convention — `sourceCaptureLecture.js`'s `noteTitle` now composes the lecture date, course, and title (falling back to today's date if none was given), matching the pattern already used by `sourceCaptureTweet.js`.

### Fixed
- `periodicNoteHelpers.js` exported `PERIOD_PRESETS`, a plain object, alongside its functions — Templater's User Scripts loader requires every exported property to be a function and refused to load the whole module ("Exported object ... must contain only functions"), breaking Daily/Weekly/Monthly/Yearly note creation entirely. `PERIOD_PRESETS` is only used internally by `resolvePeriod`, so it's no longer exported. The mocked unit test suite didn't catch this because it `require()`s the module directly, bypassing Templater's own export validation.
- Main Dashboard's growth-stage section headings used inconsistent emoji versus the README's growth-stage table (🌲 for Incubators, 🏔️ for Evergreen) — corrected to 🔆 Incubators / 🌲 Evergreen to match the canonical mapping now documented in `METADATA.md`.

## [2.1.0] – 2026-07-06

### Added
- `(TEMPLATE) Weekly.md`, `(TEMPLATE) Monthly.md`, `(TEMPLATE) Yearly.md` — the periodic note templates referenced by `WORKFLOWS.md`/`REVIEW-SYSTEM.md`/`TEMPLATES.md` but previously missing from the vault.
- `99 - Meta/02 - Scripts/periodicNoteHelpers.js` — shared Templater User Script behind all four periodic templates (anchor resolution, period label/prev/next computation, parent-period lookup), exposed as `tp.user.periodicNoteHelpers.*`, mirroring `sourceCaptureHelpers.js`. Unit tested in `periodicNoteHelpers.test.js` (36 tests total in the suite, up from 30).
- Parent-linking hierarchy — Daily → `week:`, Weekly → `month:`, Monthly → `year:` — as a frontmatter wikilink field (Dataview-queryable) plus a `↑ Parent` body link, alongside the existing prev/next navigation.
- `aliases:` field on Daily/Weekly/Monthly/Yearly frontmatter, so any period note can carry a custom name without affecting its date-based filename or the navigation/hierarchy above.
- Design Philosophy Principle 11, "Entities: Agency as the Dividing Line," reconciling the `09 - Entities/Agents` vs. `Non-Agents` folder split with Principle 2 ("Links Over Folders"); also acknowledged the Entity `growth`/`status`/`review` carve-out under Principles 4 and 9.

### Changed
- `(TEMPLATE) Daily Enhanced.md` reworked to derive weekday, heading, notes-query, and navigation from one consistent anchor date. Previously the weekday/heading parsed the filename while the notes-query/nav always meant "today" — silently wrong for backfilled notes. Now falls back to today and self-renames if the filename isn't a parseable date, same as the new periodic templates.
- `04 - MOCs` corrected to `04 - MOCS` (the folder's actual on-disk casing) across `sourceCaptureLecture.js`, its unit tests, dashboards, and all documentation — was previously inconsistent and would have broken the Lecture Course/Unit picker on a case-sensitive filesystem.
- `status` frontmatter enum documented in `METADATA.md`/`CLAUDE.md` corrected to include `active` — it was already the real default baked into the Permanent Note, Literature Note, Fleeting Note, and MOC templates; the docs were stale, not the templates.
- Various documentation corrections: stale `SETUP.md` CSS-snippet and Lecture-troubleshooting instructions, missing Templater User Scripts Folder setup step, broken/malformed links, `STRUCTURE.md`'s phantom Podcasts subfolder, README's duplicated Core Principles bullet, a `TEMPLATES.md` copy-paste artifact, overstated Luhmann/Forte lineage claims in `INSPIRATION.md`.

### Fixed
- Dataview `date(...)` calls in the periodic templates are now properly quoted — unquoted, Templater-rendered dates parse as arithmetic (bare hyphens), not date literals, silently returning empty dashboard results.

## [2.0.0] – 2026-07-06

### Added
- **Entities system** — `09 - Entities/Agents/` and `09 - Entities/Non-Agents/`, replacing `09 - Agents/People/`. Classification is by decision-making power (Agents: People, Organizations, Countries, Synthetic/AI; Non-Agents: Places, Artifacts, Tools, Systems, Natural entities, Events), each a flat tag (`agent/person`, `nonagent/place`, etc.) rather than a subfolder.
- 9 new Entity templates: `(TEMPLATE) Organization.md`, `Country.md`, `Synthetic Agent.md`, `Place.md`, `Artifact.md`, `Tool.md`, `System.md`, `Natural Entity.md`, `Event.md`.
- `04 - MOCS/Entities.md` — Dataview dashboard browsing all Entity notes grouped by subtype tag.
- Lightweight Entity frontmatter schema (`type: entity`, no `id`/`growth`/`status`/`review`) documented in `METADATA.md`.

### Changed
- `(TEMPLATE) Person.md` restructured: `#person` → `agent/person` tag, free-text About callout → structured YAML (`role`, `organization`, `contact`, `website`).
- `sourceCaptureLecture.js`'s Lecturer picker now reads `09 - Entities/Agents` filtered to `agent/person`-tagged notes (that folder also holds Organizations/Countries/Synthetic agents) and stubs new Lecturer notes with the new Person schema.
- `STRUCTURE.md`, `METADATA.md`, `TEMPLATES.md`, `README.md`, `CLAUDE.md` updated to describe the Entities structure and tag vocabulary.

### Removed
- `09 - Agents/` folder and the flat `#person` tag, superseded by the Entities system above. The `ROADMAP.md` "Agents folder expansion" short-term item is likewise superseded.

**Breaking:** any existing vault content in `09 - Agents/People/` tagged `#person` must be moved to `09 - Entities/Agents/` and retagged `agent/person` to keep working with the Lecture picker and Entities MOC — hence the major version bump.

## [1.0.0] – 2026-06-02

### Added
- **Initial complete release of ShadowVault PKM system.**
- Source capture template for 9 types (Book, Article, Paper, YouTube, Video, Podcast, Tweet, Thought, Lecture).
- Lecture system with validated pickers for Courses, Units, and People.
- Automatic metadata fetching (ISBN, DOI, oEmbed) for supported sources.
- Full documentation split into multiple files inside `99 - Meta/01 - Documentation/`.
- Documented CSS snippets (planned, not yet implemented): Notebook Backgrounds, Daily Note Themes, Colored Sidebar Items, General Tweaks.
- MIT‑style license replaced with **CC BY‑NC‑SA 4.0** (added in commit `853f87c`).

### Changed
- Converted all internal wikilinks to relative Markdown paths for better GitHub compatibility (`e085e7d`).

### Fixed
- Preserved folder structure with `.gitkeep` files.
- Merged and cleaned up repository history.
- Clarified CSS snippets: Not yet implemented but planned in short term.

### Removed
- None.

---

[Unreleased]: https://github.com/tenebrishv/shadowvault-setup/compare/v2.18.0...HEAD
[2.18.0]: https://github.com/tenebrishv/shadowvault-setup/compare/v2.17.1...v2.18.0
[2.17.1]: https://github.com/tenebrishv/shadowvault-setup/compare/v2.17.0...v2.17.1
[2.17.0]: https://github.com/tenebrishv/shadowvault-setup/compare/v2.16.0...v2.17.0
[2.16.0]: https://github.com/tenebrishv/shadowvault-setup/compare/v2.15.0...v2.16.0
[2.15.0]: https://github.com/tenebrishv/shadowvault-setup/compare/v2.14.0...v2.15.0
[2.14.0]: https://github.com/tenebrishv/shadowvault-setup/compare/v2.13.0...v2.14.0
[2.13.0]: https://github.com/tenebrishv/shadowvault-setup/compare/v2.12.0...v2.13.0
[2.12.0]: https://github.com/tenebrishv/shadowvault-setup/compare/v2.11.1...v2.12.0
[2.11.1]: https://github.com/tenebrishv/shadowvault-setup/compare/v2.11.0...v2.11.1
[2.11.0]: https://github.com/tenebrishv/shadowvault-setup/compare/v2.10.0...v2.11.0
[2.10.0]: https://github.com/tenebrishv/shadowvault-setup/compare/v2.9.0...v2.10.0
[2.9.0]: https://github.com/tenebrishv/shadowvault-setup/compare/v2.8.0...v2.9.0
[2.8.0]: https://github.com/tenebrishv/shadowvault-setup/releases/tag/v2.8.0
[2.7.0]: https://github.com/tenebrishv/shadowvault-setup/releases/tag/v2.7.0
[2.6.0]: https://github.com/tenebrishv/shadowvault-setup/releases/tag/v2.6.0
[2.4.0]: https://github.com/tenebrishv/shadowvault-setup/releases/tag/v2.4.0
[2.3.0]: https://github.com/tenebrishv/shadowvault-setup/releases/tag/v2.3.0
[2.2.0]: https://github.com/tenebrishv/shadowvault-setup/releases/tag/v2.2.0
[2.1.0]: https://github.com/tenebrishv/shadowvault-setup/releases/tag/v2.1.0
[2.0.0]: https://github.com/tenebrishv/shadowvault-setup/releases/tag/v2.0.0
[1.0.0]: https://github.com/tenebrishv/shadowvault-setup/releases/tag/v1.0.0

