/* eslint-disable */
/**
 * NEWS-ADDICT-6 ■4 ■5 — 「해외 최신」과 분야별 기사 칸을 최근 14일(날마다 13:00 KST)로 다시 돌려 앞 규칙과 새 규칙을 견준다(DB 접속 0).
 * 묶음은 지금 적힌 값을 쓴다(그날의 값이 아니다).
 * 쓰는 법(backend 에서): npx ts-node test/addict6_home_measure.ts <기사 json> <크기 json: [[id,{v}]…]> <앞 규칙 home_rules.js> <결과 json> [새 규칙의 기간(날) = 7]
 */
import * as fs from 'fs';
import * as path from 'path';
import { fieldProfile, topicTitleWords } from '../src/crawler/field_profile';
import { groupScale } from '../src/crawler/article_scale';
import { TopRule, groupIds, rankTopWeighted, repeatedTerms, shownId } from '../src/articles/cluster_view';
import { stateAt } from './addict3_top_measure';

const [, , rowsFile, scaleFile, beforeFile, outFile, span] = process.argv;
const Old = require(path.resolve(beforeFile));
const New = require(path.join(__dirname, '../../frontend/assets/home/home_rules.js'));
const scale = new Map<number, any>(JSON.parse(fs.readFileSync(scaleFile, 'utf8')));
const rows = JSON.parse(fs.readFileSync(rowsFile, 'utf8'))
  .map((r: any) => ({ ...r, id: Number(r.id), published_at: r.published_at ?? r.day, created_at: new Date(r.created_at), published_ts: r.published_ts ? new Date(r.published_ts) : null }))
  .filter((r: any) => r.tier === 'publish' && !r.blocked && r.source_type !== 'broadcast');
const byId = new Map<number, any>(rows.map((r: any) => [r.id, r]));
const valueOf = (id: number) => byId.get(id)?.url_resolve?.scale?.v ?? scale.get(id)?.v ?? null;
const rule = { ...fieldProfile().top_rank, topic_words: topicTitleWords() } as TopRule;
const FIELDS = ['중독정책', '알코올·약물중독', '도박중독', '게임·디지털중독', '중독사회와 회복'];
const DAYS = Array.from({ length: 14 }, (_x, i) => `2026-12-${14 + i}`);

const out = DAYS.map((day) => {
  const now = Date.parse(`${day}T13:00:00+09:00`);
  const st = stateAt(rows, now);
  for (const r of st.light.values()) {
    r.scale = valueOf(r.id);
    r.terms = repeatedTerms(r.title, byId.get(r.id).summary, rule);
  }
  const had = rows.filter((r: any) => r.created_at.getTime() <= now).sort((a: any, b: any) => b.day.localeCompare(a.day) || b.id - a.id);
  const list = (pick: (r: any) => boolean, limit: number) =>
    groupIds(had.filter(pick).map((r: any) => r.id), st.index).slice(0, limit).map((g) => {
      const r = byId.get(shownId(g));
      const members = (g.info?.memberIds || [r.id]).filter((id) => byId.has(id));
      return { id: r.id, title: r.title, source: r.source, isForeign: r.is_foreign, publishedAt: r.day, clusterId: g.info?.clusterId ?? null, scale: groupScale(members.map(valueOf)), clusterMembers: members.filter((id) => id !== r.id).map((id) => ({ publishedAt: byId.get(id).day })) };
    });
  const top = rankTopWeighted(st.light, st.index, now, rule, 3).map((k) => {
    const i = st.index.get(k.id);
    return { id: k.id, clusterId: i && i.size > 1 ? i.clusterId : null };
  });
  const run = (R: any, fresh: boolean) => {
    const f = R.pickFields(FIELDS.map((c) => ({ key: c, items: list((r) => r.category === c && (!fresh || !r.is_foreign), fresh ? 40 : 20) })), top, day, 3, fresh ? Number(span) || 7 : undefined);
    return { fields: f.fields, world: R.pickWorld(list((r) => !fresh || r.is_foreign, 60), top, f.seen, 6) };
  };
  return { day, before: run(Old, false), after: run(New, true) };
});
fs.writeFileSync(outFile, JSON.stringify(out, null, 1));
const S: any = { national: '전국', regional: '지역', notice: '알림' };
const line = (a: any) => `[${a.isForeign ? '해외' : '국내'} ${S[a.scale] || '-'} ${a.publishedAt.slice(5)}] ${a.title.slice(0, 46)} · ${a.source}`;
for (const d of out) {
  console.log(`━━ ${d.day}`);
  FIELDS.forEach((c, i) => {
    for (const k of ['before', 'after'] as const) {
      const f = d[k].fields[i];
      console.log(` ${c} ${k === 'before' ? '앞' : '뒤'}(${f.rows.length}) ${f.rows[0] ? line(f.rows[0]) : '비어 있음'}`);
    }
  });
  for (const k of ['before', 'after'] as const) {
    console.log(` 해외 최신 ${k === 'before' ? '앞' : '뒤'}(${d[k].world.length})`);
    d[k].world.forEach((a: any) => console.log(`   ${line(a)}`));
  }
}
const sum = (k: 'before' | 'after') => {
  const f = out.flatMap((d) => d[k].fields);
  const w = out.flatMap((d) => d[k].world);
  const first = f.filter((x: any) => x.rows.length).map((x: any) => x.rows[0]);
  return `분야 칸 ${f.length} · 빈 칸 ${f.filter((x: any) => !x.rows.length).length} · 세 건 못 채움 ${f.filter((x: any) => x.rows.length && x.rows.length < 3).length} · 첫 줄 전국 ${first.filter((a: any) => a.scale === 'national').length} 지역 ${first.filter((a: any) => a.scale === 'regional').length} 알림 ${first.filter((a: any) => a.scale === 'notice').length} 값 없음 ${first.filter((a: any) => !a.scale).length} · 첫 줄 해외 ${first.filter((a: any) => a.isForeign).length} · 첫 줄이 7일보다 오래됨 ${out.flatMap((d) => d[k].fields.filter((x: any) => x.rows.length && Date.parse(d.day) - Date.parse(x.rows[0].publishedAt) > 6 * 86400000)).length} | 해외 최신 ${w.length}자리 · 알림 ${w.filter((a: any) => a.scale === 'notice').length} · 값 없음 ${w.filter((a: any) => !a.scale).length} · 같은 매체 되풀이 ${out.reduce((n, d) => n + d[k].world.length - new Set(d[k].world.map((a: any) => a.source)).size, 0)}`;
};
console.log('앞:', sum('before'));
console.log('뒤:', sum('after'));
