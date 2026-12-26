// ============================================================
// article_country.ts (NEWS-ADDICT-5 ■1 ■2) — 기사가 다루는 일이 벌어진 나라(ISO3 · 세 나라까지).
//  · 기사마다 이미 하는 요약 호출(summarizeCombined)이 함께 답한다 → 호출 수는 늘지 않는다.
//  · 새 열을 만들지 않고 articles.url_resolve(JSON 칸)의 countries 에 둔다. 관문(실림 · 보관 · 거부)에는 쓰지 않는다.
//  · 매체의 나라가 아니다. 넷 이상이거나 분명하지 않으면 빈 목록 — 억지로 붙이지 않는다.
// ============================================================
import { COUNTRY_KO } from './country_names';

export const MAX_COUNTRIES = 3;

/** 모델의 답 → 나라 부호. 목록이 아니면 null(답이 없음) · 모르는 부호는 버림 · 넷 이상이면 빈 목록. */
export function countriesOf(value: unknown): string[] | null {
  if (!Array.isArray(value)) return null;
  const all = value.map((v) => (typeof v === 'string' ? v.trim().toUpperCase() : '')).filter(Boolean);
  const codes = [...new Set(all)];
  if (codes.length > MAX_COUNTRIES) return [];
  return codes.filter((c) => Object.prototype.hasOwnProperty.call(COUNTRY_KO, c));
}
