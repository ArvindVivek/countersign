import { createHash, timingSafeEqual } from "node:crypto";
import type { z } from "zod";
import { isBankTrouble } from "./verifier";

const digest = (s: string) => createHash("sha256").update(s).digest();
/** Hashing first gives both sides the same length, so the comparison takes the same time for every wrong key. */
const keyMatches = (given: string | null): boolean => {
  const key = process.env.VAULT_KEY;
  return Boolean(key && given) && timingSafeEqual(digest(given!), digest(key!));
};

type Answer = { ok: true } | { ok: false; ruleId: string; message: string };
/** One door for Swytchcode's calls. A refusal is 422 with the rule, so the gateway can say which rule it was. */
export function vaultRoute<S extends z.ZodType, A extends Answer>(schema: S, run: (body: z.infer<S>) => Promise<A>, reply: (a: Extract<A, { ok: true }>) => Record<string, string>) {
  return async (req: Request): Promise<Response> => {
    if (!keyMatches(req.headers.get("x-vault-key"))) return Response.json({ message: "Not allowed" }, { status: 401 });
    const body = schema.safeParse(await req.json().catch(() => null));
    if (!body.success) return Response.json({ rule_id: "bad_request", message: "The request is incomplete." }, { status: 422 });
    try {
      const a = await run(body.data);
      if (a.ok) return Response.json(reply(a as Extract<A, { ok: true }>));
      return Response.json({ rule_id: a.ruleId, message: a.message }, { status: isBankTrouble(a.ruleId) ? 502 : 422 });
    } catch (e) {
      console.error("[vault]", e);
      return Response.json({ message: "Something went wrong on our side." }, { status: 500 });
    }
  };
}
