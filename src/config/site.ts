/**
 * Everything brand- and launch-specific lives here.
 *
 * At launch: paste the token's contract (mint) address into `contractAddress`
 * below and redeploy. The pump.fun link is built from it, and the "How to get"
 * section switches from "Drops at launch" to showing the address (with a copy
 * button) and a buy button. Optionally also set `devWallet` to show the dev
 * wallet's public address under it.
 *
 * Disclosures (shown in their own section once any of the values below is
 * set; each line appears only when its value is set):
 *  - devBuy: e.g. "0.75 SOL, 2.6% of supply"
 *  - lockNote / lockUrl: what is locked and a link proving it
 *  - supporters: friends and early supporters who bought at launch, with their
 *    share of supply as text (e.g. "1.2%"), plus supportersAsOf ("07:55 IST, 25 Dec")
 */
const contractAddress: string | null = "2QtMm8AuJbLqCpeAPagREb7M9G41KGTG6HJhPhAfpump";
const devWallet: string | null = "9BzkgfAPcvKbKBaPNpTF9vNBJm5VhYF7YYgS34Hhs5wa";

/**
 * The ticker without the "$". It stays null until it is revealed right before
 * launch, and while it is null it appears nowhere on the site or in the code
 * sent to browsers. To reveal it, set it and push.
 */
const ticker: string | null = "SANTAXCOIN";

/**
 * Launch instant. The hero counts down to it, and once it has passed the
 * countdown says "any minute now". The site says "Live" only once
 * `contractAddress` is set, never just because the time has passed.
 */
const launchAt = "2026-12-25T20:07:00Z"; // Fri 25 Dec 3:07 PM ET = Sat 26 Dec 01:37 IST

export interface Supporter {
  address: string;
  share: string;
}

const disclosures = {
  devBuy: "4.84 SOL for 149.05M tokens (14.9% of supply), not locked" as string | null,
  lockUrl: null as string | null,
  lockNote: null as string | null,
  supporters: [] as Supporter[],
  supportersAsOf: null as string | null,
};

export const site = {
  coinName: "Santa Coin",
  ticker,
  gameName: "Santacoindotcom",
  domain: "santacoindotcom.com",
  xHandle: "Santaxcoin",
  xUrl: "https://x.com/Santaxcoin",
  launchpad: "pump.fun",
  contractAddress,
  pumpFunUrl: contractAddress ? `https://pump.fun/coin/${contractAddress}` : null,
  devWallet,
  launchAt,
  disclosures,
};

export const rocketGame = { name: "Midnight Rocket", path: "/rocket" };

export const isLaunched = Boolean(site.contractAddress);

/** The coin's name, followed by "($TICKER)" once the ticker is revealed. */
export const coinLabel = ticker ? `${site.coinName} ($${ticker})` : site.coinName;

export const hasDisclosures = Boolean(
  disclosures.devBuy ||
    disclosures.lockUrl ||
    disclosures.lockNote ||
    disclosures.supporters.length > 0 ||
    disclosures.supportersAsOf,
);

export const solscanAccountUrl = (address: string) => `https://solscan.io/account/${address}`;
