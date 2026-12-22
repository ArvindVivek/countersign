import { Skeleton } from "@/ui/kit/bits";
import { RowsSkeleton } from "@/ui/kit/page";

export const ShellSkeleton = () => (
  <div className="flex h-dvh overflow-hidden">
    <aside className="w-[232px] shrink-0 border-r border-line p-3 max-md:hidden">
      <Skeleton className="h-6 w-40" /><Skeleton className="mt-3 h-7 w-full" />
      <div className="mt-4 grid gap-3">{Array.from({ length: 10 }, (_, i) => <Skeleton key={i} className="h-4 w-32" />)}</div>
    </aside>
    <div className="min-w-0 flex-1 bg-surface"><div className="h-[61px] border-b border-line px-4 py-3 md:px-6"><Skeleton className="h-4 w-28" /><Skeleton className="mt-2 h-3 w-64" /></div><RowsSkeleton rows={14} /></div>
  </div>
);
