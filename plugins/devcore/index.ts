/**
 * DevCore — V2 Plugin Runtime Adapter (EXPERIMENTAL SKELETON).
 *
 * Typed tools (`devcore_assign` / `devcore_finish` / `devcore_retry` / `devcore_status`)
 * wrapping the deterministic tracker in `.devcore/scripts/track.mts`.
 *
 * Why this exists:
 *   Agent permission patterns that match shell *command text* are not a hard sandbox
 *   (see SECURITY.md, "Known limitations"). Typed tools remove free-form command
 *   strings from the agent's hands:
 *     * arguments are validated against a JSON schema + strict runtime guards,
 *     * the tracker is spawned as an argv array (`spawnSync`, no shell, no
 *       interpolation), so nothing an agent writes can reshape tracker flags,
 *     * mutation tools are role-gated by the *calling agent identity*
 *       (`context.agent`) — assign/retry: DevCore only; finish: workers
 *       (specialists + Tester), plus the orchestrator for implemented/FAIL,
 *     * the caller identity is also recorded as the evidence actor
 *       (`DEVCORE_ACTOR`), so every event names the real agent.
 *
 * What it does NOT do:
 *   It never reimplements the evidence chain. `track.mts` stays the single source
 *   of truth (PASS only via Tester, verification command locked at assign time,
 *   exit-0 required, append-only events, atomic claims). This plugin is a thin
 *   transport — ROADMAP ground rule #3 ("the evidence chain is sacred").
 *
 * Status: experimental. The installers copy this file to
 * `.opencode/plugins/devcore.ts` (local mode only — `--global` skips it with a
 * notice, because the tracker path resolves from the plugin's load location).
 * After installing, restart the OpenCode service so the plugin is evaluated.
 * See README.md next to this file.
 */
import { Plugin } from "@opencode/plugin"
import { spawnSync } from "node:child_process"
import { existsSync } from "node:fs"
import path from "node:path"

/** Agents allowed to open/retry assignments — orchestration only, never implements. */
const ORCHESTRATORS: readonly string[] = ["DevCore"]
/** Agents allowed to close assignments — the five specialists plus the Tester. */
const WORKERS: readonly string[] = ["Backend", "Frontend", "Database", "Mobile", "Security", "Tester"]
/** Agents a task assignment may name (Tester records are opened by the orchestrator too). */
const ASSIGNABLE: readonly string[] = ["Backend", "Frontend", "Database", "Mobile", "Security", "Tester"]
/** Tracker agent whitelist, mirrored from `scripts/track.mts` VALID_AGENTS. */

const TIMEOUT_DEFAULT_MS = 30_000
/** `finish PASS` executes the recorded verification command — test suites can run long. */
const TIMEOUT_FINISH_MS = 600_000
const MAX_OUTPUT_CHARS = 20_000

type ToolResult = { content: string }

type Validation<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: string }

function err<T = never>(error: string): Validation<T> {
  return { ok: false, error }
}

interface AssignInput {
  readonly taskRef: string
  readonly agent: string
  readonly description: string
  readonly criteria: string
  readonly command: string
  readonly files: readonly string[]
  readonly dependsOn: readonly string[]
}

const FINISH_RESULTS = ["PASS", "FAIL", "implemented"] as const
type FinishResult = (typeof FINISH_RESULTS)[number]

interface FinishInput {
  readonly id: string
  readonly result: FinishResult
  readonly note: string
  readonly criteria: string
  readonly verificationRef: string
}

const STATUS_KINDS = ["summary", "report", "next", "show", "list"] as const
type StatusKind = (typeof STATUS_KINDS)[number]

interface StatusInput {
  readonly kind: StatusKind
  readonly id: string
  readonly agent: string
  readonly status: string
}

interface TrackerRun {
  readonly exitCode: number
  readonly text: string
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

/**
 * Reject flag-shaped values at the boundary: tracker argv parsing must never see
 * an agent-supplied token starting with `--`, or a value could reshape flags.
 */
function flagShaped(value: string): boolean {
  return value.startsWith("--")
}

function requireString(rec: Record<string, unknown>, key: string): Validation<string> {
  const value = rec[key]
  if (typeof value !== "string" || value.trim() === "") {
    return err(`'${key}' must be a non-empty string`)
  }
  if (flagShaped(value)) {
    return err(`'${key}' must not start with "--" (reserved for tracker flags)`)
  }
  return { ok: true, value }
}

function optionalString(rec: Record<string, unknown>, key: string): Validation<string> {
  const value = rec[key]
  if (value === undefined) return { ok: true, value: "" }
  if (typeof value !== "string") return err(`'${key}' must be a string`)
  if (flagShaped(value)) return err(`'${key}' must not start with "--" (reserved for tracker flags)`)
  return { ok: true, value }
}

function optionalStringArray(rec: Record<string, unknown>, key: string): Validation<readonly string[]> {
  const value = rec[key]
  if (value === undefined) return { ok: true, value: [] }
  if (!Array.isArray(value) || value.some((item) => typeof item !== "string")) {
    return err(`'${key}' must be an array of strings`)
  }
  return { ok: true, value }
}

function validateAssign(input: unknown): Validation<AssignInput> {
  if (!isRecord(input)) return err("input must be an object")
  const taskRef = requireString(input, "task_ref")
  if (!taskRef.ok) return err(taskRef.error)
  const agent = requireString(input, "agent")
  if (!agent.ok) return err(agent.error)
  if (!ASSIGNABLE.includes(agent.value)) {
    return err(`'agent' must be one of: ${ASSIGNABLE.join(", ")}`)
  }
  const description = requireString(input, "description")
  if (!description.ok) return err(description.error)
  const criteria = requireString(input, "criteria")
  if (!criteria.ok) return err(criteria.error)
  const command = requireString(input, "command")
  if (!command.ok) return err(command.error)
  const files = optionalStringArray(input, "files")
  if (!files.ok) return err(files.error)
  const dependsOn = optionalStringArray(input, "depends_on")
  if (!dependsOn.ok) return err(dependsOn.error)
  return {
    ok: true,
    value: {
      taskRef: taskRef.value,
      agent: agent.value,
      description: description.value,
      criteria: criteria.value,
      command: command.value,
      files: files.value,
      dependsOn: dependsOn.value,
    },
  }
}

function validateFinish(input: unknown): Validation<FinishInput> {
  if (!isRecord(input)) return err("input must be an object")
  const id = requireString(input, "id")
  if (!id.ok) return err(id.error)
  const rawResult = input["result"]
  const result =
    typeof rawResult === "string" ? FINISH_RESULTS.find((candidate) => candidate === rawResult) : undefined
  if (result === undefined) {
    return err(`'result' must be one of: ${FINISH_RESULTS.join(", ")}`)
  }
  const note = optionalString(input, "note")
  if (!note.ok) return err(note.error)
  if (result === "FAIL" && note.value.trim() === "") {
    return err("FAIL requires a concrete reason in 'note' (what failed and why)")
  }
  const criteria = optionalString(input, "criteria")
  if (!criteria.ok) return err(criteria.error)
  const verificationRef = optionalString(input, "verification_ref")
  if (!verificationRef.ok) return err(verificationRef.error)
  return {
    ok: true,
    value: { id: id.value, result, note: note.value, criteria: criteria.value, verificationRef: verificationRef.value },
  }
}

function validateStatus(input: unknown): Validation<StatusInput> {
  if (!isRecord(input)) return err("input must be an object")
  const rawKind = input["kind"]
  const kind = typeof rawKind === "string" ? STATUS_KINDS.find((candidate) => candidate === rawKind) : undefined
  if (kind === undefined) {
    return err(`'kind' must be one of: ${STATUS_KINDS.join(", ")}`)
  }
  const id = optionalString(input, "id")
  if (!id.ok) return err(id.error)
  if (kind === "show" && id.value.trim() === "") {
    return err("'id' is required when kind='show'")
  }
  const agent = optionalString(input, "agent")
  if (!agent.ok) return err(agent.error)
  const status = optionalString(input, "status")
  if (!status.ok) return err(status.error)
  return { ok: true, value: { kind, id: id.value, agent: agent.value, status: status.value } }
}

function validateId(input: unknown): Validation<string> {
  if (!isRecord(input)) return err("input must be an object")
  return requireString(input, "id")
}

/** Role gate: fail closed when the calling agent identity is unknown. */
function gateDenied(agent: string | undefined, tool: string, allowed: readonly string[]): string | null {
  if (agent === undefined) {
    return `caller identity unknown (context.agent missing) — ${tool} requires a known agent`
  }
  if (!allowed.includes(agent)) {
    return `${tool} is restricted to: ${allowed.join(", ")} (caller: ${agent})`
  }
  return null
}

function runTracker(trackPath: string, args: readonly string[], actor: string, timeoutMs: number): TrackerRun {
  // Pin the child cwd to the project root: track.mts resolves its DB from
  // process.cwd() AND runs recorded verification commands in its own cwd.
  // Without this, typed tools would write a shadow tracker.db under the
  // OpenCode server's cwd and execute verification in the wrong directory.
  // trackPath = <projectRoot>/.devcore/scripts/track.mts — three levels up.
  const projectRoot = path.dirname(path.dirname(path.dirname(trackPath)))
  const res = spawnSync("node", [trackPath, ...args], {
    encoding: "utf8",
    timeout: timeoutMs,
    cwd: projectRoot,
    env: { ...process.env, DEVCORE_ACTOR: actor },
  })
  if (res.error !== undefined) {
    return { exitCode: 1, text: `failed to spawn node: ${res.error.message}` }
  }
  const combined = `${res.stdout ?? ""}${res.stderr ?? ""}`.trim()
  const text =
    combined.length > MAX_OUTPUT_CHARS
      ? `${combined.slice(0, MAX_OUTPUT_CHARS)}\n…[output truncated at ${MAX_OUTPUT_CHARS} chars]`
      : combined
  return { exitCode: res.status ?? 1, text: text === "" ? "(no output)" : text }
}

export default Plugin.define({
  id: "devcore.tracker",
  async setup(ctx) {
    const trackPath = path.join(ctx.location.directory, ".devcore", "scripts", "track.mts")

    const missingTracker = (): ToolResult | null =>
      existsSync(trackPath)
        ? null
        : {
            content:
              "DevCore tracker not found at .devcore/scripts/track.mts — install DevCore in this project first.",
          }

    const callerAgent = (context: { agent?: unknown }): string | undefined =>
      typeof context.agent === "string" ? context.agent : undefined

    await ctx.tool.transform((editor) => {
      editor.add({
        name: "devcore_assign",
        description:
          "Open a tracked assignment. Locks the verification command at assign time: a later Tester PASS runs exactly this command and PASSes only on exit 0. Orchestrator (DevCore) only. Maps to `track.mts assign`.",
        input: {
          type: "object",
          properties: {
            task_ref: { type: "string", description: "Stable task id, e.g. TASK-1" },
            agent: {
              type: "string",
              enum: [...ASSIGNABLE],
              description: "Specialist that implements, or Tester for the verification record",
            },
            description: { type: "string", description: "The task item: what to build/verify" },
            criteria: { type: "string", description: "Acceptance criteria" },
            command: { type: "string", description: "Verification command; must exit 0 for PASS" },
            files: {
              type: "array",
              items: { type: "string" },
              description: "Target files — ownership guard against parallel tasks",
            },
            depends_on: {
              type: "array",
              items: { type: "string" },
              description: "task_refs that must have a PASS record before this one may run",
            },
          },
          required: ["task_ref", "agent", "description", "criteria", "command"],
          additionalProperties: false,
        },
        execute: async (input, context): Promise<ToolResult> => {
          const missing = missingTracker()
          if (missing !== null) return missing
          const agent = callerAgent(context)
          const denied = gateDenied(agent, "devcore_assign", ORCHESTRATORS)
          if (denied !== null) return { content: `devcore_assign denied: ${denied}` }
          const parsed = validateAssign(input)
          if (!parsed.ok) return { content: `devcore_assign rejected: ${parsed.error}` }
          const value = parsed.value
          const args = [
            "assign",
            value.taskRef,
            value.agent,
            value.description,
            "--criteria",
            value.criteria,
            "--command",
            value.command,
            "--owner",
            agent ?? "unknown",
          ]
          if (value.files.length > 0) args.push("--files", value.files.join(","))
          if (value.dependsOn.length > 0) args.push("--depends-on", value.dependsOn.join(","))
          const run = runTracker(trackPath, args, agent ?? "unknown", TIMEOUT_DEFAULT_MS)
          return { content: `exit=${run.exitCode}\n${run.text}` }
        },
      })

      editor.add({
        name: "devcore_finish",
        description:
          "Close an assignment. PASS (Tester records only): the tracker itself runs the command recorded at assign time and stores the evidence — never supply a command here. FAIL: requires a concrete note — the orchestrator records blocked/failed specialist reports. implemented: records a specialist's completion, awaiting Tester. Maps to `track.mts finish`.",
        input: {
          type: "object",
          properties: {
            id: { type: "string", description: "Assignment id (the number from assign output, as a string)" },
            result: { type: "string", enum: [...FINISH_RESULTS], description: "PASS | FAIL | implemented" },
            note: { type: "string", description: "Required for FAIL: what failed and why" },
            criteria: { type: "string", description: "Optional: criteria update recorded with PASS" },
            verification_ref: { type: "string", description: "Optional: external verification reference" },
          },
          required: ["id", "result"],
          additionalProperties: false,
        },
        execute: async (input, context): Promise<ToolResult> => {
          const missing = missingTracker()
          if (missing !== null) return missing
          const agent = callerAgent(context)
          const parsed = validateFinish(input)
          if (!parsed.ok) return { content: `devcore_finish rejected: ${parsed.error}` }
          // Result-aware gate: PASS stays with the workers (the tracker
          // additionally enforces PASS on Tester records only); the
          // orchestrator may record `implemented` (specialist reports) and
          // `FAIL` (blocked/failed reports — agents/devcore.md Phase 2).
          const allowed =
            parsed.value.result === "PASS" ? WORKERS : [...WORKERS, ...ORCHESTRATORS]
          const denied = gateDenied(agent, "devcore_finish", allowed)
          if (denied !== null) return { content: `devcore_finish denied: ${denied}` }
          const value = parsed.value
          const args = ["finish", value.id, value.result]
          if (value.result === "FAIL" || value.result === "implemented") {
            if (value.note !== "") args.push("--note", value.note)
          }
          if (value.result === "PASS") {
            if (value.criteria !== "") args.push("--criteria", value.criteria)
            if (value.verificationRef !== "") args.push("--verification-ref", value.verificationRef)
          }
          const run = runTracker(trackPath, args, agent ?? "unknown", TIMEOUT_FINISH_MS)
          return { content: `exit=${run.exitCode}\n${run.text}` }
        },
      })

      editor.add({
        name: "devcore_retry",
        description:
          "Open a new attempt for a FAILed assignment (max 3 attempts per task+agent, then escalate to the human). Orchestrator (DevCore) only. Maps to `track.mts retry`.",
        input: {
          type: "object",
          properties: { id: { type: "string", description: "Assignment id (the FAILed record)" } },
          required: ["id"],
          additionalProperties: false,
        },
        execute: async (input, context): Promise<ToolResult> => {
          const missing = missingTracker()
          if (missing !== null) return missing
          const agent = callerAgent(context)
          const denied = gateDenied(agent, "devcore_retry", ORCHESTRATORS)
          if (denied !== null) return { content: `devcore_retry denied: ${denied}` }
          const parsed = validateId(input)
          if (!parsed.ok) return { content: `devcore_retry rejected: ${parsed.error}` }
          const run = runTracker(trackPath, ["retry", parsed.value], agent ?? "unknown", TIMEOUT_DEFAULT_MS)
          return { content: `exit=${run.exitCode}\n${run.text}` }
        },
      })

      editor.add({
        name: "devcore_status",
        description:
          "Read-only tracker views: summary | report (verification coverage per task) | next (ready assignments) | show (single record) | list (optional agent/status filters). Any agent may read. Maps to `track.mts` read commands.",
        input: {
          type: "object",
          properties: {
            kind: { type: "string", enum: [...STATUS_KINDS], description: "Which read view to run" },
            id: { type: "string", description: "Required for kind='show'" },
            agent: { type: "string", description: "Filter for kind='list'" },
            status: { type: "string", description: "Filter for kind='list'" },
          },
          required: ["kind"],
          additionalProperties: false,
        },
        execute: async (input, context): Promise<ToolResult> => {
          const missing = missingTracker()
          if (missing !== null) return missing
          const parsed = validateStatus(input)
          if (!parsed.ok) return { content: `devcore_status rejected: ${parsed.error}` }
          const value = parsed.value
          const args: string[] = []
          switch (value.kind) {
            case "summary":
              args.push("summary")
              break
            case "report":
              args.push("report")
              break
            case "next":
              args.push("next")
              break
            case "show":
              args.push("show", value.id, "--json")
              break
            case "list":
              args.push("list", "--json")
              if (value.agent !== "") args.push("--agent", value.agent)
              if (value.status !== "") args.push("--status", value.status)
              break
          }
          const actor = callerAgent(context) ?? "unknown"
          const run = runTracker(trackPath, args, actor, TIMEOUT_DEFAULT_MS)
          return { content: `exit=${run.exitCode}\n${run.text}` }
        },
      })
    })
  },
})
