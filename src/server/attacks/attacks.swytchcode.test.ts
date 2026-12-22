import { afterAll, beforeAll, describe, vi } from "vitest";
import type { Db } from "@/db/client";
import { forgetMailbox } from "@/server/gateway/mail";
import { setSwyRunner } from "@/server/gateway/swy";
import { fakeSwytchcode, freshCompany } from "@/server/gateway/testkit";
import { everyAttackIsHandled } from "./testkit";

let d: Db, id: string;
beforeAll(async () => {
  ({ d, id } = await freshCompany("ws_story"));
  vi.stubEnv("GATEWAY", "swytchcode"); vi.stubEnv("ALERT_TO", "own@example.com"); vi.stubEnv("VAULT_KEY", "practice");
  forgetMailbox(); fakeSwytchcode();
});
afterAll(() => { vi.unstubAllEnvs(); setSwyRunner(null); });

describe("attacks through the swytchcode gateway", () => everyAttackIsHandled(() => ({ d, id })));
