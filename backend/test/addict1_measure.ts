// ============================================================
// addict1_measure.ts (NEWS-ADDICT-1 ■1 나) — 세 규칙을 켜기 전에 재는 읽기 전용 셈(DB 쓰기 0 · LLM 0).
//   npx ts-node test/addict1_measure.ts <결과 폴더>
// 대상 = 정해 둔 30일 창(KST 2026-11-26 00:00 ~ 2026-12-27 00:00)에 들어온 실림층 기사(방송 · 숨김 · soft 삭제 빼고).
// 규칙 2 · 3 은 본문(raw_body)이 있는 행에만 댄다 — 도는 코드(keyword_archive.ts)를 그대로 부른다.
// 표본 = 규칙마다 id 오름차순 → 씨앗 20261230 무작위 섞기 → 앞 40(없으면 전부).
// ============================================================
import * as fs from 'fs';
import * as path from 'path';
import * as dotenv from 'dotenv';
import { Client } from 'pg';
import { fieldProfile } from '../src/crawler/field_profile';
import { keywordArchiveProbe, spansOf } from '../src/crawler/keyword_archive';
import { negativeHit, strongKeywordList } from '../src/crawler/field_filter';

export const WINDOW_FROM = '2026-11-26T00:00:00+09:00';
export const WINDOW_TO = '2026-12-27T00:00:00+09:00';
export const SEED = 20261230;
export const SAMPLE_N = 40;
/** 규칙 1: 더할 제외어(「CO 중독」 꼴) — 세기 전에 못박음. 긴 낱말 속에서도 막는 쪽(anywhere · 부분문자열). */
/** ■1 라: 일산화탄소(CO) 중독 7278 · 7699 · 8300 · 8739 / ETF 4381 · 4525 / 담뱃불 방화 8998 · 9174 / 철학자 6492 / 가수 싱글 7362 · 7364 · 7365 · 7366 · 7489 */
export const FIVE_IDS = [
  7278, 7699, 8300, 8739, 4381, 4525, 8998, 9174, 6492, 7362, 7364, 7365, 7366,
  7489,
];
export const R1_WORDS = [
  'co 중독',
  'co중독',
  '일산화탄소(co) 중독',
  'co(일산화탄소) 중독',
];

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function seededSample<T extends { id: number }>(
  rows: T[],
  n: number,
  seed: number,
): T[] {
  const a = [...rows].sort((x, y) => x.id - y.id);
  const rnd = mulberry32(seed);
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a.slice(0, n);
}

type Row = {
  id: number;
  title: string;
  original_title: string | null;
  summary: string;
  raw_body: string | null;
  source: string;
  source_type: string | null;
  origin: string;
  category: string;
  lang: string;
  published_at: string;
  created_at: string;
  source_url: string;
};

function snippets(
  text: string,
  words: string[],
  width = 110,
  max = 3,
): string[] {
  const low = text.toLowerCase();
  const out: string[] = [];
  const seen: number[] = [];
  for (const w of words) {
    for (const [s] of spansOf(low, w)) {
      if (seen.some((x) => Math.abs(x - s) < width)) continue;
      seen.push(s);
      out.push(
        text
          .slice(Math.max(0, s - width), s + w.length + width)
          .replace(/\s+/g, ' '),
      );
      if (out.length >= max) return out;
    }
  }
  return out;
}

async function main() {
  const outDir = process.argv[2];
  if (!outDir) throw new Error('결과 폴더를 주어야 함');
  dotenv.config({ path: path.join(__dirname, '../.env'), quiet: true });
  const cfg = fieldProfile().gate.keyword_archive;
  if (!cfg) throw new Error('gate.keyword_archive 설정 없음');
  const strong = strongKeywordList().map((k) => k.key);
  const base = {
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT || 5432),
    user: process.env.DB_USER,
    password: String(process.env.DB_PASSWORD ?? ''),
    database: process.env.DB_NAME,
  };
  let c = new Client({ ...base, ssl: { rejectUnauthorized: false } });
  try {
    await c.connect();
  } catch {
    c = new Client({ ...base, ssl: false });
    await c.connect();
  }
  await c.query('SET default_transaction_read_only = on');
  const cols = `id::int, title, original_title, summary, raw_body, source, source_type, origin, category, lang,
    to_char(published_at,'YYYY-MM-DD') published_at, to_char(created_at at time zone 'Asia/Seoul','YYYY-MM-DD HH24:MI') created_at, source_url`;
  const { rows } = await c.query<Row>(
    `SELECT ${cols} FROM articles
      WHERE created_at >= $1 AND created_at < $2 AND COALESCE(tier,'publish') = 'publish' AND blocked = false AND deleted_at IS NULL
        AND COALESCE(source_type,'') <> 'broadcast' ORDER BY id`,
    [WINDOW_FROM, WINDOW_TO],
  );
  const withBody = rows.filter((r) => (r.raw_body || '').trim());
  const hits: Record<string, Row[]> = {
    r1_co: [],
    r2_figurative_only: [],
    r3_body_once: [],
  };
  for (const r of rows) {
    const t = r.original_title || r.title;
    const full = `${t} ${r.raw_body || ''}`.toLowerCase();
    if (R1_WORDS.some((w) => full.includes(w))) hits.r1_co.push(r);
  }
  for (const r of withBody) {
    const p = keywordArchiveProbe(
      r.original_title || r.title,
      r.raw_body || '',
      cfg,
    );
    if (p.figurative_only) hits.r2_figurative_only.push(r);
    if (p.body_once) hits.r3_body_once.push(r);
  }
  const both = hits.r2_figurative_only.filter((r) =>
    hits.r3_body_once.some((x) => x.id === r.id),
  ).length;
  const view = (r: Row, words: string[]) => ({
    id: r.id,
    created: r.created_at,
    published_at: r.published_at,
    source: r.source,
    origin: r.origin,
    lang: r.lang,
    category: r.category,
    title: r.title,
    original_title: r.original_title !== r.title ? r.original_title : undefined,
    source_url: r.source_url,
    summary: (r.summary || '').slice(0, 400),
    body_chars: (r.raw_body || '').length,
    keyword_context: snippets(
      `${r.original_title || r.title} ¶ ${r.raw_body || ''}`,
      words,
    ),
    label: '',
    label_note: '',
  });
  const result = {
    measured_at_note: '창은 고정값(시계에 기대지 않음)',
    window: { from: WINDOW_FROM, to: WINDOW_TO },
    seed: SEED,
    sample_n: SAMPLE_N,
    r1_words: R1_WORDS,
    config: cfg,
    population: {
      publish_non_broadcast: rows.length,
      with_body: withBody.length,
      without_body: rows.length - withBody.length,
      without_body_by_origin: rows
        .filter((r) => !(r.raw_body || '').trim())
        .reduce<
          Record<string, number>
        >((m, r) => ((m[r.origin] = (m[r.origin] || 0) + 1), m), {}),
    },
    counts: {
      r1_co: hits.r1_co.length,
      r2_figurative_only: hits.r2_figurative_only.length,
      r3_body_once: hits.r3_body_once.length,
      r2_and_r3: both,
    },
    ids: {
      r1_co: hits.r1_co.map((r) => r.id),
      r2_figurative_only: hits.r2_figurative_only.map((r) => r.id),
      r3_body_once: hits.r3_body_once.map((r) => r.id),
    },
    samples: {
      r1_co: seededSample(hits.r1_co, SAMPLE_N, SEED).map((r) =>
        view(r, R1_WORDS),
      ),
      r2_figurative_only: seededSample(
        hits.r2_figurative_only,
        SAMPLE_N,
        SEED,
      ).map((r) => view(r, [cfg.figurative_only?.word || ''])),
      r3_body_once: seededSample(hits.r3_body_once, SAMPLE_N, SEED).map((r) =>
        view(r, strong),
      ),
    },
  };
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(
    path.join(outDir, 'rule_measure.json'),
    JSON.stringify(result, null, 1),
    'utf8',
  );
  console.log(
    JSON.stringify(
      { population: result.population, counts: result.counts },
      null,
      1,
    ),
  );

  // ■1 라: 앞 검토의 다섯 건(DB 에서 제목 · 본문 낱말로 찾아 id 를 못박음) — 새 규칙에서 어디로 가는지
  // 본문이 없는 행은 규칙 2 · 3 을 댈 글이 없다 → 제목 + 저장된 요약에 대신 대어 본 값을 따로 적는다(도는 글과 다름 · 참고).
  const five = await c.query<Row & { tier: string }>(
    `SELECT ${cols}, COALESCE(tier,'publish') tier FROM articles WHERE id = ANY($1::int[]) ORDER BY id`,
    [FIVE_IDS],
  );
  const fiveOut = five.rows.map((r) => {
    const t = r.original_title || r.title;
    const full = `${t} ${r.raw_body || ''}`.toLowerCase();
    const hasBody = !!(r.raw_body || '').trim();
    const p = hasBody ? keywordArchiveProbe(t, r.raw_body || '', cfg) : null;
    const alt = hasBody ? null : keywordArchiveProbe(t, r.summary || '', cfg);
    return {
      id: r.id,
      tier_now: r.tier,
      created: r.created_at,
      origin: r.origin,
      source: r.source,
      title: r.title,
      body_chars: (r.raw_body || '').length,
      negative_now: negativeHit(t, r.raw_body || ''),
      r1_co: R1_WORDS.some((w) => full.includes(w)),
      r2_figurative_only: p ? p.figurative_only : null,
      r3_body_once: p ? p.body_once : null,
      on_title_plus_summary_reference_only: alt,
      keyword_context: snippets(
        `${t} ¶ ${r.raw_body || r.summary || ''}`,
        strong,
        80,
        3,
      ),
    };
  });
  fs.writeFileSync(
    path.join(outDir, 'five_cases.json'),
    JSON.stringify(fiveOut, null, 1),
    'utf8',
  );
  console.log(`five cases rows: ${fiveOut.length}`);

  // 보충(조건 셈 아님): 규칙 2 를 온 기간 · 모든 층의 본문 있는 기사에 대어 본다 — 30일 창에서 0건이라 규칙이 무엇을 잡는지 보려고.
  const all = await c.query<Row & { tier: string }>(
    `SELECT ${cols}, COALESCE(tier,'publish') tier FROM articles
      WHERE blocked = false AND deleted_at IS NULL AND COALESCE(source_type,'') <> 'broadcast' AND COALESCE(raw_body,'') <> '' ORDER BY id`,
  );
  const r2all = all.rows.filter(
    (r) =>
      keywordArchiveProbe(r.original_title || r.title, r.raw_body || '', cfg)
        .figurative_only,
  );
  const extra = {
    note: '보충 셈 · 켜는 조건에는 쓰지 않음',
    rows_with_body_all_tiers: all.rows.length,
    r2_hits: r2all.length,
    r2_hits_by_tier: r2all.reduce<Record<string, number>>(
      (m, r) => ((m[r.tier] = (m[r.tier] || 0) + 1), m),
      {},
    ),
    sample: seededSample<Row & { tier: string }>(r2all, SAMPLE_N, SEED).map(
      (r) => ({
        tier_now: r.tier,
        ...view(r, [cfg.figurative_only?.word || '']),
      }),
    ),
  };
  fs.writeFileSync(
    path.join(outDir, 'rule2_all_time_reference.json'),
    JSON.stringify(extra, null, 1),
    'utf8',
  );
  console.log(
    JSON.stringify({
      r2_all_time: {
        rows: extra.rows_with_body_all_tiers,
        hits: extra.r2_hits,
        by_tier: extra.r2_hits_by_tier,
      },
    }),
  );
  await c.end();
}

if (require.main === module) {
  main().catch((e) => {
    console.error('ERR', (e as Error).message);
    process.exit(1);
  });
}
