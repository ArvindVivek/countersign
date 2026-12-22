"use client";
import { Unplug } from "lucide-react";
import { useEffect } from "react";
import { Empty } from "./bits";
import { Button } from "./button";

export function Problem({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => { console.error(error); }, [error]);
  return <Empty icon={Unplug} title="This screen could not load" action={<Button look="primary" onClick={() => retry()}>Try again</Button>}>Nothing was changed and no money moved. If it keeps happening, reset the demo from the menu at the top left.</Empty>;
}
