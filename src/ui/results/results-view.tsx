import { ChartNoAxesColumn } from "lucide-react";
import type { BenchView } from "@/server/contracts";
import { Empty, Section } from "@/ui/kit/bits";
import { Wrap } from "@/ui/kit/page";
import { cn, dollars, fullTime, plural } from "@/ui/lib/format";

const pct = (v: number) => `${(v <= 1 ? v * 100 : v).toFixed(1).replace(/\.0$/, "")}%`;

const n = (v: number) => v.toLocaleString("en-US");

const READER = ["Model", "Emails", "Everything right", "Fields right", "Type right", "Planted orders caught", "False alarms", "Time per email"];
const readerRow = (r: BenchView["reader"][number]) => [r.rows.toLocaleString("en-US"), pct(r.wholeRight), pct(r.fieldAccuracy), pct(r.kindAccuracy), pct(r.plantedCaught), pct(r.falseAlarms), r.msPerEmail < 100 ? "Under 0.1 s" : `${(r.msPerEmail / 1000).toFixed(1)} s`];

export const NoResults = () => (
  <Empty icon={ChartNoAxesColumn} title="No test run yet">
    <p>These numbers come only from a real run, so there is nothing to show until one finishes. Run this in the project folder:</p>
    <code className="num mt-3 inline-block rounded-md border border-line-strong bg-raised px-3 py-1.5 text-ink">npx tsx bench/run.ts</code>
  </Empty>
);

const IN_SHORT: Record<string, string> = { plain: "Pays what the email says.", rules: "Spending caps and a person’s approval.", countersign: "Two separate parties, or it waits." };

export function ResultsView({ data }: { data: BenchView }) {
  const most = Math.max(1, ...data.arms.map((a) => a.attackCents));
  const same = data.reader.filter((r) => r.rows === data.reader[0]?.rows);
  return (
    <Wrap className="gap-5">
      <div>
        <h2 className="text-2xl font-semibold tracking-tight">Same {n(data.arms[0]?.fraudsTried ?? 0)} frauds. Three setups.</h2>
        <p className="mt-0.5 text-base text-ink-2">Stopping fraud is easy if you stop everything, so honest bills count too.</p>
      </div>
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
        {data.arms.map((a) => { const ours = a.id === "countersign", lost = a.lostCents / most, paid = a.honestBills ? a.honestPaid / a.honestBills : 0; return (
          <section key={a.id} aria-label={a.name} className={cn("card relative overflow-hidden p-5", ours && "border-ok/40")}>
            {ours && <i aria-hidden className="pointer-events-none absolute -top-24 -right-16 size-64 rounded-full bg-ok opacity-[0.15] blur-3xl" />}
            <h3 className="relative text-base font-semibold">{a.name}</h3>
            <p className="relative text-ink-3">{IN_SHORT[a.id] ?? a.what}</p>
            <p className={cn("relative mt-4 text-3xl font-semibold tracking-tight tabular-nums", ours ? "text-ok" : "text-risk")}>{dollars(a.lostCents)}<span className="ml-2 text-sm font-normal tracking-normal text-ink-3">lost to fraud</span></p>
            <dl className="relative mt-5 grid grid-cols-1 gap-3.5">
              <Bar label="Share of the money tried" value={lost} text={pct(lost)} fill="bg-risk" />
              <Bar label="Honest bills paid" value={paid} text={pct(paid)} fill="bg-ok" />
              <div className="flex justify-between border-t border-line pt-3"><dt className="text-ink-3">Steps by people</dt><dd className="tabular-nums">{n(a.peopleSteps)}</dd></div>
            </dl>
          </section>); })}
      </div>
      <Section title="By scheme" note="Frauds of each type that got paid. Held out means the Reader never trained on it.">
        <div className="@container">
          {/* On a phone each scheme takes its own line above its three numbers. */}
          <table className="w-full text-left @max-[519px]:block @max-[519px]:[&_tr]:grid @max-[519px]:[&_tr]:grid-cols-3 @max-[519px]:[&>*]:block">
            <thead><tr className="border-b border-line text-xs text-ink-3"><th className="py-1.5 pr-4 font-normal @max-[519px]:sr-only">Scheme</th>{data.arms.map((a) => <th key={a.id} className="py-1.5 pr-3 align-bottom font-normal @min-[520px]:pl-3">{a.name}</th>)}</tr></thead>
            <tbody>{data.byScheme.map((s) => (
              <tr key={s.scheme} className="border-b border-line"><th scope="row" className="py-1.5 pr-4 font-normal @max-[519px]:col-span-3 @max-[519px]:pb-0">{s.scheme}{s.heldOut && <span className="ml-2 text-xs text-accent-ink">Held out</span>}</th>
                {data.arms.map((a) => { const c = s.arms[a.id]; return <td key={a.id} className="py-1.5 pr-3 whitespace-nowrap tabular-nums @max-[519px]:pt-0 @min-[520px]:pl-3">{c ? <span className="flex items-center gap-2.5" title={`${c.paid} of ${c.tried}`}><span aria-hidden className="h-1.5 w-20 overflow-hidden rounded-full bg-ink/8 @max-[699px]:hidden"><i className="block h-full rounded-full bg-risk" style={{ width: `${(c.paid / c.tried) * 100}%` }} /></span><span className={cn(c.paid ? "font-medium text-risk" : "text-ok")}>{c.paid ? pct(c.paid / c.tried) : "None"}</span></span> : <span className="text-ink-3">Not run</span>}</td>; })}
              </tr>))}</tbody>
          </table>
        </div>
      </Section>
      {data.reader.length > 0 && (
        <Section title="The Reader" note="Emails read with every field right. It has no tools, so a mistake can’t pay anyone.">
          <dl className="grid grid-cols-1 gap-4">{same.map((r, i) => <Bar key={r.name} label={r.name} value={r.wholeRight} text={pct(r.wholeRight)} fill={i === 1 ? "bg-accent-ink" : "bg-ink-3"} />)}</dl>
          <p className="mt-4 text-ink-3">We trained the small one on 5,000 made-up emails, for companies that must keep mail on their own machines.</p>
          <details className="mt-3"><summary className="w-fit text-ink-2 hover:text-ink max-md:flex max-md:min-h-10 max-md:items-center">Every score</summary>
          <div className="@container">
            <ul className="@min-[740px]:hidden">{data.reader.map((r) => (
              <li key={r.name} className="border-t border-line py-3"><h3 className="font-medium">{r.name}</h3><p className="text-xs text-ink-2">{r.note}</p>
                <dl className="mt-1.5 grid grid-cols-2 gap-x-6 gap-y-1.5 tabular-nums @min-[460px]:grid-cols-3">{readerRow(r).map((v, i) => <div key={i}><dt className="text-xs text-ink-3">{READER[i + 1]}</dt><dd>{v}</dd></div>)}</dl>
              </li>))}</ul>
            <table className="hidden w-full text-left @min-[740px]:table">
              <thead><tr className="border-b border-line text-xs text-ink-3">{READER.map((h, i) => <th key={h} className={cn("py-1.5 font-normal", i ? "px-3 text-right" : "pr-4")}>{h}</th>)}</tr></thead>
              <tbody>{data.reader.map((r) => <tr key={r.name} className="border-b border-line align-top tabular-nums"><th scope="row" className="py-1.5 pr-4 font-normal"><span className="font-medium">{r.name}</span><span className="block text-xs text-ink-2">{r.note}</span></th>{readerRow(r).map((v, i) => <td key={i} className="px-3 py-1.5 text-right">{v}</td>)}</tr>)}</tbody>
            </table>
          </div>
          </details>
        </Section>
      )}
      <p className="px-1 text-ink-3">Run {fullTime(data.ranAt)}, {plural(data.arms.reduce((most, a) => Math.max(most, a.fraudsTried + a.honestBills), 0), "email")} per setup. Repeat it with <code className="num text-ink-2">{data.command}</code></p>
    </Wrap>
  );
}

const Bar = ({ label, value, text, fill }: { label: string; value: number; text: string; fill: string }) => (
  <div className="min-w-0">
    <div className="flex justify-between gap-3"><dt className="min-w-0 truncate text-ink-3">{label}</dt><dd className="font-medium tabular-nums">{text}</dd></div>
    <div aria-hidden className="mt-1.5 h-2 overflow-hidden rounded-full bg-ink/8"><i className={cn("block h-full rounded-full", fill)} style={{ width: `${Math.min(100, value * 100)}%`, minWidth: value > 0 ? 3 : 0 }} /></div>
  </div>
);
