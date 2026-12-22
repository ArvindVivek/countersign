/**
 * Runs the app on this machine with nothing saved or stood in for: the trained Reader, the hosted agents, Swytchcode, Stripe
 * test mode and the real mailbox. It checks each of them first and says plainly which one is not ready.
 *   npm run demo          checks, builds, then serves http://localhost:3210
 *   npm run demo:check    the checks only
 * The Reader runs on the computer in READER_SSH when that is set and answers, otherwise here.
 * Phone calls stay simulated.
 */
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { existsSync, openSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import path from "node:path";
import { ownMailbox } from "@/server/gateway/mail";
import { READER_SYSTEM } from "@/server/agents/reader-prompt";

const PORT = 3210, READER_PORT = 18090, READER = `http://127.0.0.1:${READER_PORT}`;
const GGUF = process.env.READER_GGUF || path.join(homedir(), "models/countersign-reader/tuned-q8.gguf");
const only = process.argv.includes("--check");
Object.assign(process.env, {
  GATEWAY: "swytchcode", LLM_MODE: "live", LLM_RECORD: "", PRIVATE_DEMO: "1", APP_URL: `http://127.0.0.1:${PORT}`,
  READER_BASE_URL: `${READER}/v1`, READER_MODEL: "countersign-reader", AGENT_MODEL: "", DATABASE_URL: "", LOCAL_DB: "memory",
});

let reader: ChildProcess | null = null, tunnel: ChildProcess | null = null, app: ChildProcess | null = null;
// A second computer with a graphics card reads about twice as fast as a laptop, and leaves the laptop's memory for the recording.
const { READER_SSH: far, READER_SSH_START: farStart, READER_SSH_STOP: farStop } = process.env;
let stopped = false;
const stop = () => {
  if (stopped) return;
  stopped = true;
  app?.kill();
  if (tunnel && farStop) spawnSync("ssh", ["-o", "BatchMode=yes", "-o", "ConnectTimeout=8", far!, farStop], { stdio: "ignore", timeout: 20_000 });
  tunnel?.kill(); reader?.kill();
};
for (const s of ["SIGINT", "SIGTERM"] as const) process.on(s, () => { stop(); process.exit(0); });
process.on("exit", stop);

const up = () => fetch(`${READER}/health`, { signal: AbortSignal.timeout(1500) }).then((r) => r.ok, () => false);
async function startReader() {
  if (await up()) return "already running";
  if (far && farStart) {
    tunnel = spawn("ssh", ["-o", "BatchMode=yes", "-o", "ConnectTimeout=8", "-o", "ExitOnForwardFailure=yes", "-o", "ServerAliveInterval=15", "-L", `${READER_PORT}:127.0.0.1:${READER_PORT}`, far, farStart], { stdio: "ignore" });
    for (let i = 0; i < 40 && tunnel.exitCode === null; i++) { if (await up()) return "on the second computer"; await new Promise((r) => setTimeout(r, 1000)); }
    tunnel.kill(); tunnel = null;
    console.log("           The second computer did not answer, so the Reader runs here and will be slower.");
  }
  if (!existsSync(GGUF)) throw new Error(`the model file is missing: ${GGUF}`);
  const log = path.join(tmpdir(), "countersign-reader.log"), out = openSync(log, "w");
  // The app sends one email at a time, so two slots are plenty and leave memory for the recording.
  reader = spawn("llama-server", ["-m", GGUF, "--alias", "countersign-reader", "--host", "127.0.0.1", "--port", String(READER_PORT), "-ngl", "99", "-c", "16384", "-np", "2", "--jinja", "--reasoning", "off", "--temp", "0"], { stdio: ["ignore", out, out] });
  for (let i = 0; i < 90; i++) { if (await up()) return "on this computer"; if (reader.exitCode !== null) break; await new Promise((r) => setTimeout(r, 1000)); }
  throw new Error(`it did not start. See ${log}`);
}
async function chat(base: string, key: string, model: string, messages: { role: string; content: string }[]) {
  const t = Date.now();
  const r = await fetch(`${base}/chat/completions`, { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${key}` }, body: JSON.stringify({ model, messages, max_tokens: 400, temperature: 0 }), signal: AbortSignal.timeout(40_000) });
  const text = ((await r.json().catch(() => null)) as { choices?: { message?: { content?: string } }[] } | null)?.choices?.[0]?.message?.content;
  if (!r.ok || !text) throw new Error(`answered with status ${r.status}`);
  return `answered in ${((Date.now() - t) / 1000).toFixed(1)} s`;
}

const checks: [string, () => Promise<string>][] = [
  ["Trained Reader", async () => { const how = await startReader(); return `${how}, ${await chat(`${READER}/v1`, "none", "countersign-reader", [{ role: "user", content: `${READER_SYSTEM}\n\nFrom: a@b.example\nSubject: Lunch\n\nThanks for lunch.` }])}`; }],
  ["Hosted agents, on Adaption", () => chat(process.env.ADAPTION_BASE_URL || "https://api.prod.adaptionlabs.ai/api/v1", process.env.ADAPTION_API_KEY ?? "", "gemma-4-31b-it", [{ role: "user", content: "Answer with one word: ready" }])],
  ["Swytchcode and Gmail", async () => { const a = await ownMailbox("vault"); if (!a) throw new Error("the mailbox in ALERT_TO did not answer"); return `connected to ${a}`; }],
  ["Stripe, test mode", async () => {
    const key = process.env.STRIPE_SECRET_KEY ?? "";
    if (!key.startsWith("sk_test_")) throw new Error("STRIPE_SECRET_KEY is not a test key");
    const b = (await (await fetch("https://api.stripe.com/v1/balance", { headers: { authorization: `Bearer ${key}` } })).json()) as { livemode?: boolean; available?: { amount: number; currency: string }[] };
    const usd = (b.available?.find((x) => x.currency === "usd")?.amount ?? 0) / 100;
    if (b.livemode !== false) throw new Error("it did not answer as a test account");
    // One run of the guide sends about $70,000 of test money.
    if (usd < 200_000) throw new Error(`only $${usd.toLocaleString("en-US")} of test money left. Run scripts/swytchcode/provision-stripe.ts`);
    return `$${usd.toLocaleString("en-US")} of test money`;
  }],
];

async function main() {
  const results = await Promise.all(checks.map(async ([name, run]) => {
    try { console.log(`READY      ${name}: ${await run()}`); return true; }
    catch (e) { console.log(`NOT READY  ${name}: ${e instanceof Error ? e.message : String(e)}`); return false; }
  }));
  if (only || results.includes(false)) { stop(); process.exit(results.includes(false) ? 1 : 0); }
  if (spawnSync("npx", ["next", "build"], { stdio: ["ignore", "ignore", "inherit"] }).status !== 0) { stop(); process.exit(1); }
  // This computer only: anyone who can open this server can read the project mailbox through it.
  app = spawn("npx", ["next", "start", "-H", "127.0.0.1", "-p", String(PORT)], { stdio: "inherit" });
  app.on("exit", (code) => { stop(); process.exit(code ?? 0); });
  console.log(`\nOpen http://localhost:${PORT}/start. Press Ctrl+C here to stop everything.`);
}
main().catch((e) => { console.error(e); stop(); process.exit(1); });
