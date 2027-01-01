/* eslint-disable */
/** NEWS-ADDICT-7 ■5 — 최근 90일 요약에서 빠지는 문장을 모두 뽑는다(파일에서 읽음 · DB 접속 0). npx ts-node -T test/addict7_machine_talk.ts <기사 json> <결과 json> <앞날 YYYY-MM-DD> */
import * as fs from 'fs';
import { factOf, machineTalk, sentencesOf, shownSummary } from '../src/articles/shown_summary';
const [, , input, output, since] = process.argv;
const rows = JSON.parse(fs.readFileSync(input, 'utf8')).filter((r: any) => r.published_at >= since && r.source_type !== 'broadcast' && r.summary);
const hits: any[] = [];
let empty = 0;
for (const r of rows) {
  for (const s of sentencesOf(r.summary)) { const id = machineTalk(s); if (id) hits.push({ id: Number(r.id), rule: id, tier: r.tier, second: !!r.sec, sentence: s, kept: factOf(s) || undefined }); }
  if (!shownSummary(r.summary)) empty++;
}
fs.writeFileSync(output, JSON.stringify(hits, null, 1));
const by: Record<string, number> = {};
hits.forEach((h) => (by[h.rule] = (by[h.rule] || 0) + 1));
console.log(`기사 ${rows.length} · 걸린 문장 ${hits.length} · 기사 ${new Set(hits.map((h) => h.id)).size} · 글이 비는 기사 ${empty}`, by);
