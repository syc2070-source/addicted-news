/* eslint-disable */
/**
 * NEWS-ADDICT-7 ■1 ■6 — 수집을 거치지 않고 들어온 줄(12-28 뒤)을 판정해 통과 못 한 것과 스팸 매체 글을 보관층으로.
 * 쓰는 법(backend 에서): npx ts-node -T test/addict7_apply_moves.ts <앞 값 json> [apply]  · apply 가 없으면 읽기만.
 */
import 'dotenv/config';
import * as fs from 'fs';
import { Client } from 'pg';
import { deepseekStats, judgeArticleFields } from '../src/crawler/deepseek_summary';
import { fieldProfile } from '../src/crawler/field_profile';
import { pendingSql, sweepSecondIntake } from '../src/crawler/second_intake';
import { archiveSpamArticles } from '../src/crawler/spam_publisher';

const PROTECTED = `raw_body IS NULL AND published_ts IS NULL AND source_grade IS NULL AND created_at < '2026-12-28T00:00:00+09:00'`;
(async () => {
  const c = new Client({
    host: process.env.DB_HOST, port: Number(process.env.DB_PORT), user: process.env.DB_USER, password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME, ssl: { rejectUnauthorized: false },
  });
  await c.connect();
  const q = async (s: string, p?: unknown[]) => (await c.query(s, p)).rows;
  const print = () => q(`SELECT count(*)::int n, md5(string_agg(a::text, '|' ORDER BY id)) h FROM articles a WHERE ${PROTECTED}`);
  const spam = fieldProfile().sources.spam_publishers!;
  const before = await print();
  const rows = await q(`SELECT id, tier, judge_status, updated_at, title FROM articles WHERE (${pendingSql()}) OR id = ANY($1::int[]) ORDER BY id`, [spam.archive_ids]);
  console.log('901 앞', before, '대상', rows.length);
  if (process.argv[3] === 'apply') {
    fs.writeFileSync(process.argv[2], JSON.stringify(rows, null, 1), { flag: 'wx' });
    const s = await archiveSpamArticles(q as any, spam.archive_ids!, spam.names!, { deletedAt: true });
    console.log('스팸', s.archived.length, s.archived.join(','), s.error ?? '');
    const r = await sweepSecondIntake(q as any, judgeArticleFields, { deletedAt: true });
    console.log(JSON.stringify(r), '호출', deepseekStats.calls);
    const after = await print();
    console.log('901 뒤', after, after[0].h === before[0].h ? '같음' : '달라짐!');
  }
  await c.end();
})();
