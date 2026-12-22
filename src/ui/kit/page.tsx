import type { ReactNode } from "react";
import { cn } from "@/ui/lib/format";
import { Skeleton } from "./bits";

/** The bar at the top of a screen: its name, one plain sentence, and its controls. */
export const PageHead = ({ title, note, children, className }: { title: ReactNode; note?: ReactNode; children?: ReactNode; className?: string }) => (
  <header className={cn("flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-line px-4 py-2.5 md:px-6", className)}>
    <div className="min-w-0 flex-1 basis-60"><h1 className="text-base font-semibold break-words">{title}</h1>{note && <p className="text-ink-2">{note}</p>}</div>
    {children}
  </header>
);
export const Wrap = ({ children, className }: { children: ReactNode; className?: string }) => <div className={cn("max-w-[1160px] px-4 py-5 md:px-6", className)}>{children}</div>;

export const RowsSkeleton = ({ rows = 9, group }: { rows?: number; group?: boolean }) => (
  <div role="status" aria-label="Loading">
    {Array.from({ length: rows }, (_, i) => (
      <div key={i} className={cn("flex h-10 items-center gap-3 border-b border-line px-4 md:px-6", group && i % 5 === 0 && "bg-raised")}>
        <Skeleton className="size-4 rounded-sm" /><Skeleton className={cn("h-3", i % 3 === 0 ? "w-56" : i % 3 === 1 ? "w-72" : "w-44")} /><Skeleton className="ml-auto h-3 w-20" />
      </div>
    ))}
  </div>
);
export const PageSkeleton = ({ title, note, rows, group }: { title: string; note?: string; rows?: number; group?: boolean }) => <><PageHead title={title} note={note} /><RowsSkeleton rows={rows} group={group} /></>;

export const CaseSkeleton = ({ pane }: { pane?: boolean }) => (
  <div role="status" aria-label="Loading the request" className={cn("grid", !pane && "max-w-[1320px] lg:grid-cols-[minmax(0,1fr)_248px]")}>
    <div className="grid content-start gap-5 px-4 py-4 md:px-6">
      <div className="grid grid-cols-1 gap-2"><Skeleton className="h-4 w-28" /><Skeleton className="h-6 w-2/3" /><Skeleton className="h-4 w-1/2" /></div>
      <Skeleton className="h-[72px] w-full" />
      <div className="grid grid-cols-1 gap-2"><Skeleton className="h-6 w-3/4" /><div className="grid grid-cols-3 gap-px"><Skeleton className="h-64" /><Skeleton className="h-64" /><Skeleton className="h-64" /></div></div>
      <Skeleton className="h-28 w-full" />
    </div>
    {!pane && <div className="hidden content-start gap-4 border-l border-line px-4 py-5 lg:grid">{Array.from({ length: 6 }, (_, i) => <div key={i} className="grid grid-cols-1 gap-1.5"><Skeleton className="h-3 w-14" /><Skeleton className="h-4 w-32" /></div>)}</div>}
  </div>
);
