/* eslint-disable */
/**
 * NEWS-ADDICT-4 ■2 — 주요 뉴스 규칙 다시 돌리기(DB 접속 0 · 받아 둔 기사와 크기 파일로 잰다).
 * 12-13 ~ 12-26 날마다 13:00 KST 를 「그때」로 놓고 그때까지 들어와 있던 실린 기사로 앞 규칙(12-26 판)과 새 규칙을 돌린다.
 * 묶음은 지금 적힌 값을 쓴다(그날의 값이 아니다).
 * 쓰는 법(backend 에서): npx ts-node test/addict4_top_measure.ts <기사 json> <크기 json> <결과 json>
 */
import * as fs from 'fs';
import { fieldProfile, topicTitleWords } from '../src/crawler/field_profile';
import { docTs } from '../src/crawler/event_cluster';
import { groupScale } from '../src/crawler/article_scale';
import { TopRule, rankTopWeighted, repeatedTerms } from '../src/articles/cluster_view';
import { DAYS, stateAt } from './addict3_top_measure';

const [, , rowsFile, scaleFile, outFile] = process.argv;
const scale = new Map<number, any>(JSON.parse(fs.readFileSync(scaleFile, 'utf8')).map((x: any) => [Number(x.id), x.scale]));
const rows = JSON.parse(fs.readFileSync(rowsFile, 'utf8')).map((r: any) => ({
  ...r, id: Number(r.id), created_at: new Date(r.created_at), published_ts: r.published_ts ? new Date(r.published_ts) : null,
}));
const summary = new Map<number, string>(rows.map((r: any) => [r.id, r.summary]));
const live = { ...fieldProfile().top_rank, topic_words: topicTitleWords() } as TopRule;
const rules: Record<string, TopRule> = {
  before: { ...live, national_only: undefined },
  after: live,
  outlets2: { ...live, national_only: 'outlets' },
};
const out = DAYS.map((d) => {
  const now = Date.parse(`2026-${d}T13:00:00+09:00`);
  const st = stateAt(rows, now);
  for (const r of st.light.values()) {
    r.scale = scale.get(r.id)?.v ?? null;
    r.terms = repeatedTerms(r.title, summary.get(r.id), live);
  }
  const view = (rule: TopRule) =>
    rankTopWeighted(st.light, st.index, now, rule, 3).map((k) => {
      const r = st.light.get(k.id)!;
      const all = st.index.get(k.id)?.memberIds.map((id) => st.light.get(id)!).filter(Boolean) || [r];
      return { id: k.id, title: r.title, source: r.source, date: String(r.publishedAt).slice(0, 10), national: k.nationalOutlets, outlets: k.outlets, size: k.size, scale: groupScale(all.map((x) => x.scale)), why: scale.get(k.id)?.why };
    });
  return { day: d, ...Object.fromEntries(Object.entries(rules).map(([k, v]) => [k, view(v)])) };
});
fs.writeFileSync(outFile, JSON.stringify(out, null, 1));
for (const d of out as any[]) {
  console.log(`── ${d.day}`);
  for (const k of ['before', 'after', 'outlets2']) d[k].forEach((x: any, i: number) => console.log(`  ${k.padEnd(8)}${i + 1} [${x.id} ${x.scale} ${x.national}/${x.outlets} ${x.date}] ${x.title.slice(0, 62)}`));
}
