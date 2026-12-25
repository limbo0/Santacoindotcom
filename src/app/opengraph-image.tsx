import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { COIN_SVG } from "@/components/coinSvg";
import { coinLabel, isLaunched, site } from "@/config/site";

export const alt = `${coinLabel}: the Christmas memecoin ${isLaunched ? "live" : "launching"} on ${site.launchpad}`;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const display = await readFile(join(process.cwd(), "assets/fonts/luckiest-guy-latin-400-normal.woff"));

const ink = "#1d0f0f";
const gold = "#ffc531";

export default async function Image() {
  const coin = `data:image/svg+xml;base64,${Buffer.from(COIN_SVG).toString("base64")}`;
  const shadow = `6px 6px 0 ${ink}`;

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          background: "#e8222e",
          fontFamily: "Luckiest Guy",
        }}
      >
        <div style={{ flex: 1, display: "flex", alignItems: "center", padding: "0 80px", gap: 40 }}>
          <div style={{ display: "flex", flexDirection: "column", flex: 1 }}>
            <div
              style={{
                display: "flex",
                alignSelf: "flex-start",
                background: gold,
                color: ink,
                border: `5px solid ${ink}`,
                borderRadius: 999,
                padding: "14px 28px 6px",
                fontSize: 32,
                whiteSpace: "nowrap",
                transform: "rotate(-3deg)",
              }}
            >
              {isLaunched ? `Live on ${site.launchpad}` : `Launching on ${site.launchpad}`}
            </div>
            <div style={{ display: "flex", flexDirection: "column", marginTop: site.ticker ? 20 : 24, fontSize: 168, lineHeight: 0.9, color: "#fff6e6", textShadow: shadow }}>
              <span>Santa</span>
              <span>Coin</span>
            </div>
            {site.ticker ? (
              <div style={{ display: "flex", marginTop: 18, fontSize: 56, color: gold, textShadow: `4px 4px 0 ${ink}` }}>
                ${site.ticker}
              </div>
            ) : null}
            <div style={{ display: "flex", marginTop: site.ticker ? 14 : 26, fontSize: site.ticker ? 36 : 40, color: "#fff6e6", textShadow: `3px 3px 0 ${ink}` }}>
              Follow @{site.xHandle}
            </div>
          </div>
          <img src={coin} width={380} height={380} alt="" />
        </div>
        <div style={{ height: 36, display: "flex", overflow: "hidden", borderTop: `5px solid ${ink}` }}>
          {Array.from({ length: 34 }, (_, i) => (
            <div
              key={i}
              style={{
                width: 40,
                flexShrink: 0,
                background: i % 2 ? "#fff6e6" : "#e8222e",
                transform: "skewX(-35deg) scaleX(1.02)",
              }}
            />
          ))}
        </div>
      </div>
    ),
    {
      ...size,
      fonts: [{ name: "Luckiest Guy", data: display, style: "normal", weight: 400 }],
    },
  );
}
