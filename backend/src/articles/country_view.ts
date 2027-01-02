// ============================================================
// country_view.ts (NEWS-ADDICT-5 ■3) — 「나라별 뉴스」가 읽는 수와 목록(순수 함수 · 시계를 읽지 않는다).
//  · 나라 = 일이 벌어진 나라(url_resolve 의 countries). 한 기사에 나라가 둘이면 두 나라에 모두 나온다.
//  · 답이 아예 없는 기사(묶음 둘째 기사는 요약 호출을 하지 않는다)는 같은 묶음에서 답이 있는 기사의 나라를 따른다.
//    답이 「빈 목록」(나라가 분명하지 않음)이면 그대로 비워 둔다.
//  · 분야 = 분야 설정 news_fields 의 낱말 — 제목에서 찾고, 제목에 없으면 요약에 가장 많이 나온 것.
// ============================================================
import { countriesOf } from '../crawler/article_country';
import { COUNTRY_KO } from '../crawler/country_names';
import { cutMenuPath } from '../crawler/menu_path';
import { shownOutlet } from './outlet_name';
import { shownSummary } from './shown_summary';

export interface NewsFieldRule {
  key: string;
  words: string;
}

export interface CountryRaw {
  id: number | string;
  title: string | null;
  original_title?: string | null;
  summary: string | null;
  source: string | null;
  source_url: string | null;
  /** 'YYYY-MM-DD' */
  day: string | null;
  cluster_id: string | null;
  countries: unknown;
}

export interface CountryRow {
  id: number;
  title: string;
  source: string;
  sourceUrl: string;
  publishedAt: string;
  fields: string[];
  countries: string[];
}

/** 기간 고르기: 30 · 90 · 0(전체). 그 밖의 값은 90. */
export function parseDays(value?: string): number {
  return value === '30' ? 30 : value === '0' ? 0 : 90;
}

/** 오늘(KST 'YYYY-MM-DD')을 넣은 days 날의 첫날 · 0 이면 빈 글(전체). */
export function sinceDay(today: string, days: number): string {
  return days ? new Date(Date.parse(`${today}T00:00:00Z`) - (days - 1) * 86400000).toISOString().slice(0, 10) : '';
}

export function fieldMatcher(rules: NewsFieldRule[], ignore?: string): (title: string, summary: string) => string[] {
  const res = rules.map((r) => ({ key: r.key, re: new RegExp(r.words, 'gi') }));
  const drop = ignore ? new RegExp(ignore, 'gi') : null;
  const count = (text: string) => {
    const t = drop ? text.replace(drop, ' ') : text;
    return res.map((r) => ({ key: r.key, n: (t.match(r.re) || []).length })).filter((x) => x.n > 0);
  };
  return (title, summary) => {
    const inTitle = count(title);
    if (inTitle.length) return inTitle.map((x) => x.key);
    const inSummary = count(summary);
    const best = Math.max(0, ...inSummary.map((x) => x.n));
    return inSummary.filter((x) => x.n === best).map((x) => x.key);
  };
}

/** 나라가 달린 줄만(새 것부터). */
export function countryRows(raw: CountryRaw[], fieldsOf: (title: string, summary: string) => string[]): CountryRow[] {
  return facetRows(raw, fieldsOf).filter((r) => r.countries.length);
}

/** NEWS-ADDICT-9 ■5 가: 날 것 → 분야와 나라를 단 줄(나라가 없는 기사도 · 새 것부터). */
export function facetRows(raw: CountryRaw[], fieldsOf: (title: string, summary: string) => string[]): CountryRow[] {
  const own = raw.map((r) => countriesOf(r.countries));
  const byCluster = new Map<string, string[]>();
  raw.forEach((r, i) => {
    const c = own[i];
    if (r.cluster_id && c && c.length && !byCluster.has(String(r.cluster_id))) byCluster.set(String(r.cluster_id), c);
  });
  const out: CountryRow[] = [];
  raw.forEach((r, i) => {
    const countries = own[i] ?? (r.cluster_id ? byCluster.get(String(r.cluster_id)) : undefined) ?? [];
    const title = cutMenuPath(r.title || '');
    out.push({
      id: Number(r.id), title, source: shownOutlet(r.source, r.original_title || title, r.source_url), sourceUrl: r.source_url || '', publishedAt: r.day || '',
      fields: fieldsOf(title, shownSummary(r.summary)), countries,
    });
  });
  return out.sort((a, b) => b.publishedAt.localeCompare(a.publishedAt) || b.id - a.id);
}

export interface CountryPick {
  since: string;
  field?: string;
}

const inPick = (r: CountryRow, p: CountryPick) => r.publishedAt >= p.since && (!p.field || r.fields.includes(p.field));

/** 나라마다 기사 수(많은 순 · 같으면 이름 차례) */
export function countryCounts(rows: CountryRow[], p: CountryPick): Array<{ iso3: string; name: string; count: number }> {
  const n = new Map<string, number>();
  for (const r of rows) if (inPick(r, p)) for (const c of r.countries) n.set(c, (n.get(c) || 0) + 1);
  return [...n]
    .map(([iso3, count]) => ({ iso3, name: COUNTRY_KO[iso3], count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'ko'));
}

/** 한 나라의 기사 한 장(새 것부터) */
export function countryPage(rows: CountryRow[], iso3: string, p: CountryPick, page: number, limit: number) {
  const list = rows.filter((r) => r.countries.includes(iso3) && inPick(r, p));
  const from = (page - 1) * limit;
  return { total: list.length, totalPages: Math.ceil(list.length / limit), items: list.slice(from, from + limit) };
}
