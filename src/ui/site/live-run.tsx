"use client";
import { useInView } from "motion/react";
import { useRef } from "react";
import type { LiveEvent } from "@/server/contracts";
import { Player, usePlayer } from "@/ui/live/player";
import run from "./run.json";

/** A real run of the practice company, recorded from its journal and played on a loop. */
export function LiveRun() {
  const ref = useRef<HTMLDivElement>(null), seen = useInView(ref, { amount: 0.25 });
  const events = run as LiveEvent[], { at } = usePlayer(events, { complete: true, loop: true, paused: !seen });
  return (
    <div ref={ref} role="img" aria-label="The agents work on an email that asks for a new bank account. The number in the email says yes and does not count. The number in the contract says no, and the payment is stopped.">
      <div aria-hidden inert><Player events={events} at={at} className="h-[680px] sm:h-[740px]" /></div>
    </div>
  );
}
