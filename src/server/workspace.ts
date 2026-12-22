import { and, eq } from "drizzle-orm";
import { cookies } from "next/headers";
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { cache } from "react";
import { db } from "@/db/client";
import { people, workspaces } from "@/db/schema";
import { wid } from "./ids";

const COOKIE = "countersign_ws", ACTING = "countersign_as";
const WEEK = 7 * 24 * 3600;
const slot = globalThis as unknown as { __countersignKey?: string };

function key(): string {
  if (process.env.APP_SECRET) return process.env.APP_SECRET;
  if (process.env.NODE_ENV === "production") throw new Error("APP_SECRET is not set");
  return (slot.__countersignKey ??= randomBytes(32).toString("hex"));
}
const mac = (name: string, value: string) => createHmac("sha256", key()).update(`${name}=${value}`).digest("base64url");

/** The cookie name is part of the signature, so one cookie can never be replayed as the other. */
export const sign = (name: string, value: string) => `${value}.${mac(name, value)}`;
export function unsign(name: string, signed: string | undefined): string | null {
  const cut = signed?.lastIndexOf(".") ?? -1;
  if (!signed || cut < 1) return null;
  const value = signed.slice(0, cut), a = Buffer.from(signed.slice(cut + 1)), b = Buffer.from(mac(name, value));
  return a.length === b.length && timingSafeEqual(a, b) ? value : null;
}

/** Null when this browser has no workspace yet, or its workspace is gone. */
export const currentWorkspaceId = cache(async (): Promise<string | null> => {
  const id = unsign(COOKIE, (await cookies()).get(COOKIE)?.value);
  if (!id) return null;
  const [row] = await (await db()).select({ id: workspaces.id }).from(workspaces).where(eq(workspaces.id, id)).limit(1);
  return row?.id ?? null;
});

/** Who the visitor is playing. Maya, the controller, unless they switched. */
export const actingPersonId = cache(async (): Promise<string | null> => {
  const ws = await currentWorkspaceId();
  if (!ws) return null;
  const chosen = unsign(ACTING, (await cookies()).get(ACTING)?.value);
  if (chosen) {
    const [row] = await (await db()).select({ id: people.id }).from(people).where(and(eq(people.workspaceId, ws), eq(people.id, chosen))).limit(1);
    if (row) return row.id;
  }
  return wid(ws, "per_maya");
});

const options = { httpOnly: true, sameSite: "lax" as const, secure: process.env.NODE_ENV === "production", path: "/", maxAge: WEEK };
/** Server actions only: Next refuses to set cookies while a page renders. */
export async function openWorkspace(id: string): Promise<void> {
  const jar = await cookies();
  jar.set(COOKIE, sign(COOKIE, id), options);
  jar.delete(ACTING);
}
export async function setActingPerson(personId: string): Promise<void> {
  (await cookies()).set(ACTING, sign(ACTING, personId), options);
}
