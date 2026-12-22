/**
 * A small evaluator for Swytchcode policies.json version 2, used when no Swytchcode account is connected.
 * It fails closed twice over: a file that uses anything unsupported throws, and a call that cannot be checked is blocked.
 */
export interface PolicyLeaf {
  field?: string; operator: string; value?: unknown;
  window?: string; max?: number; per?: string[];
}
export interface PolicyGroup { operator: "all" | "any" | "not"; conditions: PolicyCondition[] }
export type PolicyCondition = PolicyLeaf | PolicyGroup;
export interface PolicyTest {
  name?: string; tool?: string; args?: Record<string, unknown>; expect: string;
  before?: { tool?: string; args?: Record<string, unknown>; response?: unknown; times?: number; ago?: string }[];
}
export interface Policy {
  id: string; target: string[]; when: PolicyCondition;
  action: { type: string; message?: string; hint?: string };
  description?: string; owner?: string; tags?: string[]; stage?: string; mode?: string; enabled?: boolean;
  notify?: unknown; reuse?: unknown; approval_timeout?: string; tests?: PolicyTest[];
}
export interface PolicyFile {
  version: number;
  defaults?: { on_violation?: string; evaluation?: string; on_no_match?: string; timezone?: string };
  lists?: Record<string, unknown>;
  policies: Policy[];
}
export interface PolicyCall {
  tool: string; args: Record<string, unknown>;
  /** Built-in fields such as "$env". Never read from `args`, so an agent cannot set them. */
  builtins?: Record<string, unknown>;
}
/** A call that was really sent. `ok: false` marks one that failed; it counts toward limits but returned nothing. */
export interface PastCall { tool: string; args: Record<string, unknown>; response?: unknown; at: string; ok?: boolean }
export interface PolicyDecision { decision: "allow" | "block" | "approval"; policyId: string | null; message: string }
export interface PolicyTestResult { policyId: string; name: string; expect: string; got: string; decidedBy: string | null; ok: boolean; message: string }

const BLOCKS = ["POLICY_BLOCKED", "AUTH_FAILED", "RATE_LIMITED", "QUOTA_EXCEEDED"];
const GROUPS = ["all", "any", "not"];
const COMPARES = ["==", "!=", ">", ">=", "<", "<=", "in", "not_in", "exists", "returned_by"];
const LIMITS = ["rate", "sum", "repeat"];
const POLICY_KEYS = [
  "id", "target", "when", "action", "description", "owner", "tags", "stage", "mode", "enabled", "notify", "reuse",
  "approval_timeout", "tests",
];

/** The call itself cannot be checked, so it is blocked. Mistakes in the file throw a plain Error instead. */
class Uncheckable extends Error {}
type Obj = Record<string, unknown>;
type LimitInfo = { count?: number; sum?: number; limit?: number; retry_after?: number };
interface Context { file: PolicyFile; policy: Policy; call: PolicyCall; history: PastCall[]; now: number; limit: LimitInfo }

const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const isGroup = (c: PolicyCondition): c is PolicyGroup => GROUPS.includes(c.operator);

export function evaluatePolicies(file: PolicyFile, call: PolicyCall, history: PastCall[], now: string): PolicyDecision {
  validate(file);
  const at = Date.parse(now);
  if (Number.isNaN(at)) throw new Error(`"${now}" is not a time`);
  let approval: PolicyDecision | null = null;
  let allowed: string | null = null;

  for (const policy of file.policies) {
    if (policy.enabled === false || policy.mode === "monitor" || !targets(policy, call.tool)) continue;
    const ctx: Context = { file, policy, call, history, now: at, limit: {} };
    try {
      if (!matches(policy.when, ctx)) continue;
    } catch (e) {
      if (!(e instanceof Uncheckable)) throw e;
      return { decision: "block", policyId: policy.id, message: `This call could not be checked, so it was stopped: ${e.message}.` };
    }
    const message = fill(policy.action.message ?? "", ctx);
    if (BLOCKS.includes(policy.action.type)) return { decision: "block", policyId: policy.id, message };
    if (policy.action.type === "REQUIRES_APPROVAL") approval ??= { decision: "approval", policyId: policy.id, message };
    else allowed ??= policy.id;
  }
  if (approval) return approval;
  if (allowed || file.defaults?.on_no_match !== "deny") return { decision: "allow", policyId: allowed, message: "" };
  return { decision: "block", policyId: null, message: `No rule allows "${call.tool}", so it was blocked.` };
}

/** Runs the tests written inside the file, each against the whole file and an empty past. */
export function runPolicyTests(file: PolicyFile, now = "2026-09-14T13:00:00Z"): PolicyTestResult[] {
  validate(file);
  return file.policies.flatMap((policy) => (policy.tests ?? []).map((test, i): PolicyTestResult => {
    const name = test.name ?? `test ${i + 1}`;
    const tool = test.tool ?? policy.target[0];
    if (tool.includes("*")) throw new Error(`Policy "${policy.id}" ${name}: name the tool, the target is a pattern`);
    if (!["allow", "block", "approval"].includes(test.expect))
      throw new Error(`Policy "${policy.id}" ${name}: "${test.expect}" is not a supported result`);
    const entries = Object.entries(test.args ?? {});
    const call: PolicyCall = {
      tool,
      args: Object.fromEntries(entries.filter(([k]) => !k.startsWith("$"))),
      builtins: Object.fromEntries(entries.filter(([k]) => k.startsWith("$"))),
    };
    const history = (test.before ?? []).flatMap((b) => Array.from({ length: b.times ?? 1 }, (): PastCall => ({
      tool: b.tool ?? tool, args: b.args ?? {}, response: b.response, ok: true,
      at: new Date(Date.parse(now) - duration(b.ago ?? "1s")).toISOString(),
    })));
    const got = evaluatePolicies(file, call, history, now);
    return { policyId: policy.id, name, expect: test.expect, got: got.decision, decidedBy: got.policyId, ok: got.decision === test.expect, message: got.message };
  }));
}

/* ---------- checking the file ---------- */

function validate(file: PolicyFile): void {
  if (!isObj(file) || file.version !== 2) throw new Error("Only policies.json version 2 is supported");
  if (!Array.isArray(file.policies)) throw new Error("policies must be a list");
  known("file", file, ["version", "defaults", "lists", "policies"]);
  known("defaults", file.defaults ?? {}, ["on_violation", "evaluation", "on_no_match", "timezone"]);
  const fallback = file.defaults?.on_no_match ?? "allow";
  if (!["allow", "deny", "monitor"].includes(fallback)) throw new Error(`Unknown on_no_match "${fallback}"`);
  for (const [name, list] of Object.entries(file.lists ?? {}))
    if (!Array.isArray(list)) throw new Error(`List "${name}" must be written inline`);

  const ids = new Set<string>();
  for (const p of file.policies) {
    if (!p.id || ids.has(p.id)) throw new Error(`Policy id "${p.id}" is missing or used twice`);
    ids.add(p.id);
    const where = `Policy "${p.id}"`;
    known(where, p, POLICY_KEYS);
    if (!Array.isArray(p.target) || p.target.length === 0) throw new Error(`${where} has no target`);
    if ((p.stage ?? "request") !== "request") throw new Error(`${where}: stage "${p.stage}" is not supported`);
    if (!["enforce", "monitor"].includes(p.mode ?? "enforce")) throw new Error(`${where}: unknown mode "${p.mode}"`);
    const type = p.action?.type;
    if (![...BLOCKS, "REQUIRES_APPROVAL", "ALLOW"].includes(type)) throw new Error(`${where}: unknown action "${type}"`);
    if (type !== "ALLOW" && !p.action.message) throw new Error(`${where} needs a message`);
    checkCondition(p.when, file, where);
  }
}

function known(where: string, value: object, keys: string[]): void {
  const extra = Object.keys(value).find((k) => !keys.includes(k));
  if (extra) throw new Error(`${where}: "${extra}" is not supported`);
}

function checkCondition(c: PolicyCondition, file: PolicyFile, where: string): void {
  if (!isObj(c)) throw new Error(`${where} has no condition`);
  if (isGroup(c)) {
    known(where, c, ["operator", "conditions"]);
    if (!Array.isArray(c.conditions) || c.conditions.length === 0) throw new Error(`${where}: "${c.operator}" has no conditions`);
    if (c.operator === "not" && c.conditions.length !== 1) throw new Error(`${where}: "not" takes one condition`);
    c.conditions.forEach((inner) => checkCondition(inner, file, where));
    return;
  }
  const op = c.operator;
  if (![...COMPARES, ...LIMITS].includes(op)) throw new Error(`${where}: unknown operator "${op}"`);
  known(where, c, ["field", "operator", "value", "window", "max", "per"]);
  if (LIMITS.includes(op)) {
    duration(c.window);
    if (typeof c.max !== "number" || !Number.isFinite(c.max)) throw new Error(`${where}: "${op}" needs a max`);
    if (op === "sum" && !c.field) throw new Error(`${where}: "sum" needs a field`);
    if (c.per !== undefined && !(Array.isArray(c.per) && c.per.length > 0)) throw new Error(`${where}: per must be a list of fields`);
    return;
  }
  if (!c.field) throw new Error(`${where}: "${op}" needs a field`);
  if (op === "returned_by") {
    if (!isObj(c.value) || !Array.isArray(c.value.tools) || typeof c.value.field !== "string")
      throw new Error(`${where}: "returned_by" needs value.tools and value.field`);
    if (c.window !== undefined) duration(c.window);
  } else if (op !== "exists") {
    if (c.value === undefined) throw new Error(`${where}: "${op}" needs a value`);
    if (isObj(c.value)) {
      const ref = c.value;
      if (typeof ref.$list === "string" ? !Array.isArray(file.lists?.[ref.$list]) : typeof ref.$field !== "string")
        throw new Error(`${where}: this value reference is not supported or its list is missing`);
      if ("$list" in ref && op !== "in" && op !== "not_in") throw new Error(`${where}: a list only works with in and not_in`);
    } else if ((op === "in" || op === "not_in") !== Array.isArray(c.value)) {
      throw new Error(`${where}: "${op}" has the wrong type of value`);
    } else if (/^[<>]/.test(op) && typeof c.value !== "number") {
      throw new Error(`${where}: "${op}" needs a number`);
    }
  }
}

function duration(text: unknown): number {
  const m = typeof text === "string" ? /^(\d+)([smhd])$/.exec(text) : null;
  if (!m) throw new Error(`"${String(text)}" is not a time window`);
  return Number(m[1]) * { s: 1e3, m: 6e4, h: 36e5, d: 864e5 }[m[2] as "s" | "m" | "h" | "d"];
}

/* ---------- checking the call ---------- */

const targets = (p: Policy, tool: string) =>
  p.target.some((t) => new RegExp(`^${t.split("*").map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join(".*")}$`, "s").test(tool));

function matches(c: PolicyCondition, ctx: Context): boolean {
  if (isGroup(c)) {
    if (c.operator === "all") return c.conditions.every((inner) => matches(inner, ctx));
    if (c.operator === "any") return c.conditions.some((inner) => matches(inner, ctx));
    return !matches(c.conditions[0], ctx);
  }
  if (LIMITS.includes(c.operator)) return overLimit(c, ctx);

  const found = lookup(c.field!, ctx.call);
  switch (c.operator) {
    case "exists": return found !== null;
    case "returned_by": return found !== null && found.length > 0 && returnedBy(c, found, ctx);
    case "==": return found !== null && found.some((v) => compareTo(c, ctx).some((w) => same(v, w)));
    case "!=": return found !== null && found.some((v) => !compareTo(c, ctx).some((w) => same(v, w)));
    case "in": return found !== null && found.some((v) => compareTo(c, ctx).some((w) => same(v, w)));
    case "not_in": return found === null || found.some((v) => !compareTo(c, ctx).some((w) => same(v, w)));
  }
  if (found === null) throw new Uncheckable(`"${c.field}" is not in the request`);
  const [limit] = compareTo(c, ctx).map((v) => number(v, c.field!));
  if (limit === undefined) throw new Uncheckable(`"${c.field}" has nothing to compare with`);
  return found.map((v) => number(v, c.field!)).some((v) => {
    switch (c.operator) {
      case ">": return v > limit;
      case ">=": return v >= limit;
      case "<": return v < limit;
      case "<=": return v <= limit;
      default: throw new Error(`Unknown operator "${c.operator}"`);
    }
  });
}

/** The value or values a condition compares with. */
function compareTo(c: PolicyLeaf, ctx: Context): unknown[] {
  if (isObj(c.value)) {
    if (typeof c.value.$list === "string") return ctx.file.lists![c.value.$list] as unknown[];
    const other = lookup(String(c.value.$field), ctx.call);
    if (other === null) throw new Uncheckable(`"${String(c.value.$field)}" is not in the request`);
    return other;
  }
  return Array.isArray(c.value) ? c.value : [c.value];
}

function number(v: unknown, field: string): number {
  if (typeof v !== "number" || !Number.isFinite(v)) throw new Uncheckable(`"${field}" is not a number`);
  return v;
}

/** Every requested value must have been returned. One real ticket must not carry a made-up one along. */
function returnedBy(c: PolicyLeaf, asked: unknown[], ctx: Context): boolean {
  const { tools, field } = c.value as { tools: string[]; field: string };
  const since = ctx.now - duration(c.window ?? "30d");
  const returned = ctx.history
    .filter((h) => h.ok !== false && tools.includes(h.tool) && Date.parse(h.at) >= since && Date.parse(h.at) <= ctx.now)
    .flatMap((h) => follow(h.response, field).flat());
  return asked.every((v) => returned.some((r) => same(v, r)));
}

function overLimit(c: PolicyLeaf, ctx: Context): boolean {
  const max = c.max!;
  const windowMs = duration(c.window);
  const bucket = (args: Obj, tool: string, builtins?: Obj) => {
    const call = { tool, args, builtins };
    if (c.per) return stable([c.operator === "repeat" ? tool : null, ...c.per.map((f) => lookup(f, call))]);
    return c.operator === "repeat" ? stable([tool, args]) : "";
  };
  const mine = bucket(ctx.call.args, ctx.call.tool, ctx.call.builtins);
  // A negative amount would hand back part of the budget, so this call may not carry one and past ones count as zero.
  const amount = (args: Obj, tool: string, past: boolean) => (lookup(c.field!, { tool, args }) ?? []).reduce<number>((sum, v) => {
    if (past) return sum + (typeof v === "number" ? Math.max(0, v) : 0);
    const n = number(v, c.field!);
    if (n < 0) throw new Uncheckable(`"${c.field}" is below zero`);
    return sum + n;
  }, 0);

  const summing = c.operator === "sum";
  if (summing && lookup(c.field!, ctx.call) === null) throw new Uncheckable(`"${c.field}" is not in the request`);
  const earlier = ctx.history
    .filter((h) => targets(ctx.policy, h.tool) && !(Date.parse(h.at) < ctx.now - windowMs) && sameBucket(h))
    .map((h) => ({ at: Date.parse(h.at), weight: summing ? amount(h.args, h.tool, true) : 1 }))
    .sort((a, b) => a.at - b.at);
  // A past call we cannot sort into a bucket counts against everyone.
  function sameBucket(h: PastCall): boolean {
    try { return bucket(h.args, h.tool, ctx.call.builtins) === mine; } catch { return true; }
  }

  const current = summing ? amount(ctx.call.args, ctx.call.tool, false) : 0;
  let total = current + earlier.reduce((sum, h) => sum + h.weight, 0);
  const over = (n: number) => (summing ? n > max : n >= max);
  if (!over(total)) return false;

  ctx.limit = { count: earlier.length, limit: max, ...(summing && { sum: total }) };
  for (const h of earlier) {
    total -= h.weight;
    if (!over(total)) {
      ctx.limit.retry_after = Math.max(0, Math.ceil((h.at + windowMs - ctx.now) / 1000));
      break;
    }
  }
  return true;
}

/** Values of a field, with lists flattened, or null when missing. Conflicting copies stop the call. */
function lookup(field: string, call: PolicyCall): unknown[] | null {
  if (field.startsWith("$")) {
    if (field === "$tool") return [call.tool];
    if (field === "$provider") return [call.tool.split(".")[0]];
    const value = call.builtins?.[field];
    if (value === undefined) throw new Uncheckable(`"${field}" is not known here`);
    return Array.isArray(value) ? value : [value];
  }
  const copies = [call.args, ...follow(call.args, "params"), ...follow(call.args, "body")]
    .map((place) => follow(place, field)).filter((values) => values.length > 0);
  if (copies.length === 0) return null;
  if (copies.some((v) => stable(v) !== stable(copies[0]))) throw new Uncheckable(`"${field}" appears twice with different values`);
  return copies[0].flat();
}

/** Follows a path such as "customer.email", "items[*].price" or "items[0].price". Case is ignored; null counts as missing. */
function follow(root: unknown, path: string): unknown[] {
  let values: unknown[] = [root];
  for (const part of path.match(/[^.[\]]+|\[(?:\*|\d+)\]/g) ?? []) {
    if (part === "[*]") values = values.flatMap((v) => (Array.isArray(v) ? v : []));
    else if (part.startsWith("[")) values = values.flatMap((v) => (Array.isArray(v) ? v.slice(Number(part.slice(1, -1))).slice(0, 1) : []));
    else values = values.flatMap((v) => (Array.isArray(v) ? v : [v])).flatMap((v) => {
      if (!isObj(v)) return [];
      const hits = Object.keys(v).filter((k) => k.toLowerCase() === part.toLowerCase()).map((k) => v[k]);
      if (hits.some((h) => stable(h) !== stable(hits[0]))) throw new Uncheckable(`"${part}" appears twice with different values`);
      return hits.slice(0, 1);
    });
  }
  return values.filter((v) => v !== null && v !== undefined);
}

const same = (a: unknown, b: unknown) => stable(a) === stable(b);

/** JSON with sorted keys, so two equal objects always read the same. */
function stable(v: unknown): string {
  return JSON.stringify(v, (_, x: unknown) =>
    isObj(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) : x) ?? "undefined";
}

function fill(message: string, ctx: Context): string {
  return message.replace(/\{\{\s*([^{}]+?)\s*\}\}/g, (_, field: string) => {
    const limits: Record<string, number | undefined> = {
      $count: ctx.limit.count, $sum: ctx.limit.sum, $limit: ctx.limit.limit, $retry_after: ctx.limit.retry_after,
    };
    if (field in limits) return String(limits[field] ?? "unknown");
    if (/token|password|passwd|secret|key|credential|authorization/i.test(field)) return "[REDACTED]";
    try {
      return lookup(field, ctx.call)?.map((v) => (isObj(v) ? JSON.stringify(v) : String(v))).join(", ") ?? "unknown";
    } catch {
      return "unknown";
    }
  });
}
