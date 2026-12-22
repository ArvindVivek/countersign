import type { MapView } from "@/server/contracts";

type Node = MapView["nodes"][number];
export interface Spot extends Node { x: number; y: number; w: number }
export const ROW = 40, NODE_H = 34, WIDTH = 880;
const COL = { domain: { x: 0, w: 158 }, contact: { x: 192, w: 222 }, owner: { x: 466, w: 178 }, account: { x: 698, w: 182 } };
const RANK = { ok: 0, watch: 1, bad: 2 };
const owner = (n: Node) => n.kind === "vendor" || n.kind === "employee";

/** One band per vendor or employee: how we reach them on the left, where we pay them on the right. Same data, same picture. */
export function layoutMap(map: MapView): { spots: Map<string, Spot>; height: number } {
  const byId = new Map(map.nodes.map((n) => [n.id, n]));
  const near = new Map<string, Node[]>();
  const link = (a: string, b: string) => { const n = byId.get(b); if (n) near.set(a, [...(near.get(a) ?? []), n]); };
  for (const e of map.edges) { link(e.from, e.to); link(e.to, e.from); }
  const heat = (o: Node) => Math.max(RANK[o.tone], ...map.edges.filter((e) => e.from === o.id).map((e) => RANK[e.tone])) * 10 + Math.min(9, near.get(o.id)?.length ?? 0) - (o.kind === "employee" ? 5 : 0);
  const waiting = map.nodes.filter((n) => owner(n) && near.has(n.id)).sort((a, b) => heat(b) - heat(a) || a.label.localeCompare(b.label));
  const ordered: Node[] = [];
  while (waiting.length) {
    const o = waiting.shift()!;
    ordered.push(o);
    // Owners who share an account or a phone sit next to each other, so the shared line stays short.
    const linked = (near.get(o.id) ?? []).flatMap((n) => near.get(n.id) ?? []).filter((n) => owner(n));
    for (const l of linked) { const i = waiting.indexOf(l); if (i >= 0) waiting.unshift(...waiting.splice(i, 1)); }
  }
  const spots = new Map<string, Spot>();
  let y = 0;
  const put = (n: Node, c: { x: number; w: number }, at: number) => { if (!spots.has(n.id)) spots.set(n.id, { ...n, ...c, y: at }); };
  for (const o of ordered) {
    const mine = (near.get(o.id) ?? []).filter((n, i, a) => a.indexOf(n) === i && !spots.has(n.id));
    const left = mine.filter((n) => n.kind === "phone" || n.kind === "mailbox"), right = mine.filter((n) => n.kind === "account");
    const rows = Math.max(left.length, right.length, 1);
    const start = (count: number) => y + ((rows - count) * ROW) / 2;
    left.forEach((n, i) => {
      put(n, COL.contact, start(left.length) + i * ROW);
      (near.get(n.id) ?? []).filter((d) => d.kind === "domain").forEach((d) => put(d, COL.domain, start(left.length) + i * ROW));
    });
    right.forEach((n, i) => put(n, COL.account, start(right.length) + i * ROW));
    put(o, COL.owner, start(1));
    y += rows * ROW + 16;
  }
  return { spots, height: Math.max(ROW, y - 16) };
}

export function edgePath(a: Spot, b: Spot): string {
  const [l, r] = a.x < b.x ? [a, b] : [b, a];
  const x1 = l.x + l.w, y1 = l.y + NODE_H / 2, x2 = r.x, y2 = r.y + NODE_H / 2;
  if (l.x === r.x) return `M${x1} ${y1}C${x1 + 30} ${y1} ${x1 + 30} ${y2} ${x1} ${y2}`;
  const mid = (x1 + x2) / 2;
  return `M${x1} ${y1}C${mid} ${y1} ${mid} ${y2} ${x2} ${y2}`;
}
