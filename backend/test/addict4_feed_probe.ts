/* eslint-disable */
/**
 * NEWS-ADDICT-4 ■6 — 해외 중독 전문 출처 후보 확인(수집기의 피드 읽기 그대로 · DB 접속 0 · 판정 호출 0).
 * 쓰는 법(backend 에서): npx ts-node test/addict4_feed_probe.ts <후보 json> <결과 json>   후보 = [{name,country,field,url}]
 */
import * as fs from 'fs';
import Parser from 'rss-parser';
import { fetchFeed } from '../src/crawler/feed_fetch';
import { matchesFieldKeywords } from '../src/crawler/field_filter';

const NOW = Date.parse('2026-12-27T00:00:00Z');
const strip = (s: unknown) => String(s || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
async function main() {
  const list: any[] = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
  const parser = new Parser({ customFields: { item: ['source', 'description', 'content:encoded'] } });
  let i = 0;
  await Promise.all(
    Array.from({ length: 12 }, async () => {
      while (i < list.length) {
        const c = list[i++];
        try {
          const { feed } = await fetchFeed({ url: c.url } as any, parser, { timeoutMs: 15000 });
          const items = feed.items || [];
          const d = items.map((x: any) => ({ t: Date.parse(x.isoDate || x.pubDate || ''), title: strip(x.title), body: strip(x.contentSnippet || x.content || x.description) }));
          const m = d.filter((x) => x.t > NOW - 30 * 864e5 && x.t < NOW + 864e5);
          Object.assign(c, { items: items.length, days30: m.length, hits30: m.filter((x) => matchesFieldKeywords(x.title, x.body, { allowIncident: true })).length, newest: d.length ? new Date(Math.max(...d.map((x) => x.t || 0))).toISOString().slice(0, 10) : null, sample: m.slice(0, 3).map((x) => x.title.slice(0, 80)) });
        } catch (e) {
          c.error = String((e as Error).message || e).split('\n')[0].slice(0, 90);
        }
      }
    }),
  );
  fs.writeFileSync(process.argv[3], JSON.stringify(list, null, 1));
  for (const c of list) console.log(c.error ? `✗ ${c.name} | ${c.url} | ${c.error}` : `${c.days30 ? '○' : '–'} ${c.name} [${c.country}] 전체 ${c.items} · 30일 ${c.days30} · 낱말 ${c.hits30} · 최신 ${c.newest} | ${c.url}\n     ${(c.sample || []).join(' / ')}`);
}
main();
