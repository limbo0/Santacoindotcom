/**
 * Everything brand- and launch-specific lives here.
 *
 * At launch: paste the token's contract (mint) address into `contractAddress`
 * below and redeploy. The pump.fun link is built from it, and the "How to get"
 * section switches from "Drops at launch" to showing the address (with a copy
 * button) and a buy button. Optionally also set `devWallet` to show the dev
 * wallet's public address under it.
 */
const contractAddress: string | null = null;
const devWallet: string | null = null;

export const site = {
  coinName: "Santa Coin",
  gameName: "Santacoindotcom",
  xHandle: "Santaxcoin",
  xUrl: "https://x.com/Santaxcoin",
  launchpad: "pump.fun",
  contractAddress,
  pumpFunUrl: contractAddress ? `https://pump.fun/coin/${contractAddress}` : null,
  devWallet,
};

export const isLaunched = Boolean(site.contractAddress);
