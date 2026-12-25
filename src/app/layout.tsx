import { Analytics } from "@vercel/analytics/next";
import type { Metadata, Viewport } from "next";
import { isLaunched, site } from "@/config/site";
import { fredoka, luckiest } from "@/lib/fonts";
import "./globals.css";

const name = `${site.coinName} ($${site.ticker})`;
const status = isLaunched ? `Live on ${site.launchpad}` : `Launching on ${site.launchpad}`;
const description = isLaunched
  ? `${name} is a Christmas memecoin, live on ${site.launchpad}. Play ${site.gameName}, drop gifts down chimneys, and follow @${site.xHandle}.`
  : `${name} is a Christmas memecoin launching on ${site.launchpad}. Play ${site.gameName}, drop gifts down chimneys, and follow @${site.xHandle} for the contract address.`;

export const metadata: Metadata = {
  title: {
    default: `${name} | ${status}`,
    template: `%s | ${site.coinName}`,
  },
  description,
  openGraph: {
    title: name,
    description,
    siteName: site.coinName,
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    site: `@${site.xHandle}`,
    creator: `@${site.xHandle}`,
    title: name,
    description,
  },
};

export const viewport: Viewport = {
  themeColor: "#e8222e",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${fredoka.variable} ${luckiest.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col">
        {children}
        <Analytics />
      </body>
    </html>
  );
}
