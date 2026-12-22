import { ImageResponse } from "next/og";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

export const alt = "Countersign. Know who could have faked it, before you pay. A glass seal cut in two halves, one blue and one green, that fit together.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const read = (...file: string[]) => readFile(join(process.cwd(), ...file));
const font = (file: string) => read("node_modules/geist/dist/fonts/geist-sans", file);

/* The dark theme from globals.css. An image cannot read CSS variables, so the values are repeated here. */
export default async function Image() {
  const [regular, semibold, seal] = await Promise.all([font("Geist-Regular.ttf"), font("Geist-SemiBold.ttf"), read("src/ui/site/seal.png")]);
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", background: "linear-gradient(120deg, #07080a 40%, #10172a)", color: "#f1f3f6", fontFamily: "Geist", paddingLeft: 72 }}>
        <div style={{ display: "flex", flexDirection: "column", width: 600 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 14, fontSize: 32, fontWeight: 600 }}>
            <svg width="44" height="44" viewBox="0 0 32 32" fill="none" strokeWidth="2.7" strokeLinecap="round" strokeLinejoin="round"><path d="M14.4 3.6a12.5 12.5 0 0 0 0 24.8" stroke="#8fb0ff" /><path d="M17.6 28.4a12.5 12.5 0 0 0 0-24.8" stroke="#54cfb0" /><path d="M10.8 16.4l3.7 3.8 6.8-7.6" stroke="#f1f3f6" /></svg>
            Countersign
          </div>
          <div style={{ marginTop: 36, fontSize: 72, lineHeight: 1.04, fontWeight: 600, letterSpacing: "-0.04em" }}>Know who could have faked it, before you pay.</div>
        </div>
        {/* eslint-disable-next-line jsx-a11y/alt-text */}
        <img src={`data:image/png;base64,${seal.toString("base64")}`} width={600} height={600} style={{ position: "absolute", right: -40, top: 15 }} />
      </div>
    ),
    { ...size, fonts: [{ name: "Geist", data: regular, weight: 400, style: "normal" }, { name: "Geist", data: semibold, weight: 600, style: "normal" }] },
  );
}
