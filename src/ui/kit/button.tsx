import { LoaderCircle } from "lucide-react";
import type { ComponentProps } from "react";
import { cn } from "@/ui/lib/format";

const base = "inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg font-medium transition-[background-color,border-color,color,transform] duration-150 active:scale-[0.98] disabled:opacity-55 disabled:cursor-not-allowed max-md:min-h-10";
const look = {
  primary: "bg-primary text-on-primary shadow-[inset_0_1px_0_rgb(255_255_255/0.25)] hover:bg-primary-hover",
  plain: "border border-line-strong bg-raised text-ink hover:bg-selected",
  quiet: "text-ink-2 hover:bg-hover hover:text-ink",
  danger: "border border-bad/40 bg-bad-soft/40 text-bad hover:bg-bad-soft",
};
const size = { sm: "h-7 px-2.5 text-xs", md: "h-9 px-3.5 text-sm", icon: "size-7 max-md:size-10" };
export type ButtonLook = keyof typeof look;

export const buttonClass = (l: ButtonLook = "plain", s: keyof typeof size = "md", extra?: string) => cn(base, look[l], size[s], extra);

export function Button({ look: l = "plain", size: s = "md", busy, className, children, disabled, ...rest }:
  ComponentProps<"button"> & { look?: ButtonLook; size?: keyof typeof size; busy?: boolean }) {
  return (
    <button type="button" {...rest} disabled={disabled || busy} aria-busy={busy || undefined} className={buttonClass(l, s, className)}>
      {busy && <LoaderCircle size={14} className="animate-spin" />}
      {children}
    </button>
  );
}
