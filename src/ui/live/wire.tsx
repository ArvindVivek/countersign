"use client";
import { motion } from "motion/react";
import { cn } from "@/ui/lib/format";

/** A point in percent of the box the wires are drawn in, so a map fits any size without stretching its parts. */
export type Point = readonly [x: number, y: number];

const path = ([x0, y0]: Point, [x1, y1]: Point) => `M${x0} ${y0}C${(x0 + x1) / 2} ${y0} ${(x0 + x1) / 2} ${y1} ${x1} ${y1}`;
const SAMPLES = 14;
/** The same curve as points, so a light can follow it at any size. */
function along([x0, y0]: Point, [x1, y1]: Point): { left: string[]; top: string[] } {
  const mx = (x0 + x1) / 2, left: string[] = [], top: string[] = [];
  for (let i = 0; i <= SAMPLES; i++) {
    const t = i / SAMPLES, u = 1 - t;
    left.push(`${(u ** 3 * x0 + 3 * u * u * t * mx + 3 * u * t * t * mx + t ** 3 * x1).toFixed(2)}%`);
    top.push(`${(u ** 3 * y0 + 3 * u * u * t * y0 + 3 * u * t * t * y1 + t ** 3 * y1).toFixed(2)}%`);
  }
  return { left, top };
}

export interface WireDef { from: Point; to: Point; className?: string; dashed?: boolean }
export const Wires = ({ wires }: { wires: WireDef[] }) => (
  <svg aria-hidden viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full" fill="none">
    {wires.map((w, i) => <path key={i} d={path(w.from, w.to)} vectorEffect="non-scaling-stroke" strokeWidth="1.5" stroke="currentColor" strokeDasharray={w.dashed ? "4 5" : undefined} className={cn("transition-colors duration-500", w.className ?? "text-line-strong")} />)}
  </svg>
);

const TAIL = [0, 0.05, 0.1, 0.15];
/** A light with a short tail that runs along a wire. Loops when `every` is given. Hidden by CSS when a person asks for less motion: the server cannot know that. */
export function Pulse({ from, to, className = "bg-accent-ink", seconds = 0.8, delay = 0, every }: { from: Point; to: Point; className?: string; seconds?: number; delay?: number; every?: number }) {
  const at = along(from, to), n = at.left.length;
  return <>{TAIL.map((lag, i) => (
    <motion.i key={lag} aria-hidden initial={{ opacity: 0, left: at.left[0], top: at.top[0] }}
      animate={{ left: at.left, top: at.top, opacity: Array.from({ length: n }, (_, k) => (k === 0 || k === n - 1 ? 0 : 1 - i * 0.24)) }}
      transition={{ duration: seconds, delay: delay + lag, ease: "easeInOut", repeat: every ? Infinity : 0, repeatDelay: every ? Math.max(0, every - seconds) : 0 }}
      className={cn("pointer-events-none absolute -translate-1/2 rounded-full motion-reduce:hidden", i === 0 && "shadow-[0_0_14px_3px_currentColor]", className)} style={{ width: 9 - i * 1.7, height: 9 - i * 1.7 }} />
  ))}</>;
}
