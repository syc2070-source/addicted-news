/* eslint-disable */
/**
 * NEWS-ADDICT-7 ■6 — 최근 180일 국내 기사의 빈 「사안의 크기」를 채운다. 수집기가 쓰는 요약 호출(summarizeCombined)의 답에서 크기만 받아 적는다.
 * 901건은 안 봄 · url_resolve 의 scale 과 updated_at 만 바꿈 · 다시 돌리면 빈 것만 이어서 채움.
 * 쓰는 법(backend 에서): npx ts-node -T test/addict7_fill_scale.ts <기록 jsonl> [apply] [한꺼번에]
 */
import 'dotenv/config';
import * as fs from 'fs';
import { Pool } from 'pg';
import { deepseekDown, deepseekStats, summarizeCombined } from '../src/crawler/deepseek_summary';

const PICK = `source_type IS DISTINCT FROM 'broadcast' AND blocked = false AND deleted_at IS NULL AND published_at >= current_date - 180
  AND (is_foreign = false OR original_title ~ '[가-힣]') AND url_resolve->'scale' IS NULL
  AND NOT (raw_body IS NULL AND published_ts IS NULL AND source_grade IS NULL AND created_at < '2026-12-28T00:00:00+09:00')`;
(async () => {
  const pool = new Pool({
    host: process.env.DB_HOST, port: Number(process.env.DB_PORT), user: process.env.DB_USER, password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME, ssl: { rejectUnauthorized: false }, max: 4,
  });
  const rows = (await pool.query(`SELECT id, title, original_title, summary, category, left(raw_body, 4000) AS body, tier FROM articles WHERE ${PICK} ORDER BY published_at DESC, id DESC`)).rows;
  console.log('대상', rows.length, '실림', rows.filter((r) => r.tier === 'publish').length);
  if (process.argv[3] === 'apply' && rows.length <= 5000) {
    const log = fs.createWriteStream(process.argv[2], { flags: 'a' });
    let done = 0, none = 0;
    await Promise.all(Array.from({ length: Number(process.argv[4]) || 16 }, async () => {
      for (let r = rows.shift(); r; r = rows.shift()) {
        if (deepseekDown() || deepseekStats.calls >= 5000) return;
        const p = await summarizeCombined(r.original_title || r.title, r.body || r.summary || '', { category: r.category }).catch(() => null);
        if (!p?.scale) { none++; continue; }
        const u = await pool.query(
          `UPDATE articles SET url_resolve = COALESCE(url_resolve, '{}'::jsonb) || jsonb_build_object('scale', $2::jsonb), updated_at = now() WHERE id = $1 AND ${PICK}`,
          [r.id, JSON.stringify(p.scale)],
        );
        if (u.rowCount) { done++; log.write(JSON.stringify({ id: r.id, v: p.scale.v }) + '\n'); }
        if (done % 200 === 0) console.log(done, '호출', deepseekStats.calls);
      }
    }));
    log.end();
    console.log('채움', done, '답 없음', none, '호출', JSON.stringify(deepseekStats));
  }
  await pool.end();
})().catch((e) => { console.error('ERR', e.message); process.exit(1); });
