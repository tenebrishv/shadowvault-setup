# SPDX-License-Identifier: AGPL-3.0-only
<#
.SYNOPSIS
Generates framework-manifest.json at the vault root — the authoritative list of
framework-owned files (with SHA-256 hashes) that update-vault.ps1/.sh may touch.

.DESCRIPTION
Dev-machine-only tool, run as part of cutting a release (see the release checklist
in 99 - Meta/01 - Documentation/UPDATING.md). The include-list below is the single
source of truth for what counts as "framework" vs user content.

Paths and hashes come from git blobs, never from the working copy: GitHub builds
the release zip from the commit, and a Windows checkout can hold CRLF where the
commit holds LF. By default it describes HEAD, and refuses to run while framework
files have uncommitted changes, because the manifest would leave those out. Either
commit first, or say which content is meant with -Staged or -Ref.

File classes:
  core   — framework machinery; the updater backs up user-modified copies, then overwrites.
  config — user-adjustable settings (.obsidian json/css); the updater never overwrites
           a user-modified copy, it keeps the local file and reports it.

.EXAMPLE
powershell -File "99 - Meta/04 - Tooling/generate-manifest.ps1" -Version 2.3.0
Describe HEAD.

.EXAMPLE
powershell -File "99 - Meta/04 - Tooling/generate-manifest.ps1" -Version 2.3.0 -Staged
Describe the staged content, so the manifest can go into the same commit as it.
#>
[CmdletBinding()]
param(
    # Version to stamp into the manifest. Defaults to the newest dated
    # "## [X.Y.Z]" heading in CHANGELOG.md.
    [string]$Version,
    # Vault root. Defaults to two levels above this script.
    [string]$VaultPath,
    # Commit, tag or tree to describe. Naming one also accepts that uncommitted
    # changes are left out; they are listed as a warning.
    [string]$Ref,
    # Describe the git index: the commit about to be made. Unstaged changes are
    # left out and listed as a warning.
    [switch]$Staged,
    # Where to write. Defaults to framework-manifest.json at the vault root.
    [string]$OutPath
)

$ErrorActionPreference = 'Stop'
$ManifestName = 'framework-manifest.json'

if ($Staged -and $Ref) { throw 'Use either -Staged or -Ref, not both.' }
if (-not $VaultPath) {
    $VaultPath = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
}
$VaultPath = (Resolve-Path -LiteralPath $VaultPath).Path
if (-not $OutPath) { $OutPath = Join-Path $VaultPath $ManifestName }
$OutPath = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($OutPath)

# --- Git access --------------------------------------------------------------
# Git's output is read as raw bytes: a PowerShell pipeline decodes native output
# as text, which corrupts binary blobs and non-ASCII paths.
$Utf8 = New-Object System.Text.UTF8Encoding($false)

function Start-Git([string]$arguments, [bool]$withInput) {
    $info = New-Object System.Diagnostics.ProcessStartInfo
    $info.FileName = 'git'
    # core.safecrlf only silences line-ending warnings from the diffs below.
    $info.Arguments = "-c core.safecrlf=false $arguments"
    $info.WorkingDirectory = $VaultPath
    $info.UseShellExecute = $false
    $info.RedirectStandardOutput = $true
    $info.RedirectStandardInput = $withInput
    return [System.Diagnostics.Process]::Start($info)
}

function Read-GitBytes([string]$arguments) {
    $process = Start-Git $arguments $false
    $buffer = New-Object System.IO.MemoryStream
    $process.StandardOutput.BaseStream.CopyTo($buffer)
    $process.WaitForExit()
    if ($process.ExitCode -ne 0) { throw "git $arguments failed (exit code $($process.ExitCode))" }
    return , $buffer.ToArray()
}

function Read-GitText([string]$arguments) {
    return $Utf8.GetString((Read-GitBytes $arguments))
}

# For -z output: NUL-separated, so no path is ever quoted.
function Read-GitList([string]$arguments) {
    return @((Read-GitText $arguments).Split([char]0) | Where-Object { $_ })
}

# Not just any folder inside a repository: a plain copy of the vault nested in
# another repository would otherwise be described by that repository.
$isRepoRoot = $false
if (Test-Path -LiteralPath (Join-Path $VaultPath '.git')) {
    $isRepoRoot = -not (Read-GitText 'rev-parse --show-prefix').Trim()
}
if (-not $isRepoRoot) {
    throw "The manifest is built from committed content, and $VaultPath is not the root of a git repository."
}

if ($Staged) {
    $source = 'the staged content'
    $tree = (Read-GitText 'write-tree').Trim()
} else {
    $source = $Ref
    if (-not $source) { $source = 'HEAD' }
    if ($source -match '["\s]' -or $source.StartsWith('-')) { throw "Not a valid -Ref: $source" }
    $tree = (Read-GitText "rev-parse --verify `"$source^{tree}`"").Trim()
}

# path -> blob id, for everything in the tree
$blobs = @{}
foreach ($line in (Read-GitList "ls-tree -r -z --full-tree $tree")) {
    # "<mode> <type> <id>`t<path>"
    $meta, $path = $line.Split([char[]]"`t", 2)
    $mode, $type, $id = $meta.Split(' ')
    if ($type -eq 'blob' -and $mode -ne '120000') { $blobs[$path] = $id }
}

if (-not $Version) {
    if (-not $blobs.ContainsKey('CHANGELOG.md')) {
        throw "No -Version given and there is no CHANGELOG.md in $source"
    }
    $changelog = Read-GitText "cat-file blob $($blobs['CHANGELOG.md'])"
    if ($changelog -match '(?m)^## \[(\d+\.\d+\.\d+)\]') { $Version = $Matches[1] }
    if (-not $Version) { throw "Could not find a `"## [X.Y.Z]`" heading in CHANGELOG.md in $source" }
}
if ($Version -notmatch '^\d+\.\d+\.\d+$') {
    throw "Version must be X.Y.Z (got: $Version)"
}

# --- Include-list ------------------------------------------------------------
# Files the framework always ships.
$expected = [ordered]@{
    # Curated MOC dashboards (the rest of 04 - MOCS is user content)
    '04 - MOCS/Home.md' = 'core'
    '04 - MOCS/Entities.md' = 'core'
    # Root docs. LICENSE/NOTICE/THIRD-PARTY-NOTICES must ship: both our own licence
    # and the bundled plugins' licences require their notices to travel with copies.
    'README.md' = 'core'
    'CHANGELOG.md' = 'core'
    'LICENSE' = 'core'
    'NOTICE' = 'core'
    'THIRD-PARTY-NOTICES.md' = 'core'
    # .obsidian is an explicit whitelist: plugin code is core, settings are config.
    # Never shipped: workspace*.json, graph.json (view state), obsidian-git/data.json
    # (device auth/state) — all gitignored for the same reason.
    '.obsidian/app.json' = 'config'
    '.obsidian/appearance.json' = 'config'
    '.obsidian/community-plugins.json' = 'config'
    '.obsidian/core-plugins.json' = 'config'
    '.obsidian/hotkeys.json' = 'config'
    '.obsidian/templates.json' = 'config'
}

# The class of a framework file, or $null for a path the updater must not touch.
function Get-FrameworkClass([string]$path) {
    # The manifest never lists itself; the updater always replaces it last.
    if ($path -eq $ManifestName) { return $null }
    if ($expected.Contains($path)) { return $expected[$path] }
    # Folder scaffolding: content folders ship empty. .claude is agent tooling
    # whose worktrees hold full vault copies.
    if ($path -match '(^|/)\.gitkeep$' -and $path -notmatch '(^|/)\.claude/') { return 'core' }
    # 05 - Backups holds per-vault update backups, never shipped
    if ($path -like '99 - Meta/05 - Backups/*') { return $null }
    if ($path -like '99 - Meta/*' -or $path -like '08 - Nexus/*') { return 'core' }
    if ($path -match '^\.obsidian/snippets/[^/]+\.css$') { return 'config' }
    # LICENSE ships with the plugin code it covers — MIT/ISC require the
    # notice to accompany copies, GPL/AGPL require the licence text itself.
    if ($path -match '^\.obsidian/plugins/[^/]+/(main\.js|manifest\.json|styles\.css|LICENSE)$') { return 'core' }
    if ($path -match '^\.obsidian/plugins/([^/]+)/data\.json$' -and $Matches[1] -ne 'obsidian-git') { return 'config' }
    return $null
}

# relative path (forward slashes) -> class
$entries = @{}
foreach ($path in $blobs.Keys) {
    $class = Get-FrameworkClass $path
    if ($class) { $entries[$path] = $class }
}
foreach ($path in $expected.Keys) {
    if (-not $blobs.ContainsKey($path)) { Write-Warning "Include-list path missing in ${source}, skipped: $path" }
}

# --- Content the manifest would leave out ------------------------------------
$changed = @(Read-GitList "diff --name-only --no-renames --no-ext-diff -z $tree --")
$changed += @(Read-GitList 'ls-files --others --exclude-standard -z')
# A change can be staged and already undone on disk; the next commit still has it.
if (-not $Staged) { $changed += @(Read-GitList "diff --cached --name-only --no-renames --no-ext-diff -z $tree --") }
$leftOut = @($changed | Sort-Object -Unique | Where-Object { Get-FrameworkClass $_ })
if ($leftOut.Count -gt 0) {
    $list = ($leftOut | ForEach-Object { "  $_" }) -join "`n"
    if (-not $Staged -and -not $Ref) {
        Write-Host "These framework files differ from HEAD, so the manifest would not describe them:`n$list"
        Write-Host 'Commit them first; or stage what belongs to the release and pass -Staged; or pass -Ref HEAD to leave them out.'
        throw 'Uncommitted framework changes; no manifest written.'
    }
    Write-Warning "Framework files that differ from ${source}, left out as they are on disk:`n$list"
}

# --- Drift check -------------------------------------------------------------
# Tracked files intentionally not distributed to vaults:
$repoOnly = @('.gitignore', '.gitattributes', '.github/', 'CONTRIBUTING.md', $ManifestName)
foreach ($path in ($blobs.Keys | Sort-Object)) {
    if ($entries.ContainsKey($path)) { continue }
    if (-not ($repoOnly | Where-Object { $path -eq $_ -or $path -like "$_*" })) {
        Write-Warning "Tracked but NOT in manifest (framework drift?): $path"
    }
}

# --- Hash and write -----------------------------------------------------------
$sorted = [string[]]@($entries.Keys)
[Array]::Sort($sorted, [System.StringComparer]::Ordinal)

$hashes = @{}
$sha256 = [System.Security.Cryptography.SHA256]::Create()
$batch = Start-Git 'cat-file --batch' $true
$requests = $batch.StandardInput.BaseStream
$replies = $batch.StandardOutput.BaseStream

function Send-Request([string]$id) {
    $bytes = $Utf8.GetBytes("$id`n")
    $requests.Write($bytes, 0, $bytes.Length)
    $requests.Flush()
}

function Read-ReplyLine {
    $bytes = New-Object System.Collections.Generic.List[byte]
    while (($b = $replies.ReadByte()) -ne 10) {
        if ($b -lt 0) { throw 'git cat-file ended unexpectedly' }
        $bytes.Add([byte]$b)
    }
    return $Utf8.GetString($bytes.ToArray())
}

# Windows PowerShell can put a byte-order mark in front of the first line of a
# child's input. A throwaway request takes it; git answers "missing".
Send-Request 'warm-up'
Read-ReplyLine | Out-Null

foreach ($path in $sorted) {
    Send-Request $blobs[$path]
    $reply = Read-ReplyLine   # "<id> blob <size>"
    if ($reply -notmatch ' blob (\d+)$') { throw "Cannot read $path from git: $reply" }
    $content = New-Object byte[] ([int]$Matches[1])
    $offset = 0
    while ($offset -lt $content.Length) {
        $count = $replies.Read($content, $offset, $content.Length - $offset)
        if ($count -le 0) { throw "Cannot read $path from git: output ended early" }
        $offset += $count
    }
    $replies.ReadByte() | Out-Null   # newline after the content
    $hashes[$path] = -join ($sha256.ComputeHash($content) | ForEach-Object { $_.ToString('x2') })
}
$requests.Close()
$batch.WaitForExit()

$lines = New-Object System.Collections.Generic.List[string]
$lines.Add('{')
$lines.Add('  "name": "shadowvault",')
$lines.Add('  "repo": "tenebrishv/shadowvault-setup",')
$lines.Add("  `"version`": `"$Version`",")
$generated = (Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ssZ')
$lines.Add("  `"generated`": `"$generated`",")
$lines.Add('  "files": [')
for ($i = 0; $i -lt $sorted.Count; $i++) {
    $rel = $sorted[$i]
    $comma = ','
    if ($i -eq $sorted.Count - 1) { $comma = '' }
    # One entry per line, fixed key order — update-vault.sh parses this without jq.
    $lines.Add("    { `"path`": `"$rel`", `"sha256`": `"$($hashes[$rel])`", `"class`": `"$($entries[$rel])`" }$comma")
}
$lines.Add('  ]')
$lines.Add('}')

[System.IO.File]::WriteAllText($OutPath, ($lines -join "`n") + "`n", $Utf8)

Write-Host "Wrote $OutPath from $source"
Write-Host ("  version: {0}   files: {1}  ({2} core, {3} config)" -f $Version, $sorted.Count,
    (@($entries.Values | Where-Object { $_ -eq 'core' })).Count,
    (@($entries.Values | Where-Object { $_ -eq 'config' })).Count)
