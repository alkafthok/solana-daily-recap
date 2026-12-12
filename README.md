# Solana Daily Recap

A zero-dependency Node.js CLI that generates a **daily Solana market recap as an X thread + a markdown file**, from live CoinGecko data. Every number comes from a live API response — nothing is invented.

Built for the [Long Tail hackathon](https://superteam.fun/earn/listing/long-tail-analytics-data-and-media-with-coingecko-data) (Analytics, Data & Media track, by CoinGecko × Superteam). Submissions close 15 Dec 2026, 23:59 UTC; results 22 Dec 2026.

## What it does

`node recap.mjs` fetches live data and prints a numbered X thread (each tweet ≤ 280 chars) and writes `recap-YYYY-MM-DD.md`:

1. **Hook** — date, SOL price + 24h change, global market move
2. **Market context** — total crypto market cap, 24h volume, BTC dominance
3. **Top 3 Solana gainers** (24h, with prices)
4. **Top 3 Solana losers** (24h, with prices)
5. **Solana pools** — 2 trending pools by 24h volume + 1 brand-new pool, with liquidity
6. **One observation** grounded in the numbers (e.g. SOL vs the overall market, or breadth across the ecosystem) + attribution

Example output (real run, 12 Dec 2026, keyless mode — see [sample-recap.md](sample-recap.md)):

```
1/6 Solana Daily Recap — 12 Dec 2026
SOL $58 (+2.1% 24h). Crypto market cap -0.9% in 24h. Here is what moved on Solana today.

2/6 Market context: total crypto market cap $1.76T (-0.9% 24h), 24h volume $59.1B. BTC dominance 54.3%.

3/6 Top Solana gainers (24h): GRASS $0.3291 (+9.8%), ENA $0.0998 (+7.7%), OZA $0.0989 (+7.1%).

4/6 Top Solana losers (24h): BORG $0.1156 (-4.1%), STRK $0.0397 (-3.9%), ZAMA $0.0374 (-2.6%).

5/6 Solana pools: Punch / SOL: $357.9k liq, $15.2M 24h vol (+325.3%) | CALYPSO / ANT: $113.3k liq, $6.8M 24h vol (+2868.4%) | New pool PULSE / SOL: $2.8k liq, 1m old.

6/6 SOL outpaced the overall market: +2.1% vs -0.9% for total crypto market cap.
Data: CoinGecko API
```

## Setup

Requirements: **Node.js 18+**. No build step, no `npm install`, no dependencies.

```bash
git clone https://github.com/alkafthok/solana-daily-recap.git
cd solana-daily-recap
node recap.mjs
```

Options:

```bash
node recap.mjs --date 2026-12-13   # recap for a specific date (data is still live)
node recap.mjs --out my-recap.md   # write the markdown to a custom path
node recap.mjs --help
```

### Optional: CoinGecko API key

The tool works **fully without a key**. If you have a CoinGecko Pro/Analyst key, it also tries Pro endpoints (top gainers/losers, onchain trending pools, Coin Insights) and falls back to keyless data on any failure:

```bash
cp .env.example .env   # then put your key in .env
# or
COINGECKO_API_KEY=your_key node recap.mjs
```

Never commit a real key. `.env` is git-ignored; `.env.example` contains no real keys.

## Screenshots

Real terminal output from a live keyless run (12 Dec 2026):

![Thread output](docs/shot-thread.png)

![Markdown output](docs/shot-markdown.png)

![Help](docs/shot-help.png)

## How CoinGecko API is used

CoinGecko data is the core of the product — every number in the recap comes from it:

| What | Endpoint | Key needed? |
| --- | --- | --- |
| Solana ecosystem movers (top 100 by market cap) | Demo API `/coins/markets?category=solana-ecosystem` | No |
| Global market context | Demo API `/global` | No |
| Trending coins (filtered to Solana) | Demo API `/search/trending` | No |
| Trending Solana pools | GeckoTerminal `/networks/solana/trending_pools` | No |
| New Solana pools | GeckoTerminal `/networks/solana/new_pools` | No |
| Top gainers/losers (upgrade) | Pro API `/coins/top_gainers_losers` | Yes, optional |
| Onchain trending pools (upgrade) | Pro API `/onchain/networks/solana/trending_pools` | Yes, optional |
| Coin Insights (extra context) | Pro API `/insights` | Yes, optional |

Notes on the keyless mode:

- The Demo API ignores the `order` parameter without a key, so the tool fetches the top 100 Solana-ecosystem coins by market cap and sorts them client-side by 24h change. The ranking is computed from live data, never from a cached list.
- GeckoTerminal is CoinGecko's onchain data brand — same company, same data.
- Stablecoins are excluded from the movers lists (pegged coins are noise in a movers ranking). This is disclosed in every generated markdown file.
- If an endpoint fails or returns nothing usable, the recap says so in the output instead of fabricating a number. The tool exits non-zero only if *all* data endpoints fail.
- Any labels the tool computes (e.g. the daily observation) are its own, not CoinGecko fields.

Data: CoinGecko API.

## How Solana is used

The recap is built on Solana onchain data:

- **Solana ecosystem movers** — the gainers/losers come from the `solana-ecosystem` category (top 100 coins by market cap), including SOL itself.
- **Solana pools** — trending and new pools come from GeckoTerminal's Solana network (`/networks/solana/...`): pool liquidity, 24h volume, 24h price change, DEX, and pool age.
- **Solana context** — every recap anchors on SOL's price and 24h change vs the overall market.

No wallet connection, no transactions — this is a read-only research tool. It does not trade, swap, or move funds.

## Files

- `recap.mjs` — the tool (zero dependencies, Node 18+)
- `sample-recap.md` — sample output from a real live run (12 Dec 2026, keyless)
- `recap-2026-12-12.md` — the dated output of that same live run
- `.env.example` — optional key config (no real keys)
- `docs/` — terminal screenshots of real runs

## License

MIT. Not financial advice.
