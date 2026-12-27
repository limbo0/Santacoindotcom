import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { site } from "@/config/site";

export const alt = `${site.gameName}: a free Christmas browser game`;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const display = await readFile(join(process.cwd(), "assets/fonts/luckiest-guy-latin-400-normal.woff"));
const still = await readFile(join(process.cwd(), "assets/og/play-still.jpg"));

const ink = "#1d0f0f";
const gold = "#ffc531";
const snow = [
  [90, 60, 5], [260, 130, 4], [430, 40, 6], [610, 110, 4], [700, 520, 5], [140, 560, 4], [520, 590, 6],
  [40, 300, 4], [380, 250, 3], [660, 330, 4], [230, 420, 3], [560, 200, 3], [320, 600, 4], [690, 60, 3],
];

export default async function Image() {
  const shot = `data:image/jpeg;base64,${still.toString("base64")}`;
  const shadow = `5px 5px 0 ${ink}`;

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          position: "relative",
          background: "linear-gradient(180deg, #0a1030 0%, #18275a 70%, #24376e 100%)",
          fontFamily: "Luckiest Guy",
        }}
      >
        {snow.map(([x, y, r], i) => (
          <div
            key={i}
            style={{ position: "absolute", left: x, top: y, width: r * 2, height: r * 2, borderRadius: r, background: "rgba(255,255,255,0.75)" }}
          />
        ))}
        <div style={{ flex: 1, display: "flex", flexDirection: "column", justifyContent: "center", padding: "0 0 0 72px" }}>
          <div
            style={{
              display: "flex",
              alignSelf: "flex-start",
              background: gold,
              color: ink,
              border: `5px solid ${ink}`,
              borderRadius: 18,
              padding: "10px 22px 4px",
              fontSize: 30,
              boxShadow: shadow,
            }}
          >
            Free Christmas browser game
          </div>
          <div style={{ display: "flex", marginTop: 30, fontSize: 76, lineHeight: 1, color: "#ffffff", textShadow: `6px 6px 0 ${ink}` }}>
            {site.gameName}
          </div>
          <div style={{ display: "flex", flexDirection: "column", marginTop: 30, fontSize: 40, lineHeight: 1.25, color: "#dfe7ff", textShadow: shadow }}>
            <span>Drop gifts down chimneys.</span>
            <span>The sleigh keeps speeding up.</span>
          </div>
          <div style={{ display: "flex", marginTop: 40, fontSize: 30, color: gold, textShadow: shadow }}>
            {`${site.domain}/play · @${site.xHandle}`}
          </div>
        </div>
        <div style={{ width: 400, display: "flex", alignItems: "center", justifyContent: "center", paddingRight: 60 }}>
          <div
            style={{
              display: "flex",
              border: `6px solid ${ink}`,
              borderRadius: 26,
              overflow: "hidden",
              boxShadow: `10px 10px 0 ${ink}`,
              transform: "rotate(3deg)",
            }}
          >
            <img src={shot} width={318} height={530} alt="" style={{ objectFit: "cover" }} />
          </div>
        </div>
      </div>
    ),
    { ...size, fonts: [{ name: "Luckiest Guy", data: display, style: "normal", weight: 400 }] },
  );
}
