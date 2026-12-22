import type { ReactNode } from "react";
import { cn } from "@/ui/lib/format";
import { HubTabs } from "@/ui/shell/hub-tabs";
import { Skeleton } from "./bits";

/** The frosted bar at the top of a screen: its name, a few words, and its controls. */
export const PageHead = ({ title, note, children, className }: { title: ReactNode; note?: ReactNode; children?: ReactNode; className?: string }) => (
  <header className={cn("sticky top-0 z-20 flex min-h-15 flex-wrap items-center gap-x-4 gap-y-2 border-b border-line bg-surface/75 px-4 py-2.5 backdrop-blur-xl md:px-8", className)}>
    <div className="min-w-0 flex-1 basis-32"><h1 className="text-lg font-semibold tracking-tight break-words">{title}</h1>{note && <p className="text-ink-3">{note}</p>}</div>
    <HubTabs />
    {children}
  </header>
);
export const Wrap = ({ children, className }: { children: ReactNode; className?: string }) => <div className={cn("mx-auto grid w-full max-w-[1180px] grid-cols-1 gap-4 px-4 py-6 md:px-8", className)}>{children}</div>;

/** The rounded box that holds a list. Its rows keep their own lines. */
export const ListCard = ({ children, className }: { children: ReactNode; className?: string }) => <div className={cn("card overflow-hidden [&_li:last-child>*]:border-b-0", className)}>{children}</div>;

export const RowsSkeleton = ({ rows = 9, stats = 0, cards = 0 }: { rows?: number; stats?: number; cards?: number }) => (
  <div role="status" aria-label="Loading" className="mx-auto grid max-w-[1180px] grid-cols-1 gap-4 px-4 py-6 md:px-8">
    {stats > 0 && <div className="grid gap-3 sm:grid-cols-3">{Array.from({ length: stats }, (_, i) => <div key={i} className="card h-[92px] p-5"><Skeleton className="h-3 w-24" /><Skeleton className="mt-3 h-6 w-32" /></div>)}</div>}
    {cards > 0 && <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{Array.from({ length: cards }, (_, i) => <div key={i} className="card h-[148px] p-4"><Skeleton className="size-8 rounded-lg" /><Skeleton className="mt-4 h-4 w-3/4" /><Skeleton className="mt-2 h-3 w-1/2" /></div>)}</div>}
    {rows > 0 && <div className="card overflow-hidden">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex h-13 items-center gap-3 border-b border-line px-5 last:border-b-0">
          <Skeleton className="size-5" /><Skeleton className={cn("h-3", i % 3 === 0 ? "w-56" : i % 3 === 1 ? "w-72" : "w-44")} /><Skeleton className="ml-auto h-3 w-20" />
        </div>
      ))}
    </div>}
  </div>
);
export const PageSkeleton = ({ title, note, ...rest }: { title: string; note?: string; rows?: number; stats?: number; cards?: number }) => <><PageHead title={title} note={note} /><RowsSkeleton {...rest} /></>;

export const CaseSkeleton = ({ pane }: { pane?: boolean }) => (
  <div role="status" aria-label="Loading the request" className={cn("grid gap-6 px-4 py-6 md:px-8", !pane && "mx-auto max-w-[1240px] lg:grid-cols-[minmax(0,1fr)_260px]")}>
    <div className="grid grid-cols-1 content-start gap-5">
      <div className="grid grid-cols-1 gap-2.5"><Skeleton className="h-4 w-28" /><Skeleton className="h-8 w-2/3" /><Skeleton className="h-4 w-1/2" /></div>
      <Skeleton className="h-[152px] w-full rounded-xl" /><Skeleton className="h-9 w-80" /><Skeleton className="h-80 w-full rounded-xl" />
    </div>
    {!pane && <Skeleton className="hidden h-72 rounded-xl lg:block" />}
  </div>
);
