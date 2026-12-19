#!/usr/bin/env python3
"""
DevCore Installer — project-local installation with manifest and runtime adapter support.
Installs agents, skills, commands, templates, deterministic engines, and runtime adapters.
"""
import argparse, json, os, shutil, subprocess, sys, tempfile
from datetime import datetime
from pathlib import Path
from typing import Dict, List, Set

VERSION = "0.1.0"
HERE = Path(__file__).resolve().parent
PROJECT = Path.cwd()
GLOBAL_CFG = Path.home() / ".config/opencode/opencode.json"

REQUIRED_DIRS = ("agents", "skills", "commands", "templates", "scripts", "database")
AGENT_FILES = {
    "DevCore": "devcore.md",
    "Backend": "backend.md",
    "Frontend": "frontend.md",
    "Database": "database.md",
    "Mobile": "mobile.md",
    "Security": "security.md",
    "Tester": "tester.md",
}
LEGACY_AGENTS = ("dedecore.md", "dededeveloper.md", "dedetester.md", "developercore.md", "forgecore.md")

def warn_if_not_project(path: Path) -> None:
    markers = ["package.json", "Cargo.toml", "go.mod", "pom.xml", "pyproject.toml", "composer.json", ".git", "AGENTS.md", "docker-compose.yml", "Makefile"]
    if path == Path.home() or "tmp" in str(path).lower() or "temp" in str(path).lower():
        print(f"  WARNING: target {path} appears to be a home/temp directory; DevCore expects a project root.")
        return
    if not any((path / m).exists() for m in markers):
        print(f"  WARNING: target {path} has no project markers; DevCore expects a project root. Continue only if intentional.")

def replace_dir(src: Path, dst: Path, backup_root: Path) -> None:
    if not src.exists():
        return
    if dst.exists():
        ts = datetime.now().strftime("%Y%m%d-%H%M%S")
        backup = backup_root / ts / dst.name
        backup.parent.mkdir(parents=True, exist_ok=True)
        shutil.move(str(dst), str(backup))
        print(f"  backed up: {dst.name} -> .devcore/.backups/{ts}/{dst.name}")
    shutil.copytree(src, dst)
    disp = dst.relative_to(PROJECT) if dst.is_relative_to(PROJECT) else dst
    print(f"  installed: {disp}")

def apply_models(agents_dir: Path, chosen: Dict[str, str]) -> None:
    for agent, spec in chosen.items():
        fname = AGENT_FILES.get(agent, f"{agent.lower()}.md")
        fpath = agents_dir / fname
        if fpath.exists():
            content = fpath.read_text()
            lines = content.splitlines()
            for i, line in enumerate(lines):
                if line.startswith("model:"):
                    lines[i] = f"model: {spec}"
                    break
            fpath.write_text("\n".join(lines) + "\n")
            print(f"  model set: {agent} -> {spec}")

def main() -> int:
    parser = argparse.ArgumentParser(description="DevCore installer")
    parser.add_argument("--repo-url", help="GitHub (or git) repository URL to clone and install from")
    parser.add_argument("--source", help="local bundle directory to install from")
    parser.add_argument("--model", action="append", default=[], metavar="Agent=provider/model",
                        help="Set the model for an agent (repeatable)")
    parser.add_argument("--list-models", action="store_true", help="Print available provider/model ids and exit")
    parser.add_argument("--no-tokeneconomizer", action="store_true", help="Skip the TokenEconomizer plugin installation")
    parser.add_argument("--runtime", choices=["opencode"], default="opencode",
                        help="Target runtime adapter (default: opencode)")
    parser.add_argument("--global", dest="global_install", action="store_true",
                        help="Install OpenCode agents/commands/skills globally (~/.config/opencode) instead of project-local .opencode/")
    args = parser.parse_args()

    if args.list_models:
        try:
            result = subprocess.run(["opencode", "models"], capture_output=True, text=True, check=True)
            print(result.stdout)
        except Exception as e:
            print(f"Failed to list models: {e}")
        return 0

    # Determine source bundle
    bundle: Path
    tmp_clone: Path | None = None
    if args.repo_url:
        tmp_clone = Path(tempfile.mkdtemp(prefix="devcore-src-"))
        print(f"  cloning: {args.repo_url}")
        subprocess.run(["git", "clone", "--depth", "1", args.repo_url, str(tmp_clone)], check=True)
        bundle = tmp_clone
    elif args.source:
        bundle = Path(args.source).resolve()
    elif (HERE / "agents").exists():
        bundle = HERE
    else:
        tmp_clone = Path(tempfile.mkdtemp(prefix="devcore-src-"))
        print(f"  bundle not found locally; cloning from GitHub")
        subprocess.run(["git", "clone", "--depth", "1", "https://github.com/ysf-bkr/devCore.git", str(tmp_clone)], check=True)
        bundle = tmp_clone

    try:
        # Validate bundle
        missing = [d for d in REQUIRED_DIRS if not (bundle / d).is_dir()]
        if missing:
            raise SystemExit(f"ERROR: not a DevCore bundle ({bundle}); missing: {', '.join(missing)}")
        if not (bundle / "agents" / "devcore.md").exists():
            raise SystemExit(f"ERROR: bundle has no agents/devcore.md: {bundle}")

        warn_if_not_project(PROJECT)

        dc = PROJECT / ".devcore"
        oc = (Path.home() / ".config/opencode") if args.global_install else (PROJECT / ".opencode")
        for d in ("instructions", "templates", "scripts", "database"):
            (dc / d).mkdir(parents=True, exist_ok=True)
        (oc / "skills").mkdir(parents=True, exist_ok=True)

        backup_root = dc / ".backups"

        # OpenCode discovery components (agents, skills, commands -> .opencode/ or ~/.config/opencode/)
        replace_dir(bundle / "agents", oc / "agents", backup_root)
        for src in sorted((bundle / "skills").iterdir()):
            if src.is_dir():
                replace_dir(src, oc / "skills" / src.name, backup_root)

        replace_dir(bundle / "commands", oc / "commands", backup_root)

        # Plugin runtime adapter: plugins/devcore/index.ts -> .opencode/plugins/devcore.ts.
        # Local mode only — the plugin resolves .devcore/scripts/track.mts from its load
        # location (ctx.location.directory), which is the global config dir under --global.
        plugin_src = bundle / "plugins" / "devcore" / "index.ts"
        if plugin_src.exists():
            if args.global_install:
                print("  note: plugin runtime adapter is local-only; skipped in global mode")
            else:
                plug_dir = oc / "plugins"
                plug_dir.mkdir(parents=True, exist_ok=True)
                plug_dst = plug_dir / "devcore.ts"
                if plug_dst.exists():
                    backup = backup_root / datetime.now().strftime("%Y%m%d-%H%M%S")
                    backup.mkdir(parents=True, exist_ok=True)
                    shutil.move(str(plug_dst), str(backup / "devcore.ts"))
                    print(f"  backed up: devcore.ts -> .devcore/.backups/{backup.name}/devcore.ts")
                shutil.copy2(plugin_src, plug_dst)
                print("  installed: .opencode/plugins/devcore.ts")

        # DevCore engine & data -> .devcore/
        replace_dir(bundle / "templates", dc / "templates", backup_root)
        replace_dir(bundle / "scripts", dc / "scripts", backup_root)
        if (bundle / "vendor").is_dir():
            replace_dir(bundle / "vendor", dc / "vendor", backup_root)

        # Legacy agent cleanup
        for legacy in LEGACY_AGENTS:
            lp = oc / "agents" / legacy
            if lp.exists():
                lp.unlink()
                print(f"  removed legacy: {legacy}")

        # Database schema
        replace_dir(bundle / "database", dc / "database", backup_root)

        # Skills auto-load instruction
        instr_src = bundle / "instructions" / "skill-auto.md"
        if instr_src.exists():
            shutil.copy2(instr_src, dc / "instructions" / "skill-auto.md")

        # Apply model overrides (malformed/unknown items are warned and skipped —
        # parity with install.mjs / install.sh / install.ps1)
        chosen_models: Dict[str, str] = {}
        for item in args.model:
            if "=" not in item:
                print(f"WARNING: malformed --model '{item}' (expected Agent=provider/model)")
                continue
            agent, spec = item.split("=", 1)
            if agent not in AGENT_FILES:
                print(f"WARNING: unknown agent {agent}")
                continue
            chosen_models[agent] = spec
        if chosen_models:
            apply_models(oc / "agents", chosen_models)

        # Machine-readable install record
        manifest = {
            "version": VERSION,
            "source": "github" if args.repo_url else ("local" if args.source else "bundled"),
            "installed_at": datetime.now().isoformat(timespec="seconds"),
            "target": str(PROJECT),
            "scope": "global" if args.global_install else "local",
            "opencode_dir": str(oc),
            "runtime": args.runtime,
            "agents": sorted(p.name for p in (oc / "agents").glob("*.md")),
            "skills": len([d for d in (oc / "skills").iterdir() if d.is_dir()]),
            "commands": sorted(p.stem for p in (oc / "commands").glob("*.md")),
            "scripts": sorted(p.name for p in (dc / "scripts").glob("*") if p.is_file()),
            "plugins": sorted(p.name for p in (oc / "plugins").glob("*.ts")) if (oc / "plugins").is_dir() else [],
            "models": chosen_models,
            "tokeneconomizer": not args.no_tokeneconomizer,
        }
        (dc / "install.json").write_text(json.dumps(manifest, indent=2) + "\n")
        print(f"  install record: .devcore/install.json")

        # Merge opencode.json (preserve user settings)
        cfg_path = PROJECT / "opencode.json"
        target = json.loads(cfg_path.read_text()) if cfg_path.exists() else {"$schema": "https://opencode.ai/config.json"}
        source = json.loads(GLOBAL_CFG.read_text()) if GLOBAL_CFG.exists() else {}
        if source.get("providers"):
            target["providers"] = {**source.get("providers", {}), **target.get("providers", {})}
        instr = ".devcore/instructions/skill-auto.md"
        kept = [i for i in target.get("instructions", []) if not str(i).replace("\\", "/").endswith("instructions/skill-auto.md")]
        target["instructions"] = list(dict.fromkeys([*kept, instr]))
        cmds = {
            "description": "Initialize DevCore in this project",
            "template": "Initialize DevCore orchestration layer in the current project. This sets up the tracker database, creates the task directory structure, and writes the house rules template.",
            "agent": "DevCore",
        }
        target.setdefault("commands", {})["devcore"] = cmds
        target.get("commands", {}).pop("forgecore", None)
        cfg_path.write_text(json.dumps(target, indent=2) + "\n")

        print(f"\nDevCore installation complete: {PROJECT}")
        print(f"  Runtime adapter: {args.runtime}")
        print(f"  Agents: {len(manifest['agents'])}")
        print(f"  Skills: {manifest['skills']}")
        print(f"  Commands: {len(manifest['commands'])}")
        print(f"  Scripts: {len(manifest['scripts'])}")
        print(f"  Plugins: {len(manifest['plugins'])}")
        print("\nNext steps:")
        print("  1. opencode service restart")
        print("  2. /devcore  (to initialize the project)")
        return 0
    finally:
        if tmp_clone and tmp_clone.exists():
            shutil.rmtree(tmp_clone, ignore_errors=True)

if __name__ == "__main__":
    sys.exit(main())