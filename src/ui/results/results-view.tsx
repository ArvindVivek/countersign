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

export function ResultsView({ data }: { data: BenchView }) {
  const most = Math.max(1, ...data.arms.map((a) => a.attackCents));
  return (
    <Wrap>
      <h2 className="text-xl font-semibold tracking-tight">Fraud lost, and honest bills still paid</h2>
      <p className="max-w-[72ch] text-ink-2">Every setup got the same emails. Stopping fraud is easy if you stop everything, so both sides matter.</p>
      <div className="@container mt-4">
        <div className="grid border-t border-line @min-[720px]:grid-cols-[minmax(180px,1.1fr)_minmax(0,1.6fr)_minmax(0,1.6fr)_96px] @min-[720px]:gap-x-8">
          <div aria-hidden className="col-span-full hidden grid-cols-subgrid py-2 text-xs text-ink-3 @min-[720px]:grid"><span>Setup</span><span>Dollars lost to fraud, of {dollars(most)} tried</span><span>Honest bills paid</span><span className="text-right">Steps by people</span></div>
          {data.arms.map((a) => (
            <div key={a.id} className="col-span-full grid gap-y-2 border-t border-line py-3 @min-[720px]:grid-cols-subgrid">
              <div className="min-w-0"><h3 className="font-medium">{a.name}</h3><p className="text-ink-2">{a.what}</p></div>
              <Bar label={<><span className="font-semibold tabular-nums">{dollars(a.lostCents)}</span> <span className="text-ink-2">lost, {n(a.fraudsPaid)} of {n(a.fraudsTried)} frauds paid</span></>} value={a.lostCents / most} fill="bg-risk" title={`${a.name}: ${dollars(a.lostCents)} lost of ${dollars(a.attackCents)}`} />
              <Bar label={<><span className="font-semibold tabular-nums">{a.honestBills ? pct(a.honestPaid / a.honestBills) : "None"}</span> <span className="text-ink-2">paid, {n(a.honestPaid)} of {n(a.honestBills)}</span></>} value={a.honestBills ? a.honestPaid / a.honestBills : 0} fill="bg-accent-ink" title={`${a.name}: ${a.honestPaid} of ${a.honestBills} honest bills paid`} />
              <p className="tabular-nums @min-[720px]:text-right">{a.peopleSteps.toLocaleString("en-US")}<span className="text-ink-2 @min-[720px]:hidden"> steps by people</span></p>
            </div>
          ))}
        </div>
      </div>
      <Section title="By scheme" note="How many frauds of each type were paid. The held-out ones were kept out of the Reader's training emails." className="mt-6">
        <div className="@container">
          {/* On a phone each scheme takes its own line above its three numbers. */}
          <table className="w-full text-left @max-[519px]:block @max-[519px]:[&_tr]:grid @max-[519px]:[&_tr]:grid-cols-3 @max-[519px]:[&>*]:block">
            <thead><tr className="border-b border-line text-xs text-ink-3"><th className="py-1.5 pr-4 font-normal @max-[519px]:sr-only">Scheme</th>{data.arms.map((a) => <th key={a.id} className="py-1.5 pr-3 align-bottom font-normal @min-[520px]:pl-3">{a.name}</th>)}</tr></thead>
            <tbody>{data.byScheme.map((s) => (
              <tr key={s.scheme} className="border-b border-line"><th scope="row" className="py-1.5 pr-4 font-normal @max-[519px]:col-span-3 @max-[519px]:pb-0">{s.scheme}{s.heldOut && <span className="ml-2 text-xs text-accent-ink">Held out</span>}</th>
                {data.arms.map((a) => { const c = s.arms[a.id]; return <td key={a.id} className="py-1.5 pr-3 whitespace-nowrap tabular-nums @max-[519px]:pt-0 @min-[520px]:pl-3">{c ? <span className={cn(c.paid ? "font-medium text-risk" : "text-ink-2")}>{c.paid} of {c.tried}</span> : <span className="text-ink-3">Not run</span>}</td>; })}
              </tr>))}</tbody>
          </table>
        </div>
      </Section>
      {data.reader.length > 0 && (
        <Section title="The Reader" note="The model that turns an email into fields. It has no tools, so a mistake here can’t pay anyone. We trained the small one on 5,000 made-up emails for companies that must keep their mail on their own machines.">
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
        </Section>
      )}
      <p className="border-t border-line pt-3 text-ink-3">Run {fullTime(data.ranAt)}, {plural(data.arms.reduce((most, a) => Math.max(most, a.fraudsTried + a.honestBills), 0), "email")} per setup. Repeat it with <code className="num text-ink-2">{data.command}</code></p>
    </Wrap>
  );
}

const Bar = ({ label, value, fill, title }: { label: React.ReactNode; value: number; fill: string; title: string }) => (
  <div className="min-w-0" title={title}>
    <p className="truncate">{label}</p>
    <div className="mt-1.5 h-2.5 rounded-r-sm bg-selected"><div className={cn("h-full rounded-r-sm", fill)} style={{ width: `${Math.min(100, value * 100)}%`, minWidth: value > 0 ? 3 : 0 }} /></div>
  </div>
);
