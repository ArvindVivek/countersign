import { useId } from "react";
import type { Ruling } from "@/core/types";
import { cn } from "@/ui/lib/format";

/**
 * The seal is our one picture. Old contracts were cut in two along a wavy line, and only the true halves fit together.
 * Here each half is one separate party. Money moves when both halves are there.
 */
const TURN = Math.PI * 2;

/** One woven ring of the engraving on banknotes: a circle that swings in and out. */
function ring(r: number, swing: number, lobes: number, phase: number): string {
  const steps = lobes * 10;
  let d = "";
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * TURN, at = r + swing * Math.sin(lobes * a + phase);
    d += `${i ? "L" : "M"}${(50 + at * Math.cos(a)).toFixed(1)} ${(50 + at * Math.sin(a)).toFixed(1)}`;
  }
  return `${d}Z`;
}
const OUTER = Array.from({ length: 8 }, (_, i) => ring(38.5, 6, 14, (i / 8) * TURN)).join("");
const INNER = Array.from({ length: 5 }, (_, i) => ring(26.5, 3.4, 10, (i / 5) * TURN)).join("");
const CUT = "M50 -2C56 8 56 15 50 24S44 42 50 50 56 68 50 76 44 92 50 102";
const LEFT = `${CUT}L-2 102V-2Z`, RIGHT = `${CUT}L102 102V-2Z`;

export type SealTone = "ok" | "warn" | "bad" | "risk" | "idle";
const INK: Record<SealTone, string> = { ok: "text-ok", warn: "text-warn", bad: "text-bad", risk: "text-risk", idle: "text-ink-3" };

/** The full seal, for the top of a request. `halves` are the color classes of the parties that filled each side. */
export function Seal({ halves, tone, size = 112, className, children }: { halves: (string | null)[]; tone: SealTone; size?: number; className?: string; children?: React.ReactNode }) {
  const id = useId();
  const apart = tone === "bad" ? 5 : halves[0] && halves[1] ? 0 : 2.5;
  return (
    <span className={cn("relative grid shrink-0 place-items-center", className)} style={{ width: size, height: size }}>
      <svg viewBox="-6 -4 112 108" width={size} height={size} aria-hidden className="absolute inset-0 overflow-visible">
        <defs><clipPath id={`${id}l`}><path d={LEFT} /></clipPath><clipPath id={`${id}r`}><path d={RIGHT} /></clipPath></defs>
        {[["l", -apart, 0], ["r", apart, 1]].map(([side, x, i]) => {
          const on = halves[i as number];
          return (
            <g key={side} className={cn("transition-transform duration-500 ease-out", on ?? "text-ink-3")} style={{ transform: `translate(${x}px, ${on || tone === "bad" ? 0 : 1.5}px)` }}>
              <g clipPath={`url(#${id}${side})`} opacity={on ? 1 : 0.32}>
                <circle cx="50" cy="50" r="47" fill="currentColor" fillOpacity={on ? 0.13 : 0.03} />
                <path d={OUTER} fill="none" stroke="currentColor" strokeWidth="0.55" strokeOpacity="0.85" />
                <path d={INNER} fill="none" stroke="currentColor" strokeWidth="0.5" strokeOpacity="0.7" />
                <circle cx="50" cy="50" r="47" fill="none" stroke="currentColor" strokeWidth={on ? 1.6 : 1.2} strokeDasharray={on ? undefined : "3 3"} />
                <circle cx="50" cy="50" r="21" fill="none" stroke="currentColor" strokeWidth="0.8" />
              </g>
            </g>
          );
        })}
      </svg>
      <span className={cn("relative", INK[tone])}>{children}</span>
    </span>
  );
}

/** The seal at the size of an icon: whole when proven, dashed while something is missing, apart when someone said no. */
export function SealMark({ ruling, tone, size = 16 }: { ruling: Ruling; tone?: SealTone; size?: number }) {
  const t = tone ?? ({ proven: "ok", not_proven: "warn", contradicted: "bad" } as const)[ruling];
  const gap = ruling === "contradicted" ? 1.6 : ruling === "proven" ? 0 : 0.8;
  return (
    <svg viewBox="0 0 20 20" width={size} height={size} aria-hidden className={cn("shrink-0", INK[t])} fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round">
      <path d="M9.2 2.6a7.4 7.4 0 0 0 0 14.8" transform={`translate(${-gap / 2} 0)`} />
      <path d="M10.8 2.6a7.4 7.4 0 0 1 0 14.8" transform={`translate(${gap / 2} ${ruling === "contradicted" ? 1 : 0})`} strokeDasharray={ruling === "not_proven" ? "1.6 3.1" : undefined} />
      {ruling === "proven" && <path d="M7 10.2l2.1 2.2L13 8" />}
      {ruling === "contradicted" && <path d="M8 8l4 4M12 8l-4 4" />}
    </svg>
  );
}

/** The logo: the two halves, joined by a check. */
export const Wordmark = ({ size = 22 }: { size?: number }) => (
  <svg viewBox="0 0 32 32" width={size} height={size} aria-hidden className="shrink-0" fill="none" strokeWidth="2.7" strokeLinecap="round" strokeLinejoin="round">
    <path d="M14.4 3.6a12.5 12.5 0 0 0 0 24.8" stroke="#8fb0ff" />
    <path d="M17.6 28.4a12.5 12.5 0 0 0 0-24.8" stroke="#54cfb0" />
    <path d="M10.8 16.4l3.7 3.8 6.8-7.6" className="stroke-ink" />
  </svg>
);
