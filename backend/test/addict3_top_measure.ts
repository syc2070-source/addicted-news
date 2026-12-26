/**
 * NEWS-ADDICT-3 ■3 — 주요 뉴스 규칙 재기(읽기 전용 · 쓰기 0 · 판정 호출 0).
 * 12-13 ~ 12-26 날마다 13:00 KST(정오 수집 뒤)를 「그때」로 놓고, 그때까지 들어와 있던 실림 기사로 지금 규칙과 새 규칙을 돌린다.
 * 묶음(cluster_id)은 지금 DB 에 적힌 값을 쓴다(그날의 값이 아니다 — 뒤에 묶음이 커졌으면 그 크기 가운데 그때 있던 기사만 센다).
 * 쓰는 법(backend 에서): npx ts-node test/addict3_top_measure.ts <결과 폴더>
 */
import * as dotenv from 'dotenv';
import * as fs from 'fs';
import * as path from 'path';
import { Client } from 'pg';
import { fieldProfile, topicTitleWords } from '../src/crawler/field_profile';
import { ClusterInfo, docTs, pickRepresentative } from '../src/crawler/event_cluster';
import { LightRow, TopRule, rankTopWeighted, outletCountOf, isEventNotice } from '../src/articles/cluster_view';
import { isTopSummaryOk } from '../src/crawler/summary_widget';

export const DAYS = ['12-13', '12-14', '12-15', '12-16', '12-17', '12-18', '12-19', '12-20', '12-21', '12-22', '12-23', '12-24', '12-25', '12-26'];
export const SEED = 20261226;

interface Row {
  id: number;
  title: string;
  summary: string | null;
  source: string;
  source_url: string;
  published_at: string;
  published_ts: Date | null;
  source_grade: string | null;
  category: string | null;
  cluster_id: string | null;
  created_at: Date;
}

function mulberry32(a: number) {
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function seededSample<T>(list: T[], n: number, seed: number): T[] {
  const a = [...list];
  const rnd = mulberry32(seed);
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a.slice(0, n);
}

export function stateAt(rows: Row[], now: number) {
  const light = new Map<number, LightRow>();
  const byCluster = new Map<string, LightRow[]>();
  for (const r of rows) {
    if (r.created_at.getTime() > now) continue;
    const lr: LightRow = {
      id: r.id,
      title: r.title,
      source: r.source,
      sourceUrl: r.source_url,
      publishedAt: r.published_at,
      publishedTs: r.published_ts,
      sourceGrade: r.source_grade,
      category: r.category,
      ts: docTs(r.published_ts, r.published_at),
      summaryOk: isTopSummaryOk(r.summary),
    };
    light.set(lr.id, lr);
    if (r.cluster_id != null) (byCluster.get(String(r.cluster_id)) || byCluster.set(String(r.cluster_id), []).get(String(r.cluster_id))!).push(lr);
  }
  const index = new Map<number, ClusterInfo>();
  for (const [clusterId, members] of byCluster) {
    if (members.length < 2) continue;
    const sorted = [...members].sort((a, b) => a.ts - b.ts || a.id - b.id);
    const info: ClusterInfo = {
      clusterId,
      size: members.length,
      representativeId: pickRepresentative(members.map((m) => ({ id: m.id, title: m.title, ts: m.ts, grade: m.sourceGrade }))).id,
      memberIds: sorted.map((m) => m.id),
    };
    for (const m of members) index.set(m.id, info);
  }
  return { light, index };
}

async function main() {
  const outDir = process.argv[2];
  if (!outDir) throw new Error('결과 폴더를 주어야 함');
  dotenv.config({ path: path.join(__dirname, '../.env'), quiet: true });
  const base = { host: process.env.DB_HOST, port: Number(process.env.DB_PORT || 5432), user: process.env.DB_USER, password: String(process.env.DB_PASSWORD ?? ''), database: process.env.DB_NAME };
  let c = new Client({ ...base, ssl: { rejectUnauthorized: false } });
  try {
    await c.connect();
  } catch {
    c = new Client({ ...base, ssl: false });
    await c.connect();
  }
  await c.query('SET default_transaction_read_only = on');
  const { rows } = await c.query<Row>(
    `SELECT id::int, title, summary, source, source_url, to_char(published_at,'YYYY-MM-DD') published_at, published_ts, source_grade, category, cluster_id::text, created_at
       FROM articles
      WHERE blocked = false AND deleted_at IS NULL AND tier = 'publish' AND (source_type IS NULL OR source_type <> 'broadcast')
        AND published_at >= '2026-11-25' ORDER BY id`,
  );
  await c.end();
  const p = fieldProfile();
  const oldRule = { ...(p.top_rank as TopRule), topic_words: topicTitleWords(), outlet_first: false, event_notice: undefined } as TopRule;
  const newRule = { ...(p.top_rank as TopRule), topic_words: topicTitleWords() } as TopRule;
  const firstOnly = { ...newRule, event_notice: newRule.event_notice ? { ...newRule.event_notice, enabled: false } : undefined } as TopRule;
  const view = (rule: TopRule, now: number) => {
    const st = stateAt(rows, now);
    return rankTopWeighted(st.light, st.index, now, rule, 3).map((k) => {
      const info = st.index.get(k.id);
      const all = info && info.size > 1 ? info.memberIds.map((id) => st.light.get(id)!).filter(Boolean) : [st.light.get(k.id)!];
      const shown = st.light.get(k.id)!;
      return {
        id: k.id, title: shown.title, source: shown.source, date: shown.publishedAt, window: k.window, size: k.size,
        outlets: outletCountOf(all), nationalOutlets: k.nationalOutlets, score: k.score.score, national: k.score.national, institution: k.score.institution, local: k.score.local,
        notice: isEventNotice(shown.title, newRule.event_notice), event: k.event,
      };
    });
  };
  const days = DAYS.map((d) => {
    const now = new Date(`2026-${d}T13:00:00+09:00`).getTime();
    return { day: d, old: view(oldRule, now), first: view({ ...firstOnly, outlet_first: 'all' } as TopRule, now), national: view({ ...firstOnly, outlet_first: 'national' } as TopRule, now), score: view({ ...firstOnly, outlet_first: 'score' } as TopRule, now), natScore: view({ ...firstOnly, outlet_first: 'national_score' } as TopRule, now), both: view({ ...newRule, event_notice: newRule.event_notice ? { ...newRule.event_notice, enabled: true } : undefined } as TopRule, now), live: view(newRule, now) };
  });
  // 둘째 규칙 표본: 14일(수집일 12-13 ~ 12-26)에 들어온 실림 기사에서 씨앗으로 50건
  const from = new Date('2026-12-13T00:00:00+09:00').getTime();
  const to = new Date('2026-12-27T00:00:00+09:00').getTime();
  const pool = rows.filter((r) => r.created_at.getTime() >= from && r.created_at.getTime() < to);
  const sample = seededSample<Row>(pool, 50, SEED).map((r) => ({ id: r.id, title: r.title, source: r.source, summary: (r.summary || '').slice(0, 160), rule: isEventNotice(r.title, newRule.event_notice) }));
  fs.writeFileSync(path.join(outDir, 'top_replay.json'), JSON.stringify({ rows: rows.length, pool: pool.length, days }, null, 1), 'utf8');
  fs.writeFileSync(path.join(outDir, 'notice_sample.json'), JSON.stringify({ seed: SEED, pool: pool.length, ruleHits: pool.filter((r) => isEventNotice(r.title, newRule.event_notice)).length, sample }, null, 1), 'utf8');
  for (const d of days) {
    console.log(`── ${d.day}`);
    for (const k of ['old', 'first', 'national', 'score', 'both'] as const) d[k].forEach((x, i) => console.log(`  ${k.padEnd(5)} ${i + 1} [매체 ${x.outlets}(전국 ${x.nationalOutlets}) · 묶음 ${x.size} · 점수 ${x.score}${x.national ? ' 전국' : ''}${x.institution ? ' 기관' : ''}${x.local ? ' 지역' : ''}${x.notice ? ' 알림' : ''} · ${x.window}] ${x.title.slice(0, 60)} (${x.source})`));
  }
}
if (require.main === module) main().catch((e) => { console.error('ERR', (e as Error).message); process.exit(1); });
