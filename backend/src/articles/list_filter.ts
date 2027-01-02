// ============================================================
// list_filter.ts (NEWS-ADDICT-9 ■5 가) — 목록 주소에 붙이는 거르기(?field= ?category= ?country= ?days= ?from= ?to=).
//  · 모르는 값은 조용히 지나치지 않고 400 으로 알린다(거르지 않은 목록을 거른 것처럼 돌려주지 않게).
//  · 분야 · 나라는 표에 열이 없다 → 나라별 화면과 같은 셈(country_view)으로 만든 표(facets)에서 번호를 고른다.
// ============================================================
import { BadRequestException } from '@nestjs/common';
import { COUNTRY_KO } from '../crawler/country_names';
import { fieldProfile } from '../crawler/field_profile';
import { CountryRow, sinceDay } from './country_view';

export interface ListFilter {
  /** 분야 열쇠(news_fields) */
  field?: string;
  /** 분류 이름 */
  category?: string;
  /** ISO3 */
  country?: string;
  /** 'YYYY-MM-DD' · 둘 다 그날을 넣는다 */
  from?: string;
  to?: string;
}

export interface FilterQuery {
  field?: string;
  category?: string;
  country?: string;
  days?: string;
  from?: string;
  to?: string;
}

const isDay = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().slice(0, 10) === v;

export function parseFilter(q: FilterQuery, today: string): ListFilter {
  const p = fieldProfile();
  const bad = (name: string, allowed: string) => new BadRequestException(`${name}: ${allowed}`);
  const out: ListFilter = {};
  for (const [k, v] of Object.entries(q)) if (v !== undefined && typeof v !== 'string') throw bad(k, '값은 하나만');
  if (q.field) {
    const keys = (p.news_fields?.rules || []).map((r) => r.key);
    if (!keys.includes(q.field)) throw bad('field', keys.join(' | '));
    out.field = q.field;
  }
  if (q.category) {
    const slugs = p.categories.slugs as Record<string, string>;
    const name = Object.prototype.hasOwnProperty.call(slugs, q.category) ? slugs[q.category] : q.category;
    if (!p.categories.list.includes(name) && !Object.values(slugs).includes(name)) throw bad('category', Object.keys(slugs).join(' | '));
    out.category = name;
  }
  if (q.country) {
    const iso3 = q.country.toUpperCase();
    if (!Object.prototype.hasOwnProperty.call(COUNTRY_KO, iso3)) throw bad('country', 'ISO 3166-1 alpha-3 (KOR, USA …)');
    out.country = iso3;
  }
  if (q.days) {
    const n = Number(q.days);
    if (!Number.isInteger(n) || n < 0 || n > 3650) throw bad('days', '0 ~ 3650');
    if (n) out.from = sinceDay(today, n);
  }
  for (const k of ['from', 'to'] as const) {
    const v = q[k];
    if (!v) continue;
    if (!isDay(v)) throw bad(k, 'YYYY-MM-DD');
    out[k] = k === 'from' && out.from && out.from > v ? out.from : v;
  }
  return out;
}

/** 분야 · 나라로 고른 번호(거르지 않으면 null) */
export function facetIds(rows: CountryRow[], f: ListFilter): number[] | null {
  if (!f.field && !f.country) return null;
  return rows.filter((r) => (!f.field || r.fields.includes(f.field)) && (!f.country || r.countries.includes(f.country))).map((r) => r.id);
}
