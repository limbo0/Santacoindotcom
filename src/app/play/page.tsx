import type { Metadata } from "next";
import { site } from "@/config/site";
import Game from "@/game/Game";
import { fredoka } from "@/lib/fonts";

const title = `${site.gameName}: a free Christmas browser game`;
const description = "Drop gifts down chimneys while the sleigh keeps speeding up. Free in your browser, no download.";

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

export default function PlayPage() {
  return (
    <main className="h-dvh w-full">
      <Game fontFamily={fredoka.style.fontFamily} homeHref="/" />
    </main>
  );
}
