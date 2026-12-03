# Builds Contacts from this repository on this Windows PC and runs the installer — no GitHub Actions needed.
#
#   powershell -ExecutionPolicy Bypass -File scripts\install\install-windows.ps1              latest code, build, install
#   powershell -ExecutionPolicy Bypass -File scripts\install\install-windows.ps1 -NoPull      build what is in the folder now
#   powershell -ExecutionPolicy Bypass -File scripts\install\install-windows.ps1 -BuildOnly   build Contacts-Setup-<version>.exe only
#   ... -Publish       also put Contacts-Setup-<version>.exe on the GitHub release v<version>
#   ... -PublishOnly   upload the installer already built in release\ (no build, no install)
#
# The installer is left in release\ (e.g. to copy to the shared Google Drive folder for the other PC).
# Installing never touches the data (in its data folder); Contacts makes a backup each time it starts.
param([switch]$NoPull, [switch]$BuildOnly, [switch]$Publish, [switch]$PublishOnly)
if ($PublishOnly) { $Publish = $true; $NoPull = $true; $BuildOnly = $true }
$ErrorActionPreference = 'Stop'
Set-Location (Join-Path $PSScriptRoot '..\..')

function Need($cmd, $help) {
  if (-not (Get-Command $cmd -ErrorAction SilentlyContinue)) { Write-Host "Missing: $cmd - $help" -ForegroundColor Red; exit 1 }
}
Need git  'install Git for Windows: winget install Git.Git'
Need node 'install Node.js 22 (see scripts\install\README.md)'
Need npm  'comes with Node.js'
$nodeMajor = [int](node -p "process.versions.node.split('.')[0]")
# The database module (better-sqlite3) has ready-made Windows builds for Node 20-24 only; with a newer
# Node, npm tries to compile it, which needs Visual Studio's C++ tools. Contacts is built and tested on Node 22.
if ($nodeMajor -lt 20 -or $nodeMajor -gt 24) {
  Write-Host "This is Node.js $nodeMajor. Contacts needs Node.js 22 (20 to 24 work)." -ForegroundColor Red
  Write-Host 'Install Node 22 as described in scripts\install\README.md ("Wrong Node.js version"), then run this again.' -ForegroundColor Red
  exit 1
}

function Run($exe, [string[]]$argList) {
  & $exe @argList
  if ($LASTEXITCODE -ne 0) { Write-Host "Failed: $exe $($argList -join ' ')" -ForegroundColor Red; exit 1 }
}

if (-not $NoPull -and (Test-Path .git)) {
  Write-Host '== Getting the latest version'
  Run git @('pull', '--ff-only')
}
$version = node -p "require('./package.json').version"

if (-not $PublishOnly) {
  Write-Host '== Installing build tools (first time takes a few minutes)'
  Run npm @('ci')
  Write-Host "== Building Contacts $version"
  Run npm @('run', 'dist:win')
}

$setup = Join-Path (Get-Location) "release\Contacts-Setup-$version.exe"
if (-not (Test-Path $setup)) { Write-Host "No installer for Contacts $version in release\: build it first ($setup)" -ForegroundColor Red; exit 1 }
Write-Host "Built: $setup"

# Put the installer on release v<version> of the PUBLIC releases repository, where installed copies of
# Contacts look for updates. Releases hold installers only. Uploaded with
# it: latest.yml (what the updater reads) and the .blockmap (lets it download only what changed).
$releases = 'jeffls62/ContactsDB'
if ($Publish) {
  Need gh 'GitHub''s command-line tool: winget install GitHub.cli, then (in a new window) gh auth login'
  $tag = "v$version"
  $files = @($setup, (Join-Path (Get-Location) 'release\latest.yml'), "$setup.blockmap") | Where-Object { Test-Path $_ }
  if (-not ($files -match 'latest\.yml$')) { Write-Host 'release\latest.yml is missing: build again (it is made by the build).' -ForegroundColor Red; exit 1 }
  # "release view" fails when the release does not exist yet; that must not stop the script
  $ErrorActionPreference = 'Continue'
  & gh release view $tag -R $releases *> $null
  $exists = ($LASTEXITCODE -eq 0)
  $ErrorActionPreference = 'Stop'
  if (-not $exists) {
    Write-Host "== Publishing Contacts $version on $releases (installed copies will update to it)"
    $notes = "Contacts $version. Windows: run Contacts-Setup-$version.exe (installed copies update themselves). Installing never touches the data."
    # One step, so the installer and latest.yml appear together
    Run gh (@('release', 'create', $tag, '-R', $releases, '--title', "Contacts $version", '--notes', $notes) + $files)
  }
  else {
    $assets = gh release view $tag -R $releases --json assets --jq '.assets[].name'
    if ($assets -contains "Contacts-Setup-$version.exe") {
      Write-Host "The release $tag already has Contacts-Setup-$version.exe. A released version is never changed:" -ForegroundColor Red
      Write-Host "set a new version in package.json (e.g. the next 0.x.y), commit, push, and build again." -ForegroundColor Red
      exit 1
    }
    Write-Host "== Adding the Windows installer to $tag on $releases"
    Run gh (@('release', 'upload', $tag, '-R', $releases) + $files)
  }
  Write-Host ("Release: " + (gh release view $tag -R $releases --json url --jq .url))
}
if ($BuildOnly) { exit 0 }

if (Get-Process -Name Contacts -ErrorAction SilentlyContinue) { Read-Host 'Please close Contacts first, then press Enter' | Out-Null }
Write-Host '== Running the installer'
Start-Process -FilePath $setup -Wait
Write-Host "Contacts $version is installed. Start it from the Start menu or the desktop shortcut."
