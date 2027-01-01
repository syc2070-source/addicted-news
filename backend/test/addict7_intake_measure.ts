/* eslint-disable */
/**
 * NEWS-ADDICT-7 ■1 — 손으로 가른 목록에 둘째 길의 판정을 대어 본다(DB 접속 0 · 판정 호출만 · 한 번에 8건 · 둘째 길의 줄만).
 * 쓰는 법(backend 에서): npx ts-node -T test/addict7_intake_measure.ts <기사 json> <손 답 json> <결과 json> [labels = 손 답이 있는 줄만]
 */
import 'dotenv/config';
import * as fs from 'fs';
import { deepseekStats, judgeArticleFields } from '../src/crawler/deepseek_summary';
import { fieldProfile } from '../src/crawler/field_profile';
import { IntakeRow, decideIntake, preDecision, titleOnTopic } from '../src/crawler/second_intake';

const [, , rowsFile, labelFile, outFile] = process.argv;
const rows = new Map<number, any>(JSON.parse(fs.readFileSync(rowsFile, 'utf8')).map((r: any) => [Number(r.id), r]));
const labels: any[] = JSON.parse(fs.readFileSync(labelFile, 'utf8'));
const byId = new Map(labels.map((l) => [l.id, l]));
const only = process.argv[5] === 'labels'; // 손 답이 있는 둘째 길의 줄만
const ids = [...new Set([...labels.map((l) => l.id).filter((id) => rows.get(id)?.sec), ...(only ? [] : [...rows.values()].filter((r) => r.sec && r.created_at >= '2026-12-27T15:00').map((r) => Number(r.id)))])];
(async () => {
  const out: any[] = [];
  const todo = [...ids];
  await Promise.all(Array.from({ length: 8 }, async () => {
    for (let id = todo.shift(); id !== undefined; id = todo.shift()) {
      const x = rows.get(id);
      const r: IntakeRow = { id, title: x.title, originalTitle: x.original_title, summary: x.summary, source: x.source, category: x.category };
      const pre = preDecision(r);
      const j = pre ? null : await judgeArticleFields(r.title, r.summary || r.title, r.category || '', fieldProfile().gate.second_intake_note);
      const d = pre ?? decideIntake(r, j!);
      out.push({ id, sec: x.sec, label: byId.get(id)?.label ?? null, incident: byId.get(id)?.incident ?? null, tier: d.tier, reason: d.reason, judge: j, onTopic: titleOnTopic(x.title), title: x.title });
    }
  }));
  out.sort((a, b) => a.id - b.id);
  fs.writeFileSync(outFile, JSON.stringify(out, null, 1));
  const n = (f: (o: any) => boolean) => out.filter(f).length;
  console.log(`모두 ${out.length} · 호출 ${deepseekStats.calls} · 판정 없음 ${n((o) => o.tier === null)}`);
  console.log(`「아님」 ${n((o) => o.label === '아님')} 가운데 걸러짐 ${n((o) => o.label === '아님' && o.tier !== 'publish')}`);
  console.log(`「중독 기사」(사건 뺌) ${n((o) => o.label === '중독 기사' && !o.incident)} 가운데 걸러짐 ${n((o) => o.label === '중독 기사' && !o.incident && o.tier !== 'publish')} · 사건·고백 ${n((o) => o.incident)} 가운데 걸러짐 ${n((o) => o.incident && o.tier !== 'publish')}`);
  console.log(`둘째 길 ${n((o) => o.sec)}: 실림 ${n((o) => o.sec && o.tier === 'publish')} · 보관 ${n((o) => o.sec && o.tier === 'archive')}`);
  for (const o of out) console.log(`${o.id}|${o.sec ? 'S' : 'R'}|${o.label ?? ''}${o.incident ? '*' : ''}|${o.tier}|${o.reason ?? ''}|${o.onTopic ? '' : '제목밖'}|${o.title.slice(0, 60)}`);
})();
