import { ArrowRightLeft, BookOpenText, Bot, Building2, ChartNoAxesColumn, FlaskConical, LayoutDashboard, OctagonMinus, ScrollText, ShieldCheck, Waypoints, type LucideIcon } from "lucide-react";

export interface NavItem { href: string; label: string; icon: LucideIcon; key: string; count?: "needsYou" | "watching" | "blocked" }
/** Six places. A place with more than one screen shows them as tabs at its top. */
export interface Place extends NavItem { tabs?: NavItem[] }
export const NAV: Place[] = [
  { href: "/app", label: "Dashboard", icon: LayoutDashboard, key: "D", count: "needsYou" },
  { href: "/app/agents", label: "Agents", icon: Bot, key: "A" },
  { href: "/app/payments", label: "Payments", icon: ArrowRightLeft, key: "P" },
  { href: "/app/vendors", label: "Vendors", icon: Building2, key: "V", tabs: [
    { href: "/app/vendors", label: "All vendors", icon: Building2, key: "V" }, { href: "/app/connections", label: "Connections", icon: Waypoints, key: "M" },
  ] },
  { href: "/app/blocked", label: "Safety", icon: ShieldCheck, key: "B", tabs: [
    { href: "/app/blocked", label: "Blocked calls", icon: OctagonMinus, key: "B", count: "blocked" }, { href: "/app/rules", label: "Rules", icon: BookOpenText, key: "U" }, { href: "/app/journal", label: "Journal", icon: ScrollText, key: "J" },
  ] },
  { href: "/app/lab", label: "Attack lab", icon: FlaskConical, key: "L", tabs: [
    { href: "/app/lab", label: "Attacks", icon: FlaskConical, key: "L" }, { href: "/app/results", label: "Results", icon: ChartNoAxesColumn, key: "T" },
  ] },
];
/** Every screen, for the command menu and the keyboard. */
export const NAV_ITEMS: NavItem[] = NAV.flatMap((p) => p.tabs ?? [p]);
export const placeOf = (path: string): Place | undefined =>
  NAV.find((p) => (p.tabs ?? [p]).some((t) => (t.href === "/app" ? path === "/app" || path.startsWith("/app/requests") : path === t.href || path.startsWith(`${t.href}/`))));
