import type { Metadata } from "next";
import { rocketGame, site } from "@/config/site";
import { fredoka, luckiest } from "@/lib/fonts";
import RocketLoader from "@/rocket/RocketLoader";
import RocketSplash from "@/rocket/RocketSplash";

const title = `${rocketGame.name}: a free 3D New Year browser game`;
const description =
  "Fly a firework down a city street in the last minute of the year. Light the windows, dodge the wires and burst at midnight. Free in your browser, no download.";

export const metadata: Metadata = {
  title: { absolute: title },
  description,
  openGraph: {
    title,
    description,
    siteName: site.gameName,
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    site: `@${site.xHandle}`,
    creator: `@${site.xHandle}`,
    title,
    description,
  },
};

export default function RocketPage() {
  return (
    <main className="relative h-dvh w-full bg-[#0b1230]">
      <RocketSplash displayFont={luckiest.style.fontFamily} />
      <RocketLoader displayFont={luckiest.style.fontFamily} bodyFont={fredoka.style.fontFamily} />
    </main>
  );
}
