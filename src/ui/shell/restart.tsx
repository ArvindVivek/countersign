"use client";
import { useRouter } from "next/navigation";
import { resetDemo } from "@/app/actions";
import { Button } from "@/ui/kit/button";
import { Dialog } from "@/ui/kit/overlay";
import { usePref } from "@/ui/lib/prefs";
import { useAct } from "@/ui/lib/use-act";
import { useShell } from "./context";

/** Starting over throws away what the visitor added, so it asks once. */
export function RestartDialog() {
  const { panel, setPanel } = useShell();
  const router = useRouter();
  const [act, busy] = useAct();
  const [, save] = usePref<string>("guide", "0"), [, show] = usePref<"yes" | "no">("guide-open", "yes");
  return (
    <Dialog open={panel === "restart"} onOpenChange={(o) => setPanel(o ? "restart" : null)} title="Restart the demo?" description="The company goes back to Monday morning. Anything you added is removed." className="max-w-md">
      <div className="flex justify-end gap-2">
        <Button onClick={() => setPanel(null)}>Keep going</Button>
        <Button look="primary" busy={busy} onClick={() => act(resetDemo, () => { save("0"); show("yes"); setPanel(null); router.push("/app"); })}>Start over</Button>
      </div>
    </Dialog>
  );
}
