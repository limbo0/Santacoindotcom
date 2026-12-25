# Santa Coin

Landing page for Santa Coin plus **Santacoindotcom**, a one-button Christmas game. Next.js (App Router) on Vercel.

- `/`: landing page
- `/play`: the game

## Launch day

Until launch, the hero counts down to `launchAt` in `src/config/site.ts`. Once that time has passed, the countdown says "any minute now". It never says "Live" on its own.

Right before launch, reveal the ticker: set `ticker` in `src/config/site.ts` (without the `$`) and push. While it is `null` it appears nowhere on the site. Once set, it shows under the title in the hero, in the page title and description, and on the share card. A Vercel deploy takes a minute or two, so push a few minutes early.

At launch, edit `src/config/site.ts`: set `contractAddress` (and optionally `devWallet`), then push. The pump.fun link (`https://pump.fun/coin/<address>`) is built from the address. The countdown goes away, and the hero, ticker, "How to get Santa Coin" section, page title and share image switch from "Launching on pump.fun" to "Live on pump.fun", the address (with a copy button) and a "Buy on pump.fun" button.

## Develop

```bash
npm install
npm run dev     # http://localhost:3000
npm test        # game simulation tests (TUNE=1 npm test prints a difficulty report)
npm run lint
npm run build
```

## Game architecture

- `src/game/sim.ts`: deterministic rules (seeded RNG, fixed 60 Hz ticks). A game is fully reproduced from `seed` + recorded drop ticks, so a server can recompute scores for the future wallet leaderboard instead of trusting submitted numbers.
- `src/game/render.ts`: canvas drawing and effects (cosmetic only).
- `src/game/Game.tsx`: the playable React component.
- `src/game/GamePreview.tsx` + `bot.ts`: the self-playing preview on the landing page.

Fonts: Fredoka and Luckiest Guy (Google Fonts). The Luckiest Guy file in `assets/fonts` is used for the share image and is licensed under Apache 2.0 (see `assets/fonts/LICENSE-luckiest-guy.txt`).
