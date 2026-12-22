"use client";
import { X } from "lucide-react";
import { Dialog as D, DropdownMenu as M, Tooltip as T } from "radix-ui";
import { useRef, type ComponentProps, type ReactNode } from "react";
import { cn } from "@/ui/lib/format";
import { Kbd } from "./bits";

export const TipProvider = ({ children }: { children: ReactNode }) => <T.Provider delayDuration={350} skipDelayDuration={200}>{children}</T.Provider>;
export function Tip({ text, keys, side = "bottom", children }: { text: ReactNode; keys?: string[]; side?: "top" | "bottom" | "left" | "right"; children: ReactNode }) {
  return (
    <T.Root>
      <T.Trigger asChild>{children}</T.Trigger>
      <T.Portal>
        <T.Content side={side} sideOffset={6} collisionPadding={8} className="z-[60] flex max-w-72 animate-fade items-center gap-2 rounded-md border border-line-strong bg-surface px-2 py-1 text-xs text-ink shadow-overlay">
          <span>{text}</span>{keys && <Kbd keys={keys} />}
        </T.Content>
      </T.Portal>
    </T.Root>
  );
}

/** Our dialogs open from state, not from a Radix trigger, so Radix has nowhere to send the focus back to. This remembers it. */
export function useFocusBack() {
  const from = useRef<HTMLElement | null>(null);
  return {
    remember: () => { from.current = document.activeElement as HTMLElement | null; },
    onCloseAutoFocus: (e: Event) => { e.preventDefault(); if (from.current?.isConnected) from.current.focus(); },
  };
}

export function Dialog({ open, onOpenChange, title, description, children, className }:
  { open: boolean; onOpenChange: (v: boolean) => void; title: string; description?: ReactNode; children: ReactNode; className?: string }) {
  const { remember, onCloseAutoFocus } = useFocusBack();
  return (
    <D.Root open={open} onOpenChange={onOpenChange}>
      <D.Portal>
        <D.Overlay className="fixed inset-0 z-50 animate-fade bg-[rgb(8_10_14/0.45)]" />
        <D.Content aria-describedby={undefined} onCloseAutoFocus={onCloseAutoFocus} onOpenAutoFocus={(e) => { remember(); e.preventDefault(); (e.currentTarget as HTMLElement).focus(); }} className={cn("outline-none fixed top-1/2 left-1/2 z-50 flex max-h-[calc(100dvh-24px)] w-[calc(100vw-24px)] max-w-lg -translate-x-1/2 -translate-y-1/2 animate-fade flex-col rounded-lg border border-line-strong bg-surface shadow-overlay", className)}>
          <div className="flex items-start gap-3 px-5 pt-4 pb-3">
            <div className="min-w-0 flex-1">
              <D.Title className="text-lg font-semibold">{title}</D.Title>
              {description && <div className="mt-0.5 text-ink-2">{description}</div>}
            </div>
            <D.Close aria-label="Close" className="-mr-2 grid size-7 place-items-center rounded-md text-ink-3 hover:bg-hover hover:text-ink max-md:size-10"><X size={16} /></D.Close>
          </div>
          <div className="quiet-scroll min-h-0 overflow-y-auto px-5 pb-5">{children}</div>
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}

export const Menu = M.Root;
export const MenuTrigger = M.Trigger;
export const MenuContent = ({ className, ...p }: ComponentProps<typeof M.Content>) => (
  <M.Portal><M.Content sideOffset={4} collisionPadding={8} {...p} className={cn("z-50 min-w-52 animate-pop rounded-lg border border-line-strong bg-surface p-1 shadow-overlay", className)} /></M.Portal>
);
export const menuItem = "flex min-h-7 cursor-default items-center gap-2 rounded-md px-2 py-1 outline-none select-none data-[highlighted]:bg-hover data-[disabled]:opacity-50 max-md:min-h-10";
export const MenuItem = ({ className, ...p }: ComponentProps<typeof M.Item>) => <M.Item {...p} className={cn(menuItem, className)} />;
export const MenuLabel = ({ className, ...p }: ComponentProps<typeof M.Label>) => <M.Label {...p} className={cn("px-2 pt-1.5 pb-1 text-xs text-ink-3", className)} />;
export const MenuLine = () => <M.Separator className="-mx-1 my-1 h-px bg-line" />;
