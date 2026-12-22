"use client";
import { createContext, use, useMemo, useState, type Dispatch, type ReactNode, type SetStateAction } from "react";
import type { RequestKind } from "@/core/types";
import type { AttackDef, ShellView, StoryView } from "@/server/contracts";

export interface ShellData {
  shell: ShellView; story: StoryView;
  cases: { id: string; number: number; title: string; kind: RequestKind; vendorName: string; open: boolean }[];
  vendors: { id: string; name: string }[];
  attacks: Pick<AttackDef, "id" | "name">[];
}
export type Panel = "command" | "keys" | "write" | "nav" | "restart" | null;
interface ShellCtx extends ShellData { panel: Panel; setPanel: Dispatch<SetStateAction<Panel>> }

const Ctx = createContext<ShellCtx | null>(null);
export function ShellProvider({ data, children }: { data: ShellData; children: ReactNode }) {
  const [panel, setPanel] = useState<Panel>(null);
  const value = useMemo(() => ({ ...data, panel, setPanel }), [data, panel]);
  return <Ctx value={value}>{children}</Ctx>;
}
export function useShell(): ShellCtx {
  const v = use(Ctx);
  if (!v) throw new Error("useShell needs ShellProvider");
  return v;
}
/** The workspace clock. Screens never read the real one. */
export const useNow = () => useShell().shell.workspace.simNow;
