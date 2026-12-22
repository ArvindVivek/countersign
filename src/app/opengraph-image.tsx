import { ImageResponse } from "next/og";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

export const alt = "Countersign. Before money moves, ask who could have faked the proof. Three lanes: a mailbox, an employee, and a phone number still waiting for a call.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const font = (file: string) => readFile(join(process.cwd(), "node_modules/geist/dist/fonts/geist-sans", file));

/* The light theme from globals.css. An image cannot read CSS variables, so the values are repeated here. */
const C = { canvas: "#f3f4f6", surface: "#ffffff", raised: "#f8f9fa", line: "#c6ccd4", ink: "#191c21", ink2: "#474e59", ink3: "#626a76", accent: "#234c94", mailbox: "#3b62ab", employee: "#a4466a", phone: "#007d6a" };

const LANES = [
  { color: C.mailbox, name: "Kyle’s mailbox", sub: "Sent the request", items: ["Email with a new bank account", "Attached invoice"] },
  { color: C.employee, name: "Our employee", sub: "Checked the records", items: ["Never paid this account before"] },
  { color: C.phone, name: "The number we trust", sub: "From the signed contract", items: [] },
];

export default async function Image() {
  const [regular, semibold] = await Promise.all([font("Geist-Regular.ttf"), font("Geist-SemiBold.ttf")]);
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", background: C.canvas, color: C.ink, fontFamily: "Geist", padding: "56px 64px 0" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
          <svg width="48" height="48" viewBox="0 0 32 32"><rect width="32" height="32" rx="7" fill={C.accent} /><path d="M6.5 17l4.5 5L20 10.5M15.5 20.5l1.5 1.5 9-11.5" fill="none" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
          <div style={{ fontSize: 34, fontWeight: 600 }}>Countersign</div>
        </div>
        <div style={{ marginTop: 30, fontSize: 62, lineHeight: 1.08, fontWeight: 600, letterSpacing: "-0.03em", maxWidth: 1000 }}>Before money moves, ask who could have faked the proof.</div>
        <div style={{ display: "flex", flex: 1, marginTop: 44, border: `1px solid ${C.line}`, borderBottomWidth: 0, background: C.raised }}>
          {LANES.map((l, i) => (
            <div key={l.name} style={{ display: "flex", flexDirection: "column", flex: 1, borderLeft: i ? `1px solid ${C.line}` : "none" }}>
              <div style={{ height: 6, background: l.color }} />
              <div style={{ display: "flex", flexDirection: "column", padding: "18px 20px" }}>
                <div style={{ fontSize: 25, fontWeight: 600 }}>{l.name}</div>
                <div style={{ fontSize: 20, color: C.ink3, marginTop: 2 }}>{l.sub}</div>
                {l.items.map((t) => <div key={t} style={{ display: "flex", marginTop: 14, padding: "11px 14px", fontSize: 20, color: C.ink2, background: C.surface, border: `1px solid ${C.line}`, borderRadius: 7 }}>{t}</div>)}
                {!l.items.length && <div style={{ display: "flex", marginTop: 14, padding: "20px 14px", fontSize: 21, fontWeight: 600, border: `3px dashed ${C.ink3}`, borderRadius: 7, background: C.surface }}>Still missing: one call</div>}
              </div>
            </div>
          ))}
        </div>
      </div>
    ),
    { ...size, fonts: [{ name: "Geist", data: regular, weight: 400, style: "normal" }, { name: "Geist", data: semibold, weight: 600, style: "normal" }] },
  );
}
