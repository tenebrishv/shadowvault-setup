// SPDX-License-Identifier: AGPL-3.0-only
/*
 * Parity + contract matrix for the two framework updaters (issue #14, ADR 0002).
 *
 *   node --test "99 - Meta/04 - Tooling/updaterParity.test.mjs"
 *
 * Each scenario runs BOTH updaters (update-vault.ps1 under pwsh — and Windows
 * PowerShell 5.1 when present — and update-vault.sh under Git Bash on Windows, the
 * system bash elsewhere) against
 * IDENTICAL local fixtures, then asserts two things:
 *   1. PARITY  — every implementation produced the same observable outcome
 *      (vault tree, backups, config stash, normalized report, written manifest).
 *   2. ABSOLUTE — that shared outcome is the RIGHT one for the scenario (the
 *      modified core file really was backed up, the deleted file really is gone,
 *      a dry run really wrote nothing, ...).
 * Parity alone could pass on two identically-wrong updaters; the absolute checks
 * close that. See the harness library for how outcomes are captured/normalized.
 *
 * Plus the release side: the REAL generate-manifest.ps1 runs in a CRLF checkout
 * and its manifest must describe the committed bytes, which is what ships. Its
 * output also feeds the REAL update-vault.sh manifest parser and must round-trip.
 */

import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { mkdirSync, writeFileSync, readFileSync, existsSync } from "node:fs";
import {
  detectEnv, implementations, makeScratch, cleanup,
  buildVault, buildEmptyVault, editFile, buildReleaseZip,
  runUpdater, snapshotVault, toBash, toWin, sha256,
  buildReleaseRepo, commitAll, committedFiles, zipFiles, runPs, git, selectBash,
  GENERATE_MANIFEST, CHECK_RELEASE, SH, MANIFEST_NAME, BACKUP_ROOT,
} from "./updaterParityHarness.mjs";

let SCRATCH;
before(() => { detectEnv(); SCRATCH = makeScratch(); });
after(() => { if (SCRATCH) cleanup(SCRATCH); });

// --- shared fixture content -------------------------------------------------
// A small framework file set spanning every branch of the merge: two classes
// (core/config), a tooling-prefixed file (processed last), a removable file
// (deletion), and a path with spaces/parens/ampersand (stresses the bash
// grep -F path matching).
function baseFiles({ coreV = "v1", hotkeys = '{"k":1}\n', withRemovable = true } = {}) {
  const files = [
    { path: "99 - Meta/00 - Templates/(TEMPLATE) Core.md", class: "core", content: `# Core template ${coreV}\n` },
    { path: "99 - Meta/00 - Templates/(TEMPLATE) A & B (x).md", class: "core", content: "amp & paren (stable)\n" },
    { path: "08 - Nexus/Dashboard.md", class: "core", content: "dashboard\n" },
    { path: ".obsidian/app.json", class: "config", content: '{"a":1}\n' },
    { path: ".obsidian/hotkeys.json", class: "config", content: hotkeys },
    { path: "99 - Meta/04 - Tooling/dummy-tool.txt", class: "core", content: "tool stable\n" },
  ];
  if (withRemovable) {
    files.push({ path: "99 - Meta/00 - Templates/(TEMPLATE) Removable.md", class: "core", content: "removable\n" });
  }
  return files;
}

const CORE = "99 - Meta/00 - Templates/(TEMPLATE) Core.md";
const REMOVABLE = "99 - Meta/00 - Templates/(TEMPLATE) Removable.md";
const HOTKEYS = ".obsidian/hotkeys.json";
let scenarioSeq = 0;

// Runs one scenario under every implementation on identical fresh vault copies,
// asserts cross-implementation parity, and returns the reference snapshot plus
// the per-implementation vault dirs (for a literal diff -r where wanted).
function runScenario(name, { buildInto, zip, dryRun = false, force = false, expectStatus = 0 }) {
  const dir = join(SCRATCH, `s${scenarioSeq++}-${name}`);
  mkdirSync(dir, { recursive: true });
  const impls = implementations();
  const runs = [];
  for (const impl of impls) {
    const vault = join(dir, impl.name.replace(/[^\w.]+/g, "_"));
    mkdirSync(vault, { recursive: true });
    buildInto(vault);
    const res = runUpdater(impl, { vault, zip, dryRun, force });
    assert.equal(res.status, expectStatus,
      `${name}: ${impl.name} exited ${res.status}\nstderr:\n${res.stderr}\nstdout:\n${res.stdout}`);
    runs.push({ impl, vault, res, snap: snapshotVault(vault, res.stdout) });
  }
  // Parity: every implementation matches the first on every observable field.
  const ref = runs[0];
  for (const r of runs.slice(1)) {
    for (const field of ["tree", "backups", "stashedConfig", "writtenReport", "reportedBlock", "manifestVersion"]) {
      assert.deepEqual(r.snap[field], ref.snap[field],
        `${name}: ${r.impl.name} diverges from ${ref.impl.name} on "${field}"`);
    }
  }
  return { ref: ref.snap, runs };
}

// ---------------------------------------------------------------------------
// Scenario matrix (issue #14 story 4).
// ---------------------------------------------------------------------------

test("bootstrap: empty vault + release -> everything added, no backups", () => {
  const release = baseFiles({ coreV: "v2" });
  const zip = buildReleaseZip(SCRATCH, "2.1.0", release);
  const { ref, runs } = runScenario("bootstrap", { buildInto: buildEmptyVault, zip });

  assert.equal(ref.manifestVersion, "2.1.0");
  assert.deepEqual(ref.backups, {}, "bootstrap must create no backups");
  // Every framework file plus the manifest is present.
  for (const f of release) assert.ok(ref.tree[f.path], `missing ${f.path}`);
  assert.ok(ref.tree[MANIFEST_NAME]);
  assert.match(ref.reportedBlock, /## Added \(7\)/);

  // Story 6: literal diff -r between the pwsh and bash bootstrap results.
  const ps = runs.find((r) => r.impl.kind === "ps");
  const bash = runs.find((r) => r.impl.kind === "bash");
  const d = spawnSync(bash.impl.exe, ["-c", `diff -r "${toBash(ps.vault)}" "${toBash(bash.vault)}"`], { encoding: "utf8" });
  assert.equal(d.stdout.trim(), "", `pwsh vs bash bootstrap trees differ:\n${d.stdout}`);
  assert.equal(d.status, 0);
});

test("clean update: unmodified core changed + a file deleted, no backups", () => {
  const zip = buildReleaseZip(SCRATCH, "2.1.0", baseFiles({ coreV: "v2", withRemovable: false }));
  const { ref } = runScenario("clean-update", {
    buildInto: (v) => buildVault(v, "2.0.0", baseFiles({ coreV: "v1" })),
    zip,
  });
  assert.equal(ref.manifestVersion, "2.1.0");
  assert.deepEqual(ref.backups, {}, "nothing was user-modified -> no backups");
  assert.equal(ref.tree[REMOVABLE], undefined, "removed-from-framework file must be deleted");
  assert.match(ref.reportedBlock, /## Updated \(1\)/);
  assert.match(ref.reportedBlock, /## Deleted \(removed from framework\) \(1\)/);
  assert.match(ref.reportedBlock, /Core\.md/);
});

test("user-modified core: backed up AND overwritten", () => {
  const release = baseFiles({ coreV: "v2" });
  const zip = buildReleaseZip(SCRATCH, "2.1.0", release);
  const { ref } = runScenario("modified-core", {
    buildInto: (v) => {
      buildVault(v, "2.0.0", baseFiles({ coreV: "v1" }));
      editFile(v, CORE, "# Core template USER EDIT\n"); // user diverges from installed
    },
    zip,
  });
  // Backed up copy holds the USER's version; disk now holds the RELEASE version.
  const backupKeys = Object.keys(ref.backups).filter((k) => k.endsWith("Core.md"));
  assert.equal(backupKeys.length, 1, "user-modified core must be backed up exactly once");
  const releaseCoreHash = snapHashOf(release, CORE);
  assert.equal(ref.tree[CORE], releaseCoreHash, "disk core must be the release version");
  assert.match(ref.reportedBlock, /## Updated \(1\)/);
  assert.match(ref.reportedBlock, /## Backed up before overwrite \(1\)/);
});

test("user-modified config: kept local, new version stashed under _new-config", () => {
  const release = baseFiles({ coreV: "v1", hotkeys: '{"k":2}\n' });
  const zip = buildReleaseZip(SCRATCH, "2.1.0", release);
  const userHotkeys = '{"USER":true}\n';
  const { ref } = runScenario("modified-config", {
    buildInto: (v) => {
      buildVault(v, "2.0.0", baseFiles({ coreV: "v1", hotkeys: '{"k":1}\n' }));
      editFile(v, HOTKEYS, userHotkeys); // user diverges on a config file
    },
    zip,
  });
  assert.equal(ref.tree[HOTKEYS], hashStr(userHotkeys), "config file must keep the user's version on disk");
  assert.equal(ref.stashedConfig.length, 1, "release config must be stashed under _new-config");
  const stashKey = ref.stashedConfig[0];
  assert.equal(ref.backups[stashKey], hashStr('{"k":2}\n'), "stash must hold the release version");
  assert.match(ref.reportedBlock, /## Kept your local version \(config\) \(1\)/);
});

test("older release without --force: skipped, zero writes", () => {
  const zip = buildReleaseZip(SCRATCH, "1.0.0", baseFiles({ coreV: "v0" }));
  const { ref, runs } = runScenario("older-skip", {
    buildInto: (v) => buildVault(v, "2.0.0", baseFiles({ coreV: "v2" })),
    zip,
  });
  assert.equal(ref.manifestVersion, "2.0.0", "installed version must be untouched");
  assert.deepEqual(ref.backups, {});
  assert.equal(ref.reportedBlock, null, "a skip writes no report");
  for (const r of runs) assert.match(r.res.stdout, /Already up to date/);
});

test("older release WITH --force: applied (downgrade)", () => {
  const zip = buildReleaseZip(SCRATCH, "1.0.0", baseFiles({ coreV: "v0" }));
  const { ref } = runScenario("force-downgrade", {
    buildInto: (v) => buildVault(v, "2.0.0", baseFiles({ coreV: "v2" })),
    zip,
    force: true,
  });
  assert.equal(ref.manifestVersion, "1.0.0", "forced downgrade must rewrite the manifest");
  assert.equal(ref.tree[CORE], hashStr("# Core template v0\n"), "core must be the (older) release version");
  assert.deepEqual(ref.backups, {}, "unmodified files are overwritten without backup");
});

test("dry run: reports the change but writes nothing", () => {
  const zip = buildReleaseZip(SCRATCH, "2.1.0", baseFiles({ coreV: "v2" }));
  const userCore = "# Core template USER EDIT\n";
  const { ref } = runScenario("dry-run", {
    buildInto: (v) => {
      buildVault(v, "2.0.0", baseFiles({ coreV: "v1" }));
      editFile(v, CORE, userCore);
    },
    zip,
    dryRun: true,
  });
  assert.equal(ref.manifestVersion, "2.0.0", "dry run must not advance the installed version");
  assert.equal(ref.tree[CORE], hashStr(userCore), "dry run must leave the user's file untouched");
  assert.deepEqual(ref.backups, {}, "dry run must create no backup dir");
  assert.match(ref.reportedBlock, /DRY RUN - nothing was changed/);
  assert.match(ref.reportedBlock, /## Backed up before overwrite \(1\)/);
});

test("re-run of the same release: idempotent, second run is a no-op", () => {
  const release = baseFiles({ coreV: "v2" });
  const zip = buildReleaseZip(SCRATCH, "2.1.0", release);
  const impls = implementations();
  const dir = join(SCRATCH, `s${scenarioSeq++}-rerun`);
  for (const impl of impls) {
    const vault = join(dir, impl.name.replace(/[^\w.]+/g, "_"));
    mkdirSync(vault, { recursive: true });
    buildVault(vault, "2.0.0", baseFiles({ coreV: "v1" }));
    const first = runUpdater(impl, { vault, zip });
    assert.equal(first.status, 0, `${impl.name} first run failed:\n${first.stderr}`);
    const afterFirst = snapshotVault(vault, first.stdout);
    const second = runUpdater(impl, { vault, zip });
    assert.equal(second.status, 0);
    assert.match(second.stdout, /Already up to date/, `${impl.name}: second run should be a no-op`);
    const afterSecond = snapshotVault(vault, second.stdout);
    assert.deepEqual(afterSecond.tree, afterFirst.tree, `${impl.name}: second run mutated the vault`);
  }
});

// ---------------------------------------------------------------------------
// Manifest-format contract (issue #14 story 5): the REAL generator's output,
// fed to the REAL bash parser, round-trips every entry (path, sha256, class).
// ---------------------------------------------------------------------------

test("manifest format contract: generate-manifest.ps1 output round-trips through update-vault.sh parser", () => {
  const { pwsh } = detectEnv();
  const bash = implementations().find((i) => i.kind === "bash").exe;
  // A tree that hits the generator's include-list across both classes, with a
  // spaces/paren/ampersand path to stress the sed-based parser.
  const mini = releaseRepo("contract", { "CHANGELOG.md": "## [3.4.5]\n" });
  const gen = runPs(pwsh, GENERATE_MANIFEST, ["-VaultPath", toWin(mini), "-Version", "3.4.5"]);
  assert.equal(gen.status, 0, `generator failed:\n${gen.output}`);
  const manifestPath = join(mini, MANIFEST_NAME);

  // Canonical entries via a tolerant JSON parse of the generator's output.
  const fromJson = readManifest(mini).files
    .map((f) => `${f.path}\t${f.sha256}\t${f.class}`)
    .sort();

  // The REAL parser: source update-vault.sh (its main() is guarded, so sourcing
  // only defines functions) and call manifest_lines on the same file.
  const parsed = spawnSync(bash,
    ["-c", `source "${toBash(SH)}"; manifest_lines "${toBash(manifestPath)}"`],
    { encoding: "utf8" });
  assert.equal(parsed.status, 0, `bash parser failed:\n${parsed.stderr}`);
  const fromBash = parsed.stdout.replace(/\r\n/g, "\n").split("\n").filter(Boolean).sort();

  assert.ok(fromJson.length >= 6, `expected several entries, got ${fromJson.length}`);
  assert.deepEqual(fromBash, fromJson, "bash parser did not round-trip the generator's manifest entries");
});

// ---------------------------------------------------------------------------
// Failed copies: neither updater may touch a user's file it could not back up,
// and a run that could not finish must not claim it did.
// ---------------------------------------------------------------------------

test("backup fails: the user's file is not overwritten and the run fails", () => {
  const zip = buildReleaseZip(SCRATCH, "2.1.0", baseFiles({ coreV: "v2" }));
  const userCore = "# Core template USER EDIT\n";
  const { ref, runs } = runScenario("backup-fails", {
    buildInto: (v) => {
      buildVault(v, "2.0.0", baseFiles({ coreV: "v1" }));
      editFile(v, CORE, userCore);
      editFile(v, BACKUP_ROOT, "a file where the backup folder should go\n");
    },
    zip,
    expectStatus: 1,
  });
  assert.equal(ref.tree[CORE], hashStr(userCore), "the user's edit must survive");
  assert.equal(ref.manifestVersion, "2.0.0", "the version must not advance");
  for (const r of runs) assert.doesNotMatch(r.res.stdout, /Updated to/);
});

test("deleting a modified file whose backup fails: the file stays", () => {
  const zip = buildReleaseZip(SCRATCH, "2.1.0", baseFiles({ withRemovable: false }));
  const { ref } = runScenario("delete-backup-fails", {
    buildInto: (v) => {
      buildVault(v, "2.0.0", baseFiles());
      editFile(v, REMOVABLE, "USER EDIT\n");
      editFile(v, BACKUP_ROOT, "a file where the backup folder should go\n");
    },
    zip,
    expectStatus: 1,
  });
  assert.equal(ref.tree[REMOVABLE], hashStr("USER EDIT\n"), "the user's edit must survive");
  assert.equal(ref.manifestVersion, "2.0.0");
});

test("stashing the new config fails: the run fails", () => {
  const zip = buildReleaseZip(SCRATCH, "2.1.0", baseFiles({ hotkeys: '{"k":2}\n' }));
  const { ref } = runScenario("stash-fails", {
    buildInto: (v) => {
      buildVault(v, "2.0.0", baseFiles());
      editFile(v, HOTKEYS, '{"USER":true}\n');
      editFile(v, BACKUP_ROOT, "a file where the backup folder should go\n");
    },
    zip,
    expectStatus: 1,
  });
  assert.equal(ref.tree[HOTKEYS], hashStr('{"USER":true}\n'));
  assert.equal(ref.manifestVersion, "2.0.0");
});

test("install fails: the run fails and the version does not advance", () => {
  const zip = buildReleaseZip(SCRATCH, "2.1.0", baseFiles());
  const { ref } = runScenario("install-fails", {
    buildInto: (v) => {
      buildVault(v, "2.0.0", baseFiles().filter((f) => !f.path.startsWith("08 - Nexus/")));
      editFile(v, "08 - Nexus", "a file where a framework folder should go\n");
    },
    zip,
    expectStatus: 1,
  });
  assert.equal(ref.manifestVersion, "2.0.0");
});

// The scenarios above fail at mkdir. Here only `cp` fails, which needs a stand-in
// on PATH, so it covers the bash updater alone.
for (const [what, pattern] of [["backup", "*Backups*"], ["framework file", "*Core.md"], ["manifest", `*vault/${MANIFEST_NAME}`]]) {
  test(`bash updater: cp of the ${what} fails -> the run fails`, () => {
    const bash = implementations().find((i) => i.kind === "bash");
    const dir = join(SCRATCH, `s${scenarioSeq++}-cp-fails`);
    const vault = join(dir, "vault");
    const userCore = "# Core template USER EDIT\n";
    buildVault(vault, "2.0.0", baseFiles({ coreV: "v1" }));
    editFile(vault, CORE, userCore);
    // BASH_ENV is sourced by the non-interactive shell, on every platform.
    const shim = join(dir, "shim.sh");
    writeFileSync(shim,
      `cp() { local last; for last in "$@"; do :; done; case "$last" in ${pattern.replace(/ /g, "\\ ")}) return 1 ;; esac; command cp "$@"; }\n`);
    const res = runUpdater(bash, {
      vault, zip: buildReleaseZip(SCRATCH, "2.1.0", baseFiles({ coreV: "v2" })),
      env: { BASH_ENV: toBash(shim) },
    });
    assert.equal(res.status, 1, `exited ${res.status}\n${res.stdout}`);
    assert.doesNotMatch(res.stdout, /Updated to/);
    const snap = snapshotVault(vault, res.stdout);
    assert.equal(snap.manifestVersion, "2.0.0");
    if (what === "backup") assert.equal(snap.tree[CORE], hashStr(userCore), "the user's edit must survive");
  });
}

// ---------------------------------------------------------------------------
// Self-update: bash reads a script as it runs it, so replacing update-vault.sh
// with a longer file makes the running shell carry on into the new file's tail.
// ---------------------------------------------------------------------------

test("bash updater replacing itself: nothing from the new script's tail runs", () => {
  const bash = implementations().find((i) => i.kind === "bash");
  const dir = join(SCRATCH, `s${scenarioSeq++}-self-update`);
  const vault = join(dir, "vault");
  const self = "99 - Meta/04 - Tooling/update-vault.sh";
  const current = readFileSync(SH, "utf8");
  const withSelf = (content) => [...baseFiles(), { path: self, class: "core", content }];
  buildVault(vault, "2.0.0", withSelf(current));
  const zip = buildReleaseZip(SCRATCH, "2.1.0", withSelf(current + "echo TAIL RAN\nexit 7\n".repeat(50)));
  const res = runUpdater(bash, { vault, zip, script: join(vault, self) });
  assert.equal(res.status, 0, `exited ${res.status}\n${res.stderr}`);
  assert.doesNotMatch(res.stdout, /TAIL RAN/);
});

test("update-vault.sh is no longer than the updaters that will install it", () => {
  // Releases up to 2.18.0 lack the protection tested above, and it is their
  // updater that installs this file. They resume reading at their own length,
  // so anything past the shortest of them would run as stray commands. The limit
  // can go once updating from 2.18.0 or older no longer matters.
  const shortestShipped = 15549; // 2.3.0 to 2.10.0
  const size = readFileSync(SH).length;
  assert.ok(size <= shortestShipped, `${size} bytes, limit ${shortestShipped}`);
});

// ---------------------------------------------------------------------------
// What the manifest describes: the commit that ships, not the working copy.
// ---------------------------------------------------------------------------

const BINARY = Buffer.from([...Array(256).keys(), 0x0d, 0x0a, 0x0a, 0x0d, 0x1a, 0xff, 0xfe]);
const PICTURE = "99 - Meta/00 - Templates/pixel.png";
const TEMPLATE = "99 - Meta/00 - Templates/(TEMPLATE) Contract & Test.md";
const ACCENTED = "99 - Meta/00 - Templates/Ñandú.md";

// A committed vault whose working copy is a CRLF checkout.
function releaseRepo(name, extra = {}) {
  const dir = join(SCRATCH, `s${scenarioSeq++}-repo-${name}`);
  buildReleaseRepo(dir);
  const files = {
    [TEMPLATE]: "x\n",
    [PICTURE]: BINARY,
    "08 - Nexus/Board.md": "y\n",
    "README.md": "readme\n",
    "CHANGELOG.md": "## [Unreleased]\n\n## [2.0.0]\n",
    "LICENSE": "lic\n",
    ".obsidian/app.json": '{"a":1}\n',
    ".obsidian/hotkeys.json": '{"k":1}\n',
    "07 - Attachments/.gitkeep": "",
    "00 - Inbox/A note.md": "user content\n",
    ...extra,
  };
  for (const [path, content] of Object.entries(files)) writeCheckout(dir, path, content);
  commitAll(dir);
  return dir;
}
function writeCheckout(dir, path, content) {
  writeFileDeep(join(dir, path), Buffer.isBuffer(content) ? content : content.replace(/\n/g, "\r\n"));
}
function readManifest(dir) {
  return JSON.parse(readFileSync(join(dir, MANIFEST_NAME), "utf8"));
}
function manifestHashes(dir) {
  return Object.fromEntries(readManifest(dir).files.map((f) => [f.path, f.sha256]));
}
const powershells = () => implementations().filter((i) => i.kind === "ps");
const generate = (exe, repo, ...args) => runPs(exe, GENERATE_MANIFEST, ["-VaultPath", toWin(repo), ...args]);

test("generator in a CRLF checkout: hashes are those of the committed blobs", () => {
  const repo = releaseRepo("crlf", { [ACCENTED]: "accented\n" });
  const expected = Object.fromEntries(committedFiles(repo)
    .filter((f) => f.path !== "00 - Inbox/A note.md").map((f) => [f.path, sha256(f.content)]));
  for (const { name, exe } of powershells()) {
    const gen = generate(exe, repo);
    assert.equal(gen.status, 0, `${name}:\n${gen.output}`);
    assert.deepEqual(manifestHashes(repo), expected, name);
    const manifest = readManifest(repo);
    assert.equal(manifest.version, "2.0.0", "version comes from the newest CHANGELOG heading");
    const config = manifest.files.filter((f) => f.class === "config").map((f) => f.path);
    assert.deepEqual(config, [".obsidian/app.json", ".obsidian/hotkeys.json"]);
  }
});

test("generator with uncommitted framework content: refuses, unless told which content to use", () => {
  const plugin = ".obsidian/plugins/untracked-plugin/main.js";
  for (const { name, exe } of powershells()) {
    const repo = releaseRepo("dirty");
    writeCheckout(repo, "CHANGELOG.md", "## [2.1.0]\n");
    writeCheckout(repo, plugin, "untracked\n");
    writeCheckout(repo, "00 - Inbox/Another note.md", "not framework\n");

    const refused = generate(exe, repo, "-Version", "2.1.0");
    assert.notEqual(refused.status, 0, `${name} must refuse:\n${refused.output}`);
    assert.match(refused.output, /CHANGELOG\.md/);
    assert.match(refused.output, /untracked-plugin/);
    assert.doesNotMatch(refused.output, /Another note/, "user notes are irrelevant to a release");
    assert.ok(!existsSync(join(repo, MANIFEST_NAME)), "a refusal writes nothing");

    // An explicit ref is an answer: the difference is reported, not shipped.
    const byRef = generate(exe, repo, "-Version", "2.1.0", "-Ref", "HEAD");
    assert.equal(byRef.status, 0, `${name}:\n${byRef.output}`);
    assert.match(byRef.output, /CHANGELOG\.md/);
    assert.equal(manifestHashes(repo)[plugin], undefined);
    assert.equal(manifestHashes(repo)["CHANGELOG.md"], hashStr("## [Unreleased]\n\n## [2.0.0]\n"));

    // -Staged describes the commit about to be made, so the manifest can be part of it.
    git(repo, "add", "CHANGELOG.md");
    const staged = generate(exe, repo, "-Staged");
    assert.equal(staged.status, 0, `${name}:\n${staged.output}`);
    assert.match(staged.output, /untracked-plugin/);
    assert.equal(readManifest(repo).version, "2.1.0");
    assert.equal(manifestHashes(repo)["CHANGELOG.md"], hashStr("## [2.1.0]\n"));
    assert.equal(manifestHashes(repo)[plugin], undefined);
  }
});

test("generator -OutPath: writes there and leaves the vault's manifest alone", () => {
  const repo = releaseRepo("outpath");
  const out = join(SCRATCH, "elsewhere.json");
  const gen = generate(detectEnv().pwsh, repo, "-OutPath", toWin(out));
  assert.equal(gen.status, 0, gen.output);
  assert.equal(JSON.parse(readFileSync(out, "utf8")).version, "2.0.0");
  assert.ok(!existsSync(join(repo, MANIFEST_NAME)));
});

test("generator outside a git repository: refuses", () => {
  const dir = join(SCRATCH, "not-a-repo");
  writeFileDeep(join(dir, "README.md"), "readme\n");
  const gen = generate(detectEnv().pwsh, dir, "-Version", "1.0.0");
  assert.notEqual(gen.status, 0);
  assert.match(gen.output, /git repository/);
});

test("two real releases cut from a CRLF checkout: untouched files update without backups", () => {
  const repo = releaseRepo("releases");
  const { pwsh } = detectEnv();
  const cut = (version) => {
    const gen = generate(pwsh, repo, "-Version", version);
    assert.equal(gen.status, 0, gen.output);
    commitAll(repo, `Cut ${version}`);
    return committedFiles(repo);
  };
  const v1 = cut("2.0.0");
  writeCheckout(repo, TEMPLATE, "x2\n");
  writeCheckout(repo, ".obsidian/hotkeys.json", '{"k":2}\n');
  commitAll(repo);
  const v2 = cut("2.1.0");

  const { ref } = runScenario("real-releases", {
    buildInto: (v) => { for (const f of v1) writeFileDeep(join(v, f.path), f.content); },
    zip: zipFiles(join(SCRATCH, "real-2.1.0.zip"), v2),
  });
  assert.equal(ref.manifestVersion, "2.1.0");
  assert.deepEqual(ref.backups, {}, "nothing was user-modified");
  assert.equal(ref.tree[HOTKEYS], hashStr('{"k":2}\n'), "an untouched config file must get the new version");
  assert.match(ref.reportedBlock, /## Updated \(2\)/);
});

// ---------------------------------------------------------------------------
// check-release-zip.ps1: the last look at a release before adopters get it.
// ---------------------------------------------------------------------------

test("check-release-zip: accepts a matching zip, names every mismatch otherwise", () => {
  const repo = releaseRepo("check");
  assert.equal(generate(detectEnv().pwsh, repo).status, 0);
  commitAll(repo, "Cut 2.0.0");
  const files = committedFiles(repo);
  const zip = (name, list) => toWin(zipFiles(join(SCRATCH, `check-${name}.zip`), list));

  const good = zip("good", files);
  // The v2.18.0 defect: hashes of the CRLF copy, LF bytes in the zip.
  const crlfHash = sha256(Buffer.from("x\r\n"));
  const crlf = zip("crlf", files.map((f) => f.path !== MANIFEST_NAME ? f
    : { ...f, content: f.content.toString("utf8").replace(hashStr("x\n"), crlfHash) }));
  const missing = zip("missing", files.filter((f) => f.path !== PICTURE));
  const noManifest = zip("no-manifest", files.filter((f) => f.path !== MANIFEST_NAME));

  for (const { name, exe } of powershells()) {
    const check = (z) => runPs(exe, CHECK_RELEASE, ["-ZipPath", z]);
    const ok = check(good);
    assert.equal(ok.status, 0, `${name}:\n${ok.output}`);
    const mismatch = check(crlf);
    assert.equal(mismatch.status, 1, `${name}:\n${mismatch.output}`);
    assert.ok(mismatch.output.includes(TEMPLATE), mismatch.output);
    const gap = check(missing);
    assert.equal(gap.status, 1, `${name}:\n${gap.output}`);
    assert.ok(gap.output.includes(PICTURE), gap.output);
    assert.equal(check(noManifest).status, 1, name);
  }
});

// ---------------------------------------------------------------------------
// The harness's own platform choices, for the platforms this run is not on.
// ---------------------------------------------------------------------------

test("bash selection: Git Bash on Windows, the system bash elsewhere", () => {
  const probe = (table) => (p) => table[p] ?? null;
  const gitBash = "C:/Program Files/Git/bin/bash.exe";
  assert.equal(selectBash("win32", probe({ [gitBash]: "MINGW64_NT-10.0", bash: "Linux" })), gitBash);
  assert.equal(selectBash("win32", probe({ bash: "MSYS_NT-10.0" })), "bash");
  assert.equal(selectBash("win32", probe({ bash: "Linux" })), null, "WSL must be refused on Windows");
  assert.equal(selectBash("darwin", probe({ "/bin/bash": "Darwin", bash: "Darwin" })), "/bin/bash");
  assert.equal(selectBash("linux", probe({ "/bin/bash": "Linux" })), "/bin/bash");
  assert.equal(selectBash("linux", probe({ bash: "Linux" })), "bash", "no /bin/bash (NixOS)");
  assert.equal(selectBash("linux", probe({})), null);
});

test("path translation: only on Windows", () => {
  assert.equal(toWin("C:/a b/c", "win32"), "C:\\a b\\c");
  assert.equal(toBash("C:\\a b\\c", "win32"), "/c/a b/c");
  for (const platform of ["darwin", "linux"]) {
    assert.equal(toWin("/tmp/a b", platform), "/tmp/a b");
    assert.equal(toBash("/tmp/a b", platform), "/tmp/a b");
  }
});

// --- tiny helpers -----------------------------------------------------------
function hashStr(s) {
  return sha256(Buffer.from(s));
}
function snapHashOf(files, path) {
  return sha256(Buffer.from(files.find((x) => x.path === path).content));
}
function writeFileDeep(fullPath, content) {
  mkdirSync(join(fullPath, ".."), { recursive: true });
  writeFileSync(fullPath, content);
}
