// ============================================================
// place.ts (NEWS-ADDICT-1 ■3 · ■4) — 읽는 쪽 대응표 둘(계산만 · DB 저장 0 · LLM 0).
//  regionOf        = articles.region(KR · kr · US · north_america … 두 벌) → 한 벌(data/region_map.json)
//  outletCountryOf = 매체의 나라: 매체 이름 표 → 주소 꼬리(data/outlet_country.json · 프런트 paper_rules.js 와 같은 표)
// 「매체의 나라」는 기사가 다루는 나라가 아니다(그것은 Statory 책상이 붙인다).
// ============================================================
import * as fs from 'fs';
import * as path from 'path';

const DATA_DIR = path.join(__dirname, '../../data');

export type RegionGroup =
  | 'KR'
  | 'NORTH_AMERICA'
  | 'EUROPE'
  | 'ASIA_PACIFIC'
  | 'LATIN_AMERICA'
  | 'OCEANIA'
  | 'MIDDLE_EAST_AFRICA'
  | 'GLOBAL'
  | 'OTHER'
  | 'UNSPECIFIED';

export interface RegionRead {
  group: RegionGroup;
  /** 나라가 뚜렷한 값(KR · US · JP · UK · AU · CA)일 때만 ISO3 */
  country: string | null;
  /** 대응표에 있던 값인가(없으면 UNSPECIFIED 로 받음) */
  known: boolean;
}

export interface OutletCountry {
  /** 나라 이름(표에 적힌 그대로 · 한국어) */
  name: string;
  iso3: string | null;
  /** outlet = 매체 이름 표 · tld = 주소 꼬리 */
  basis: 'outlet' | 'tld';
}

type RegionFile = {
  map: Record<string, { group: RegionGroup; country: string | null }>;
};
type OutletFile = {
  outlets: Record<string, string>;
  tld: Array<[string, string]>;
  tld_backend_only?: Array<[string, string]>;
  iso3: Record<string, string | null>;
};

let regionCache: RegionFile | null = null;
let outletCache: OutletFile | null = null;

/** 글 · 수만 글로(객체가 「[object Object]」 로 읽히지 않게). */
const text = (v: unknown): string =>
  typeof v === 'string' ? v : typeof v === 'number' ? String(v) : '';

function readJson<T>(name: string): T {
  return JSON.parse(fs.readFileSync(path.join(DATA_DIR, name), 'utf8')) as T;
}

export function regionMap(): RegionFile['map'] {
  if (!regionCache) regionCache = readJson<RegionFile>('region_map.json');
  return regionCache.map;
}

export function outletCountryTable(): OutletFile {
  if (!outletCache) outletCache = readJson<OutletFile>('outlet_country.json');
  return outletCache;
}

/** DB 의 region 값 → 한 벌. 대소문자 · 앞뒤 빈칸을 가리지 않는다. */
export function regionOf(raw: unknown): RegionRead {
  const key = text(raw).trim().toLowerCase();
  const hit = key ? regionMap()[key] : undefined;
  return hit
    ? { group: hit.group, country: hit.country, known: true }
    : { group: 'UNSPECIFIED', country: null, known: false };
}

function hostOf(u: unknown): string {
  const m = /^https?:\/\/([^/:?#]+)/i.exec(text(u));
  return m ? m[1].toLowerCase() : '';
}

/** 매체의 나라(모르면 null) — 프런트 PaperRules.countryOf 와 같은 차례(이름 표 → 주소 꼬리) + 백엔드만의 꼬리(.kr). */
export function outletCountryOf(
  source: unknown,
  sourceUrl: unknown,
): OutletCountry | null {
  const t = outletCountryTable();
  const of = (name: string, basis: OutletCountry['basis']): OutletCountry => ({
    name,
    iso3: t.iso3[name] ?? null,
    basis,
  });
  const src = text(source).toLowerCase().trim();
  if (src && Object.prototype.hasOwnProperty.call(t.outlets, src))
    return of(t.outlets[src], 'outlet');
  const h = hostOf(sourceUrl);
  if (!h) return null;
  for (const [tld, name] of [...t.tld, ...(t.tld_backend_only || [])]) {
    if (h.endsWith(tld)) return of(name, 'tld');
  }
  return null;
}
