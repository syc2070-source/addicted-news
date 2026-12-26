/* eslint-disable */
/**
 * NEWS-ADDICT-5 ■5 — 주요 뉴스에서 해외 매체 기사를 뺀 규칙 다시 돌리기(DB 접속 0).
 * 12-13 ~ 12-26 과, 새 기사가 하나도 안 들어온다고 친 앞날 나흘(12-27 ~ 12-30)을 날마다 13:00 KST 로 놓고 앞 규칙(12-27 판)과 새 규칙을 견준다.
 * 묶음은 지금 적힌 값을 쓴다(그날의 값이 아니다).
 * 쓰는 법(backend 에서): npx ts-node test/addict5_top_measure.ts <기사 json> <크기 json> <결과 json>
 */
import * as fs from 'fs';
import { fieldProfile, topicTitleWords } from '../src/crawler/field_profile';
import { TopRule, rankTopWeighted, repeatedTerms } from '../src/articles/cluster_view';
import { DAYS, stateAt } from './addict3_top_measure';

const [, , rowsFile, scaleFile, outFile] = process.argv;
const scale = new Map<number, any>(JSON.parse(fs.readFileSync(scaleFile, 'utf8')).map((x: any) => [Number(x.id), x.scale]));
const rows = JSON.parse(fs.readFileSync(rowsFile, 'utf8')).map((r: any) => ({
  ...r, id: Number(r.id), created_at: new Date(r.created_at), published_ts: r.published_ts ? new Date(r.published_ts) : null,
}));
const byId = new Map<number, any>(rows.map((r: any) => [r.id, r]));
const live = { ...fieldProfile().top_rank, topic_words: topicTitleWords() } as TopRule;
const rules: Record<string, TopRule> = { before: { ...live, national_outlet_min: undefined }, after: live };
const out = [...DAYS, '12-27', '12-28', '12-29', '12-30'].map((d) => {
  const now = Date.parse(`2026-${d}T13:00:00+09:00`);
  const st = stateAt(rows, now);
  for (const r of st.light.values()) {
    r.scale = scale.get(r.id)?.v ?? null;
    r.terms = repeatedTerms(r.title, byId.get(r.id).summary, live);
  }
  const view = (rule: TopRule) =>
    rankTopWeighted(st.light, st.index, now, rule, 3).map((k) => {
      const r = st.light.get(k.id)!;
      return { id: k.id, title: r.title, source: r.source, foreign: !!byId.get(k.id).is_foreign, date: String(r.publishedAt).slice(0, 10), national: k.nationalOutlets, outlets: k.outlets };
    });
  return { day: d, before: view(rules.before), after: view(rules.after) };
});
fs.writeFileSync(outFile, JSON.stringify(out, null, 1));
for (const d of out) {
  console.log(`── ${d.day} · 앞 ${d.before.length} · 뒤 ${d.after.length}`);
  for (const k of ['before', 'after'] as const) d[k].forEach((x, i) => console.log(`  ${k.padEnd(7)}${i + 1} [${x.id} ${x.national}/${x.outlets} ${x.foreign ? '해외' : '국내'} ${x.date}] ${x.title.slice(0, 62)} · ${x.source}`));
}
