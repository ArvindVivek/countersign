import { Skeleton } from "@/ui/kit/bits";
import { RowsSkeleton } from "@/ui/kit/page";

export const ShellSkeleton = () => (
  <div className="aura flex h-dvh overflow-hidden md:gap-1 md:p-2">
    <aside className="w-[224px] shrink-0 p-3 max-md:hidden">
      <Skeleton className="h-6 w-40" /><Skeleton className="mt-3 h-7 w-full" />
      <div className="mt-4 grid gap-3">{Array.from({ length: 10 }, (_, i) => <Skeleton key={i} className="h-4 w-32" />)}</div>
    </aside>
    <div className="min-w-0 flex-1 overflow-hidden border-line bg-surface/85 md:rounded-xl md:border"><div className="flex h-15 items-center border-b border-line px-4 md:px-8"><Skeleton className="h-5 w-32" /></div><RowsSkeleton stats={3} cards={3} rows={6} /></div>
  </div>
);
