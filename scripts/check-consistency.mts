#!/usr/bin/env node
/**
 * DevCore cross-file consistency gate (repo dev tool — run from repo root).
 *
 * Several files must always agree; this script makes that enforcement automatic
 * instead of relying on memory. Called by verify.sh (and therefore the
 * pre-commit hook). Exit 0 = consistent, 1 = drift found.
 *
 * Checks:
 *  1. Agent roster: agents/*.md  ↔ track.mts VALID_AGENTS ↔ install.py AGENT_FILES
 *     ↔ install.sh case map ↔ install.ps1 $map ↔ README roster table
 *     ↔ devcore.md specialist roster.
 *  2. Default models: every agent declares one; the verification chain
 *     (DevCore + Tester) shares one model; the five specialists share one;
 *     all bundled defaults are OpenCode-shipped `opencode/*` models.
 *  3. Skills: every skills/<name>/SKILL.md is referenced by instructions/skill-auto.md
 *     (and the count matches the documented number).
 *  4. Commands: every commands/*.md has frontmatter with a description; the
 *     count matches the documented number.
 *  5. Legacy-agent cleanup lists are identical across all four installers
 *     (install.mjs primary + install.py / install.sh / install.ps1 fallbacks).
 *  6. Plugin runtime adapter: source safety markers, installer wiring
 *     (local-only), manifest key, and agent guidance preferring typed tools.
 */
import { readFileSync, readdirSync, existsSync } from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const read = (p: string): string => readFileSync(path.join(ROOT, p), "utf8");

let pass = 0, fail = 0;
const ok = (m: string): void => { console.log(`  ok: ${m}`); pass++; };
const bad = (m: string): void => { console.log(`  FAIL: ${m}`); fail++; };

const ALL_AGENTS = ["DevCore", "Backend", "Frontend", "Database", "Mobile", "Security", "Tester"];
const SPECIALISTS = ["Backend", "Frontend", "Database", "Mobile", "Security"];
const EXPECTED_SKILLS = 15;   // all skills in skills/ directory
const EXPECTED_COMMANDS = 7;  // devcore, plan, dispatch, verify, status, openapi, security-scan
const LEGACY = ["dedecore.md", "dededeveloper.md", "dedetester.md"];

/* ---- 1. Agent roster consistency ------------------------------------ */
console.log("== consistency: agent roster ==");

const agentFiles = readdirSync(path.join(ROOT, "agents")).filter((f) => f.endsWith(".md"));
const fromAgentFiles = new Set(
  agentFiles.map((f) => (read(`agents/${f}`).match(/^name:\s*(\S+)/m) || [])[1]).filter(Boolean)
);
const rosterOk = ALL_AGENTS.every((a) => fromAgentFiles.has(a)) && fromAgentFiles.size === ALL_AGENTS.length;
rosterOk ? ok(`agents/*.md declares exactly ${ALL_AGENTS.length} agents`)
         : bad(`agents/*.md roster drifted: [${[...fromAgentFiles].join(", ")}]`);

const trackSrc = read("scripts/track.mts");
const trackSet = new Set((trackSrc.match(/VALID_AGENTS = new Set\(\[([^\]]+)\]/) || [])[1]?.match(/"(\w+)"/g)?.map((s) => s.slice(1, -1)) || []);
[...ALL_AGENTS].every((a) => trackSet.has(a)) && trackSet.size === ALL_AGENTS.length
  ? ok("track.mts VALID_AGENTS matches") : bad(`track.mts VALID_AGENTS drifted: [${[...trackSet].join(", ")}]`);

const pySrc = read("install.py");
const mjsSrc = read("install.mjs");
const pySet = new Set((pySrc.match(/AGENT_FILES = \{([\s\S]*?)\}/) || [])[1]?.match(/"(\w+)"\s*:/g)?.map((s) => s.match(/"(\w+)"/)[1]) || []);
[...ALL_AGENTS].every((a) => pySet.has(a)) && pySet.size === ALL_AGENTS.length
  ? ok("install.py AGENT_FILES matches") : bad(`install.py AGENT_FILES drifted: [${[...pySet].join(", ")}]`);

const shSrc = read("install.sh");
const shSet = new Set(shSrc.match(/(\w+)\) f=\w+\.md/g)?.map((s) => s.replace(") f=", "|").split("|")[0]) || []);
[...ALL_AGENTS].every((a) => shSet.has(a)) && shSet.size === ALL_AGENTS.length
  ? ok("install.sh agent case-map matches") : bad(`install.sh case-map drifted: [${[...shSet].join(", ")}]`);

const ps1Src = read("install.ps1");
const ps1Line = (ps1Src.match(/\$map = @\{([^}]+)\}/) || [])[1] || "";
const ps1Set = new Set(ps1Line.match(/(\w+)="\w+\.md"/g)?.map((s) => s.split("=")[0]) || []);
[...ALL_AGENTS].every((a) => ps1Set.has(a)) && ps1Set.size === ALL_AGENTS.length
  ? ok("install.ps1 \$map matches") : bad(`install.ps1 \$map drifted: [${[...ps1Set].join(", ")}]`);

const readmeSet = new Set(read("README.md").match(/\| \*\*(\w+)\*\* \|/g)?.map((s) => s.match(/\*\*(\w+)\*\*/)[1]) || []);
[...ALL_AGENTS].every((a) => readmeSet.has(a))
  ? ok("README agent table matches") : bad(`README agent table drifted: [${[...readmeSet].join(", ")}]`);

const fcRoster = new Set(read("agents/devcore.md").match(/\| \*\*(\w+)\*\* \|/g)?.map((s) => s.match(/\*\*(\w+)\*\*/)[1]) || []);
const expectedRoster = ALL_AGENTS.filter((a) => a !== "DevCore"); // orchestrator is not in its own roster
expectedRoster.every((a) => fcRoster.has(a)) && fcRoster.size === expectedRoster.length
  ? ok("devcore.md specialist roster matches") : bad(`devcore.md roster drifted: [${[...fcRoster].join(", ")}]`);

/* ---- 2. Default models ---------------------------------------------- */
console.log("== consistency: default models ==");
const models: Record<string, string> = {};
for (const f of agentFiles) {
  const m = read(`agents/${f}`).match(/^model:\s*(\S+)/m);
  if (!m) { bad(`agents/${f} has no model:`); continue; }
  models[f] = m[1];
}
if (Object.values(models).every(Boolean)) ok("every agent declares a model");
else bad("some agent lacks a model");
const chain = models["devcore.md"], testers = models["tester.md"];
chain && chain === testers
  ? ok(`verification chain shares one model (${chain})`) : bad("DevCore and Tester models differ");
const specModels = new Set(SPECIALISTS.map((a) => models[`${a.toLowerCase()}.md`]));
specModels.size === 1
  ? ok(`specialists share one model (${[...specModels][0]})`) : bad(`specialist models differ: [${[...specModels].join(", ")}]`);
const allOpencode = Object.values(models).every((m) => m.startsWith("opencode/"));
allOpencode
  ? ok("all bundled defaults are OpenCode-shipped opencode/* models")
  : bad(`non-opencode default(s): ${Object.entries(models).filter(([, m]) => !m.startsWith("opencode/")).map(([f, m]) => `${f}=${m}`).join(", ")}`);
chain !== [...specModels][0]
  ? ok("verification-chain model differs from specialist model (two-tier setup)")
  : bad("verification chain and specialists use the same model — two-tier setup lost");

/* ---- 2b. Agent modes (regression: subagents must not be user-selectable) ---- */
console.log("== consistency: agent modes ==");
const modeOf = (file: string): string | undefined =>
  (read(`agents/${file}`).match(/^mode:\s*(\S+)/m) || [])[1];
const NON_ORCH = [...SPECIALISTS, "Tester"];
modeOf("devcore.md") === "primary"
  ? ok("DevCore is the only primary agent")
  : bad("DevCore is not primary");
NON_ORCH.every((a) => modeOf(`${a.toLowerCase()}.md`) === "subagent")
  ? ok(`all ${NON_ORCH.length} specialists + Tester are mode: subagent`)
  : bad(`non-orchestrator agent(s) not subagent: ${NON_ORCH.filter((a) => modeOf(`${a.toLowerCase()}.md`) !== "subagent").join(", ")}`);
const fcSrcModes = read("agents/devcore.md");
NON_ORCH.every((a) => fcSrcModes.includes(`resource: "${a}"`) || fcSrcModes.includes(`resource: ${a}`))
  ? ok("orchestrator has a subagent allow rule for every specialist + Tester")
  : bad("orchestrator missing a subagent allow rule");

/* ---- 3. Skills ------------------------------------------------------- */
console.log("== consistency: skills ==");
const skillDirs = readdirSync(path.join(ROOT, "skills"), { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name);
const skillAuto = read("instructions/skill-auto.md");
const missing = skillDirs.filter((s) => !skillAuto.includes(`\`${s}\``));
missing.length === 0
  ? ok(`skill-auto.md references all ${skillDirs.length} skills`) : bad(`skill-auto.md missing: ${missing.join(", ")}`);
skillDirs.length === EXPECTED_SKILLS
  ? ok(`skill count == ${EXPECTED_SKILLS}`) : bad(`skill count ${skillDirs.length} != documented ${EXPECTED_SKILLS}`);
const failBeforeSkills = fail;
for (const s of skillDirs) {
  const p = path.join(ROOT, "skills", s, "SKILL.md");
  if (!existsSync(p)) { bad(`skills/${s}/SKILL.md missing`); continue; }
  const fm = readFileSync(p, "utf8");
  if (!/^name:/m.test(fm) || !/^description:/m.test(fm)) bad(`skills/${s}/SKILL.md frontmatter incomplete`);
  const lic = (fm.match(/^license:\s*(.+)$/m) || [])[1];
  if (lic && /LICENSE\.txt/i.test(lic) && !existsSync(path.join(ROOT, "skills", s, "LICENSE.txt"))) {
    bad(`skills/${s}/SKILL.md references LICENSE.txt but the file is missing`);
  }
}
if (fail === failBeforeSkills) ok("every skill has valid frontmatter (+ LICENSE.txt where referenced)");

/* ---- 4. Commands ------------------------------------------------------ */
console.log("== consistency: commands ==");
const cmdFiles = readdirSync(path.join(ROOT, "commands")).filter((f) => f.endsWith(".md"));
const noFm = cmdFiles.filter((f) => {
  const c = read(`commands/${f}`);
  return !c.startsWith("---") || !/^description:/m.test(c);
});
noFm.length === 0 ? ok(`all ${cmdFiles.length} commands have frontmatter`) : bad(`commands missing frontmatter: ${noFm.join(", ")}`);
cmdFiles.length === EXPECTED_COMMANDS
  ? ok(`command count == ${EXPECTED_COMMANDS}`) : bad(`command count ${cmdFiles.length} != documented ${EXPECTED_COMMANDS}`);

/* ---- 5. Legacy cleanup lists ------------------------------------------ */
console.log("== consistency: legacy cleanup lists ==");
for (const [name, src] of [["install.mjs", mjsSrc], ["install.py", pySrc], ["install.sh", shSrc], ["install.ps1", ps1Src]]) {
  const missingLegacy = LEGACY.filter((l) => !src.includes(l));
  missingLegacy.length === 0 ? ok(`${name} lists all legacy agents`) : bad(`${name} missing legacy entries: ${missingLegacy.join(", ")}`);
}

console.log(`\n== consistency: orchestration discipline ==`);
const fc = read("agents/devcore.md");
const allAgentFiles = ["devcore", ...SPECIALISTS.map((a) => a.toLowerCase()), "tester"];
const guards: [string, boolean][] = [
  ["project boundary check present", fc.includes("Project Boundary Check")],
  ["no broad bash shell allow", !fc.includes('resource: "bash *"')],
  ["no broad python3 shell allow", !fc.includes('resource: "python3 *"')],
  ["no broad curl shell allow", !fc.includes('resource: "curl *"')],
  ["specialists cannot call the tracker", SPECIALISTS.every((a) => {
    const s = read(`agents/${a.toLowerCase()}.md`);
    return s.includes('resource: "*"') && s.includes("effect: deny") && !s.includes("track.mts");
  })],
  ["specialists cannot edit tasks/", SPECIALISTS.every((a) => read(`agents/${a.toLowerCase()}.md`).includes("tasks/**"))],
  [".devcore/** edit denied for all 7 agents", allAgentFiles.every((f) => read(`agents/${f}.md`).includes('resource: ".devcore/**"'))],
  [".opencode/** edit denied for all 7 agents", allAgentFiles.every((f) => read(`agents/${f}.md`).includes('resource: ".opencode/**"'))],
  ["agent backup in install.py", pySrc.includes('replace_dir(bundle / "agents"')],
  ["agent backup in install.sh", shSrc.includes('backup_dir "$OC/agents"')],
  ["agent backup in install.ps1", ps1Src.includes('Backup-Dir (Join-Path $OC "agents")')],
  ["wrong-directory warning in all installers", pySrc.includes("warn_if_not_project") && shSrc.includes("no project markers") && ps1Src.includes("no project markers")],
  ["WAL + busy timeout for concurrent writers", trackSrc.includes("PRAGMA journal_mode=WAL") && trackSrc.includes("PRAGMA busy_timeout")],
  ["atomic claim in assign", trackSrc.includes("BEGIN IMMEDIATE") && trackSrc.includes("activeClaim")],
  ["actor recorded in events", trackSrc.includes("actor TEXT NOT NULL DEFAULT ''") && trackSrc.includes("DEVCORE_ACTOR")],
  ["dependencies, next, heartbeat supported", trackSrc.includes("--depends-on") && trackSrc.includes("function cmdNext") && trackSrc.includes("function cmdHeartbeat")],
  ["file ownership conflict guard", trackSrc.includes("--files") && trackSrc.includes("file ownership conflict")],
  ["parallel rounds policy present", fc.includes("Cap the round at 2–3 tasks")],
  ["no shell chaining rule present", fc.includes("Never chain shell commands")],
  ["no question-based model/directory prompt in installers", [pySrc, shSrc, ps1Src].every(s => !s.includes("question tool"))],
  ["install manifest written by all installers", [pySrc, mjsSrc, shSrc, ps1Src].every(s => s.includes("install.json"))],
  ["startup install check present", fc.includes("Install Check") && fc.includes(".devcore/install.json")],
];
for (const [label, condition] of guards) condition ? ok(label) : bad(label);

console.log(`\n== consistency: plugin runtime adapter ==`);
const plugSrc = read("plugins/devcore/index.ts");
const plugSrcSh = shSrc;
const plugGuards: [string, boolean][] = [
  ["plugin declares all 4 typed tools", ["devcore_assign", "devcore_finish", "devcore_retry", "devcore_status"].every((t) => plugSrc.includes(`name: "${t}"`))],
  ["plugin spawns the tracker without a shell", plugSrc.includes('spawnSync("node", [trackPath, ...args]') && !plugSrc.includes("shell: true")],
  ["plugin role-gates mutations (fail-closed)", plugSrc.includes("ORCHESTRATORS") && plugSrc.includes("WORKERS") && plugSrc.includes("gateDenied")],
  ["finish gate is result-aware (PASS stays with workers; orchestrator: implemented+FAIL)", plugSrc.includes('result === "PASS"') && plugSrc.includes("[...WORKERS, ...ORCHESTRATORS]")],
  ["plugin records the caller as evidence actor", plugSrc.includes("DEVCORE_ACTOR")],
  ["plugin rejects -- shaped values at the boundary", plugSrc.includes("flagShaped")],
  ["all installers wire the plugin from plugins/devcore", [pySrc, mjsSrc, plugSrcSh, ps1Src].every((s) => /plugins[\\/]devcore/.test(s))],
  ["plugin is local-only in all installers", [pySrc, mjsSrc, plugSrcSh, ps1Src].every((s) => s.includes("local-only"))],
  ["installers record plugins in the manifest", [pySrc, mjsSrc, plugSrcSh, ps1Src].every((s) => s.includes("plugins"))],
  ["orchestrator instructions prefer typed tools", fc.includes("devcore_assign") && fc.includes("devcore_finish")],
  ["tester instructions prefer typed tools", read("agents/tester.md").includes("devcore_finish")],
];
for (const [label, condition] of plugGuards) condition ? ok(label) : bad(label);

console.log(`\nCONSISTENCY RESULT: ${pass} ok, ${fail} fail`);
process.exit(fail === 0 ? 0 : 1);