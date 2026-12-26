// ============================================================
// statory_date.ts (NEWS-ADDICT-1 ■2) — Statory 검색 길의 보도일 읽기.
// 전에는 해(pub_year)만 받으면 「해-01-01」로 채웠다(가짜 날짜 · 날짜 차례와 「최신」을 흐림). 이제 채우지 않는다.
//  date = source_meta 의 날짜(published · published_at · pubdate)가 읽히면 그 날(KST)
//  year_only = 해만 있음 → 보도일 없음(null). articles.published_at 이 NOT NULL 인 동안은 빈 칸으로 실을 수 없어 싣지 않는다.
//  none = 날짜도 해도 없음 → 옛 규칙 그대로(수집일 · 호출하는 쪽이 채움)
// 시계를 읽지 않는다.
// ============================================================

export type StatoryDate =
  | { basis: 'date'; publishedAt: string }
  | { basis: 'year_only'; publishedAt: null; year: number }
  | { basis: 'none'; publishedAt: null };

function kstYmdOf(d: Date): string {
  return new Date(d.getTime() + 9 * 3600 * 1000).toISOString().slice(0, 10);
}

export function statoryPublishedAt(item: Record<string, unknown>): StatoryDate {
  const meta = item.source_meta;
  if (meta && typeof meta === 'object') {
    for (const key of ['published', 'published_at', 'pubdate']) {
      const val = (meta as Record<string, unknown>)[key];
      if (val == null || val === '') continue;
      if (typeof val !== 'string' && typeof val !== 'number') continue;
      const s = String(val).trim();
      // 날짜만 온 값(2026-11-19)은 그대로 · 시각이 있으면 KST 날짜로
      const plain = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
      if (plain) return { basis: 'date', publishedAt: s };
      const dt = new Date(s);
      if (!Number.isNaN(dt.getTime()))
        return { basis: 'date', publishedAt: kstYmdOf(dt) };
    }
  }
  const y = Number(item.pub_year);
  if (
    item.pub_year != null &&
    item.pub_year !== '' &&
    Number.isInteger(y) &&
    y > 0
  ) {
    return { basis: 'year_only', publishedAt: null, year: y };
  }
  return { basis: 'none', publishedAt: null };
}
