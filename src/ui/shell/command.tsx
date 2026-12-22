"use client";
import { Command } from "cmdk";
import { Building2, FlaskConical, Mail, StepForward } from "lucide-react";
import { useRouter } from "next/navigation";
import { Dialog as D } from "radix-ui";
import { actAs } from "@/app/actions";
import { Avatar, Kbd } from "@/ui/kit/bits";
import { useFocusBack } from "@/ui/kit/overlay";
import { KIND } from "@/ui/lib/meta";
import { useAct } from "@/ui/lib/use-act";
import { useShell } from "./context";
import { NAV_ITEMS } from "./nav";
import { useStory } from "./story";

const item = "flex min-h-8 cursor-default items-center gap-2 rounded-md px-2 data-[selected=true]:bg-hover max-md:min-h-10";
const group = "[&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:pt-2 [&_[cmdk-group-heading]]:pb-1 [&_[cmdk-group-heading]]:text-xs [&_[cmdk-group-heading]]:text-ink-3";

export function CommandMenu() {
  const { panel, setPanel, shell, cases, vendors, attacks } = useShell();
  const router = useRouter();
  const [act] = useAct();
  const story = useStory();
  const { remember, onCloseAutoFocus } = useFocusBack();
  const run = (fn: () => void) => () => { setPanel(null); fn(); };
  const go = (href: string) => run(() => router.push(href));
  return (
    <D.Root open={panel === "command"} onOpenChange={(o) => setPanel(o ? "command" : null)}>
      <D.Portal>
        <D.Overlay className="fixed inset-0 z-50 animate-fade bg-[rgb(8_10_14/0.45)]" />
        <D.Content aria-describedby={undefined} onOpenAutoFocus={remember} onCloseAutoFocus={onCloseAutoFocus} className="fixed top-[12dvh] left-1/2 z-50 w-[calc(100vw-24px)] max-w-xl -translate-x-1/2 animate-fade overflow-hidden rounded-lg border border-line-strong bg-surface shadow-overlay">
          <D.Title className="sr-only">Search or run a command</D.Title>
          <Command loop>
            <Command.Input placeholder="Find a request or vendor, or type what you want to do" className="h-11 w-full border-b border-line bg-transparent px-4 text-base outline-none placeholder:text-ink-3" />
            <Command.List className="quiet-scroll max-h-[min(420px,60dvh)] overflow-y-auto p-1.5">
              <Command.Empty className="px-3 py-8 text-center text-ink-2">Nothing matches. Try a vendor name or a request number.</Command.Empty>
              <Command.Group heading="Do" className={group}>
                {story.next && !story.busy && <Command.Item className={item} value="next story step guided" onSelect={run(story.advance)}><StepForward size={14} className="text-ink-3" />Next story step<span className="truncate text-ink-3">{story.next.title}</span></Command.Item>}
                <Command.Item className={item} value="write an email send message" onSelect={() => setPanel("write")}><Mail size={14} className="text-ink-3" />Write an email<span className="ml-auto"><Kbd keys={["E"]} /></span></Command.Item>
              </Command.Group>
              <Command.Group heading="Go to" className={group}>
                {NAV_ITEMS.map((n) => <Command.Item key={n.href} className={item} value={`go to ${n.label}`} onSelect={go(n.href)}><n.icon size={14} className="text-ink-3" />{n.label}<span className="ml-auto"><Kbd keys={["G", n.key]} /></span></Command.Item>)}
              </Command.Group>
              <Command.Group heading="Requests" className={group}>
                {cases.map((c) => { const K = KIND[c.kind].icon; return (
                  <Command.Item key={c.id} className={item} value={`${c.number} ${c.title} ${c.vendorName}`} onSelect={go(`/app/requests/${c.number}`)}>
                    <K size={14} className="text-ink-3" /><span className="num text-ink-3">{c.number}</span><span className="min-w-0 truncate">{c.title}</span><span className="ml-auto max-w-[40%] shrink-0 truncate text-ink-3">{c.vendorName}</span>
                  </Command.Item>); })}
              </Command.Group>
              <Command.Group heading="Vendors" className={group}>
                {vendors.map((v) => <Command.Item key={v.id} className={item} value={`vendor ${v.name}`} onSelect={go(`/app/vendors/${v.id}`)}><Building2 size={14} className="text-ink-3" />{v.name}</Command.Item>)}
              </Command.Group>
              <Command.Group heading="Act as" className={group}>
                {shell.people.map((p) => <Command.Item key={p.id} className={item} value={`act as ${p.name} ${p.title}`} onSelect={run(() => act(() => actAs(p.id)))}><Avatar person={p} size={18} />Act as {p.name}<span className="text-ink-3">{p.title}</span></Command.Item>)}
              </Command.Group>
              <Command.Group heading="Run an attack" className={group}>
                {attacks.map((a) => <Command.Item key={a.id} className={item} value={`run attack ${a.name}`} onSelect={go(`/app/lab?run=${a.id}`)}><FlaskConical size={14} className="text-ink-3" />{a.name}</Command.Item>)}
              </Command.Group>
            </Command.List>
          </Command>
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}
