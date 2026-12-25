# SPDX-License-Identifier: AGPL-3.0-only
<#
.SYNOPSIS
Checks that the framework-manifest.json inside a release zip describes the files
in that zip. Exits 1 if any listed file is missing or has a different hash.

.DESCRIPTION
Dev-machine-only tool, run while cutting a release. A wrong hash is invisible
until the release after it: adopters' untouched files then look user-modified, so
new config versions are never installed. Check the zip GitHub builds, not a local
"git archive", which applies this machine's line-ending settings. GitHub serves
one for any pushed commit, before the release is published:
https://github.com/<owner>/<repo>/archive/<commit>.zip

.EXAMPLE
powershell -File "99 - Meta/04 - Tooling/check-release-zip.ps1" -ZipPath release.zip
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)]
    [string]$ZipPath
)

$ErrorActionPreference = 'Stop'
$ManifestName = 'framework-manifest.json'

Add-Type -AssemblyName System.IO.Compression.FileSystem
$sha256 = [System.Security.Cryptography.SHA256]::Create()
$zip = [System.IO.Compression.ZipFile]::OpenRead((Resolve-Path -LiteralPath $ZipPath).Path)
try {
    $contents = @{}
    foreach ($entry in $zip.Entries) { $contents[$entry.FullName] = $entry }

    # GitHub wraps everything in one "repo-tag/" folder; accept a bare zip too.
    $manifestEntry = @($contents.Keys | Where-Object { $_ -match "^([^/]+/)?$([regex]::Escape($ManifestName))$" })
    if ($manifestEntry.Count -ne 1) { throw "Expected one $ManifestName at the root of the zip, found $($manifestEntry.Count)." }
    $root = $manifestEntry[0].Substring(0, $manifestEntry[0].Length - $ManifestName.Length)

    $reader = New-Object System.IO.StreamReader($contents[$manifestEntry[0]].Open(), [System.Text.Encoding]::UTF8)
    try { $manifest = $reader.ReadToEnd() | ConvertFrom-Json } finally { $reader.Dispose() }
    $files = @($manifest.files)
    if (-not $manifest.version -or $files.Count -eq 0) { throw "Not a valid manifest: $($manifestEntry[0])" }

    $problems = @()
    foreach ($file in $files) {
        $entry = $contents[$root + $file.path]
        if (-not $entry) {
            $problems += "missing from the zip: $($file.path)"
            continue
        }
        $stream = $entry.Open()
        try { $hash = -join ($sha256.ComputeHash($stream) | ForEach-Object { $_.ToString('x2') }) } finally { $stream.Dispose() }
        if ($hash -ne $file.sha256) { $problems += "hash differs ($($file.class)): $($file.path)" }
    }
} finally {
    $zip.Dispose()
}

if ($problems.Count -gt 0) {
    foreach ($problem in $problems) { Write-Host $problem }
    Write-Host "Version $($manifest.version): $($problems.Count) of $($files.Count) manifest entries do not match the zip."
    exit 1
}
Write-Host "Version $($manifest.version): all $($files.Count) manifest entries match the zip."
