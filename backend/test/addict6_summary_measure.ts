/* eslint-disable */
/**
 * NEWS-ADDICT-6 ■3 — 「원문이 잘렸다는 말을 쓰지 않는다」 한 줄을 더하기 전과 뒤의 요약을 견준다(DB 접속 0 · 파일에서 읽고 파일에 씀). 수집기와 같이 요약 호출 뒤에 관문의 판정 호출까지 부른다.
 * 쓰는 법(backend 에서): npx ts-node test/addict6_summary_measure.ts <기사 json> <결과 json> <before|after> [되풀이 = 1]
 */
import * as dotenv from 'dotenv';
import * as path from 'path';
dotenv.config({ path: path.join(__dirname, '../.env'), quiet: true });
import * as fs from 'fs';
import { fieldProfile } from '../src/crawler/field_profile';
import { deepseekStats, summarizeKoreanDeepSeek } from '../src/crawler/deepseek_summary';

const LINE = ' 원문이 잘렸다는 말을 요약에 쓰지 않는다. 잘린 대목은 요약에서 뺀다.';
async function main() {
  const [, , input, output, mode, times] = process.argv;
  const p = fieldProfile().prompts;
  if (!p.summary_system.includes(LINE)) throw new Error('지시 글에 그 줄이 없음');
  if (mode === 'before') p.summary_system = p.summary_system.replace(LINE, '');
  const all: any[] = JSON.parse(fs.readFileSync(input, 'utf8'));
  const jobs = Array.from({ length: Number(times) || 1 }, () => all).flat();
  const out: any[] = [];
  let i = 0;
  await Promise.all(Array.from({ length: 24 }, async () => {
    while (i < jobs.length) {
      const r = jobs[i++];
      const j = await summarizeKoreanDeepSeek(r.original_title || r.title, r.raw_body || r.summary || r.title, { translate: !!r.is_foreign, category: r.category });
      out.push({ id: Number(r.id), ...(j || { failed: true }) });
    }
  }));
  fs.writeFileSync(output, JSON.stringify(out.sort((a, b) => a.id - b.id), null, 1));
  console.log(mode, out.length, JSON.stringify(deepseekStats));
}
main().catch((e) => { console.error('ERR', (e as Error).message); process.exit(1); });
