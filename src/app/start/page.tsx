import type { Metadata } from "next";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { currentWorkspaceId } from "@/server/workspace";
import { StartScreen } from "@/ui/start-screen";

export const metadata: Metadata = { title: "Open the practice company", description: "Run payments for a construction company we made up, and see who could have faked each request. No sign-up." };

export default function Page() { return <><StartScreen /><Suspense><AlreadyIn /></Suspense></>; }
async function AlreadyIn() {
  await connection();
  if (await currentWorkspaceId()) redirect("/app");
  return null;
}
