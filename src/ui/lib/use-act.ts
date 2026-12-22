"use client";
import { useCallback, useTransition } from "react";
import { toast } from "@/ui/kit/toast";

type Result = { ok: boolean; message: string };
/** Runs a server action with a pending state and one toast for the outcome. Raw errors stay in the console. */
export function useAct() {
  const [pending, start] = useTransition();
  const act = useCallback((fn: () => Promise<Result | void>, then?: (r: Result | void) => void) => {
    start(async () => {
      try {
        const r = await fn();
        if (r) toast(r.message, r.ok ? "ok" : "bad");
        then?.(r);
      } catch (e) {
        // Next signals a redirect by throwing; that one must pass through.
        if (e && typeof e === "object" && "digest" in e && String(e.digest).startsWith("NEXT_REDIRECT")) throw e;
        console.error(e);
        toast("That did not go through. Nothing was changed. Try again.", "bad");
      }
    });
  }, []);
  return [act, pending] as const;
}
