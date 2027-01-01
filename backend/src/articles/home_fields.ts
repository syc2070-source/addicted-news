// ============================================================
// home_fields.ts (NEWS-ADDICT-7 ■2) — 대문 「분야별 기사」 다섯 칸에 기사를 나눈다(순수 함수).
//  · alcohol · gambling · game 칸 = 기사의 분야 표시(나라별 화면과 같은 낱말). 한 기사가 둘에 들 수 있다 — 한 번만 보이는 것은 대문이 고른다.
//  · policy · issue 칸 = 기사의 분류. policy 칸이 다른 칸에 오른 것을 빼는 일도 대문이 고른 뒤에 한다.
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
} as const;

export type HomeFieldKey = 'policy' | 'alcohol' | 'gambling' | 'game' | 'issue';

export function homeFieldLists<T extends { title: string; summary?: string | null; category?: string | null }>(
  items: T[],
  fieldsOf: (title: string, summary: string) => string[],
  categoryOf: (slug: string) => string,
): Record<HomeFieldKey, T[]> {
  const fields = items.map((a) => fieldsOf(a.title || '', a.summary || ''));
  const byField = (keys: readonly string[]) => items.filter((_, i) => fields[i].some((f) => keys.includes(f))).slice(0, PER_FIELD);
  const byCategory = (slug: string) => items.filter((a) => a.category === categoryOf(slug)).slice(0, PER_FIELD);
  return {
    policy: byCategory('policy'),
    alcohol: byField(HOME_FIELD_KEYS.alcohol),
    gambling: byField(HOME_FIELD_KEYS.gambling),
    game: byField(HOME_FIELD_KEYS.game),
    issue: byCategory('issue'),
  };
}
