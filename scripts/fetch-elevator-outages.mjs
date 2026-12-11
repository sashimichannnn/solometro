// 東京メトロ公式「エレベーター運転停止のご案内」路線別ページを毎日取得し、
// data/elevator-outages.json に構造化して保存する。
// 取得に失敗した路線は前回データを保持し、status に失敗を明記する
// （古いデータを黙って最新のように見せないため）。
import { readFile, writeFile } from 'node:fs/promises';

const LINES = [
  ['ginza', '銀座線'], ['marunouchi', '丸ノ内線'], ['hibiya', '日比谷線'],
  ['tozai', '東西線'], ['chiyoda', '千代田線'], ['yurakucho', '有楽町線'],
  ['hanzomon', '半蔵門線'], ['namboku', '南北線'], ['fukutoshin', '副都心線'],
];
const BASE = 'https://www.tokyometro.jp/safety/barrierfree/facilities/elevator_oos';
const OUT = new URL('../data/elevator-outages.json', import.meta.url);

const strip = (s) => s.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ')
  .replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();

function parseRows(html, lineName) {
  const rows = [];
  for (const tr of html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)) {
    const cells = [...tr[1].matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi)]
      .map((m) => strip(m[1])).filter(Boolean);
    if (cells.length >= 2 && !/駅名|設置場所/.test(cells[0])) {
      rows.push({ line: lineName, cells });
    }
  }
  return rows;
}

let prev = { records: [] };
try { prev = JSON.parse(await readFile(OUT, 'utf8')); } catch {}

const records = [];
const lineStatus = {};
for (const [slug, name] of LINES) {
  const url = `${BASE}/line_${slug}/index.html`;
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': 'solometro elevator outage fetcher (daily, contact via GitHub repo)' },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const rows = parseRows(await res.text(), name);
    records.push(...rows);
    lineStatus[name] = { ok: true, count: rows.length, url };
  } catch (e) {
    const kept = (prev.records || []).filter((r) => r.line === name);
    records.push(...kept);
    lineStatus[name] = { ok: false, error: String(e.message || e), kept: kept.length, url };
  }
  await new Promise((r) => setTimeout(r, 1000)); // 公式サイトへ負荷をかけない
}

const allOk = Object.values(lineStatus).every((s) => s.ok);
await writeFile(OUT, JSON.stringify({
  fetchedAt: new Date().toISOString(),
  source: `${BASE}/index.html`,
  status: allOk ? 'ok' : 'partial_failure',
  lines: lineStatus,
  records,
}, null, 2) + '\n');
console.log(`records=${records.length} status=${allOk ? 'ok' : 'partial_failure'}`);
if (!allOk) process.exitCode = 1;
