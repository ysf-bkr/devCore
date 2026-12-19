#!/usr/bin/env node
/**
 * DevCore Installer — Node.js (primary path).
 *
 * OpenCode ships with Node, so installation needs no Python and no extra runtime:
 *
 *   curl -sL https://raw.githubusercontent.com/ysf-bkr/devCore/main/install.mjs -o /tmp/dc-install.mjs
 *   node /tmp/dc-install.mjs
 *
 * Pure ESM JavaScript, zero runtime dependencies (node:fs / node:path / node:child_process only).
 * Mirrors install.py: bundle detection, backups (.devcore/.backups), legacy agent
 * cleanup, model overrides, install.json manifest (incl. the "plugins" key), and
 * the opencode.json merge (providers preserved, skill-auto instruction, /devcore command).
 * Fallbacks: install.py (Python), install.sh (bash), install.ps1 (PowerShell).
 */
import { spawnSync } from "node:child_process"
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs"
import { homedir, tmpdir } from "node:os"
import { basename, dirname, join, relative, resolve, sep } from "node:path"
import { fileURLToPath } from "node:url"

const VERSION = "0.1.0"
const HERE = dirname(fileURLToPath(import.meta.url))
const PROJECT = process.cwd()
const GLOBAL_CFG = join(homedir(), ".config", "opencode", "opencode.json")
const DEFAULT_REPO = "https://github.com/ysf-bkr/devCore.git"
const REQUIRED_DIRS = ["agents", "skills", "commands", "templates", "scripts", "database"]
const AGENT_FILES = {
  DevCore: "devcore.md",
  Backend: "backend.md",
  Frontend: "frontend.md",
  Database: "database.md",
  Mobile: "mobile.md",
  Security: "security.md",
  Tester: "tester.md",
}
const LEGACY_AGENTS = ["dedecore.md", "dededeveloper.md", "dedetester.md", "developercore.md", "forgecore.md"]
const PROJECT_MARKERS = [
  "package.json", "Cargo.toml", "go.mod", "pom.xml", "pyproject.toml",
  "composer.json", ".git", "AGENTS.md", "docker-compose.yml", "Makefile",
]

function usage() {
  console.log(`Usage: node install.mjs [options]
  --repo-url <URL>       GitHub (or git) repository URL to clone and install from
  --source <DIR>         Local bundle directory to install from
  --model <Agent=spec>   Set model for an agent (repeatable)
  --runtime <name>       Target runtime adapter: opencode (default: opencode)
  --global               Install OpenCode agents/commands/skills globally (~/.config/opencode)
  --no-tokeneconomizer   Skip the TokenEconomizer plugin record
  --list-models          Print available models and exit`)
}

function parseArgs(rawArgs) {
  const opts = {
    repoUrl: "", source: "", models: [], runtime: "opencode",
    global: false, noTe: false, listModels: false,
  }
  for (let i = 0; i < rawArgs.length; i++) {
    const a = rawArgs[i]
    if (a === "--repo-url") opts.repoUrl = rawArgs[++i] ?? ""
    else if (a === "--source") opts.source = rawArgs[++i] ?? ""
    else if (a === "--model") opts.models.push(rawArgs[++i] ?? "")
    else if (a === "--runtime") opts.runtime = rawArgs[++i] ?? "opencode"
    else if (a === "--global") opts.global = true
    else if (a === "--no-tokeneconomizer") opts.noTe = true
    else if (a === "--list-models") opts.listModels = true
    else { usage(); process.exit(1) }
  }
  // Runtime validation — mirrors install.py choices=["opencode"] / install.ps1 ValidateSet.
  if (opts.runtime !== "opencode") {
    console.error(`ERROR: unknown runtime '${opts.runtime}' (supported: opencode)`)
    process.exit(1)
  }
  return opts
}

function isDirectory(p) {
  try { return statSync(p).isDirectory() } catch { return false }
}

function warnIfNotProject(path) {
  const lower = String(path).toLowerCase()
  if (path === homedir() || lower.includes("tmp") || lower.includes("temp")) {
    console.log(`  WARNING: target ${path} appears to be a home/temp directory; DevCore expects a project root.`)
    return
  }
  if (!PROJECT_MARKERS.some((m) => existsSync(join(path, m)))) {
    console.log(`  WARNING: target ${path} has no project markers; DevCore expects a project root. Continue only if intentional.`)
  }
}

function stamp() {
  const d = new Date()
  const p = (n) => String(n).padStart(2, "0")
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`
}

function backupPath(backupRoot, ts, name) {
  return join(backupRoot, ts, name)
}

function replaceDir(src, dst, backupRoot, ts) {
  if (!existsSync(src)) return
  if (existsSync(dst)) {
    const backup = backupPath(backupRoot, ts, basename(dst))
    mkdirSync(dirname(backup), { recursive: true })
    renameSync(dst, backup)
    console.log(`  backed up: ${basename(dst)} -> .devcore/.backups/${ts}/${basename(dst)}`)
  }
  cpSync(src, dst, { recursive: true })
  const disp = dst.startsWith(PROJECT + sep) ? relative(PROJECT, dst) : dst
  console.log(`  installed: ${disp}`)
}

function backupFile(file, backupRoot, ts) {
  if (!existsSync(file)) return
  const backup = backupPath(backupRoot, ts, basename(file))
  mkdirSync(dirname(backup), { recursive: true })
  renameSync(file, backup)
  console.log(`  backed up: ${basename(file)} -> .devcore/.backups/${ts}/${basename(file)}`)
}

function cloneRepo(url) {
  const dir = mkdtempSync(join(tmpdir(), "devcore-src-"))
  console.log(`  cloning: ${url}`)
  const r = spawnSync("git", ["clone", "--depth", "1", url, dir], { stdio: "inherit" })
  if (r.status !== 0) {
    rmSync(dir, { recursive: true, force: true })
    throw new Error(`ERROR: git clone failed for ${url}`)
  }
  return dir
}

function mergeOpencodeJson() {
  const cfgPath = join(PROJECT, "opencode.json")
  let target = {}
  try { target = JSON.parse(readFileSync(cfgPath, "utf8")) }
  catch { target = { $schema: "https://opencode.ai/config.json" } }
  let source = {}
  try { source = JSON.parse(readFileSync(GLOBAL_CFG, "utf8")) }
  catch { /* no global config */ }
  if (source.providers) {
    target.providers = { ...source.providers, ...(target.providers ?? {}) }
  }
  const instr = ".devcore/instructions/skill-auto.md"
  const kept = (Array.isArray(target.instructions) ? target.instructions : [])
    .filter((i) => !String(i).replaceAll("\\", "/").endsWith("instructions/skill-auto.md"))
  target.instructions = [...new Set([...kept, instr])]
  const cmds = { ...(target.commands ?? {}) }
  delete cmds.forgecore
  cmds.devcore = {
    description: "Initialize DevCore in this project",
    template: "Initialize DevCore orchestration layer in the current project. This sets up the tracker database, creates the task directory structure, and writes the house rules template.",
    agent: "DevCore",
  }
  target.commands = cmds
  writeFileSync(cfgPath, JSON.stringify(target, null, 2) + "\n")
  console.log("  opencode.json merged (providers preserved, skill-auto added, /devcore command registered)")
}

function main() {
  const opts = parseArgs(process.argv.slice(2))

  if (opts.listModels) {
    spawnSync("opencode", ["models"], { stdio: "inherit" })
    return 0
  }

  // Determine source bundle
  let bundle = HERE
  let tmpClone = ""
  if (opts.repoUrl) {
    tmpClone = cloneRepo(opts.repoUrl)
    bundle = tmpClone
  } else if (opts.source) {
    bundle = resolve(opts.source)
  } else if (!existsSync(join(HERE, "agents"))) {
    console.log("  bundle not found locally; cloning from GitHub")
    tmpClone = cloneRepo(DEFAULT_REPO)
    bundle = tmpClone
  }

  try {
    // Validate bundle
    for (const d of REQUIRED_DIRS) {
      if (!isDirectory(join(bundle, d))) {
        throw new Error(`ERROR: not a DevCore bundle (${bundle}); missing: ${d}`)
      }
    }
    if (!existsSync(join(bundle, "agents", "devcore.md"))) {
      throw new Error(`ERROR: bundle has no agents/devcore.md: ${bundle}`)
    }

    warnIfNotProject(PROJECT)

    const dc = join(PROJECT, ".devcore")
    const oc = opts.global ? join(homedir(), ".config", "opencode") : join(PROJECT, ".opencode")
    for (const d of ["instructions", "templates", "scripts", "database"]) {
      mkdirSync(join(dc, d), { recursive: true })
    }
    mkdirSync(join(oc, "skills"), { recursive: true })
    const backupRoot = join(dc, ".backups")
    const ts = stamp()

    // OpenCode discovery components (agents, skills, commands -> .opencode/ or ~/.config/opencode/)
    replaceDir(join(bundle, "agents"), join(oc, "agents"), backupRoot, ts)
    const skillDirs = readdirSync(join(bundle, "skills"), { withFileTypes: true })
      .filter((e) => e.isDirectory())
      .map((e) => e.name)
      .sort()
    for (const name of skillDirs) {
      replaceDir(join(bundle, "skills", name), join(oc, "skills", name), backupRoot, ts)
    }
    replaceDir(join(bundle, "commands"), join(oc, "commands"), backupRoot, ts)

    // Plugin runtime adapter: plugins/devcore/index.ts -> .opencode/plugins/devcore.ts.
    // Local mode only ("local-only") — the plugin resolves .devcore/scripts/track.mts
    // from its load location (ctx.location.directory), which is the global config dir
    // under --global.
    const pluginSrc = join(bundle, "plugins", "devcore", "index.ts")
    if (existsSync(pluginSrc)) {
      if (opts.global) {
        console.log("  note: plugin runtime adapter is local-only; skipped in global mode")
      } else {
        mkdirSync(join(oc, "plugins"), { recursive: true })
        backupFile(join(oc, "plugins", "devcore.ts"), backupRoot, ts)
        cpSync(pluginSrc, join(oc, "plugins", "devcore.ts"))
        console.log("  installed: .opencode/plugins/devcore.ts")
      }
    }

    // DevCore engine & data -> .devcore/
    replaceDir(join(bundle, "templates"), join(dc, "templates"), backupRoot, ts)
    replaceDir(join(bundle, "scripts"), join(dc, "scripts"), backupRoot, ts)
    if (existsSync(join(bundle, "vendor"))) {
      replaceDir(join(bundle, "vendor"), join(dc, "vendor"), backupRoot, ts)
    }
    replaceDir(join(bundle, "database"), join(dc, "database"), backupRoot, ts)

    // Skills auto-load instruction
    const instrSrc = join(bundle, "instructions", "skill-auto.md")
    if (existsSync(instrSrc)) {
      cpSync(instrSrc, join(dc, "instructions", "skill-auto.md"))
    }

    // Legacy agent cleanup
    for (const legacy of LEGACY_AGENTS) {
      const lp = join(oc, "agents", legacy)
      if (existsSync(lp)) {
        rmSync(lp)
        console.log(`  removed legacy: ${legacy}`)
      }
    }

    // Model overrides
    const chosen = {}
    for (const item of opts.models) {
      const eq = item.indexOf("=")
      if (eq < 1) {
        console.warn(`WARNING: malformed --model '${item}' (expected Agent=provider/model)`)
        continue
      }
      const agent = item.slice(0, eq)
      const spec = item.slice(eq + 1)
      if (!(agent in AGENT_FILES)) {
        console.warn(`WARNING: unknown agent ${agent}`)
        continue
      }
      const fpath = join(oc, "agents", AGENT_FILES[agent])
      if (existsSync(fpath)) {
        const lines = readFileSync(fpath, "utf8").split("\n")
        for (let i = 0; i < lines.length; i++) {
          if (lines[i].startsWith("model:")) {
            lines[i] = `model: ${spec}`
            break
          }
        }
        writeFileSync(fpath, lines.join("\n"))
        console.log(`  model set: ${agent} -> ${spec}`)
      }
      chosen[agent] = spec
    }

    // Machine-readable install record
    const listMd = (d) =>
      existsSync(d) ? readdirSync(d).filter((f) => f.endsWith(".md")).sort() : []
    const manifest = {
      version: VERSION,
      source: opts.repoUrl ? "github" : opts.source ? "local" : "bundled",
      installed_at: new Date().toISOString().slice(0, 19),
      target: PROJECT,
      scope: opts.global ? "global" : "local",
      opencode_dir: oc,
      runtime: opts.runtime,
      agents: listMd(join(oc, "agents")),
      skills: isDirectory(join(oc, "skills"))
        ? readdirSync(join(oc, "skills"), { withFileTypes: true }).filter((e) => e.isDirectory()).length
        : 0,
      commands: listMd(join(oc, "commands")).map((f) => f.replace(/\.md$/, "")),
      scripts: existsSync(join(dc, "scripts"))
        ? readdirSync(join(dc, "scripts")).filter((f) => statSync(join(dc, "scripts", f)).isFile()).sort()
        : [],
      plugins: existsSync(join(oc, "plugins"))
        ? readdirSync(join(oc, "plugins")).filter((f) => f.endsWith(".ts")).sort()
        : [],
      models: chosen,
      tokeneconomizer: !opts.noTe,
    }
    writeFileSync(join(dc, "install.json"), JSON.stringify(manifest, null, 2) + "\n")
    console.log("  install record: .devcore/install.json")

    // Merge opencode.json (preserve user settings)
    mergeOpencodeJson()

    console.log(`\nDevCore installation complete: ${PROJECT}`)
    console.log(`  Runtime adapter: ${opts.runtime}`)
    console.log(`  Agents: ${manifest.agents.length}`)
    console.log(`  Skills: ${manifest.skills}`)
    console.log(`  Commands: ${manifest.commands.length}`)
    console.log(`  Scripts: ${manifest.scripts.length}`)
    console.log(`  Plugins: ${manifest.plugins.length}`)
    console.log("\nNext steps:")
    console.log("  1. opencode service restart")
    console.log("  2. /devcore  (to initialize the project)")
    return 0
  } finally {
    if (tmpClone) rmSync(tmpClone, { recursive: true, force: true })
  }
}

try {
  process.exitCode = main()
} catch (e) {
  console.error(e instanceof Error ? e.message : String(e))
  process.exitCode = 1
}
