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

export interface HomeFieldOpts<T> {
  policy?: PolicyRule;
  /** NEWS-ADDICT-9 ■4 마: 해외 한인 사회 소식을 싣는 매체(출처 이름 · 주소) — 국내 기사가 아니므로 분야 칸에서 뺀다 */
  overseas?: string;
  /** NEWS-ADDICT-9 ■4 마: 물음꼴 제목은 회복 과정을 뜻하는 말이 있을 때만 회복 칸에 */
  recoveryWords?: string;
  /** NEWS-ADDICT-9 ■4 다 · ADDICT-10 ■3: 어느 칸에서나 같은 주제의 글은 앞 것 하나만 */
  oneTopic?: (items: T[]) => T[];
}

/** 물음꼴 제목인가(매체 꼬리와 [말머리]를 떼고 본다) */
export function isQuestionTitle(title: string): boolean {
  const t = (title || '').replace(/\s-\s[^-]{1,40}$/, '').replace(/\[[^\]]*\]/g, ' ').trim();
  return /[?？]|(?:나요|까요|일까|할까|될까|있을까|없을까|는가|은가|(?:어떻게|왜|무엇|어디|언제|누가|얼마).{0,20}(?:인가|하나|되나))["”’')\s]*$/.test(t);
}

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

export function homeFieldLists<T extends { title: string; source?: string | null; sourceUrl?: string | null; summary?: string | null; category?: string | null; scale?: string | null }>(
  all: T[],
  fieldsOf: (title: string, summary: string) => string[],
  categoryOf: (slug: string) => string,
  opts: HomeFieldOpts<T> = {},
): Record<HomeFieldKey, T[]> {
  const { policy } = opts;
  const abroad = opts.overseas ? new RegExp(opts.overseas, 'i') : null;
  const items = abroad ? all.filter((a) => !abroad.test(a.source || '') && !abroad.test(a.sourceUrl || '')) : all;
  const narrow = opts.recoveryWords ? new RegExp(opts.recoveryWords, 'i') : null;
  const fields = items.map((a) => fieldsOf(a.title || '', a.summary || ''));
  const one = opts.oneTopic ?? ((x: T[]) => x);
  const byField = (keys: readonly string[]) => one(items.filter((_, i) => fields[i].some((f) => keys.includes(f)))).slice(0, PER_FIELD);
  const byCategory = (slug: string) => one(items.filter((a) => a.category === categoryOf(slug))).slice(0, PER_FIELD);
  return {
    policy: policy ? one(items.filter((a) => isInstitutional(a, policy))).slice(0, PER_FIELD) : byCategory('policy'),
    alcohol: byField(HOME_FIELD_KEYS.alcohol),
    gambling: byField(HOME_FIELD_KEYS.gambling),
    game: byField(HOME_FIELD_KEYS.game),
    tobacco: byField(HOME_FIELD_KEYS.tobacco),
    issue: one(items.filter((a) => a.category === categoryOf('issue') && (!narrow || !isQuestionTitle(a.title) || narrow.test(a.title)))).slice(0, PER_FIELD),
  };
}
