#!/usr/bin/env bash
# DevCore local verification suite — run from the repo root:
#   bash verify.sh
# Mirrors the checks that would run in CI (syntax, installs, tracker gates,
# security scan gates, cross-file consistency). No network, no GitHub Actions
# needed.

set -u
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT" || exit 1
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
PASS=0; FAIL=0
ok()   { echo "  ok: $1"; PASS=$((PASS+1)); }
bad()  { echo "  FAIL: $1"; FAIL=$((FAIL+1)); }

echo "== 1. Syntax =="
python3 -m py_compile install.py 2>/dev/null && ok "install.py" || bad "install.py"
bash -n install.sh && ok "install.sh" || bad "install.sh"
node --check install.mjs 2>/dev/null && ok "install.mjs" || bad "install.mjs"
# .mts sources: smoke-run them
DEVCORE_TRACK_DB="$TMP/syntax.db" node scripts/track.mts summary >/dev/null 2>&1 && ok "track.mts" || bad "track.mts"
node scripts/security-check.mts --stdin </dev/null >/dev/null 2>&1 && ok "security-check.mts" || bad "security-check.mts"
node scripts/plan-check.mts 2>&1 | grep -q "PLAN:" && ok "plan-check.mts" || bad "plan-check.mts"
node scripts/scheduler.mts 2>&1 | grep -q "SCHEDULE:" && ok "scheduler.mts" || bad "scheduler.mts"
node scripts/router.mts 2>&1 | grep -q "ROUTE:" && ok "router.mts" || bad "router.mts"
node scripts/openapi-check.mts 2>&1 | grep -q "Usage:" && ok "openapi-check.mts" || bad "openapi-check.mts"

# TSX cannot be parsed by Node's type stripper — validate the TUI plugin with the TS compiler API
# (No TUI plugin in core; adapters are plain TS)

echo "== 2. Install (python path) =="
mkdir -p "$TMP/p1" && cd "$TMP/p1"
python3 "$ROOT/install.py" --no-tokeneconomizer --source "$ROOT" >/dev/null 2>&1 \
  && ok "install.py" || bad "install.py"
for f in .opencode/agents/devcore.md .devcore/scripts/track.mts \
         .devcore/scripts/security-check.mts .devcore/scripts/plan-check.mts \
         .devcore/scripts/scheduler.mts .devcore/scripts/router.mts \
         .devcore/scripts/openapi-check.mts \
         .opencode/commands/devcore.md .opencode/commands/plan.md \
         .opencode/commands/dispatch.md .opencode/commands/verify.md \
         .opencode/commands/status.md .opencode/commands/openapi.md \
         .opencode/commands/security-scan.md \
         .devcore/templates/AGENTS.md .devcore/templates/tasks/TODO.md \
         .opencode/plugins/devcore.ts; do
  [ -f "$f" ] && ok "file: $f" || bad "missing: $f"
done
# every skill dir must have SKILL.md with name+description frontmatter
skill_count=0
for d in .opencode/skills/*/; do
  s="$d/SKILL.md"
  if [ -f "$s" ] && grep -q "^name:" "$s" && grep -q "^description:" "$s"; then
    skill_count=$((skill_count+1))
  else
    bad "invalid skill: $d"
  fi
done
[ "$skill_count" -ge 15 ] && ok "skills: $skill_count valid" || bad "skills: only $skill_count valid (expected >= 15)"
# opencode.json: instructions must be a RELATIVE path that resolves inside the project
node -e '
const d = JSON.parse(require("fs").readFileSync("opencode.json","utf8"));
const instr = (d.instructions||[]).find(i => String(i).includes("skill-auto.md"));
if (!instr) { console.error("no skill-auto instruction"); process.exit(1); }
if (String(instr).startsWith("/")) { console.error("absolute path: "+instr); process.exit(1); }
if (!require("fs").existsSync(instr)) { console.error("missing file: "+instr); process.exit(1); }
' && ok "instructions: relative + resolves" || bad "instructions path"
# A reinstall must back up existing agent files (e.g. hand-edited model lines).
printf 'model: custom/model\n' > .opencode/agents/devcore.md
python3 "$ROOT/install.py" --no-tokeneconomizer --source "$ROOT" >/dev/null 2>&1
found=0
for f in .devcore/.backups/*/agents/devcore.md; do
  [ -f "$f" ] && grep -q "custom/model" "$f" && found=1
done
[ "$found" -eq 1 ] && ok "agent backup preserved custom model" || bad "agent backup missing custom model"
# Install record (manifest): written by the installer, read by the agent's start-up check.
[ -f .devcore/install.json ] && ok "install manifest written" || bad "install manifest missing"
node -e '
const m = JSON.parse(require("fs").readFileSync(".devcore/install.json","utf8"));
const need = ["version","source","installed_at","target","scope","opencode_dir","runtime","agents","skills","commands","scripts","plugins","models","tokeneconomizer"];
const miss = need.filter(k => !(k in m));
if (miss.length) { console.error("manifest missing keys: "+miss.join(", ")); process.exit(1); }
if (m.agents.length !== 7 || m.commands.length !== 7 || m.skills !== 15 || m.scope !== "local" || !Array.isArray(m.plugins) || m.plugins.length !== 1 || m.plugins[0] !== "devcore.ts") { console.error("manifest counts/scope/plugins drifted"); process.exit(1); }
' && ok "manifest fields + counts valid" || bad "manifest invalid"

# Global install mode (--global)
mkdir -p "$TMP/p_global" "$TMP/fakehome" && cd "$TMP/p_global"
HOME="$TMP/fakehome" python3 "$ROOT/install.py" --global --no-tokeneconomizer --source "$ROOT" >/dev/null 2>&1 \
  && ok "install.py --global" || bad "install.py --global"
[ -f "$TMP/fakehome/.config/opencode/agents/devcore.md" ] && [ -f "$TMP/fakehome/.config/opencode/commands/devcore.md" ] \
  && [ -f ".devcore/install.json" ] && ok "global discovery + local .devcore" || bad "global install layout"
cd "$TMP/p1"

echo "== 2b. Install (node path — primary) =="
mkdir -p "$TMP/p3" && cd "$TMP/p3"
node "$ROOT/install.mjs" --no-tokeneconomizer --source "$ROOT" >/dev/null 2>&1 \
  && ok "install.mjs" || bad "install.mjs"
for f in .opencode/agents/devcore.md .opencode/plugins/devcore.ts .devcore/scripts/track.mts \
         .opencode/commands/devcore.md .devcore/templates/AGENTS.md; do
  [ -f "$f" ] && ok "file: $f" || bad "missing: $f"
done
node -e '
const m = JSON.parse(require("fs").readFileSync(".devcore/install.json","utf8"));
if (!Array.isArray(m.plugins) || m.plugins.length !== 1 || m.plugins[0] !== "devcore.ts") { console.error("node manifest plugins drifted"); process.exit(1); }
' && ok "node manifest plugins valid" || bad "node manifest invalid"
# --global: the plugin runtime adapter is local-only -> skipped with a notice
mkdir -p "$TMP/p3g" "$TMP/fakehome2" && cd "$TMP/p3g"
HOME="$TMP/fakehome2" node "$ROOT/install.mjs" --global --no-tokeneconomizer --source "$ROOT" >"$TMP/nodeg.log" 2>&1 \
  && ok "install.mjs --global" || bad "install.mjs --global"
grep -q "local-only" "$TMP/nodeg.log" && ok "global skips plugin with notice" || bad "global plugin notice missing"
[ -f "$TMP/fakehome2/.config/opencode/agents/devcore.md" ] && [ ! -f ".opencode/plugins/devcore.ts" ] \
  && ok "global layout + no local plugin" || bad "global layout drift"
cd "$ROOT"

echo "== 2c. Installer validation gates (runtime + --model parity) =="
node "$ROOT/install.mjs" --runtime bogus >/dev/null 2>&1 && bad "install.mjs accepted invalid runtime" || ok "install.mjs rejects invalid runtime"
bash "$ROOT/install.sh" --runtime bogus >/dev/null 2>&1 && bad "install.sh accepted invalid runtime" || ok "install.sh rejects invalid runtime"
python3 "$ROOT/install.py" --runtime bogus >/dev/null 2>&1 && bad "install.py accepted invalid runtime" || ok "install.py rejects invalid runtime"
mkdir -p "$TMP/p4m" "$TMP/p4p" "$TMP/p4s"
(cd "$TMP/p4m" && node "$ROOT/install.mjs" --no-tokeneconomizer --source "$ROOT" --model "garbage" --model "Nobody=opencode/x") >"$TMP/p4m.log" 2>&1
grep -q "malformed --model 'garbage'" "$TMP/p4m.log" && ok "mjs warns on malformed --model" || bad "mjs malformed --model silent"
grep -q "unknown agent Nobody" "$TMP/p4m.log" && ok "mjs warns on unknown agent" || bad "mjs unknown agent silent"
(cd "$TMP/p4p" && python3 "$ROOT/install.py" --no-tokeneconomizer --source "$ROOT" --model "garbage" --model "Nobody=opencode/x") >"$TMP/p4p.log" 2>&1
grep -q "malformed --model 'garbage'" "$TMP/p4p.log" && ok "py warns on malformed --model" || bad "py malformed --model silent"
grep -q "unknown agent Nobody" "$TMP/p4p.log" && ok "py warns on unknown agent" || bad "py unknown agent silent"
(cd "$TMP/p4s" && bash "$ROOT/install.sh" --no-tokeneconomizer --source "$ROOT" --model "garbage" --model "Nobody=opencode/x" --model "Backend=opencode/test") >"$TMP/p4s.log" 2>&1
grep -q "unknown agent Nobody" "$TMP/p4s.log" && ok "sh warns on unknown agent" || bad "sh unknown agent silent"
node -e 'const m=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8")); if(!m.models||m.models.Backend!=="opencode/test"||Object.prototype.hasOwnProperty.call(m.models,"Nobody")||Object.prototype.hasOwnProperty.call(m.models,"garbage")) process.exit(1)' "$TMP/p4s/.devcore/install.json" \
  && ok "sh manifest models recorded (valid only)" || bad "sh manifest models wrong"
cd "$ROOT"

echo "== 3. Install (shell fallback, no python) =="
mkdir -p "$TMP/p2" && cd "$TMP/p2"
FAKE=$(mktemp -d)
for c in node git cp rm mv mkdir ls basename dirname sed tr date mktemp cat pwd echo bash; do
  ln -sf "$(command -v $c)" "$FAKE/$c" 2>/dev/null
done
PATH="$FAKE" bash "$ROOT/install.sh" --no-tokeneconomizer --source "$ROOT" >/dev/null 2>&1 \
  && ok "install.sh (no python)" || bad "install.sh (no python)"
for f in .opencode/agents/devcore.md .devcore/scripts/track.mts \
         .devcore/scripts/security-check.mts .devcore/scripts/plan-check.mts \
         .devcore/scripts/scheduler.mts .devcore/scripts/router.mts \
         .devcore/scripts/openapi-check.mts \
         .opencode/commands/devcore.md .opencode/commands/plan.md \
         .opencode/commands/dispatch.md .opencode/commands/verify.md \
         .opencode/commands/status.md .opencode/commands/openapi.md \
         .opencode/commands/security-scan.md \
         .devcore/templates/AGENTS.md .devcore/templates/tasks/TODO.md \
         .opencode/plugins/devcore.ts; do
  [ -f "$f" ] && ok "file: $f" || bad "missing: $f"
done
[ -f .devcore/install.json ] && ok "install manifest written (sh)" || bad "install manifest missing (sh)"

cd "$ROOT"
echo "== 4a. Tracker gates =="
TRACK() { DEVCORE_TRACK_DB="$TMP/trk.db" node "$ROOT/scripts/track.mts" "$@"; }
TRACK init >/dev/null
TRACK assign "V-1" Backend "impl" --command "npm test" --files "src/v1.js" >/dev/null
TRACK assign "V-1" Tester "verify" --command "npm test" --files "src/v1.js" >/dev/null
TRACK list | grep -q "1    Backend        assigned    1" && ok "attempt per (task,agent)" || bad "attempt numbering"
TRACK finish 1 PASS 2>/dev/null; [ $? -ne 0 ] && ok "specialist PASS rejected" || bad "specialist PASS accepted"
TRACK finish 2 PASS "true" 2>/dev/null; [ $? -ne 0 ] && ok "ad-hoc command rejected" || bad "ad-hoc command accepted"
TRACK finish 2 FAIL 2>/dev/null; [ $? -ne 0 ] && ok "reasonless FAIL rejected" || bad "reasonless FAIL accepted"
TRACK finish 2 PASS 2>/dev/null | grep -q "FAIL (command exited" && ok "recorded command runs -> auto FAIL" || bad "auto FAIL"
TRACK finish 2 FAIL --note "re-fail without retry" 2>/dev/null; [ $? -ne 0 ] && ok "FAIL-on-FAIL rejected (retry required)" || bad "FAIL-on-FAIL accepted"
TRACK finish 1 implemented "done" >/dev/null
TRACK retry 2 >/dev/null
TRACK show 3 | grep -q "command:    npm test" && ok "command survives retry" || bad "command lost on retry"
TRACK show 3 | grep -q "files:      src/v1.js" && ok "file claim survives retry" || bad "files lost on retry"
TRACK assign "V-2" Backend "impl2" >/dev/null
TRACK assign "V-2" Tester "v2" --command "echo verify-green" >/dev/null
TRACK finish 4 implemented "done" >/dev/null
TRACK finish 5 PASS 2>/dev/null | grep -q "exit=0" && ok "PASS with exit 0" || bad "PASS gate"
TRACK list | grep -q "Backend        PASS" && ok "propagation to specialist" || bad "propagation"
TRACK show 4 | grep -q "done | via Tester #5" && ok "specialist note preserved on propagation" || bad "note lost on propagation"
# propagation must NOT reach a specialist that never reached 'implemented'
TRACK assign "V-3" Backend "never-implemented" >/dev/null
TRACK assign "V-3" Tester "v3" --command "echo green" >/dev/null
out="$(TRACK finish 7 PASS 2>/dev/null)"
echo "$out" | grep -q "not propagated" && ok "out-of-order flow surfaced to orchestrator" || bad "out-of-order flow silent"
TRACK show 6 | grep -q "\[assigned\]" && ok "unimplemented specialist NOT propagated" || bad "unimplemented specialist got PASS"
# attempt limit: 3 per (task_ref, agent) — a new attempt requires FAIL + retry
TRACK assign "V-4" Backend "limit" >/dev/null
TRACK finish 8 FAIL --note "attempt 1 failed" >/dev/null
TRACK retry 8 >/dev/null
TRACK finish 9 FAIL --note "attempt 2 failed" >/dev/null
TRACK retry 9 >/dev/null
TRACK finish 10 FAIL --note "attempt 3 failed" >/dev/null
TRACK retry 10 2>/dev/null; [ $? -ne 0 ] && ok "4th attempt refused (attempt limit)" || bad "attempt limit bypassed"
TRACK retry 6 2>/dev/null; [ $? -ne 0 ] && ok "retry of non-FAIL refused" || bad "retry of non-FAIL accepted"
# Phase 5 verification-coverage report (read-only) must run and emit verdicts.
TRACK report 2>/dev/null | grep -qE "VERIFIED|PENDING|verified ·" && ok "report command emits coverage verdicts" || bad "report command produced no verdicts"
# Report shows the LATEST attempt per role: a failed attempt followed by a live
# retry must read PENDING, not stay stuck on the first record's FAILED.
TRACK assign "V-REPT" Backend "report-latest" --files "src/rep.js" >/dev/null
rep_id="$(TRACK list | awk '/V-REPT/{print $1; exit}')"
TRACK finish "$rep_id" FAIL --note "first attempt failed" >/dev/null
TRACK retry "$rep_id" >/dev/null
TRACK report 2>/dev/null | grep "V-REPT" | grep -q "PENDING" \
  && ok "report reflects latest attempt (retry live)" || bad "report stuck on the failed attempt"
# Heartbeat must refuse closed records (a dead lease must not be revived).
TRACK heartbeat 8 2>/dev/null; [ $? -ne 0 ] && ok "heartbeat refuses FAILed record" || bad "heartbeat revived a closed record"
# A timed-out verification is labelled as a timeout (124), not a mystery failure.
TRACK assign "V-TMO" Tester "timeout gate" --command "sleep 3" >/dev/null
tmo_id="$(TRACK list | awk '/V-TMO/{print $1; exit}')"
tmo_out="$(DEVCORE_CMD_TIMEOUT=1 DEVCORE_TRACK_DB="$TMP/trk.db" node "$ROOT/scripts/track.mts" finish "$tmo_id" PASS 2>/dev/null)"
echo "$tmo_out" | grep -q "timeout after 1s" && ok "command timeout labelled (124)" || bad "timeout not labelled"

echo "== 4b. Security scan gates =="
echo 'export const ok = () => 42;' > "$TMP/clean.ts"
printf 'ev''al(x);\n' > "$TMP/bad.ts"
node "$ROOT/scripts/security-check.mts" "$TMP/clean.ts" >/dev/null 2>&1 && ok "clean file -> exit 0" || bad "clean file scan"
node "$ROOT/scripts/security-check.mts" "$TMP/bad.ts" >/dev/null 2>&1 && bad "bad file should exit 1" || ok "bad file -> exit 1"
# Symlinks are never followed (a symlink cycle must not hang the scan):
# scanning the link must exit 0 (no findings) even though its target is bad.
ln -sf "$TMP/bad.ts" "$TMP/bad-link.ts"
node "$ROOT/scripts/security-check.mts" "$TMP/bad-link.ts" >/dev/null 2>&1 \
  && ok "scan skips symlinks" || bad "scan followed a symlink"
TRACK assign "SEC-1" Tester "sec gate" --command "node $ROOT/scripts/security-check.mts $TMP/bad.ts" >/dev/null
sec_id="$(TRACK list | awk '/SEC-1/{print $1; exit}')"
TRACK finish "$sec_id" PASS 2>/dev/null | grep -q "FAIL (command exited 1)" && ok "scan gate -> auto FAIL" || bad "scan gate"

echo "== 4c. Concurrency & ownership =="
# Cold race: two sessions initialize a FRESH database and claim the same
# (task_ref, agent) simultaneously — exactly one claim wins, and the startup
# (busy_timeout + WAL pragma + CREATE TABLE) must not kill either process.
(DEVCORE_TRACK_DB="$TMP/race.db" node "$ROOT/scripts/track.mts" assign "V-PAR" Backend "race-a" --owner a >"$TMP/a.log" 2>&1; echo $? >"$TMP/a.rc") &
(DEVCORE_TRACK_DB="$TMP/race.db" node "$ROOT/scripts/track.mts" assign "V-PAR" Backend "race-b" --owner b >"$TMP/b.log" 2>&1; echo $? >"$TMP/b.rc") &
wait
a=$(cat "$TMP/a.rc"); b=$(cat "$TMP/b.rc")
if { [ "$a" = 0 ] && [ "$b" != 0 ]; } || { [ "$b" = 0 ] && [ "$a" != 0 ]; }; then
  ok "concurrent assign -> exactly one claim"
else
  echo "  (race logs: $(head -c 200 "$TMP/a.log") | $(head -c 200 "$TMP/b.log"))"
  bad "double claim accepted (or both refused)"
fi
win=$(grep -h "assigned:" "$TMP/a.log" "$TMP/b.log" | head -1 | sed -E 's/.*#([0-9]+).*/\1/')
[ -n "$win" ] && DEVCORE_TRACK_DB="$TMP/race.db" node "$ROOT/scripts/track.mts" show "$win" | grep -q "owner:" && ok "claim owner recorded" || bad "owner missing"
DEVCORE_TRACK_DB="$TMP/race.db" node "$ROOT/scripts/track.mts" show "$win" | grep -q "actor=" && ok "event actor recorded" || bad "actor missing"
DEVCORE_TRACK_DB="$TMP/race.db" node "$ROOT/scripts/track.mts" heartbeat "$win" 2>/dev/null | grep -q "heartbeat:" && ok "heartbeat refreshes lease" || bad "heartbeat failed"
# Dependency gate: unmet prerequisite refuses the assignment.
TRACK assign "V-DEP-BLOCK" Tester "blocked" --depends-on "V-NEVER" 2>/dev/null
[ $? -ne 0 ] && ok "unmet dependency blocks assign" || bad "dependency ignored"
TRACK assign "V-DEP-READY" Tester "ready" --depends-on "V-2" --owner tester-1 >/dev/null
TRACK next | grep -q "V-DEP-READY" && ok "next lists ready assignment" || bad "next missing ready task"
# File ownership: two live tasks cannot claim the same target file.
TRACK assign "V-FILE-A" Backend "a" --owner a --files "src/a.js,src/shared.js" >/dev/null
TRACK assign "V-FILE-B" Backend "b" --owner b --files "src/b.js,src/shared.js" 2>&1 \
  | grep -q "file ownership conflict" && ok "file conflict refused" || bad "file conflict allowed"
TRACK assign "V-FILE-C" Backend "c" --owner c --files "src/c.js" >/dev/null \
  && ok "disjoint files allowed" || bad "disjoint files refused"
# Same-task_ref rows are ONE unit of work (devcore.md Phase 2: specialist + Tester share files).
TRACK assign "V-SAME-1" Backend "same-task specialist" --files "src/same.js" >/dev/null
TRACK assign "V-SAME-1" Tester "same-task tester" --files "src/same.js" >/dev/null \
  && ok "same-task files shared (specialist+Tester pattern)" || bad "documented Phase-2 pattern rejected"
TRACK assign "V-SAME-2" Backend "cross-task" --files "src/same.js" 2>&1 \
  | grep -q "file ownership conflict" && ok "cross-task conflict still refused" || bad "cross-task conflict allowed"

cd "$ROOT"
echo "== 4d. Plan validator gates =="
PLAN="$ROOT/scripts/plan-check.mts"
mkdir -p "$TMP/plans"
cat > "$TMP/plans/valid.md" <<'PLANEOF'
```plan
{"request":"demo","tasks":[{"id":"TASK-1","criteria":["a"],"specialist":"Backend","files":["src/a.ts"],"command":"t","dependsOn":[]},{"id":"TASK-2","criteria":["b"],"specialist":"Frontend","files":["src/b.ts"],"command":"t","dependsOn":["TASK-1"]}]}
```
PLANEOF
node "$PLAN" "$TMP/plans/valid.md" >/dev/null 2>&1 && ok "valid plan -> exit 0" || bad "valid plan rejected"
cat > "$TMP/plans/cycle.md" <<'PLANEOF'
```plan
{"request":"c","tasks":[{"id":"TASK-1","criteria":["a"],"specialist":"backend","command":"t","dependsOn":["TASK-2"]},{"id":"TASK-2","criteria":["b"],"specialist":"frontend","command":"t","dependsOn":["TASK-1"]}]}
```
PLANEOF
node "$PLAN" "$TMP/plans/cycle.md" >/dev/null 2>&1 && bad "plan cycle accepted" || ok "plan cycle rejected"
cat > "$TMP/plans/clash.md" <<'PLANEOF'
```plan
{"request":"c","tasks":[{"id":"TASK-1","criteria":["a"],"specialist":"backend","files":["same.ts"],"command":"t","dependsOn":[]},{"id":"TASK-2","criteria":["b"],"specialist":"frontend","files":["same.ts"],"command":"t","dependsOn":[]}]}
```
PLANEOF
node "$PLAN" "$TMP/plans/clash.md" >/dev/null 2>&1 && bad "plan file clash accepted" || ok "plan file clash rejected"
printf '# no plan block\n' > "$TMP/plans/noblock.md"
node "$PLAN" "$TMP/plans/noblock.md" >/dev/null 2>&1 && bad "missing plan block accepted" || ok "missing plan block rejected"

echo "== 4e. Scheduler gates =="
SCHED="$ROOT/scripts/scheduler.mts"
cat > "$TMP/plans/indep.md" <<'PLANEOF'
```plan
{"request":"demo","tasks":[{"id":"TASK-1","criteria":["a"],"specialist":"Backend","files":["src/a.ts"],"command":"t","dependsOn":[]},{"id":"TASK-2","criteria":["b"],"specialist":"Frontend","files":["src/b.ts"],"command":"t","dependsOn":[]},{"id":"TASK-3","criteria":["c"],"specialist":"Database","files":["src/c.ts"],"command":"t","dependsOn":[]}]}
```
PLANEOF
node "$SCHED" "$TMP/plans/indep.md" --max-parallel 3 2>/dev/null | grep -q "Batch 1 (parallel): TASK-1, TASK-2, TASK-3" && ok "independent tasks batch in parallel" || bad "parallel batching failed"
node "$SCHED" "$TMP/plans/indep.md" --max-parallel 1 >/dev/null 2>&1 && ok "scheduler exit 0" || bad "scheduler exit nonzero"
node "$SCHED" "$TMP/plans/valid.md" --max-parallel 2 2>/dev/null | grep -q "Batch 1: TASK-1" && ok "dependent tasks topologically ordered" || bad "topological order wrong"
node "$SCHED" "$TMP/plans/cycle.md" >/dev/null 2>&1 && bad "scheduler scheduled a cycle" || ok "scheduler rejects cycle"
node "$SCHED" "$TMP/plans/clash.md" --max-parallel 3 2>/dev/null | grep -qE "Batch 1: TASK-1" && ok "file-clash tasks split across batches" || bad "file clash not separated"
# Flag-before-file argument order must also work (--max-parallel value is not a filename).
node "$SCHED" --max-parallel 2 "$TMP/plans/indep.md" >/dev/null 2>&1 && ok "scheduler accepts flag before plan path" || bad "scheduler arg-order broken"

echo "== 4f. Router gates =="
ROUTER="$ROOT/scripts/router.mts"
cat > "$TMP/plans/route_ok.md" <<'PLANEOF'
```plan
{"request":"demo","tasks":[{"id":"TASK-1","criteria":["db"],"specialist":"Database","files":["apps/backend/prisma/schema.prisma"],"command":"t","dependsOn":[]},{"id":"TASK-2","criteria":["ui"],"specialist":"Frontend","files":["apps/frontend/src/App.tsx"],"command":"t","dependsOn":[]}]}
```
PLANEOF
cat > "$TMP/plans/route_bad.md" <<'PLANEOF'
```plan
{"request":"demo","tasks":[{"id":"TASK-1","criteria":["ui"],"specialist":"Backend","files":["apps/frontend/src/App.tsx"],"command":"t","dependsOn":[]}]}
```
PLANEOF
node "$ROUTER" "$TMP/plans/route_ok.md" >/dev/null 2>&1 && ok "router: matching specialists pass" || bad "router rejected matching plan"
node "$ROUTER" "$TMP/plans/route_bad.md" --strict >/dev/null 2>&1 && bad "router --strict accepted a mismatch" || ok "router --strict rejects a mismatch"
node "$ROUTER" "$TMP/plans/route_bad.md" 2>/dev/null | grep -qi "warn" && ok "router advisory warns on mismatch" || bad "router advisory silent on mismatch"

echo "== 4g. OpenAPI engine gates =="
# Use the installed engine from the python install test (has vendor yaml available)
cd "$TMP/p1"
OPENAPI=".devcore/scripts/openapi-check.mts"
mkdir -p "$TMP/openapi"
cat > "$TMP/openapi/valid.json" <<'SPEC'
{"openapi":"3.1.0","info":{"title":"T","version":"1"},"paths":{"/x":{"get":{"responses":{"200":{"description":"ok"}}}}},"components":{"securitySchemes":{"bearer":{"type":"http","scheme":"bearer"}}}}
SPEC
cat > "$TMP/openapi/valid.yaml" <<'SPEC'
openapi: 3.0.3
info: {title: T, version: "1"}
paths:
  /x:
    get:
      parameters:
        - {name: id, in: query, required: true, schema: {type: integer}}
      responses:
        "200": {description: ok}
components:
  securitySchemes: {bearer: {type: http, scheme: bearer}}
SPEC
cat > "$TMP/openapi/bad.yaml" <<'SPEC'
openapi: 3.0.3
info: {title: T}
paths:
  /x:
    get:
      responses:
        "200": {content: {application/json: {schema: {$ref: "#/components/schemas/Missing"}}}}
SPEC
node "$OPENAPI" "$TMP/openapi/valid.json" >/dev/null 2>&1 \
  && ok "openapi: JSON spec -> exit 0" || bad "openapi JSON spec rejected"
node "$OPENAPI" "$TMP/openapi/valid.yaml" --json "$TMP/openapi/res.json" --task TASK-9 >/dev/null 2>&1 \
  && ok "openapi: YAML spec -> exit 0" || bad "openapi YAML spec rejected"
# Flags BEFORE the spec path must not hijack the spec (values like out.json / TASK-9).
node "$OPENAPI" --task TASK-8 --json "$TMP/openapi/res8.json" "$TMP/openapi/valid.json" >/dev/null 2>&1 \
  && ok "openapi: flags before spec path" || bad "openapi arg-order broken"
grep -q '"task": "TASK-8"' "$TMP/openapi/res8.json" \
  && ok "openapi: task id binds with flags-first order" || bad "openapi flags-first lost --task"
# A spec declaring only 200 must not be flagged as missing its happy path.
node "$OPENAPI" --json "$TMP/openapi/res200.json" "$TMP/openapi/valid.json" >/dev/null 2>&1
grep -q "happy-path" "$TMP/openapi/res200.json" \
  && bad "200-only spec flagged happy-path missing" || ok "openapi: 200-only counts as happy path"
node "$OPENAPI" "$TMP/openapi/bad.yaml" 2>&1 | grep -q 'unresolved \$ref' \
  && ok "openapi: broken \$ref detected" || bad "openapi broken \$ref missed"
node "$OPENAPI" "$TMP/openapi/bad.yaml" >/dev/null 2>&1 \
  && bad "openapi: invalid spec accepted" || ok "openapi: invalid spec -> exit 1"
grep -q '"task": "TASK-9"' "$TMP/openapi/res.json" \
  && ok "openapi: evidence carries TASK-ID" || bad "openapi evidence missing TASK-ID"
grep -q 'omit required parameter' "$TMP/openapi/res.json" \
  && ok "openapi: test scenarios generated" || bad "openapi test scenarios missing"
printf '{"id":1}' > "$TMP/openapi/resp.json"
node "$OPENAPI" "$TMP/openapi/valid.yaml" --response "$TMP/openapi/resp.json" --status 200 2>&1 \
  | grep -q '\[info\] response' && ok "openapi: response validator runs" || bad "openapi response validator silent"
# Offline: the engine must work without node_modules (vendored real yaml package)
mkdir -p "$TMP/offline/.devcore/scripts"
cp "$OPENAPI" "$TMP/offline/.devcore/scripts/openapi-check.mts"
cp -R .devcore/vendor "$TMP/offline/.devcore/vendor"
cp "$TMP/openapi/valid.yaml" "$TMP/offline/spec.yaml"
(cd "$TMP/offline" && node .devcore/scripts/openapi-check.mts spec.yaml >/dev/null 2>&1) \
  && ok "openapi: offline vendored yaml" || bad "openapi offline vendor failed"
echo "== 4h. Plugin runtime adapter =="
PLUG="$ROOT/plugins/devcore/index.ts"
[ -f "$PLUG" ] && ok "plugin source present" || bad "plugin source missing"
for tool in devcore_assign devcore_finish devcore_retry devcore_status; do
  grep -q "name: \"$tool\"" "$PLUG" && ok "tool: $tool" || bad "tool missing: $tool"
done
grep -q 'spawnSync("node", \[trackPath, ...args\]' "$PLUG" && ok "tracker spawned as argv array (no shell)" || bad "argv-array spawn missing"
grep -q 'shell: true' "$PLUG" && bad "plugin uses shell: true" || ok "no shell execution in plugin"
grep -q 'DEVCORE_ACTOR' "$PLUG" && ok "caller identity recorded as evidence actor" || bad "actor attribution missing"
grep -q 'gateDenied' "$PLUG" && grep -q 'ORCHESTRATORS' "$PLUG" && grep -q 'WORKERS' "$PLUG" && ok "role gates present" || bad "role gates missing"
grep -q 'flagShaped' "$PLUG" && ok "boundary rejects -- shaped values" || bad "flag-shape guard missing"
grep -qE ': any\b|as any\b|<any\b' "$PLUG" && bad "typescript discipline: 'any' found in plugin" || ok "no 'any' in plugin source"
grep -q 'ctx.location.directory' "$PLUG" && ok "tracker path resolves from plugin load location" || bad "load-location resolution missing"
grep -q 'cwd: projectRoot' "$PLUG" && ok "plugin pins tracker cwd to project root (no shadow DB)" || bad "plugin does not pin cwd (shadow-DB risk)"
grep -q 'path.dirname(path.dirname(path.dirname(trackPath)))' "$PLUG" && ok "cwd resolution walks three levels to the project root" || bad "cwd resolution off-by-one (shadow-DB risk)"
node "$ROOT/scripts/security-check.mts" "$PLUG" >/dev/null 2>&1 && ok "security scan: plugin clean" || bad "security scan flagged plugin"
for inst in install.py install.sh install.ps1; do
  grep -qE 'plugins[\\/]devcore' "$ROOT/$inst" && grep -q 'local-only' "$ROOT/$inst" \
    && ok "$inst wires the plugin (local-only)" || bad "$inst does not wire the plugin"
done
grep -q 'devcore_assign' "$ROOT/agents/devcore.md" && ok "orchestrator instructions prefer typed tools" || bad "devcore.md lacks typed-tool guidance"
grep -q 'devcore_finish' "$ROOT/agents/tester.md" && ok "tester instructions prefer typed tools" || bad "tester.md lacks typed-tool guidance"

cd "$ROOT"
echo "== 5. Cross-file consistency =="
if node scripts/check-consistency.mts; then ok "cross-file consistency gate"; else bad "cross-file consistency gate"; fi

echo ""
echo "RESULT: $PASS ok, $FAIL fail"
[ "$FAIL" -eq 0 ] || exit 1