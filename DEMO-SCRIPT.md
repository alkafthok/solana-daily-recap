# Demo script — Solana Daily Recap (≤ 3 minutes)

Record a terminal screen capture. No face cam needed. Total target: ~2:30.

## Shots

### 1. Intro (0:00–0:20)
Show the repo page (https://github.com/alkafthok/solana-daily-recap) or the README.
Say: "Solana Daily Recap — a tiny CLI that turns live CoinGecko data into a
daily Solana market recap, as an X thread and a markdown file. Long Tail
hackathon, Analytics track. No key needed."

### 2. Live run (0:20–1:10)
In a terminal, in the repo folder, run:

```bash
node recap.mjs
```

Show the thread printing live (6 numbered tweets). Point at: SOL price and
24h change, top gainers, top losers, pools with liquidity and 24h volume.
Say: "Every number here is live — fetched seconds ago from CoinGecko and
GeckoTerminal. No key, no signup."

### 3. The markdown file (1:10–1:50)
Open the file it just wrote, `recap-YYYY-MM-DD.md` (or `sample-recap.md`).
Scroll through: market context, the movers table, the pools table, the
observation, the Sources section. Say: "Same recap as a file — tables,
sources, and an honest note whenever an endpoint fails."

### 4. Keyless + optional key (1:50–2:20)
Show `.env.example`. Say: "It works fully without a key. With a CoinGecko
Analyst key it also pulls Pro endpoints — top gainers/losers, onchain
trending pools, Coin Insights — and falls back to keyless if any of them
fail. The key never ships in the repo."

### 5. Close (2:20–2:30)
Show the thread text once more. Say: "Solana Daily Recap — copy the thread,
post it, done. Data: CoinGecko API."

## Checklist before recording
- [ ] Terminal font large enough to read on video
- [ ] Run `node recap.mjs` once before recording so the endpoints are warm
- [ ] Keep the recording under 3:00
