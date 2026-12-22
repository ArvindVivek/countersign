"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/ui/lib/format";
import { useShell } from "./context";
import { placeOf } from "./nav";

/** The screens of one place, side by side. Shows nothing where there is only one. */
export function HubTabs() {
  const path = usePathname();
  const { shell } = useShell();
  const tabs = placeOf(path)?.tabs;
  if (!tabs?.some((t) => t.href === path)) return null;
  return (
    <nav aria-label="Screens here" className="quiet-scroll flex max-w-full overflow-x-auto rounded-lg border border-line bg-raised p-0.5">
      {tabs.map((t) => { const n = t.count ? shell.counts[t.count] : 0; return (
        <Link key={t.href} href={t.href} aria-current={t.href === path ? "page" : undefined} className={cn("flex h-7 shrink-0 items-center gap-1.5 rounded-md px-3 text-ink-3 transition-colors hover:text-ink max-md:h-10", t.href === path && "bg-selected font-medium text-ink shadow-[inset_0_1px_0_var(--c-sheen)]")}><t.icon size={14} />{t.label}{n > 0 && <span className="tabular-nums text-ink-3">{n}</span>}</Link>); })}
    </nav>
  );
}
