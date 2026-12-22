import { Suspense } from "react";
import { AppShell } from "@/ui/shell/app-shell";
import { ShellSkeleton } from "@/ui/shell/skeleton";
import { shellData } from "@/ui/server";

export default function Layout({ children }: LayoutProps<"/app">) {
  return <Suspense fallback={<ShellSkeleton />}><Loaded>{children}</Loaded></Suspense>;
}
async function Loaded({ children }: { children: React.ReactNode }) {
  return <AppShell data={await shellData()}>{children}</AppShell>;
}
