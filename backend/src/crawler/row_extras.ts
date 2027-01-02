// ============================================================
// row_extras.ts (NEWS-Q2 ■5·■6·■7·■3) — 묶음 SQL 2 의 열(tier·published_ts·source_grade·url_resolve)을
// 새 행에 뒤이어 채운다. 엔티티에서는 insert:false 라 INSERT 에 섞이지 않고, 열이 선 것만 UPDATE 한다.
// archive 행인데 tier 기록이 실패하면 공개되지 않게 blocked=true 로 막는다(fail-closed).
// ============================================================
import type { SchemaFlags } from './schema_probe';
import type { Tier } from './tier';
import type { SourceGrade } from './field_profile';
import type { UrlResolveState } from './url_resolve';
import type { ArticleScale } from './article_scale';

export type QueryFn = (sql: string, params?: unknown[]) => Promise<any[]>;

export interface RowExtras {
  tier: Tier;
  publishedTs: Date | null;
  sourceGrade: SourceGrade | null;
  urlResolve: UrlResolveState | null;
  /** NEWS-ADDICT-4 ■2: 사안의 크기 — url_resolve(JSON 칸)의 scale 로 함께 적는다 */
  scale?: ArticleScale | null;
  /** NEWS-ADDICT-5 ■2: 일이 벌어진 나라 — url_resolve(JSON 칸)의 countries 로 함께 적는다 */
  countries?: string[] | null;
  /** NEWS-ADDICT-9 ■4 나: 보관한 까닭(보관층으로 가는 줄만) */
  archiveReason?: string | null;
}

/** 열이 선 것만 SET 절로. 쓸 것이 없으면 null. */
export function buildExtrasUpdate(
  id: number,
  x: RowExtras,
  flags: Pick<SchemaFlags, 'tier' | 'publishedTs' | 'sourceGrade' | 'urlResolve' | 'archiveReason'>,
): { sql: string; params: unknown[] } | null {
  const sets: string[] = [];
  const params: unknown[] = [id];
  const add = (col: string, v: unknown, cast = '') => {
    params.push(v);
    sets.push(`${col} = $${params.length}${cast}`);
  };
  if (flags.tier && x.tier !== 'publish') add('tier', x.tier);
  if (flags.archiveReason && x.tier === 'archive' && x.archiveReason) add('archive_reason', x.archiveReason.slice(0, 200));
  if (flags.publishedTs && x.publishedTs) add('published_ts', x.publishedTs);
  if (flags.sourceGrade && x.sourceGrade) add('source_grade', x.sourceGrade);
  if (flags.urlResolve && (x.urlResolve || x.scale || x.countries)) {
    add('url_resolve', JSON.stringify({
      ...(x.urlResolve || {}),
      ...(x.scale ? { scale: x.scale } : {}),
      ...(x.countries ? { countries: x.countries } : {}),
    }), '::jsonb');
  }
  if (!sets.length) return null;
  return { sql: `UPDATE articles SET ${sets.join(', ')} WHERE id = $1`, params };
}

export async function writeRowExtras(
  query: QueryFn,
  id: number | null,
  x: RowExtras,
  flags: SchemaFlags,
  warn: (s: string) => void = console.warn,
  sourceUrl?: string,
): Promise<void> {
  if (id == null && sourceUrl) {
    const rows = await query(`SELECT id FROM articles WHERE source_url = $1 ORDER BY id DESC LIMIT 1`, [sourceUrl]).catch(() => []);
    id = rows?.[0]?.id != null ? Number(rows[0].id) : null;
  }
  if (id == null) {
    if (x.tier === 'archive') warn('[row-extras] 새 행 id 를 못 얻음 — archive 표시 불가');
    return;
  }
  const u = buildExtrasUpdate(id, x, flags);
  if (!u) return;
  try {
    await query(u.sql, u.params);
  } catch (e) {
    warn(`[row-extras] id=${id} 열 채우기 실패: ${(e as Error).message}`);
    if (x.tier === 'archive') {
      // 보관 행이 publish(기본값)로 공개되지 않게 막는다.
      await query(`UPDATE articles SET blocked = true, blocked_reason = 'tier_write_failed' WHERE id = $1`, [id]).catch(() => undefined);
    }
  }
}
