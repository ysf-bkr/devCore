#!/usr/bin/env bash
# DevCore Installer — Shell fallback (Node.js required for JSON merge)
# Installs agents, skills, commands, templates, deterministic engines, and runtime adapters.

set -euo pipefail

VERSION="0.1.0"
BUNDLE_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DEFAULT_REPO="https://github.com/ysf-bkr/devCore.git"
REPO_URL=""
SOURCE_DIR=""
MODEL_ARGS=()
RUNTIME="opencode"
NO_TE=false
GLOBAL_INSTALL=false

usage() {
  cat <<EOF
Usage: $0 [options]
  --repo-url <URL>       GitHub (or git) repository URL to clone and install from
  --source <DIR>         Local bundle directory to install from
  --model <Agent=spec>   Set model for an agent (repeatable)
  --runtime <name>       Target runtime adapter: opencode (default: opencode)
  --global               Install OpenCode agents/commands/skills globally (~/.config/opencode)
  --no-tokeneconomizer   Skip TokenEconomizer plugin installation
  --list-models          Print available models and exit
EOF
  exit 1
}

while [[ $# -gt 0 ]]; do
  case $1 in
    --repo-url) REPO_URL="$2"; shift 2 ;;
    --source) SOURCE_DIR="$2"; shift 2 ;;
    --model) MODEL_ARGS+=("$2"); shift 2 ;;
    --runtime) RUNTIME="$2"; shift 2 ;;
    --global) GLOBAL_INSTALL=true; shift ;;
    --no-tokeneconomizer) NO_TE=true; shift ;;
    --list-models) opencode models; exit 0 ;;
    *) usage ;;
  esac
done

# Runtime validation — mirrors install.py choices / install.ps1 ValidateSet.
if [[ "$RUNTIME" != "opencode" ]]; then
  echo "ERROR: unknown runtime '$RUNTIME' (supported: opencode)" >&2
  exit 1
fi

# Detect bundle
BUNDLE="$BUNDLE_DIR"
TMP_CLONE=""
bundle_ok() {
  for d in agents skills commands templates scripts database; do
    [[ -d "$1/$d" ]] || return 1
  done
  [[ -f "$1/agents/devcore.md" ]]
}

if [[ -n "$REPO_URL" ]]; then
  TMP_CLONE="$(mktemp -d /tmp/devcore-src-XXXXXX)"
  echo "  cloning: $REPO_URL"
  git clone --depth 1 "$REPO_URL" "$TMP_CLONE"
  BUNDLE="$TMP_CLONE"
elif [[ -n "$SOURCE_DIR" ]]; then
  BUNDLE="$(cd "$SOURCE_DIR" && pwd)"
elif ! bundle_ok "$BUNDLE"; then
  echo "  bundle not found next to the script; cloning: $DEFAULT_REPO"
  REPO_URL="$DEFAULT_REPO"
  TMP_CLONE="$(mktemp -d /tmp/devcore-src-XXXXXX)"
  git clone --depth 1 "$DEFAULT_REPO" "$TMP_CLONE"
  BUNDLE="$TMP_CLONE"
fi

cleanup() { [[ -n "$TMP_CLONE" ]] && rm -rf "$TMP_CLONE"; return 0; }
trap cleanup EXIT

# Verify we're in a project directory
PROJECT_DIR="$(pwd)"
MARKER_FOUND=false
for marker in package.json Cargo.toml go.mod pom.xml pyproject.toml composer.json .git AGENTS.md docker-compose.yml Makefile; do
  if [[ -e "$PROJECT_DIR/$marker" ]]; then MARKER_FOUND=true; break; fi
done
if [[ "$PROJECT_DIR" == "$HOME" ]] || [[ "$PROJECT_DIR" == /tmp/* ]] || [[ "$PROJECT_DIR" == /var/tmp/* ]]; then
  echo "  WARNING: target $PROJECT_DIR appears to be a home/temp directory; DevCore expects a project root."
elif [[ "$MARKER_FOUND" == false ]]; then
  echo "  WARNING: target $PROJECT_DIR has no project markers; DevCore expects a project root."
fi

DC="$PROJECT_DIR/.devcore"
if [[ "$GLOBAL_INSTALL" == true ]]; then
  OC="$HOME/.config/opencode"
  SCOPE="global"
else
  OC="$PROJECT_DIR/.opencode"
  SCOPE="local"
fi
mkdir -p "$DC/instructions" "$DC/templates" "$DC/scripts" "$DC/database" "$OC/skills" "$OC/commands"

TS="$(date +%Y%m%d-%H%M%S)"
BACKUP_ROOT="$DC/.backups"

backup_dir() {
  [[ -d "$1" ]] || return 0
  if [[ -z "$(ls -A "$1")" ]]; then rm -rf "$1" 2>/dev/null || true; return 0; fi
  mkdir -p "$BACKUP_ROOT/$TS"
  mv "$1" "$BACKUP_ROOT/$TS/$(basename "$1")" && echo "  backed up: $(basename "$1") -> .devcore/.backups/$TS/$(basename "$1")"
}

# OpenCode discovery components (agents, skills, commands -> .opencode/ or ~/.config/opencode/)
backup_dir "$OC/agents"
mkdir -p "$OC/agents"
cp "$BUNDLE"/agents/*.md "$OC/agents/"

for s in "$BUNDLE"/skills/*/; do
  [[ -d "$s" ]] || continue
  name="$(basename "$s")"
  backup_dir "$OC/skills/$name"
  cp -R "$s" "$OC/skills/$name"
done

backup_dir "$OC/commands"
cp -R "$BUNDLE/commands" "$OC/commands"

# Plugin runtime adapter: plugins/devcore/index.ts -> .opencode/plugins/devcore.ts.
# Local mode only — the plugin resolves .devcore/scripts/track.mts from its load
# location (ctx.location.directory), which is the global config dir under --global.
if [[ -f "$BUNDLE/plugins/devcore/index.ts" ]]; then
  if [[ "$GLOBAL_INSTALL" == true ]]; then
    echo "  note: plugin runtime adapter is local-only; skipped in global mode"
  else
    mkdir -p "$OC/plugins"
    if [[ -f "$OC/plugins/devcore.ts" ]]; then
      mkdir -p "$BACKUP_ROOT/$TS"
      mv "$OC/plugins/devcore.ts" "$BACKUP_ROOT/$TS/devcore.ts"
      echo "  backed up: devcore.ts -> .devcore/.backups/$TS/devcore.ts"
    fi
    cp "$BUNDLE/plugins/devcore/index.ts" "$OC/plugins/devcore.ts"
    echo "  installed: .opencode/plugins/devcore.ts"
  fi
fi

# DevCore engine & data -> .devcore/
backup_dir "$DC/scripts"
backup_dir "$DC/templates"
backup_dir "$DC/database"

cp -R "$BUNDLE/scripts" "$DC/scripts"
if [[ -d "$BUNDLE/vendor" ]]; then
  backup_dir "$DC/vendor"
  cp -R "$BUNDLE/vendor" "$DC/vendor"
fi
cp -R "$BUNDLE/templates" "$DC/templates"
cp -R "$BUNDLE/database" "$DC/database"

# Skill-auto instruction
cp "$BUNDLE/instructions/skill-auto.md" "$DC/instructions/skill-auto.md"

# Legacy cleanup
for legacy in dedecore.md dededeveloper.md dedetester.md developercore.md forgecore.md; do
  [[ -f "$OC/agents/$legacy" ]] && rm -f "$OC/agents/$legacy" && echo "  removed legacy: $legacy"
done

# Apply model overrides
for item in "${MODEL_ARGS[@]+"${MODEL_ARGS[@]}"}"; do
  agent="${item%%=*}"; spec="${item#*=}"
  case "$agent" in
    DevCore) f=devcore.md ;;
    Backend) f=backend.md ;;
    Frontend) f=frontend.md ;;
    Database) f=database.md ;;
    Mobile) f=mobile.md ;;
    Security) f=security.md ;;
    Tester) f=tester.md ;;
    *) echo "WARNING: unknown agent $agent" >&2; continue ;;
  esac
  [[ -f "$OC/agents/$f" ]] && sed -i.bak "s|^model:.*|model: $spec|" "$OC/agents/$f" && rm -f "$OC/agents/$f.bak"
  echo "  model set: $agent -> $spec"
done

# Machine-readable install record (via node so jq is not required)
MODEL_ARG_STR=""
for item in "${MODEL_ARGS[@]+"${MODEL_ARGS[@]}"}"; do MODEL_ARG_STR="$MODEL_ARG_STR $item"; done
MODEL_ARG_STR="${MODEL_ARG_STR# }"
node - "$DC" "$OC" "$VERSION" "$PROJECT_DIR" "$SCOPE" "$RUNTIME" "$NO_TE" "$MODEL_ARG_STR" <<'NODE'
const fs = require('fs');
const path = require('path');
const [dc, oc, version, target, scope, runtime, noTe, modelStr] = process.argv.slice(2);
const KNOWN_AGENTS = ["DevCore", "Backend", "Frontend", "Database", "Mobile", "Security", "Tester"];
const models = {};
for (const item of String(modelStr || "").split(" ").filter(Boolean)) {
  const eq = item.indexOf("=");
  if (eq > 0 && KNOWN_AGENTS.includes(item.slice(0, eq))) models[item.slice(0, eq)] = item.slice(eq + 1);
}
const lsMd = (d) => fs.existsSync(d) ? fs.readdirSync(d).filter(f => f.endsWith('.md')).sort() : [];
const lsDirs = (d) => fs.existsSync(d) ? fs.readdirSync(d, { withFileTypes: true }).filter(e => e.isDirectory()).length : 0;
const lsFiles = (d) => fs.existsSync(d) ? fs.readdirSync(d, { withFileTypes: true }).filter(e => e.isFile()).map(e => e.name).sort() : [];
const manifest = {
  version,
  source: 'shell',
  installed_at: new Date().toISOString().slice(0, 19),
  target,
  scope,
  opencode_dir: oc,
  runtime,
  agents: lsMd(path.join(oc, 'agents')),
  skills: lsDirs(path.join(oc, 'skills')),
  commands: lsMd(path.join(oc, 'commands')).map(f => f.replace(/\.md$/, '')),
  scripts: lsFiles(path.join(dc, 'scripts')),
  plugins: lsFiles(path.join(oc, 'plugins')).filter((f) => f.endsWith('.ts')),
  models,
  tokeneconomizer: noTe !== 'true',
};
fs.writeFileSync(path.join(dc, 'install.json'), JSON.stringify(manifest, null, 2) + '\n');
NODE

echo "  install record: .devcore/install.json"

# opencode.json merge (requires Node.js)
CFG="$PROJECT_DIR/opencode.json"
GLOBAL_CFG="$HOME/.config/opencode/opencode.json"
INSTR=".devcore/instructions/skill-auto.md"

node - "$CFG" "$GLOBAL_CFG" "$INSTR" "$RUNTIME" <<'NODE'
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
NODE

echo
echo "DevCore installation complete: $PROJECT_DIR"
echo "  Runtime adapter: $RUNTIME"
echo "  Agents: $(ls "$OC/agents"/*.md | wc -l | tr -d ' ')"
echo "  Skills: $(ls -d "$OC/skills"/*/ 2>/dev/null | wc -l | tr -d ' ')"
echo "  Commands: $(ls "$OC/commands"/*.md | wc -l | tr -d ' ')"
echo "  Scripts: $(ls "$DC/scripts" | wc -l | tr -d ' ')"
echo "  Plugins: $(ls "$OC/plugins" 2>/dev/null | grep -c '\.ts$' || true)"
echo
echo "Next steps:"
echo "  1. opencode service restart"
echo "  2. /devcore  (to initialize the project)"