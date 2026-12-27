import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { rocketGame, site } from "@/config/site";

export const alt = `${rocketGame.name}: a free 3D New Year browser game`;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const display = await readFile(join(process.cwd(), "assets/fonts/luckiest-guy-latin-400-normal.woff"));
const still = await readFile(join(process.cwd(), "assets/og/rocket-still.jpg"));

const ink = "#05060d";
const gold = "#ffc531";

export default async function Image() {
  const shot = `data:image/jpeg;base64,${still.toString("base64")}`;
  const shadow = `4px 4px 0 ${ink}`;

  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", position: "relative", background: "#070a18", fontFamily: "Luckiest Guy" }}>
        <img src={shot} width={504} height={630} alt="" style={{ position: "absolute", right: 0, top: 0 }} />
        <div
          style={{
            position: "absolute",
            right: 344,
            top: 0,
            width: 160,
            height: 630,
            display: "flex",
            background: "linear-gradient(90deg, #070a18 0%, rgba(7,10,24,0) 100%)",
          }}
        />
        <div style={{ width: 720, display: "flex", flexDirection: "column", justifyContent: "center", padding: "0 0 0 72px" }}>
          <div
            style={{
              display: "flex",
              alignSelf: "flex-start",
              border: `4px solid ${gold}`,
              color: gold,
              borderRadius: 16,
              padding: "10px 20px 4px",
              fontSize: 28,
            }}
          >
            Free 3D browser game
          </div>
          <div style={{ display: "flex", flexDirection: "column", marginTop: 24, fontSize: 100, lineHeight: 0.95, color: gold, textShadow: `0 0 36px rgba(255,170,60,0.55), ${shadow}` }}>
            <span>Midnight</span>
            <span>Rocket</span>
          </div>
          <div style={{ display: "flex", flexDirection: "column", marginTop: 26, fontSize: 36, lineHeight: 1.22, color: "#f3ecdf", textShadow: shadow }}>
            <span>Fly a firework down the street.</span>
            <span>Light the windows.</span>
            <span>Burst at midnight.</span>
          </div>
          <div style={{ display: "flex", marginTop: 32, fontSize: 28, color: "#c9c3b8", textShadow: shadow }}>
            {`${site.domain}${rocketGame.path} · @${site.xHandle}`}
          </div>
        </div>
      </div>
    ),
    { ...size, fonts: [{ name: "Luckiest Guy", data: display, style: "normal", weight: 400 }] },
  );
}
