/**
 * NEWS-ADDICT-3 ■7 — 낱말 문턱에서 떨어진 해외 글 재기(재기만 · 문턱은 고치지 않는다 · DB 접속 0 · 판정 호출 0).
 * 떨어진 글은 어디에도 남지 않으므로, 지금 해외 피드를 한 번씩 읽어(수집기가 날마다 읽는 그 공개 피드) 낸 날이 최근 14일인 항목 가운데
 * 제목 + 피드 요약이 낱말 문턱(matchesFieldKeywords)을 넘지 못한 것을 모으고, 씨앗으로 60건을 뽑는다.
 * 수집기는 피드 요약이 짧으면(200자 미만) 원문을 받아 다시 보는데, 여기서는 원문을 받지 않는다(그만큼 「떨어짐」이 많게 잡힌다).
 * 쓰는 법(backend 에서): npx ts-node test/addict3_foreign_measure.ts <결과 폴더>
 */
import * as fs from 'fs';
import * as path from 'path';
import Parser from 'rss-parser';
import { fieldProfile } from '../src/crawler/field_profile';
import { buildAllSources } from '../src/crawler/sourceConfig';
import { fetchFeed } from '../src/crawler/feed_fetch';
import { matchesFieldKeywords } from '../src/crawler/field_filter';
import { seededSample, SEED } from './addict3_top_measure';

const FROM = Date.parse('2026-12-13T00:00:00+09:00');
const TO = Date.parse('2026-12-27T00:00:00+09:00');
const strip = (s: unknown) => String(s || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

interface Dropped {
  source: string;
  lang: string;
  day: string;
  title: string;
  snippet: string;
  snippetLen: number;
}

async function main() {
  const outDir = process.argv[2];
  if (!outDir) throw new Error('결과 폴더를 주어야 함');
  const parser = new Parser({ customFields: { item: ['source', 'description', 'content:encoded'] } });
  const sources = buildAllSources(fieldProfile()).filter((s) => s.active && s.lang !== 'ko');
  const stat = { sources: sources.length, ok: 0, failed: 0, read: 0, inWindow: 0, passed: 0, dropped: 0, noDate: 0 };
  const dropped: Dropped[] = [];
  const CHUNK = 6;
  for (let i = 0; i < sources.length; i += CHUNK) {
    await Promise.all(
      sources.slice(i, i + CHUNK).map(async (conf) => {
        try {
          const { feed } = await fetchFeed({ url: new URL(conf.url).href, format: conf.format, listPattern: conf.listPattern, jsonMap: conf.jsonMap }, parser, { timeoutMs: 20000 });
          stat.ok++;
          for (const it of (feed.items || []).slice(0, conf.maxItems ?? 30)) {
            stat.read++;
            const t = Date.parse(it.isoDate || it.pubDate || '');
            if (Number.isNaN(t)) { stat.noDate++; continue; }
            if (t < FROM || t >= TO) continue;
            stat.inWindow++;
            const title = strip(it.title);
            const body = strip(it.contentSnippet || it.content || it.description || '');
            if (matchesFieldKeywords(title, body, { allowIncident: true })) { stat.passed++; continue; }
            stat.dropped++;
            dropped.push({ source: conf.sourceName, lang: conf.lang, day: new Date(t + 9 * 3600000).toISOString().slice(0, 10), title, snippet: body.slice(0, 240), snippetLen: body.length });
          }
        } catch {
          stat.failed++;
        }
      }),
    );
  }
  dropped.sort((a, b) => (a.source + a.title).localeCompare(b.source + b.title));
  const sample = seededSample<Dropped>(dropped, 60, SEED);
  fs.writeFileSync(path.join(outDir, 'foreign_dropped_sample.json'), JSON.stringify({ at: new Date().toISOString(), seed: SEED, stat, sample }, null, 1), 'utf8');
  console.log(JSON.stringify(stat));
  sample.forEach((d, n) => console.log(`${n + 1} [${d.source} · ${d.day} · 요약 ${d.snippetLen}자] ${d.title.slice(0, 110)}`));
}
if (require.main === module) main().catch((e) => { console.error('ERR', (e as Error).message); process.exit(1); });
