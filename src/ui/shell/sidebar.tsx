"use client";
import { Check, ChevronsUpDown, CircleHelp, Mail, Monitor, Moon, PanelLeftClose, PanelLeftOpen, RotateCcw, Search, Sun, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { actAs, resetDemo } from "@/app/actions";
import { Avatar, Kbd, Wordmark } from "@/ui/kit/bits";
import { Button } from "@/ui/kit/button";
import { Dialog, Menu, MenuContent, MenuItem, MenuLabel, MenuLine, MenuTrigger, Tip } from "@/ui/kit/overlay";
import { cn } from "@/ui/lib/format";
import { readTheme, setTheme, type ThemeChoice } from "@/ui/lib/theme";
import { useAct } from "@/ui/lib/use-act";
import { useShell } from "./context";
import { NAV } from "./nav";

const THEMES: { id: ThemeChoice; label: string; icon: typeof Sun }[] = [
  { id: "system", label: "Match system", icon: Monitor }, { id: "light", label: "Light", icon: Sun }, { id: "dark", label: "Dark", icon: Moon },
];

export function Sidebar({ mini, onMini, onNavigate }: { mini: boolean; onMini?: () => void; onNavigate?: () => void }) {
  const { shell, setPanel } = useShell();
  const path = usePathname();
  const needs = useSearchParams().get("show") === "needs";
  const active = (href: string) =>
    href === "/app?show=needs" ? path === "/app" && needs
    : href === "/app" ? (path === "/app" && !needs) || path.startsWith("/app/requests")
    : path.startsWith(href);
  const row = "group flex h-8 items-center gap-2.5 rounded-lg px-2.5 text-ink-2 transition-colors hover:bg-ink/5 hover:text-ink max-md:h-10";
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className={cn("flex items-center gap-1 p-2", mini && "flex-col")}>
        <WorkspaceMenu mini={mini} />
        {onMini && (
          <Tip text={mini ? "Open the sidebar" : "Close the sidebar"} keys={["["]} side="right">
            <button data-hotkey="[" onClick={onMini} aria-label={mini ? "Open the sidebar" : "Close the sidebar"} className="grid size-7 shrink-0 place-items-center rounded-md text-ink-3 hover:bg-selected hover:text-ink">
              {mini ? <PanelLeftOpen size={16} /> : <PanelLeftClose size={16} />}
            </button>
          </Tip>
        )}
      </div>
      <div className="px-2 pb-2">
        <Tip text="Search or run a command" keys={["⌘", "K"]} side="right">
          <button onClick={() => setPanel("command")} aria-label="Search or run a command"
            className={cn("flex h-8 w-full items-center gap-2 rounded-lg border border-line bg-ink/4 px-2.5 text-ink-2 hover:text-ink max-md:h-10", mini && "justify-center px-0")}>
            <Search size={14} />{!mini && <><span className="flex-1 text-left">Search</span><Kbd keys={["⌘", "K"]} /></>}
          </button>
        </Tip>
      </div>
      <nav aria-label="Main" className="quiet-scroll min-h-0 flex-1 overflow-y-auto px-2 pb-2">
        {NAV.map((g, i) => (
          <div key={i} className={cn("grid gap-0.5", i > 0 && "mt-5")}>
            {g.title && (mini ? <div className="mx-2 mb-2 h-px bg-line-strong" /> : <div className="px-2.5 pb-1 text-xs text-ink-3">{g.title}</div>)}
            {g.items.map((n) => {
              const on = active(n.href);
              const count = n.count ? shell.counts[n.count] : 0;
              const link = (
                <Link href={n.href} onClick={onNavigate} aria-current={on ? "page" : undefined} aria-label={mini ? n.label : undefined}
                  className={cn(row, on && "bg-ink/8 font-medium text-ink shadow-[inset_0_1px_0_var(--c-sheen)]", mini && "relative justify-center px-0")}>
                  <n.icon size={16} className={on ? "text-ink" : "text-ink-3 group-hover:text-ink-2"} />
                  {!mini && <span className="flex-1 truncate">{n.label}</span>}
                  {count > 0 && (mini ? <i className="absolute top-1 right-1 size-1.5 rounded-full bg-accent-ink" /> : <span className={cn("grid h-5 min-w-5 place-items-center rounded-full px-1.5 text-xs tabular-nums", n.count === "needsYou" ? "bg-primary font-semibold text-on-primary" : "bg-ink/8 text-ink-2")}>{count}</span>)}
                </Link>
              );
              return <Tip key={n.href} text={n.label} keys={["G", n.key]} side="right">{link}</Tip>;
            })}
          </div>
        ))}
      </nav>
      <div className="p-2">
        <ActAs mini={mini} />
        {!mini && (
          <div className="mt-2 px-2 pb-1 text-xs text-ink-3">
            {shell.workspace.frozen && <p className="mb-1 flex items-center gap-1.5 text-risk"><TriangleAlert size={12} />Payments are frozen</p>}
            {!shell.workspace.evidenceRule && <p className="mb-1 flex items-center gap-1.5 text-risk"><TriangleAlert size={12} />Evidence rule is off</p>}
            <Tip side="right" text={`Payments go through ${shell.gateway === "swytchcode" ? "Swytchcode" : "the practice gateway"}. Email is read by ${{ live: "live AI", auto: "live AI, with saved answers for the story", recorded: "saved AI answers" }[shell.reader]}.`}>
              <p tabIndex={0} className="flex w-fit items-center gap-2 rounded-sm"><i aria-hidden className="size-1.5 rounded-full bg-ok shadow-[0_0_8px_var(--c-ok)]" />{shell.gateway === "swytchcode" ? "Swytchcode is on" : "Practice mode"}</p>
            </Tip>
          </div>
        )}
      </div>
    </div>
  );
}

function WorkspaceMenu({ mini }: { mini: boolean }) {
  const { shell, setPanel } = useShell();
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  const [theme, pick] = useState<ThemeChoice>("system");
  const [act, busy] = useAct();
  return (
    <>
      <Menu onOpenChange={(o) => o && pick(readTheme())}>
        <MenuTrigger aria-label="Workspace menu" className={cn("flex h-8 min-w-0 flex-1 items-center gap-2 rounded-md px-1.5 text-left hover:bg-selected max-md:h-10", mini && "flex-none")}>
          <Wordmark />
          {!mini && <><span className="min-w-0 flex-1 truncate font-semibold">{shell.workspace.name}</span><ChevronsUpDown size={14} className="text-ink-3" /></>}
        </MenuTrigger>
        <MenuContent align="start" className="w-60">
          <MenuLabel>{shell.workspace.mode === "demo" ? "Practice company. Everyone in it is invented." : "Live workspace"}</MenuLabel>
          <MenuLine />
          <MenuLabel>Theme</MenuLabel>
          {THEMES.map((t) => <MenuItem key={t.id} onSelect={() => setTheme(t.id)}><t.icon size={14} />{t.label}{theme === t.id && <Check size={14} className="ml-auto" />}</MenuItem>)}
          <MenuLine />
          <MenuItem onSelect={() => setPanel("write")}><Mail size={14} />Write an email<span className="ml-auto"><Kbd keys={["E"]} /></span></MenuItem>
          <MenuItem onSelect={() => setPanel("keys")}><CircleHelp size={14} />Keyboard shortcuts<span className="ml-auto"><Kbd keys={["?"]} /></span></MenuItem>
          <MenuItem onSelect={() => setAsking(true)}><RotateCcw size={14} />Reset the demo</MenuItem>
        </MenuContent>
      </Menu>
      <Dialog open={asking} onOpenChange={setAsking} title="Reset the demo?" description="This puts the practice company back to Monday morning. Calls, approvals and emails you added are removed." className="max-w-md">
        <div className="flex justify-end gap-2">
          <Button onClick={() => setAsking(false)}>Keep it</Button>
          <Button look="primary" busy={busy} onClick={() => act(resetDemo, () => { setAsking(false); router.push("/app"); })}>Reset the demo</Button>
        </div>
      </Dialog>
    </>
  );
}

function ActAs({ mini }: { mini: boolean }) {
  const { shell } = useShell();
  const [act, busy] = useAct();
  const me = shell.actingAs;
  return (
    <Menu>
      <MenuTrigger disabled={busy} aria-label={`Acting as ${me.name}, ${me.title}. Switch person`} className={cn("flex w-full items-center gap-2 rounded-md px-1.5 py-1 text-left hover:bg-selected disabled:opacity-60 max-md:min-h-10", mini && "justify-center px-0")}>
        <Avatar person={me} size={24} />
        {!mini && <><span className="min-w-0 flex-1 leading-4"><span className="block truncate text-xs text-ink-3">Acting as</span><span className="block truncate">{me.name}, {me.title}</span></span><ChevronsUpDown size={14} className="text-ink-3" /></>}
      </MenuTrigger>
      <MenuContent align="start" side="top" className="w-64">
        <MenuLabel>Whoever makes the call can’t also approve. Switch person to take the next step.</MenuLabel>
        {shell.people.map((p) => (
          <MenuItem key={p.id} onSelect={() => p.id !== me.id && act(() => actAs(p.id))}>
            <Avatar person={p} /><span className="min-w-0 flex-1 truncate">{p.name}</span><span className="text-ink-3">{p.title}</span>{p.id === me.id && <Check size={14} />}
          </MenuItem>
        ))}
      </MenuContent>
    </Menu>
  );
}
