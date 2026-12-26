/* eslint-disable */
/**
 * NEWS-ADDICT-4 ■2 — 사안의 크기: 요약 호출을 그대로 불러 답을 받는다(DB 접속 0 · 파일에서 읽고 파일에 씀).
 * 쓰는 법(backend 에서): npx ts-node test/addict4_scale_measure.ts <기사 json> <결과 json>
 *   본문(raw_body)이 있으면 본문으로, 없으면 요약으로 — 수집기가 부르는 꼴과 같다.
 */
import * as dotenv from 'dotenv';
import * as path from 'path';
dotenv.config({ path: path.join(__dirname, '../.env'), quiet: true });
import * as fs from 'fs';
import { deepseekStats, summarizeCombined } from '../src/crawler/deepseek_summary';

async function main() {
  const [, , input, output] = process.argv;
  const rows: any[] = JSON.parse(fs.readFileSync(input, 'utf8'));
  const out: any[] = [];
  let i = 0;
  const t = Date.now();
  await Promise.all(
    Array.from({ length: 24 }, async () => {
      while (i < rows.length) {
        const r = rows[i++];
        const j = await summarizeCombined(r.original_title || r.title, r.raw_body || r.summary || r.title, { translate: !!r.is_foreign, category: r.category });
        out.push({ id: Number(r.id), scale: j?.scale ?? null });
      }
    }),
  );
  out.sort((a, b) => a.id - b.id);
  fs.writeFileSync(output, JSON.stringify(out, null, 1));
  console.log(out.length, JSON.stringify(deepseekStats), `${(Date.now() - t) / 1000}초`);
}
main().catch((e) => { console.error('ERR', (e as Error).message); process.exit(1); });
