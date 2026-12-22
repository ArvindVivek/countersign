import { ArrowRightLeft, BookOpenText, Building2, ChartNoAxesColumn, FlaskConical, Inbox, ListFilter, OctagonMinus, ScrollText, Waypoints, type LucideIcon } from "lucide-react";

export interface NavItem { href: string; label: string; icon: LucideIcon; key: string; count?: "needsYou" | "watching" | "blocked" }
export const NAV: { title: string | null; items: NavItem[] }[] = [
  { title: null, items: [
    { href: "/app?show=needs", label: "Needs you", icon: Inbox, key: "N", count: "needsYou" },
    { href: "/app", label: "Requests", icon: ListFilter, key: "R" },
    { href: "/app/payments", label: "Payments", icon: ArrowRightLeft, key: "P" },
    { href: "/app/vendors", label: "Vendors", icon: Building2, key: "V" },
    { href: "/app/connections", label: "Connections", icon: Waypoints, key: "M" },
  ] },
  { title: "Trust", items: [
    { href: "/app/blocked", label: "Blocked calls", icon: OctagonMinus, key: "B", count: "blocked" },
    { href: "/app/rules", label: "Rules", icon: BookOpenText, key: "U" },
    { href: "/app/journal", label: "Journal", icon: ScrollText, key: "J" },
  ] },
  { title: "Test", items: [
    { href: "/app/lab", label: "Attack lab", icon: FlaskConical, key: "L" },
    { href: "/app/results", label: "Results", icon: ChartNoAxesColumn, key: "T" },
  ] },
];
export const NAV_ITEMS = NAV.flatMap((g) => g.items);
