import { spawn } from "node:child_process";
import { chmodSync, cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { Worker } from "node:worker_threads";
import { sentence } from "./format";

/** One call through Swytchcode. "agent" is what the AI may use. "vault" holds the bank and the alarm; only our server uses it. */
export type SwyProject = "agent" | "vault";
export type SwyInput = { body?: unknown; params?: Record<string, string>; headers?: Record<string, string> };
export type SwyOutcome =
  | { kind: "ok"; status: number; data: unknown }
  | { kind: "blocked"; ruleId: string; message: string }
  | { kind: "error"; message: string };

const TIMEOUT_MS = 45_000;
const STATE = path.join(os.tmpdir(), "countersign-swytchcode");
const hosted = () => Boolean(process.env.VERCEL || process.env.SWYTCHCODE_HOSTED);

function nativeCli(): string {
  const name = `swytchcode-cli-${process.platform}-${process.arch}`;
  const file = path.join(/* turbopackIgnore: true */ process.cwd(), "node_modules", name, "bin", process.platform === "win32" ? "swytchcode.exe" : "swytchcode");
  if (!existsSync(file)) throw new Error(`The Swytchcode program is missing (${name}). Run npm install.`);
  return file;
}

/** Runtime 1.2.1 pipes the arguments in but does not pass --stdin, so CLI 2.28.5 would run the call without them. */
function wrapper(): string {
  const file = path.join(STATE, "swytchcode");
  if (!existsSync(file)) {
    mkdirSync(STATE, { recursive: true });
    writeFileSync(file, '#!/bin/sh\nexec "$COUNTERSIGN_SWY_BIN" "$@" --stdin\n');
    chmodSync(file, 0o755);
  }
  return file;
}

function childEnv(): Record<string, string> {
  return {
    SWYTCHCODE_BIN: wrapper(), COUNTERSIGN_SWY_BIN: nativeCli(),
    SWYTCHCODE_BASE_URL_COUNTERSIGN_COUNTERSIGN: process.env.APP_URL ?? "http://localhost:3000",
    SWYTCHCODE_BASE_URL_STRIPE_STRIPE: "https://api.stripe.com",
    SWYTCHCODE_BASE_URL_GMAIL_GMAIL: "https://gmail.googleapis.com",
    ...(hosted() && { HOME: path.join(STATE, "home") }),
  };
}

const rulesFile = (dir: string) => path.join(dir, ".swytchcode", "integrations", "policies.json");
const copies = new Set<string>();
/**
 * Every call runs from a copy in the temp folder. A deployment is read-only, and the CLI also changes the project it runs in: asked
 * for a tool the project does not list, it downloads the service and adds it. Without a rules file the CLI allows every call, so a
 * missing one stops us here.
 */
export function projectDir(p: SwyProject, root = process.cwd()): string {
  const source = path.join(root, "swytchcode", p), copy = path.join(STATE, `${p}-${process.pid}`);
  if (copies.has(source) && existsSync(rulesFile(copy))) return copy;
  if (!existsSync(rulesFile(source))) throw new Error(`The Swytchcode rules for "${p}" are missing`);
  cpSync(source, copy, { recursive: true, force: true });
  copies.add(source);
  return copy;
}
/** True when a rule of this project allows the tool. */
const allows = (p: SwyProject, tool: string) =>
  (JSON.parse(readFileSync(rulesFile(projectDir(p)), "utf8")) as { policies: { target: string[]; action: { type: string } }[] }).policies.some((r) => r.action.type === "ALLOW" && r.target.includes(tool));

const run = (args: string[], project: SwyProject, input: string) => new Promise<number | null>((resolve, reject) => {
  const env = childEnv();
  const child = spawn(env.COUNTERSIGN_SWY_BIN, args, { cwd: projectDir(project), env: { ...process.env, ...env }, stdio: ["pipe", "ignore", "ignore"], timeout: TIMEOUT_MS });
  child.on("error", reject).on("close", resolve);
  child.stdin.end(input);
});

let ready: Promise<void> | null = null;
/** A hosted function starts with an empty home folder. Keys go in through stdin, never through arguments. */
async function prepare(): Promise<void> {
  if (!hosted()) return;
  mkdirSync(path.join(STATE, "home"), { recursive: true });
  const keys: [SwyProject, string, string | undefined][] = [
    ["agent", "countersign", process.env.VAULT_KEY], ["vault", "countersign", process.env.VAULT_KEY], ["vault", "stripe", testKey()],
  ];
  for (const [project, provider, key] of keys) {
    if (key && (await run(["auth", "connect", provider, "--library", provider, "--json"], project, `${key}\n`)) !== 0)
      throw new Error(`Could not store the ${provider} key`);
  }
}
/** Live Stripe keys are never used, whatever the environment says. */
export const testKey = () => (process.env.STRIPE_SECRET_KEY?.startsWith("sk_test_") ? process.env.STRIPE_SECRET_KEY : undefined);

/**
 * The runtime starts the CLI with spawnSync, which would freeze this process while the CLI calls back into our own
 * verifier route. A worker keeps the server answering.
 */
const WORKER = `
const { parentPort, workerData: d } = require("node:worker_threads");
require("@swytchcode/runtime").exec(d.tool, d.input, d.options).then(
  (value) => parentPort.postMessage({ value }),
  (e) => parentPort.postMessage({ error: String(e && e.message), cause: typeof e.cause === "number" ? e.cause : null }));`;
type Reply = { value?: unknown; error?: string; cause?: number | null };
type Runner = (project: SwyProject, tool: string, input: SwyInput) => Promise<Reply>;

const viaRuntime: Runner = async (project, tool, input) => {
  await (ready ??= prepare().catch((e) => { ready = null; throw e; }));
  const options = { cwd: projectDir(project), env: childEnv(), timeoutMs: TIMEOUT_MS };
  return new Promise<Reply>((resolve, reject) => {
    const worker = new Worker(WORKER, { eval: true, workerData: { tool, input, options } });
    worker.once("message", (m: Reply) => { resolve(m); void worker.terminate(); });
    worker.once("error", reject);
    worker.once("exit", () => reject(new Error("The Swytchcode worker stopped early")));
  });
};
let runner: Runner = viaRuntime;
/** Tests replace the outside world here. */
export function setSwyRunner(r: Runner | null): void { runner = r ?? viaRuntime; }

let calls = 0;
/** Calls made by this process, so a live check can keep to its limit. */
export const swyCalls = () => calls;

const UNREACHABLE = "Swytchcode did not answer, so nothing was sent.";
export async function swy(project: SwyProject, tool: string, input: SwyInput): Promise<SwyOutcome> {
  let reply: Reply;
  calls++;
  try {
    reply = await runner(project, tool, input);
  } catch (e) {
    console.error("[swytchcode]", tool, e instanceof Error ? e.message : e);
    return { kind: "error", message: UNREACHABLE };
  }
  if (reply.error === undefined) {
    const v = reply.value as { status_code?: number; data?: unknown } | null;
    return typeof v?.status_code === "number" ? { kind: "ok", status: v.status_code, data: v.data } : { kind: "error", message: UNREACHABLE };
  }
  // Swytchcode looks for a key before it looks at the rules. The agent's workspace has no bank key, so that is where a bank call ends.
  if (reply.cause === 3 && project === "agent" && !allows("agent", tool)) return { kind: "blocked", ruleId: "allowed-tools", message: `The agent has no key for ${tool}, and no rule allows it.` };
  return readFailure(tool, reply.error, reply.cause ?? null);
}

/** The CLI writes log lines around one JSON line. Only a clear refusal counts as blocked; everything else is an error. */
export function readFailure(tool: string, text: string, exit: number | null): SwyOutcome {
  const line = text.split("\n").find((l) => l.startsWith('{"error"'));
  let detail: { error?: string; category?: string; source?: string } = {};
  try { if (line) detail = JSON.parse(line); } catch { /* not JSON: handled as an error below */ }
  const said = detail.error ?? "";
  if (exit === 2 && detail.category === "not_found") return { kind: "blocked", ruleId: "allowed-tools", message: `The agent has no tool called ${tool}.` };
  // A limit in our own rules comes back as "rate_limit" from "policy". The call was never sent, so it is a clear no.
  if (exit === 6 && (detail.category === "policy_denied" || detail.source === "policy")) {
    const m = said.match(/^blocked by policy "([^"]+)": ([\s\S]+)$/);
    // "on_no_match" means no rule allows this tool at all.
    if (!m || m[1] === "on_no_match") return { kind: "blocked", ruleId: "allowed-tools", message: `No rule allows ${tool}, so it was blocked.` };
    return { kind: "blocked", ruleId: m[1], message: sentence(m[2]) };
  }
  if (exit === 7) return { kind: "blocked", ruleId: "approval-required", message: "A person has to approve this first." };
  console.error("[swytchcode]", tool, `exit ${exit}`, detail.category ?? "no category");
  if (exit === 3) return { kind: "error", message: "Swytchcode is not signed in, so nothing was sent." };
  return { kind: "error", message: exit === 1 ? "Swytchcode could not read this request, so nothing was sent." : UNREACHABLE };
}
