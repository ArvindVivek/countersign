import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { currentWorkspaceId } from "@/server/workspace";
import { StartScreen } from "@/ui/start-screen";

export const metadata: Metadata = { title: "Open the practice company", description: "Run payments for a construction company we made up, and see who could have faked each request. No sign-up." };

export default function Page() { return <StartScreen resume={<Suspense><Resume /></Suspense>} />; }
/** Opening the demo starts it over. Someone who was in the middle can still go back to it. */
async function Resume() {
  await connection();
  if (!(await currentWorkspaceId())) return null;
  return <Link href="/app" className="inline-flex min-h-10 items-center text-ink-2 underline-offset-4 hover:text-ink hover:underline">Continue where you left off</Link>;
}
