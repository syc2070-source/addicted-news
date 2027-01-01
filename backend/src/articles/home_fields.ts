// ============================================================
// home_fields.ts (NEWS-ADDICT-7 ■2 · NEWS-ADDICT-8 ■2 ■3) — 대문 「분야별 기사」 여섯 칸에 기사를 나눈다(순수 함수).
//  · alcohol · gambling · game · tobacco 칸 = 기사의 분야 표시(나라별 화면과 같은 낱말). 한 기사가 둘에 들 수 있다 — 한 번만 보이는 것은 대문이 고른다.
//  · policy 칸 = 제도를 바꾸는 기사(법 · 예산 · 규제 · 정부와 의회의 계획): 전국 · 지역 사안이고 제목에 제도 낱말이 있는 것. 분류는 보지 않는다
//    (정책 분류에는 행사 알림과 단속 결과가 많다). 대문은 이 칸을 먼저 고른다.
//  · issue 칸 = 기사의 분류.
// ============================================================
export const HOME_FIELD_DAYS = 60;
/** 훑는 묶음 수(최근 60일) · 칸마다 내보내는 수 */
export const HOME_FIELD_TAKE = 600;
const PER_FIELD = 40;

/** 칸 → 분야 표시 */
export const HOME_FIELD_KEYS = {
  alcohol: ['alcohol', 'drugs'],
  gambling: ['gambling'],
  game: ['gaming'],
  tobacco: ['tobacco'],
} as const;

export type HomeFieldKey = 'policy' | 'alcohol' | 'gambling' | 'game' | 'tobacco' | 'issue';
export type PolicyRule = { words: string; except?: string };

/** 제도를 바꾸는 기사인가 — 제목은 매체 꼬리와 [말머리]를 떼고 본다. */
export function isInstitutional(a: { title: string; scale?: string | null }, rule?: PolicyRule): boolean {
  if (!rule || (a.scale !== 'national' && a.scale !== 'regional')) return false;
  const title = (a.title || '').replace(/ - [^-]{1,40}$/, '').replace(/\[[^\]]*\]/g, ' ');
  return new RegExp(rule.words).test(title) && !(rule.except && new RegExp(rule.except).test(title));
}

export function homeFieldLists<T extends { title: string; summary?: string | null; category?: string | null; scale?: string | null }>(
  items: T[],
  fieldsOf: (title: string, summary: string) => string[],
  categoryOf: (slug: string) => string,
  policy?: PolicyRule,
): Record<HomeFieldKey, T[]> {
  const fields = items.map((a) => fieldsOf(a.title || '', a.summary || ''));
  const byField = (keys: readonly string[]) => items.filter((_, i) => fields[i].some((f) => keys.includes(f))).slice(0, PER_FIELD);
  const byCategory = (slug: string) => items.filter((a) => a.category === categoryOf(slug)).slice(0, PER_FIELD);
  return {
    policy: policy ? items.filter((a) => isInstitutional(a, policy)).slice(0, PER_FIELD) : byCategory('policy'),
    alcohol: byField(HOME_FIELD_KEYS.alcohol),
    gambling: byField(HOME_FIELD_KEYS.gambling),
    game: byField(HOME_FIELD_KEYS.game),
    tobacco: byField(HOME_FIELD_KEYS.tobacco),
    issue: byCategory('issue'),
  };
}
