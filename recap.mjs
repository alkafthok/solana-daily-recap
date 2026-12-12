#!/usr/bin/env node
/**
 * Solana Daily Recap — Long Tail hackathon, Analytics, Data & Media track.
 *
 * Zero-dependency Node.js CLI (Node 18+). Generates a daily Solana market
 * recap as a numbered X thread (each tweet <= 280 chars) printed to stdout,
 * and writes recap-YYYY-MM-DD.md.
 *
 *   node recap.mjs [--date YYYY-MM-DD] [--out FILE]
 *
 * Data, keyless-first (no key needed for a full recap):
 *   - CoinGecko Demo API (api.coingecko.com/api/v3, no key):
 *       /coins/markets (Solana ecosystem, sorted client-side by 24h change),
 *       /global, /search/trending
 *   - GeckoTerminal public API (api.geckoterminal.com/api/v2, no key):
 *       /networks/solana/trending_pools, /networks/solana/new_pools
 * Optional, when COINGECKO_API_KEY is set (env var or .env file):
 *   - CoinGecko Pro API (pro-api.coingecko.com/api/v3):
 *       /coins/top_gainers_losers, /onchain/networks/solana/trending_pools,
 *       /insights (Coin Insights, Analyst+)
 * Every number in the output comes from a live API response. If an endpoint
 * fails or returns nothing usable, the recap says so instead of inventing
 * figures. Any scores/labels the tool computes are its own, not CoinGecko's.
 *
 * Attribution: "Data: CoinGecko API" (CoinGecko + GeckoTerminal are the same
 * company's data; GeckoTerminal is CoinGecko's onchain data brand).
 */

import { writeFileSync, readFileSync, existsSync } from "node:fs";

// ---------------------------------------------------------------- config

const DEMO_BASE = "https://api.coingecko.com/api/v3";
const PRO_BASE = "https://pro-api.coingecko.com/api/v3";
const GT_BASE = "https://api.geckoterminal.com/api/v2";
const UA = { "User-Agent": "solana-daily-recap/1.0 (Long Tail hackathon)" };
const FETCH_TIMEOUT_MS = 20000;
const GAP_MS = 700; // be gentle with the keyless Demo API rate limit
const STABLECOINS = new Set([
  "tether", "usd-coin", "dai", "ethena-usde", "paypal-usd", "first-digital-usd",
  "true-usd", "usd-coin-wormhole", "frax", "binance-usd", "usdd", "tether-gold",
]);

// ---------------------------------------------------------------- helpers

function loadDotEnv() {
  // Minimal .env parser: KEY=value lines only. Env vars win over .env.
  try {
    if (!existsSync(".env")) return;
    for (const line of readFileSync(".env", "utf8").split("\n")) {
      const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
      if (!m || process.env[m[1]] !== undefined) continue;
      let v = m[2].trim().replace(/^["']|["']$/g, "");
      process.env[m[1]] = v;
    }
  } catch { /* .env is optional */ }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function fetchJson(url, headers = {}) {
  // Returns { ok, status, data } or { ok: false, status, error }.
  // One retry on 429 after a 30 s wait; no other retries.
  for (let attempt = 0; attempt < 2; attempt++) {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT_MS);
    try {
      const res = await fetch(url, { headers: { ...UA, ...headers }, signal: ctrl.signal });
      clearTimeout(t);
      if (res.status === 429 && attempt === 0) {
        await sleep(30000);
        continue;
      }
      if (!res.ok) return { ok: false, status: res.status, error: `HTTP ${res.status}` };
      return { ok: true, status: res.status, data: await res.json() };
    } catch (e) {
      clearTimeout(t);
      if (e.name === "AbortError") return { ok: false, status: 0, error: "timeout" };
      return { ok: false, status: 0, error: String(e.message || e) };
    }
  }
  return { ok: false, status: 429, error: "rate limited (429, retry failed)" };
}

const num = (v) => (typeof v === "number" && Number.isFinite(v) ? v : null);
const strNum = (v) => {
  const n = typeof v === "string" ? Number(v) : v;
  return typeof n === "number" && Number.isFinite(n) ? n : null;
};

function fmtUsd(n) {
  if (n === null || n === undefined) return "n/a";
  if (n === 0) return "$0";
  if (Math.abs(n) >= 1) {
    return "$" + n.toLocaleString("en-US", { maximumFractionDigits: n < 10 ? 2 : 0 });
  }
  if (Math.abs(n) >= 0.01) return "$" + n.toFixed(4);
  return "$" + n.toPrecision(2);
}

function fmtCompact(n) {
  if (n === null || n === undefined) return "n/a";
  const abs = Math.abs(n);
  if (abs >= 1e12) return "$" + (n / 1e12).toFixed(2) + "T";
  if (abs >= 1e9) return "$" + (n / 1e9).toFixed(1) + "B";
  if (abs >= 1e6) return "$" + (n / 1e6).toFixed(1) + "M";
  if (abs >= 1e3) return "$" + (n / 1e3).toFixed(1) + "k";
  return fmtUsd(n);
}

function fmtPct(n) {
  if (n === null || n === undefined) return "n/a";
  return (n >= 0 ? "+" : "") + n.toFixed(1) + "%";
}

function fmtPct2(n) {
  if (n === null || n === undefined) return "n/a";
  return (n >= 0 ? "+" : "") + n.toFixed(2) + "%";
}

function shortDate(iso) {
  // "2026-12-12" -> "12 Dec 2026"
  const [y, m, d] = iso.split("-").map(Number);
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return `${d} ${months[m - 1]} ${y}`;
}

function ageHours(iso) {
  const ms = Date.now() - Date.parse(iso);
  if (!Number.isFinite(ms) || ms < 0) return null;
  return ms / 3600000;
}

// Enforce the X 280-char limit. Returns the tweet (truncated with "..." if needed).
function tweet(s) {
  const chars = [...s];
  if (chars.length <= 280) return s;
  return chars.slice(0, 277).join("") + "...";
}

// ---------------------------------------------------------------- fetching

async function getMarkets() {
  // Keyless Demo API ignores the `order` param, so fetch 100 by market cap
  // and sort client-side by 24h change.
  const url =
    `${DEMO_BASE}/coins/markets?vs_currency=usd&category=solana-ecosystem` +
    `&per_page=100&page=1&price_change_percentage=24h`;
  const r = await fetchJson(url);
  if (!r.ok || !Array.isArray(r.data)) return { ok: false, error: r.error || "bad response" };
  const coins = r.data
    .map((c) => ({
      id: c.id, name: c.name, symbol: (c.symbol || "").toUpperCase(),
      price: num(c.current_price), change24h: num(c.price_change_percentage_24h),
      mcap: num(c.market_cap), vol24h: num(c.total_volume),
    }))
    .filter((c) => c.change24h !== null && c.price !== null);
  if (coins.length === 0) return { ok: false, error: "no usable coins" };
  return { ok: true, coins };
}

async function getGlobal() {
  const r = await fetchJson(`${DEMO_BASE}/global`);
  if (!r.ok || !r.data?.data) return { ok: false, error: r.error || "bad response" };
  const d = r.data.data;
  return {
    ok: true,
    totalMcap: num(d.total_market_cap?.usd),
    mcapChange24h: num(d.market_cap_change_percentage_24h_usd),
    totalVol24h: num(d.total_volume?.usd),
    btcDom: num(d.market_cap_percentage?.btc),
  };
}

async function getTrending(solanaIds) {
  const r = await fetchJson(`${DEMO_BASE}/search/trending`);
  if (!r.ok || !Array.isArray(r.data?.coins)) return { ok: false, error: r.error || "bad response" };
  const coins = r.data.coins
    .map((c) => c.item)
    .filter((c) => c && solanaIds.has(c.id))
    .map((c) => ({ id: c.id, name: c.name, symbol: (c.symbol || "").toUpperCase() }));
  return { ok: true, coins };
}

function parseGtPool(p) {
  const a = p.attributes || {};
  return {
    name: a.name || "unknown pool",
    dex: p.relationships?.dex?.data?.id || "unknown dex",
    liq: strNum(a.reserve_in_usd),
    vol24h: strNum(a.volume_usd?.h24),
    change24h: strNum(a.price_change_percentage?.h24),
    createdAt: a.pool_created_at || null,
    address: a.address || null,
  };
}

async function getGtTrendingPools() {
  const r = await fetchJson(`${GT_BASE}/networks/solana/trending_pools?page=1`);
  if (!r.ok || !Array.isArray(r.data?.data)) return { ok: false, error: r.error || "bad response" };
  const pools = r.data.data.map(parseGtPool).filter((p) => p.vol24h !== null);
  pools.sort((a, b) => b.vol24h - a.vol24h);
  return { ok: true, pools };
}

async function getGtNewPools() {
  const r = await fetchJson(`${GT_BASE}/networks/solana/new_pools?page=1`);
  if (!r.ok || !Array.isArray(r.data?.data)) return { ok: false, error: r.error || "bad response" };
  const pools = r.data.data.map(parseGtPool).filter((p) => p.createdAt);
  pools.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  return { ok: true, pools };
}

// --- Pro endpoints (only when COINGECKO_API_KEY is set) ---

async function getProGainersLosers(key, solanaIds) {
  const r = await fetchJson(
    `${PRO_BASE}/coins/top_gainers_losers?vs_currency=usd&duration=24h`,
    { "x-cg-pro-api-key": key },
  );
  if (!r.ok || !r.data) return { ok: false, error: r.error || "bad response" };
  const pick = (arr) =>
    (Array.isArray(arr) ? arr : [])
      .filter((c) => solanaIds.has(c.id) && !STABLECOINS.has(c.id))
      .map((c) => ({
        id: c.id, name: c.name, symbol: (c.symbol || "").toUpperCase(),
        price: num(c.usd), change24h: num(c.usd_24h_change),
        mcap: num(c.market_cap_rank) !== null ? null : null, vol24h: null,
      }))
      .filter((c) => c.change24h !== null && c.price !== null);
  const gainers = pick(r.data.top_gainers).slice(0, 3);
  const losers = pick(r.data.top_losers).slice(0, 3);
  if (gainers.length === 0 && losers.length === 0) return { ok: false, error: "no Solana movers returned" };
  return { ok: true, gainers, losers };
}

async function getProTrendingPools(key) {
  const r = await fetchJson(
    `${PRO_BASE}/onchain/networks/solana/trending_pools`,
    { "x-cg-pro-api-key": key },
  );
  if (!r.ok || !Array.isArray(r.data?.data)) return { ok: false, error: r.error || "bad response" };
  const pools = r.data.data.map(parseGtPool).filter((p) => p.vol24h !== null);
  pools.sort((a, b) => b.vol24h - a.vol24h);
  if (pools.length === 0) return { ok: false, error: "no usable pools" };
  return { ok: true, pools };
}

async function getInsights(key) {
  const r = await fetchJson(`${PRO_BASE}/insights?per_page=3`, { "x-cg-pro-api-key": key });
  if (!r.ok || !Array.isArray(r.data?.data)) return { ok: false, error: r.error || "bad response" };
  const items = r.data.data.map((i) => ({ title: i.title || "", url: i.url || "" })).filter((i) => i.title);
  return { ok: true, items };
}

// ---------------------------------------------------------------- build

function movers(coins) {
  // Top gainers/losers, stablecoins excluded (pegged coins are noise in a
  // movers list; disclosed in the README and the markdown footnote).
  const tradeable = coins.filter((c) => !STABLECOINS.has(c.id));
  const sorted = [...tradeable].sort((a, b) => b.change24h - a.change24h);
  return { gainers: sorted.slice(0, 3), losers: sorted.slice(-3).reverse() };
}

function buildObservation(d) {
  // Every candidate is computed from live numbers only.
  if (d.markets) {
    const { coins } = d.markets;
    const green = coins.filter((c) => c.change24h > 0).length;
    const red = coins.filter((c) => c.change24h < 0).length;
    const sol = coins.find((c) => c.id === "solana");
    if (sol && d.global?.mcapChange24h !== null && d.global?.mcapChange24h !== undefined) {
      const diff = sol.change24h - d.global.mcapChange24h;
      if (Math.abs(diff) >= 1) {
        const verb = diff > 0 ? "outpaced" : "lagged";
        return `SOL ${verb} the overall market: ${fmtPct(sol.change24h)} vs ${fmtPct(d.global.mcapChange24h)} for total crypto market cap.`;
      }
    }
    if (green + red > 0) {
      return `Breadth in the Solana ecosystem: ${green} of ${coins.length} tracked coins closed green, ${red} red.`;
    }
    if (d.gainers[0]) {
      return `Biggest Solana mover of the day: ${d.gainers[0].symbol} ${fmtPct(d.gainers[0].change24h)} at ${fmtUsd(d.gainers[0].price)}.`;
    }
  }
  if (d.trendingPools[0]) {
    const p = d.trendingPools[0];
    return `Hottest Solana pool by volume: ${p.name} did ${fmtCompact(p.vol24h)} in 24h volume on ${fmtCompact(p.liq)} liquidity.`;
  }
  return null;
}

function buildThread(d) {
  const date = shortDate(d.date);
  const sol = d.markets?.coins.find((c) => c.id === "solana") || null;
  const lines = [];

  // 1/6 — hook
  let t1 = `Solana Daily Recap — ${date}\n`;
  if (sol) t1 += `SOL ${fmtUsd(sol.price)} (${fmtPct(sol.change24h)} 24h). `;
  if (d.global?.mcapChange24h !== null && d.global?.mcapChange24h !== undefined) {
    t1 += `Crypto market cap ${fmtPct(d.global.mcapChange24h)} in 24h. `;
  }
  t1 += `Here is what moved on Solana today.`;
  lines.push(t1);

  // 2/6 — global context
  if (d.global) {
    let t2 = `Market context: total crypto market cap ${fmtCompact(d.global.totalMcap)} (${fmtPct(d.global.mcapChange24h)} 24h), 24h volume ${fmtCompact(d.global.totalVol24h)}.`;
    if (d.global.btcDom !== null && d.global.btcDom !== undefined) {
      t2 += ` BTC dominance ${d.global.btcDom.toFixed(1)}%.`;
    }
    lines.push(t2);
  } else {
    lines.push(`Market context: CoinGecko global data was unavailable for this recap (endpoint failed) — the Solana numbers below are still live.`);
  }

  // 3/6 — gainers
  if (d.gainers.length > 0) {
    const items = d.gainers.map((c) => `${c.symbol} ${fmtUsd(c.price)} (${fmtPct(c.change24h)})`).join(", ");
    lines.push(`Top Solana gainers (24h): ${items}.`);
  } else {
    lines.push(`Top Solana gainers: unavailable — the movers endpoint returned nothing usable today.`);
  }

  // 4/6 — losers
  if (d.losers.length > 0) {
    const items = d.losers.map((c) => `${c.symbol} ${fmtUsd(c.price)} (${fmtPct(c.change24h)})`).join(", ");
    lines.push(`Top Solana losers (24h): ${items}.`);
  } else {
    lines.push(`Top Solana losers: unavailable — the movers endpoint returned nothing usable today.`);
  }

  // 5/6 — pools
  const poolBits = [];
  for (const p of d.trendingPools.slice(0, 2)) {
    poolBits.push(`${p.name}: ${fmtCompact(p.liq)} liq, ${fmtCompact(p.vol24h)} 24h vol (${fmtPct(p.change24h)})`);
  }
  if (d.newPool) {
    const age = ageHours(d.newPool.createdAt);
    const ageStr = age !== null ? (age < 1 ? `${Math.max(1, Math.round(age * 60))}m old` : `${age.toFixed(1)}h old`) : "new";
    poolBits.push(`New pool ${d.newPool.name}: ${fmtCompact(d.newPool.liq)} liq, ${ageStr}`);
  }
  if (poolBits.length > 0) {
    lines.push(`Solana pools: ${poolBits.join(" | ")}.`);
  } else {
    lines.push(`Solana pools: trending/new pool data was unavailable for this recap (endpoint failed).`);
  }

  // 6/6 — observation + attribution
  let t6 = d.observation || "No single standout observation today — the numbers above are the story.";
  t6 += `\nData: CoinGecko API`;
  lines.push(t6);

  const total = lines.length;
  return lines.map((text, i) => tweet(`${i + 1}/${total} ${text}`));
}

function buildMarkdown(d, thread) {
  const date = shortDate(d.date);
  const L = [];
  L.push(`# Solana Daily Recap — ${date}`);
  L.push(``);
  L.push(`Generated ${d.generatedAt} (UTC) by [solana-daily-recap](https://github.com/alkafthok/solana-daily-recap). Mode: ${d.mode}.`);
  L.push(``);
  L.push(`## X thread`);
  L.push(``);
  for (const t of thread) L.push(`> ${t.replace(/\n/g, "  \n> ")}`, ``);
  L.push(`## Market context`);
  L.push(``);
  if (d.global) {
    L.push(`- Total crypto market cap: **${fmtCompact(d.global.totalMcap)}** (${fmtPct(d.global.mcapChange24h)} 24h)`);
    L.push(`- Total 24h volume: **${fmtCompact(d.global.totalVol24h)}**`);
    if (d.global.btcDom !== null && d.global.btcDom !== undefined) {
      L.push(`- BTC dominance: **${d.global.btcDom.toFixed(1)}%**`);
    }
  } else {
    L.push(`- Global data unavailable for this recap (CoinGecko /global endpoint failed).`);
  }
  const sol = d.markets?.coins.find((c) => c.id === "solana") || null;
  if (sol) L.push(`- SOL: **${fmtUsd(sol.price)}** (${fmtPct2(sol.change24h)} 24h), market cap ${fmtCompact(sol.mcap)}, 24h volume ${fmtCompact(sol.vol24h)}`);
  L.push(``);
  L.push(`## Top movers — Solana ecosystem (24h)`);
  L.push(``);
  if (d.gainers.length > 0 || d.losers.length > 0) {
    L.push(`| Coin | Price | 24h | Market cap | 24h volume |`);
    L.push(`| --- | --- | --- | --- | --- |`);
    for (const c of d.gainers) {
      L.push(`| ${c.name} (${c.symbol}) 🟢 | ${fmtUsd(c.price)} | ${fmtPct2(c.change24h)} | ${fmtCompact(c.mcap)} | ${fmtCompact(c.vol24h)} |`);
    }
    for (const c of d.losers) {
      L.push(`| ${c.name} (${c.symbol}) 🔴 | ${fmtUsd(c.price)} | ${fmtPct2(c.change24h)} | ${fmtCompact(c.mcap)} | ${fmtCompact(c.vol24h)} |`);
    }
    L.push(``);
    L.push(`Stablecoins are excluded from the movers lists (pegged coins are noise in a movers ranking).`);
  } else {
    L.push(`Movers data unavailable for this recap (endpoint returned nothing usable).`);
  }
  L.push(``);
  if (d.trendingCoins.length > 0) {
    L.push(`Trending Solana coins on CoinGecko right now: ${d.trendingCoins.map((c) => `${c.name} (${c.symbol})`).join(", ")}.`);
    L.push(``);
  }
  L.push(`## Solana pools`);
  L.push(``);
  if (d.trendingPools.length > 0 || d.newPool) {
    L.push(`| Pool | DEX | Liquidity | 24h volume | 24h change |`);
    L.push(`| --- | --- | --- | --- | --- |`);
    for (const p of d.trendingPools.slice(0, 3)) {
      L.push(`| ${p.name} | ${p.dex} | ${fmtCompact(p.liq)} | ${fmtCompact(p.vol24h)} | ${fmtPct(p.change24h)} |`);
    }
    if (d.newPool) {
      L.push(`| ${d.newPool.name} (new) | ${d.newPool.dex} | ${fmtCompact(d.newPool.liq)} | ${fmtCompact(d.newPool.vol24h)} | ${fmtPct(d.newPool.change24h)} |`);
    }
    L.push(``);
    L.push(`Pool data: GeckoTerminal (CoinGecko onchain data), Solana network.`);
  } else {
    L.push(`Pool data unavailable for this recap (GeckoTerminal endpoints failed).`);
  }
  L.push(``);
  L.push(`## Observation`);
  L.push(``);
  L.push(d.observation || "No single standout observation today — the numbers above are the story.");
  if (d.insight) {
    L.push(``);
    L.push(`Coin Insights (CoinGecko): ${d.insight.title}${d.insight.url ? ` — ${d.insight.url}` : ""}`);
  }
  L.push(``);
  L.push(`## Sources`);
  L.push(``);
  for (const s of d.sources) L.push(`- ${s}`);
  if (d.notes.length > 0) {
    L.push(``);
    L.push(`## Notes`);
    L.push(``);
    for (const n of d.notes) L.push(`- ${n}`);
  }
  L.push(``);
  L.push(`Data: CoinGecko API. Solana onchain data via GeckoTerminal.`);
  L.push(`Generated by solana-daily-recap — not financial advice.`);
  return L.join("\n");
}

// ---------------------------------------------------------------- main

function parseArgs() {
  const args = process.argv.slice(2);
  const out = { date: null, outFile: null };
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--date" && args[i + 1]) out.date = args[++i];
    else if (args[i] === "--out" && args[i + 1]) out.outFile = args[++i];
    else if (args[i] === "--help" || args[i] === "-h") {
      console.log("Usage: node recap.mjs [--date YYYY-MM-DD] [--out FILE]");
      console.log("Env: COINGECKO_API_KEY (optional; enables Pro endpoints). Also read from .env.");
      process.exit(0);
    }
  }
  return out;
}

async function main() {
  loadDotEnv();
  const { date: dateArg, outFile } = parseArgs();
  const now = new Date();
  const date = dateArg || now.toISOString().slice(0, 10);
  const key = (process.env.COINGECKO_API_KEY || "").trim();
  const mode = key ? "pro (COINGECKO_API_KEY set)" : "keyless";
  const notes = [];
  const sources = [];

  console.log(`Solana Daily Recap — ${shortDate(date)}`);
  console.log(`Mode: ${mode}`);
  console.log(``);

  // 1. Solana ecosystem markets (keyless Demo API)
  const markets = await getMarkets();
  if (!markets.ok) {
    notes.push(`CoinGecko /coins/markets (Solana ecosystem) failed: ${markets.error}. Movers unavailable.`);
  } else {
    sources.push("CoinGecko Demo API /coins/markets (category=solana-ecosystem, per_page=100; sorted client-side by 24h change)");
  }
  await sleep(GAP_MS);

  // 2. Global context (keyless Demo API)
  const global = await getGlobal();
  if (!global.ok) {
    notes.push(`CoinGecko /global failed: ${global.error}. Market context unavailable.`);
  } else {
    sources.push("CoinGecko Demo API /global");
  }
  await sleep(GAP_MS);

  // 3. Trending coins, filtered to Solana ecosystem (keyless Demo API)
  let trendingCoins = [];
  if (markets.ok) {
    const ids = new Set(markets.coins.map((c) => c.id));
    const tr = await getTrending(ids);
    if (tr.ok) {
      trendingCoins = tr.coins.slice(0, 3);
      if (trendingCoins.length > 0) sources.push("CoinGecko Demo API /search/trending (filtered to Solana ecosystem)");
    } else {
      notes.push(`CoinGecko /search/trending failed: ${tr.error}. Trending coins skipped.`);
    }
    await sleep(GAP_MS);
  }

  // 4. Solana pools (keyless GeckoTerminal)
  let gtPools = null;
  const gtT = await getGtTrendingPools();
  if (!gtT.ok) {
    notes.push(`GeckoTerminal /networks/solana/trending_pools failed: ${gtT.error}.`);
  } else {
    gtPools = gtT.pools;
    sources.push("GeckoTerminal /networks/solana/trending_pools");
  }
  await sleep(GAP_MS);
  const gtN = await getGtNewPools();
  let newPool = null;
  if (!gtN.ok) {
    notes.push(`GeckoTerminal /networks/solana/new_pools failed: ${gtN.error}.`);
  } else {
    sources.push("GeckoTerminal /networks/solana/new_pools");
    const withLiq = gtN.pools.filter((p) => p.liq !== null && p.liq >= 1000);
    newPool = withLiq[0] || gtN.pools[0] || null;
  }

  // 5. Pro endpoints (only with a key) — upgrades, never required
  let proMovers = null;
  let insight = null;
  if (key && markets.ok) {
    const ids = new Set(markets.coins.map((c) => c.id));
    const pm = await getProGainersLosers(key, ids);
    if (pm.ok) {
      proMovers = pm;
      sources.push("CoinGecko Pro API /coins/top_gainers_losers (filtered to Solana ecosystem)");
    } else {
      notes.push(`CoinGecko Pro /coins/top_gainers_losers failed (${pm.error}); used keyless movers instead.`);
    }
    await sleep(GAP_MS);
    const pt = await getProTrendingPools(key);
    if (pt.ok) {
      gtPools = pt.pools;
      sources.push("CoinGecko Pro API /onchain/networks/solana/trending_pools (used instead of GeckoTerminal)");
    } else {
      notes.push(`CoinGecko Pro onchain trending_pools failed (${pt.error}); used GeckoTerminal instead.`);
    }
    await sleep(GAP_MS);
    const ins = await getInsights(key);
    if (ins.ok && ins.items.length > 0) {
      insight = ins.items[0];
      sources.push("CoinGecko Pro API /insights (Coin Insights)");
    }
  }

  // Assemble
  const mv = proMovers || (markets.ok ? movers(markets.coins) : { gainers: [], losers: [] });
  const trendingPools = (gtPools || []).slice(0, 3);
  const d = {
    date,
    generatedAt: now.toISOString(),
    mode,
    markets: markets.ok ? markets : null,
    global: global.ok ? global : null,
    gainers: mv.gainers,
    losers: mv.losers,
    trendingCoins,
    trendingPools,
    newPool,
    insight,
    notes,
    sources,
  };
  d.observation = buildObservation(d);

  const thread = buildThread(d);
  for (const t of thread) console.log(t + "\n");

  const md = buildMarkdown(d, thread);
  const outPath = outFile || `recap-${date}.md`;
  writeFileSync(outPath, md + "\n", "utf8");
  console.log(`Wrote ${outPath}`);

  const fatal = !markets.ok && !global.ok && trendingPools.length === 0 && !newPool;
  if (fatal) {
    console.error("ERROR: all data endpoints failed — recap has no live numbers.");
    process.exit(1);
  }
}

main().catch((e) => {
  console.error("ERROR:", e);
  process.exit(1);
});
