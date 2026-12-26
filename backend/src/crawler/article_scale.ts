// ============================================================
// article_scale.ts (NEWS-ADDICT-4 ■2) — 사안의 크기: 전국 사안 · 지역 사안 · 기관 알림.
//  · 기사마다 이미 하는 요약 호출(summarizeCombined)이 함께 답한다 → 호출 수는 늘지 않는다.
//  · 새 열을 만들지 않고 articles.url_resolve(JSON 칸)의 scale 에 둔다. 관문(실림 · 보관 · 거부)에는 쓰지 않는다.
//  · 쓰는 곳은 「주요 뉴스」 고르기(cluster_view.rankTopWeighted) 하나.
// ============================================================
export type ScaleValue = 'national' | 'regional' | 'notice';

export interface ArticleScale {
  v: ScaleValue;
  /** 까닭 한 줄 */
  why: string;
}

const VALUES: readonly ScaleValue[] = ['national', 'regional', 'notice'];

/** 모델의 답 → 값. 셋 가운데 하나가 아니면 null(짐작하지 않는다). */
export function scaleOf(value: unknown, reason?: unknown): ArticleScale | null {
  const v = (typeof value === 'string' ? value : '').trim().toLowerCase();
  if (!VALUES.includes(v as ScaleValue)) return null;
  const why = (typeof reason === 'string' ? reason : '').replace(/\s+/g, ' ').trim().slice(0, 120);
  return { v: v as ScaleValue, why };
}

/**
 * 묶음의 크기: 값이 있는 기사들의 다수. 같은 수로 갈리면 전국 사안이 아닌 쪽(기관 알림 → 지역 사안 차례)으로 본다.
 * 값이 하나도 없으면 null — 부르는 쪽이 올리지 않는다.
 */
export function groupScale(values: Array<ScaleValue | null | undefined>): ScaleValue | null {
  const n = { notice: 0, regional: 0, national: 0 };
  for (const v of values) if (v) n[v]++;
  const best = Math.max(n.notice, n.regional, n.national);
  if (!best) return null;
  return (['notice', 'regional', 'national'] as const).find((k) => n[k] === best) ?? null;
}
