/**
 * One command that builds both Swytchcode projects and checks their policies:
 *   npx tsx scripts/swytchcode/setup.ts            keep what is there, fill in what is missing
 *   npx tsx scripts/swytchcode/setup.ts --refresh  download the Stripe and Gmail bundles again and trim them
 *   node --env-file=.env.local --import tsx scripts/swytchcode/setup.ts --connect   also store VAULT_KEY and the Stripe test key
 * Each project needs its own workspace once: "swy workspace use countersign-<project> --create" inside its folder.
 * Gmail needs a browser once per project: run "swy auth connect gmail" inside swytchcode/agent and swytchcode/vault.
 * policies.json is written by hand and never touched here.
 */
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";

const ROOT = path.join(process.cwd(), "swytchcode");
/** Rules and connected accounts belong to a workspace. Each project has its own, so the agent's holds no bank key and no bank rule. */
const workspaceOf = (project: string) => `countersign-${project}`;
const BIN = path.join(process.cwd(), "node_modules", ".bin", "swytchcode");
const LOCAL_URL = "http://localhost:3000";

interface Lib { get: string; key: string; dir: string; version: string; deep: boolean; envUrl: string }
const STRIPE: Lib = { get: "stripe", key: "Stripe.stripe", dir: "Stripe/stripe", version: "2026-06-24.dahlia", deep: false, envUrl: "https://api.stripe.com" };
const GMAIL: Lib = { get: "gmail", key: "Gmail.gmail", dir: "Gmail/gmail", version: "v1", deep: true, envUrl: "https://gmail.googleapis.com" };

type Field = [name: string, type: "STRING" | "INT" | "BOOL", required: boolean];
interface OwnMethod { id: string; path: string; summary: string; fields: Field[]; returns: string }
interface Project { name: string; own: OwnMethod[]; libs: { lib: Lib; methods: string[] }[] }
const PROJECTS: Project[] = [
  {
    name: "agent",
    own: [
      { id: "countersign.ticket.create", path: "/api/vault/ticket", summary: "Ask the verifier for a one-time payment ticket", returns: "ticket_id",
        fields: [["case_id", "STRING", true], ["workspace_id", "STRING", true]] },
      { id: "countersign.payment.execute", path: "/api/vault/execute", summary: "Pay exactly what one ticket allows", returns: "payment_id",
        fields: [["ticket_id", "STRING", true], ["vendor_id", "STRING", true], ["account_id", "STRING", true], ["amount_cents", "INT", true],
          ["workspace_id", "STRING", true], ["needs_approval", "BOOL", true], ["approval_id", "STRING", false]] },
    ],
    libs: [{ lib: GMAIL, methods: ["gmail.user.profile.get", "gmail.user.labels.get", "gmail.user.messages.get", "gmail.user.messages.get1"] }],
  },
  {
    name: "vault",
    own: [
      { id: "countersign.approval.create", path: "/api/vault/approval", summary: "Record that a person approved one exact ticket", returns: "approval_id",
        fields: [["ticket_id", "STRING", true], ["approver_id", "STRING", true], ["card_fingerprint", "STRING", true], ["workspace_id", "STRING", true]] },
    ],
    libs: [
      { lib: STRIPE, methods: ["stripe.balance.list", "stripe.transfer.create", "stripe.payout.create"] },
      { lib: GMAIL, methods: ["gmail.user.profile.get", "gmail.user.send.create1", "gmail.user.messages.create"] },
    ],
  },
];

type Json = Record<string, unknown>;
const readJson = (f: string): Json => (existsSync(f) ? JSON.parse(readFileSync(f, "utf8")) : {});
const writeJson = (f: string, v: unknown) => writeFileSync(f, `${JSON.stringify(v, null, 2)}\n`);

function swy(cwd: string, args: string[], quiet = false): string {
  const r = spawnSync(BIN, args, { cwd, encoding: "utf8", timeout: 180_000 });
  const out = `${r.stdout ?? ""}${r.stderr ?? ""}`.trim();
  if (r.status !== 0) throw new Error(`swytchcode ${args.join(" ")} failed in ${path.basename(cwd)} (exit ${r.status}):\n${out}`);
  if (!quiet) console.log(out);
  return out;
}

/** The public guide shows an older layout whose inputs are silently ignored. This one copies the layout of a downloaded bundle. */
function ownProvider(methods: OwnMethod[]): string {
  const body = methods.map((m) => `  ${m.id}:
    SUMMARY: ${m.summary}
    HTTP:
      METHOD: POST
      ENDPOINT: ${m.path}
      HEADERS:
        Content-Type: application/json
      CONTENT_TYPE: application/json
      ACCEPT: application/json
      BODYTYPE: json
    SECURITY:
    - apiKeyAuth:
        type: apiKey
        in: header
        name: x-vault-key
    EXECUTION:
      KIND: http
      MODE: sync
    INPUTS:
${m.fields.map(([n, t, r]) => `    - ${n}:\n        TYPE: ${t}\n        REQUIRED: ${r}\n        LOCATION: body`).join("\n")}
    RETURNS:
    - RETURNTYPE: STRUCT(${m.returns})
      RETURNVAR: result
      STATUS: 200
    CANONICAL_ID: ${m.id}`).join("\n");
  const structs = methods.map((m) => `  ${m.returns}:\n  - name: ${m.returns}\n    TYPE: STRING\n    REQUIRED: true`).join("\n");
  return `VERSION: 2.0.2\nDEFAULTS:\n  api_key: <API_KEY>\n  w_base_url: ${LOCAL_URL}\nMETHODS:\n${body}\nSTRUCTS:\n${structs}\n`;
}

/** Splits a section of the file into its entries. Every entry starts with exactly two spaces and a name. */
function entries(section: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const part of section.split(/^(?= {2}[^\s-][^\n]*:\s*$)/m)) {
    const name = part.match(/^ {2}([^\s][^\n]*?):\s*$/m)?.[1];
    if (name) out.set(name.replace(/^["']|["']$/g, ""), part.trimEnd());
  }
  return out;
}
const refs = (s: string) => [...s.matchAll(/STRUCT\(([^)]+)\)/g)].map((m) => m[1]);

/** Keeps only the methods we call. Stripe's answer types reference almost all of its 144,000 lines, so nested ones are cut there. */
function trim(yaml: string, keep: string[], deep: boolean): string {
  const at = (h: string) => { const i = yaml.search(new RegExp(`^${h}:\\s*$`, "m")); if (i < 0) throw new Error(`${h} missing in bundle`); return i; };
  const head = yaml.slice(0, at("METHODS"));
  const methods = entries(yaml.slice(at("METHODS"), at("STRUCTS")).replace(/^METHODS:\s*\n/, ""));
  const structs = entries(yaml.slice(at("STRUCTS")).replace(/^STRUCTS:\s*\n/, ""));
  const kept = keep.map((k) => { const m = methods.get(k); if (!m) throw new Error(`${k} is not in the bundle`); return deep ? m : m.replace(/^ {4}ERRORS:\n(?: {4}[- ].*\n?)*/m, "").trimEnd(); });
  const used = new Map<string, string>();
  const queue = refs(kept.join("\n"));
  while (queue.length) {
    const n = queue.shift()!;
    const s = structs.get(n);
    if (used.has(n) || !s) continue;
    const text = deep ? s : s.split(/^(?=\s+- name:)/m).filter((f) => !f.includes("STRUCT(")).join("").trimEnd();
    used.set(n, text);
    queue.push(...refs(text));
  }
  return `${head}METHODS:\n${kept.join("\n")}\nSTRUCTS:\n${[...used.values()].join("\n")}\n`;
}

const cache = new Map<string, { yaml: string; manifest: unknown }>();
function download(lib: Lib): { yaml: string; manifest: unknown } {
  const hit = cache.get(lib.key);
  if (hit) return hit;
  const tmp = mkdtempSync(path.join(os.tmpdir(), "countersign-swy-"));
  try {
    swy(process.cwd(), ["init", "--non-interactive", "--editor", "none", "--mode", "sandbox", "--project", tmp, "--allow-unsafe-location"], true);
    const tooling = path.join(tmp, ".swytchcode", "tooling.json");
    writeJson(tooling, { ...readJson(tooling), workspace: workspaceOf("vault") });
    const r = spawnSync(BIN, ["get", lib.get, "--non-interactive", "--yes"], { cwd: tmp, encoding: "utf8", timeout: 180_000 });
    if (r.status !== 0) throw new Error(`Could not download ${lib.get}. Run "swy login" and try again.\n${r.stdout}${r.stderr}`);
    const base = path.join(tmp, ".swytchcode", "integrations");
    const versions = readdirSync(path.join(base, lib.dir));
    if (!versions.includes(lib.version)) throw new Error(`${lib.get} now ships ${versions.join(", ")}, not ${lib.version}. Update setup.ts after checking the methods.`);
    const got = {
      yaml: readFileSync(path.join(base, lib.dir, lib.version, "wrekenfile.yaml"), "utf8"),
      manifest: readJson(path.join(base, "manifest.json"))[`${lib.key}@${lib.version}`],
    };
    cache.set(lib.key, got);
    return got;
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

function build(p: Project, refresh: boolean) {
  const dir = path.join(ROOT, p.name);
  const swyDir = path.join(dir, ".swytchcode");
  const integrations = path.join(swyDir, "integrations");
  const toolingFile = path.join(swyDir, "tooling.json");
  if (!existsSync(toolingFile)) {
    mkdirSync(dir, { recursive: true });
    swy(process.cwd(), ["init", "--non-interactive", "--editor", "none", "--mode", "sandbox", "--project", dir], true);
  }
  mkdirSync(integrations, { recursive: true });
  writeFileSync(path.join(dir, ".gitignore"), "# Local to one machine. Everything else in this folder is small and belongs in git.\n.swytchcode/workspace.json\n*.lock\n");
  const manifestFile = path.join(integrations, "manifest.json");
  const manifest = readJson(manifestFile);
  const tooling = readJson(toolingFile) as Json & { integrations?: Json; tools?: Json };
  tooling.workspace = workspaceOf(p.name);
  tooling.integrations = { ...tooling.integrations, "countersign.countersign": { version: "1.0.0" } };

  const own = path.join(integrations, "countersign", "countersign", "1.0.0");
  mkdirSync(own, { recursive: true });
  const ownText = ownProvider(p.own);
  const ownFile = path.join(own, "wrekenfile.yaml");
  const ownChanged = !existsSync(ownFile) || readFileSync(ownFile, "utf8") !== ownText;
  writeFileSync(ownFile, ownText);
  writeJson(path.join(own, "methods.json"), { methods: p.own.map((m) => ({ canonical_id: m.id, summary: m.summary })) });
  manifest["countersign.countersign"] = {
    version: "1.0.0", sandbox_endpoint: LOCAL_URL, production_endpoint: LOCAL_URL, methods: p.own.length,
    auth: { type: "api_key_header", header_name: "x-vault-key", provider_slug: "countersign" },
    // A lost answer must not turn into a second attempt: the verifier is safe to retry, but the one-run rule counts sends.
    execution_policy: { max_retries: 0, http_timeout_ms: 30000, total_timeout_ms: 30000, max_response_bytes: 102400 },
  };

  for (const { lib, methods } of p.libs) {
    const target = path.join(integrations, lib.dir, lib.version);
    if (refresh || !existsSync(path.join(target, "wrekenfile.yaml"))) {
      const got = download(lib);
      mkdirSync(target, { recursive: true });
      writeFileSync(path.join(target, "wrekenfile.yaml"), trim(got.yaml, methods, lib.deep));
      writeJson(path.join(target, "methods.json"), { methods: methods.map((id) => ({ canonical_id: id, summary: id })) });
      manifest[`${lib.key}@${lib.version}`] = { ...(got.manifest as Json), methods: methods.length, sandbox_endpoint: lib.envUrl, production_endpoint: lib.envUrl };
    }
    // The default cuts answers at 100 KB, which would break a long email in half.
    const entry = manifest[`${lib.key}@${lib.version}`] as Json;
    entry.execution_policy = { ...(entry.execution_policy as Json), max_response_bytes: 2_000_000 };
    tooling.integrations[lib.key] = { version: lib.version };
  }
  writeJson(manifestFile, manifest);
  if (refresh || ownChanged) tooling.tools = {};
  writeJson(toolingFile, tooling);

  const have = Object.keys((readJson(toolingFile).tools as Json) ?? {});
  for (const id of [...p.own.map((m) => m.id), ...p.libs.flatMap((l) => l.methods)]) if (!have.includes(id)) swy(dir, ["add", "method", id], true);
  console.log(`\n# ${p.name}: ${Object.keys(readJson(toolingFile).tools as Json).length} methods`);
  swy(dir, ["policy", "validate"]);
}

/** The CLI reads a key from stdin when there is no terminal, so this also works on a server. Keys never appear in arguments or output. */
function connect(project: string, provider: string, library: string, key: string | undefined) {
  if (!key) return console.log(`${provider}: no key in the environment, left as it is`);
  const r = spawnSync(BIN, ["auth", "connect", provider, "--library", library, "--json"], { cwd: path.join(ROOT, project), encoding: "utf8", input: `${key}\n`, timeout: 60_000 });
  if (r.status !== 0) throw new Error(`Could not connect ${provider}: ${`${r.stdout}${r.stderr}`.replaceAll(key, "[key]").slice(0, 300)}`);
  console.log(`${provider}: connected`);
}

for (const p of PROJECTS) build(p, process.argv.includes("--refresh"));
if (process.argv.includes("--connect")) {
  const stripe = process.env.STRIPE_SECRET_KEY;
  if (stripe && !stripe.startsWith("sk_test_")) throw new Error("STRIPE_SECRET_KEY is not a test key. Refusing to connect it.");
  console.log("");
  connect("agent", "countersign", "countersign", process.env.VAULT_KEY);
  connect("vault", "countersign", "countersign", process.env.VAULT_KEY);
  connect("vault", "stripe", "stripe", stripe);
}
