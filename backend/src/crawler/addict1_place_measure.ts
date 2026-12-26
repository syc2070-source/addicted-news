// ============================================================
// addict1_place_measure.ts (NEWS-ADDICT-1 ■3 · ■4) — region 대응표 · 매체의 나라를 실제 행에 대어 보는 읽기 전용 셈(DB 쓰기 0).
//   npx ts-node src/crawler/addict1_place_measure.ts <결과 폴더>
// 대상 = 내보내기 문이 내는 것과 같은 행(실림층 · 숨김 · soft 삭제 빼고 · 기사 + 방송).
// ============================================================
import * as fs from 'fs';
import * as path from 'path';
import * as dotenv from 'dotenv';
import { Client } from 'pg';
import { outletCountryOf, regionOf } from '../export/place';

async function main() {
  const outDir = process.argv[2];
  if (!outDir) throw new Error('결과 폴더를 주어야 함');
  dotenv.config({ path: path.join(__dirname, '../../.env'), quiet: true });
  const base = {
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT || 5432),
    user: process.env.DB_USER,
    password: String(process.env.DB_PASSWORD ?? ''),
    database: process.env.DB_NAME,
  };
  let c = new Client({ ...base, ssl: { rejectUnauthorized: false } });
  try {
    await c.connect();
  } catch {
    c = new Client({ ...base, ssl: false });
    await c.connect();
  }
  await c.query('SET default_transaction_read_only = on');
  const { rows } = await c.query<{
    region: string | null;
    lang: string | null;
    source: string;
    source_url: string;
    source_type: string | null;
  }>(
    `SELECT region, lang, source, source_url, source_type FROM articles
      WHERE blocked = false AND deleted_at IS NULL AND COALESCE(tier,'publish') = 'publish' ORDER BY id`,
  );
  const inc = (m: Record<string, number>, k: string) => {
    m[k] = (m[k] || 0) + 1;
  };
  const regionRaw: Record<string, number> = {},
    regionGroup: Record<string, number> = {},
    lang: Record<string, number> = {};
  const basis: Record<string, number> = {},
    country: Record<string, number> = {},
    unknownSource: Record<string, number> = {};
  let unknownRegion = 0;
  for (const r of rows) {
    inc(regionRaw, String(r.region ?? '(빈 값)'));
    const g = regionOf(r.region);
    inc(regionGroup, g.group);
    if (!g.known) unknownRegion++;
    inc(lang, String(r.lang ?? '(빈 값)'));
    const o = outletCountryOf(r.source, r.source_url);
    inc(basis, o ? o.basis : 'null');
    if (o) inc(country, o.name);
    else inc(unknownSource, `${r.source_type ?? '-'} | ${r.source}`);
  }
  const top = (m: Record<string, number>, n = 400) =>
    Object.fromEntries(
      Object.entries(m)
        .sort((a, b) => b[1] - a[1])
        .slice(0, n),
    );
  const out = {
    note: '내보내기 문이 내는 행(실림층 · 기사 + 방송)에 대어 본 값 · 시계에 기대지 않음(그때 표에 있던 행 전부)',
    rows: rows.length,
    region_raw: top(regionRaw),
    region_group: top(regionGroup),
    region_not_in_table: unknownRegion,
    lang: top(lang),
    outlet_country_basis: basis,
    outlet_country: top(country),
    outlet_country_unknown_top30: top(unknownSource, 30),
  };
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(
    path.join(outDir, 'place_measure.json'),
    JSON.stringify(out, null, 1),
    'utf8',
  );
  console.log(
    JSON.stringify(
      {
        rows: out.rows,
        region_group: out.region_group,
        region_not_in_table: unknownRegion,
        lang: out.lang,
        basis,
      },
      null,
      1,
    ),
  );
  console.log(JSON.stringify(out.outlet_country_unknown_top30, null, 1));
  await c.end();
}

if (require.main === module) {
  main().catch((e) => {
    console.error('ERR', (e as Error).message);
    process.exit(1);
  });
}
