import { clsx, type ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

const merge = extendTailwindMerge({ extend: { classGroups: { "font-size": [{ text: ["xs", "sm", "base", "lg", "xl", "2xl", "3xl"] }] } } });
export const cn = (...v: ClassValue[]) => merge(clsx(v));

const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const usd0 = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
export const money = (cents: number) => usd.format(cents / 100);
/** Whole dollars, for charts and totals where cents are noise. */
export const dollars = (cents: number) => usd0.format(Math.round(cents / 100));

// The practice company is on the US East Coast; a fixed zone keeps server and browser text identical.
const zone = { timeZone: "America/New_York" } as const;
const fDay = new Intl.DateTimeFormat("en-US", { ...zone, month: "short", day: "numeric" });
const fDayYear = new Intl.DateTimeFormat("en-US", { ...zone, month: "short", day: "numeric", year: "numeric" });
const fTime = new Intl.DateTimeFormat("en-US", { ...zone, month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
const fFull = new Intl.DateTimeFormat("en-US", { ...zone, weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
const fYear = new Intl.DateTimeFormat("en-US", { ...zone, year: "numeric" });
// Intl puts a narrow no-break space before AM/PM in some engines and not in others.
const plain = (s: string) => s.replace(/\u202f/g, " ");
export const day = (iso: string) => fDay.format(new Date(iso));
export const dayYear = (iso: string) => fDayYear.format(new Date(iso));
export const dayNear = (iso: string, now: string) => (fYear.format(new Date(iso)) === fYear.format(new Date(now)) ? day(iso) : dayYear(iso));
export const time = (iso: string) => plain(fTime.format(new Date(iso)));
export const fullTime = (iso: string) => plain(fFull.format(new Date(iso)));

/** Age against the workspace clock. */
export function age(iso: string, now: string): string {
  const m = Math.max(0, Math.round((Date.parse(now) - Date.parse(iso)) / 60000));
  if (m < 1) return "now";
  if (m < 60) return `${m}m`;
  if (m < 60 * 24) return `${Math.floor(m / 60)}h`;
  const d = Math.floor(m / 1440);
  return d < 60 ? `${d}d` : `${Math.floor(d / 30)}mo`;
}

/** "+15555550100" reads as "(555) 555-0100". Anything else comes back unchanged. */
export function phone(v: string): string {
  const d = v.replace(/\D/g, "").replace(/^1(?=\d{10}$)/, "");
  return d.length === 10 && !v.includes("@") ? `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}` : v;
}

const WORDS = ["No", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve"];
export const word = (n: number) => WORDS[n] ?? String(n);
export const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;
export const initials = (name: string) => name.split(/\s+/).map((w) => w[0]).slice(0, 2).join("");
