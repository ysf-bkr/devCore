<#
.SYNOPSIS
    DevCore Installer — PowerShell fallback (Node.js required for JSON merge)
    Installs agents, skills, commands, templates, deterministic engines, and runtime adapters.
#>

param(
    [string]$RepoUrl,
    [string]$SourceDir,
    [string[]]$ModelArgs,
    [ValidateSet("opencode")][string]$Runtime = "opencode",
    [switch]$Global,
    [switch]$NoTokeneconomizer,
    [switch]$ListModels
)

$VERSION = "0.1.0"
$BundleDir = Split-Path -Parent $MyInvocation.MyCommand.Definition
$DefaultRepo = "https://github.com/ysf-bkr/devCore.git"

if ($ListModels) { opencode models; exit 0 }

$Bundle = $BundleDir
$TmpClone = $null

function BundleOk($path) {
    foreach ($d in @("agents","skills","commands","templates","scripts","database")) {
        if (-not (Test-Path "$path/$d")) { return $false }
    }
    return (Test-Path "$path/agents/devcore.md")
}

if ($RepoUrl) {
    $TmpClone = New-TemporaryFile | ForEach-Object { $_.Delete(); $_ }
    New-Item -ItemType Directory -Path $TmpClone | Out-Null
    Write-Host "  cloning: $RepoUrl"
    git clone --depth 1 $RepoUrl $TmpClone
    $Bundle = $TmpClone
} elseif ($SourceDir) {
    $Bundle = Resolve-Path $SourceDir
} elseif (-not (BundleOk $Bundle)) {
    Write-Host "  bundle not found next to the script; cloning: $DefaultRepo"
    $TmpClone = New-TemporaryFile | ForEach-Object { $_.Delete(); $_ }
    New-Item -ItemType Directory -Path $TmpClone | Out-Null
    git clone --depth 1 $DefaultRepo $TmpClone
    $Bundle = $TmpClone
}

try {
    $ProjectDir = Get-Location
    $markers = @("package.json","Cargo.toml","go.mod","pom.xml","pyproject.toml","composer.json",".git","AGENTS.md","docker-compose.yml","Makefile")
    $found = $false
    foreach ($m in $markers) { if (Test-Path "$ProjectDir/$m") { $found = $true; break } }
    $home = [Environment]::GetFolderPath("UserProfile")
    if ($ProjectDir.Path -eq $home -or $ProjectDir.Path -like "$env:TEMP*" -or $ProjectDir.Path -like "$env:TMP*") {
        Write-Host "  WARNING: target $ProjectDir appears to be a home/temp directory; DevCore expects a project root."
    } elseif (-not $found) {
        Write-Host "  WARNING: target $ProjectDir has no project markers; DevCore expects a project root."
    }

    $DC = Join-Path $ProjectDir.Path ".devcore"
    $OC = if ($Global) { Join-Path $home ".config\opencode" } else { Join-Path $ProjectDir.Path ".opencode" }
    $Scope = if ($Global) { "global" } else { "local" }
    foreach ($d in @("instructions","templates","scripts","database")) {
        New-Item -ItemType Directory -Force -Path (Join-Path $DC $d) | Out-Null
    }
    foreach ($d in @("skills","commands")) {
        New-Item -ItemType Directory -Force -Path (Join-Path $OC $d) | Out-Null
    }

    $BackupRoot = Join-Path $DC ".backups"
    $Ts = Get-Date -Format "yyyyMMdd-HHmmss"
    function Backup-Dir([string]$Path) {
        if (-not (Test-Path $Path)) { return }
        if (-not (Get-ChildItem $Path -Force)) { Remove-Item $Path -Force; return }
        New-Item -ItemType Directory -Force -Path (Join-Path $BackupRoot $Ts) | Out-Null
        $leaf = Split-Path $Path -Leaf
        Move-Item $Path (Join-Path $BackupRoot $Ts)
        Write-Host "  backed up: $leaf -> .devcore\.backups\$Ts\$leaf"
    }

    # OpenCode discovery (Agents, Skills, Commands -> .opencode\ or ~\.config\opencode\)
    Backup-Dir (Join-Path $OC "agents")
    New-Item -ItemType Directory -Force -Path (Join-Path $OC "agents") | Out-Null
    Copy-Item (Join-Path $Bundle "agents\*.md") (Join-Path $OC "agents\") -Force

    foreach ($s in (Get-ChildItem (Join-Path $Bundle "skills") -Directory)) {
        $dst = Join-Path $OC "skills" $s.Name
        Backup-Dir $dst
        Copy-Item $s.FullName $dst -Recurse -Force
    }

    $cmdSrc = Join-Path $Bundle "commands"
    if (Test-Path $cmdSrc) {
        $dst = Join-Path $OC "commands"
        Backup-Dir $dst
        Copy-Item $cmdSrc $dst -Recurse -Force
    }

    # Plugin runtime adapter: plugins\devcore\index.ts -> .opencode\plugins\devcore.ts.
    # Local mode only — the plugin resolves .devcore\scripts\track.mts from its load
    # location (ctx.location.directory), which is the global config dir under --global.
    $pluginSrc = Join-Path $Bundle "plugins\devcore\index.ts"
    if (Test-Path $pluginSrc) {
        if ($Scope -eq "local") {
            $plugDir = Join-Path $OC "plugins"
            New-Item -ItemType Directory -Force -Path $plugDir | Out-Null
            $plugDst = Join-Path $plugDir "devcore.ts"
            if (Test-Path $plugDst) { Backup-Dir $plugDst }
            Copy-Item $pluginSrc $plugDst -Force
            Write-Host "  installed: .opencode\plugins\devcore.ts"
        } else {
            Write-Host "  note: plugin runtime adapter is local-only; skipped in global mode"
        }
    }

    # DevCore engine & data -> .devcore\
    foreach ($d in @("templates","scripts","vendor","database")) {
        if (Test-Path (Join-Path $Bundle $d)) {
            $dst = Join-Path $DC $d
            Backup-Dir $dst
            Copy-Item (Join-Path $Bundle $d) $dst -Recurse -Force
        }
    }

    # Skill-auto instruction
    Copy-Item (Join-Path $Bundle "instructions\skill-auto.md") (Join-Path $DC "instructions\skill-auto.md") -Force

    # Legacy cleanup
    foreach ($legacy in @("dedecore.md","dededeveloper.md","dedetester.md","developercore.md","forgecore.md")) {
        $legacyPath = Join-Path $OC "agents" $legacy
        if (Test-Path $legacyPath) { Remove-Item $legacyPath -Force; Write-Host "  removed legacy: $legacy" }
    }

    # Model overrides (validation parity: malformed + unknown items are warned and skipped)
    $map = @{ DevCore="devcore.md"; Backend="backend.md"; Frontend="frontend.md"; Database="database.md"; Mobile="mobile.md"; Security="security.md"; Tester="tester.md" }
    $models = @{}
    foreach ($item in $ModelArgs) {
        $parts = $item -split "=", 2
        if ($parts.Count -lt 2 -or [string]::IsNullOrWhiteSpace($parts[0])) {
            Write-Warning "malformed --model '$item' (expected Agent=provider/model)"; continue
        }
        $agent = $parts[0]; $spec = $parts[1]
        if (-not $map.ContainsKey($agent)) { Write-Warning "unknown agent $agent"; continue }
        $models[$agent] = $spec
    }
    foreach ($agent in $models.Keys) {
        $f = Join-Path $OC "agents" $map[$agent]
        if (Test-Path $f) {
            (Get-Content $f) -replace '^model:.*', "model: $($models[$agent])" | Set-Content $f -Encoding UTF8
            Write-Host "  model set: $agent -> $($models[$agent])"
        }
    }

    # Install manifest
    $agents = Get-ChildItem (Join-Path $OC "agents\*.md") | ForEach-Object { $_.BaseName } | Sort-Object
    $skills = (Get-ChildItem (Join-Path $OC "skills") -Directory | Measure-Object).Count
    $commands = Get-ChildItem (Join-Path $OC "commands\*.md") | ForEach-Object { $_.BaseName } | Sort-Object
    $scripts = Get-ChildItem (Join-Path $DC "scripts") -File | ForEach-Object { $_.Name } | Sort-Object
    $pluginPath = Join-Path $OC "plugins"
    $plugins = if (Test-Path $pluginPath) { Get-ChildItem $pluginPath -Filter *.ts | ForEach-Object { $_.Name } | Sort-Object } else { @() }

    $manifest = [ordered]@{
        version = $VERSION
        source = "powershell"
        installed_at = (Get-Date).ToUniversalTime().ToString("o")
        target = $ProjectDir.Path
        scope = $Scope
        opencode_dir = $OC
        runtime = $Runtime
        agents = $agents
        skills = $skills
        commands = $commands
        scripts = $scripts
        plugins = $plugins
        models = $models
        tokeneconomizer = -not $NoTokeneconomizer
    }
    $manifest | ConvertTo-Json -Depth 5 | Set-Content (Join-Path $DC "install.json") -Encoding UTF8
    Write-Host "  install record: .devcore/install.json"

    # opencode.json merge
    $cfgPath = Join-Path $ProjectDir.Path "opencode.json"
    $globalPath = Join-Path $home ".config/opencode/opencode.json"
    $instr = ".devcore/instructions/skill-auto.md"
    node - $cfgPath $globalPath $instr $Runtime @"
const fs = require('fs');
const [cfgPath, globalPath, instr, runtime] = process.argv.slice(2);
let target = {};
try { target = JSON.parse(fs.readFileSync(cfgPath, 'utf8')); }
catch (e) { target = { $schema: 'https://opencode.ai/config.json' }; }
let source = {};
try { source = JSON.parse(fs.readFileSync(globalPath, 'utf8')); }
catch (e) {}
if (source.providers) target.providers = Object.assign({}, source.providers, target.providers || {});
const kept = (target.instructions || []).filter(i => !String(i).replace(/\\/g, '/').endsWith('instructions/skill-auto.md'));
target.instructions = Array.from(new Set([...kept, instr]));
const cmd = {
  description: 'Initialize DevCore in this project',
  template: 'Initialize DevCore orchestration layer in the current project. This sets up the tracker database, creates the task directory structure, and writes the house rules template.',
  agent: 'DevCore'
};
const commands = Object.assign({}, target.commands, { devcore: cmd });
delete commands.forgecore;
target.commands = commands;
fs.writeFileSync(cfgPath, JSON.stringify(target, null, 2) + '\n');
console.log('  opencode.json merged (providers preserved, skill-auto added, /devcore command registered)');
"@

    Write-Host "`nDevCore installation complete: $ProjectDir"
    Write-Host "  Runtime adapter: $Runtime"
    Write-Host "  Agents: $($agents.Count)"
    Write-Host "  Skills: $skills"
    Write-Host "  Commands: $($commands.Count)"
    Write-Host "  Scripts: $($scripts.Count)"
    Write-Host "  Plugins: $($plugins.Count)"
    Write-Host "`nNext steps:"
    Write-Host "  1. opencode service restart"
    Write-Host "  2. /devcore  (to initialize the project)"
}
finally {
    if ($TmpClone -and (Test-Path $TmpClone)) { Remove-Item $TmpClone -Recurse -Force }
}