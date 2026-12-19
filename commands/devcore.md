---
description: Initialize DevCore in the current project
agent: DevCore
---

Initialize DevCore orchestration layer in the current project. This sets up the tracker database, creates the task directory structure, and writes the house rules template.

Usage:
```
/devcore
```

This command:
1. Verifies project root (looks for package.json, Cargo.toml, go.mod, etc.)
2. Creates `.devcore/` directory with scripts, templates, and tracker database
3. Writes `AGENTS.md` from template if not present
4. Creates `tasks/` directory with TODO, STATUS, VERIFICATION, DONE
5. Initializes the assignment tracker (`node .devcore/scripts/track.mts init`)