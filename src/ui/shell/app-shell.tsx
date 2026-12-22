"use client";
import { Menu as MenuIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { Dialog as D } from "radix-ui";
import { useEffect, useRef, type ReactNode } from "react";
import { Kbd, Wordmark } from "@/ui/kit/bits";
import { Dialog, TipProvider } from "@/ui/kit/overlay";
import { Toaster } from "@/ui/kit/toast";
import { cn } from "@/ui/lib/format";
import { usePref } from "@/ui/lib/prefs";
import { Composer } from "@/ui/lab/composer";
import { CommandMenu } from "./command";
import { ShellProvider, useShell, type ShellData } from "./context";
import { NAV_ITEMS } from "./nav";
import { Sidebar } from "./sidebar";
import { StoryBar, StoryProvider } from "./story";
import { LiveProvider } from "@/ui/live/stage";
import { RestartDialog } from "./restart";

export function AppShell({ data, children }: { data: ShellData; children: ReactNode }) {
  return <TipProvider><ShellProvider data={data}><LiveProvider><StoryProvider><Frame>{children}</Frame></StoryProvider></LiveProvider></ShellProvider><Toaster /></TipProvider>;
}

function Frame({ children }: { children: ReactNode }) {
  const { panel, setPanel, shell } = useShell();
  const [side, setSide] = usePref<"open" | "mini">("sidebar", "open");
  useHotkeys();
  return (
    <div className="aura flex h-dvh overflow-hidden md:gap-1 md:p-2">
      <aside className={cn("shrink-0 max-md:hidden", side === "mini" ? "w-12" : "w-[224px]")}>
        <Sidebar mini={side === "mini"} onMini={() => setSide(side === "mini" ? "open" : "mini")} />
      </aside>
      <div className="flex min-w-0 flex-1 flex-col md:gap-2">
        {shell.workspace.mode === "demo" && <div className="contents max-md:hidden"><StoryBar /></div>}
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden border-line bg-surface/85 md:rounded-xl md:border md:shadow-[inset_0_1px_0_var(--c-sheen),0_20px_60px_-24px_var(--c-shade)]">
        <div className="flex items-center gap-2 border-b border-line px-2 py-1 md:hidden">
          <button onClick={() => setPanel("nav")} aria-label="Open the menu" className="grid size-10 place-items-center rounded-md text-ink-2"><MenuIcon size={18} /></button>
          <Wordmark /><span className="truncate font-semibold">{shell.workspace.name}</span>
        </div>
        {shell.workspace.mode === "demo" && <div className="contents md:hidden"><StoryBar /></div>}
        <main id="main" className="quiet-scroll relative min-h-0 flex-1 overflow-y-auto">{children}</main>
        </div>
      </div>
      <D.Root open={panel === "nav"} onOpenChange={(o) => setPanel(o ? "nav" : null)}>
        <D.Portal>
          <D.Overlay className="fixed inset-0 z-40 animate-fade bg-[rgb(4_6_10/0.55)] backdrop-blur-[3px] md:hidden" />
          <D.Content aria-describedby={undefined} className="fixed inset-y-0 left-0 z-40 w-[280px] animate-sheet border-r border-line-strong bg-canvas md:hidden">
            <D.Title className="sr-only">Menu</D.Title><Sidebar mini={false} onNavigate={() => setPanel(null)} />
          </D.Content>
        </D.Portal>
      </D.Root>
      <CommandMenu />
      <RestartDialog />
      <Dialog open={panel === "write"} onOpenChange={(o) => setPanel(o ? "write" : null)} title="Write an email" description="Send anything you like to the company inbox and see what happens to it." className="max-w-xl">
        <Composer onSent={() => setPanel(null)} />
      </Dialog>
      <Dialog open={panel === "keys"} onOpenChange={(o) => setPanel(o ? "keys" : null)} title="Keyboard shortcuts" className="max-w-md">
        <dl className="grid grid-cols-[1fr_auto] gap-x-6 gap-y-1.5">
          {[["Search or run a command", ["⌘", "K"]], ["Move down or up a list", ["J", "K"]], ["Open the selected row", ["↵"]], ["Log a call", ["C"]], ["Approve", ["A"]], ["Write an email", ["E"]], ["Open or close the sidebar", ["["]], ["This list", ["?"]],
            ...NAV_ITEMS.map((n) => [n.label, ["G", n.key]])].map(([label, keys]) => (
            <div key={label as string} className="col-span-2 grid grid-cols-subgrid items-center"><dt>{label}</dt><dd className="justify-self-end"><Kbd keys={keys as string[]} /></dd></div>
          ))}
        </dl>
      </Dialog>
    </div>
  );
}

const visible = (e: HTMLElement) => e.offsetParent !== null;

/** One listener for the whole app. Rows opt in with data-row, buttons with data-hotkey. */
function useHotkeys() {
  const { setPanel } = useShell();
  const router = useRouter();
  const g = useRef(0);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setPanel((p) => (p === "command" ? null : "command")); return; }
      const t = e.target as HTMLElement;
      if (e.metaKey || e.ctrlKey || e.altKey || t.closest("input, textarea, select, [contenteditable], [role=dialog], [role=menu]")) return;
      const k = e.key.toLowerCase();
      if (Date.now() - g.current < 1200) {
        g.current = 0;
        const n = NAV_ITEMS.find((x) => x.key.toLowerCase() === k);
        if (n) { e.preventDefault(); router.push(n.href); return; }
      }
      if (k === "g") { g.current = Date.now(); return; }
      if (k === "?") { setPanel("keys"); return; }
      if (k === "e") { e.preventDefault(); setPanel("write"); return; }
      if (k === "j" || k === "k") {
        const rows = [...document.querySelectorAll<HTMLElement>("[data-row]")].filter(visible);
        if (!rows.length) return;
        e.preventDefault();
        const at = rows.indexOf(document.activeElement as HTMLElement);
        const from = at >= 0 ? at : rows.findIndex((r) => r.dataset.row === "on");
        rows[from < 0 ? 0 : Math.min(rows.length - 1, Math.max(0, from + (k === "j" ? 1 : -1)))].focus();
        return;
      }
      const b = [...document.querySelectorAll<HTMLElement>("[data-hotkey]")].find((x) => x.dataset.hotkey === k && visible(x));
      if (b) { e.preventDefault(); b.click(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [router, setPanel]);
}
