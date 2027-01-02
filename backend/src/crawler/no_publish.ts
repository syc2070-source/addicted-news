// ============================================================
// no_publish.ts (NEWS-ADDICT-9 ■4 마) — 싣지 않기로 정한 글(출처와 제목의 꼴 · 바깥 모델 0).
//  · 규칙 = 분야 설정 gate.no_publish: source(출처 · 제목 꼬리 · 주소의 호스트에 맞춤)나 title(제목) 가운데 하나라도 맞으면 걸린다.
//  · 새로 들어온 글은 판정에 묻기 전에 거부하고(rejected_articles 에 까닭), 이미 실린 글은 다음 수집 맨 앞에서 보관층으로 옮긴다.
//  · 지우지 않는다. 값을 바꾸지 않기로 한 901건은 건드리지 않는다.
// ============================================================
import { QueryFn, returnedRows } from './broadcast_episode';
import { keptAsIsSql } from './kept_rows';
import { setArchiveReason } from './schema_probe';
import { titleTail } from './spam_publisher';

export interface NoPublishRule {
  /** 까닭(reject_reason · archive_reason) */
  id: string;
  /** 출처 이름 · 제목 꼬리 · 주소의 호스트에 맞추는 정규식 */
  source?: string;
  /** 제목(매체 꼬리 뺌)에 맞추는 정규식 */
  title?: string;
  /** 손으로 되돌린 기사 번호(다시 보관하지 않음) */
  keep_ids?: number[];
}

export interface NoPublishDoc {
  title: string;
  originalTitle?: string | null;
  source?: string | null;
  url?: string | null;
}

function hostOf(url: string | null | undefined): string {
  try {
    return new URL(String(url || '')).hostname.replace(/^www\./i, '').toLowerCase();
  } catch {
    return '';
  }
}

export function noPublishHit(d: NoPublishDoc, rules: NoPublishRule[] = []): string | null {
  const full = d.originalTitle || d.title || '';
  const tail = titleTail(full);
  const body = tail ? full.slice(0, full.lastIndexOf(tail)) : full;
  const names = [d.source || '', tail, hostOf(d.url)].map((s) => s.trim()).filter(Boolean);
  for (const r of rules) {
    if (r.source && names.some((n) => new RegExp(r.source!, 'i').test(n))) return r.id;
    if (r.title && new RegExp(r.title, 'i').test(body)) return r.id;
  }
  return null;
}

export interface NoPublishSweep {
  checked: number;
  archived: Array<{ id: number; rule: string; title: string }>;
  error?: boolean;
}

/** 이미 실린 기사 가운데 규칙에 걸리는 것 → 보관층(몇 번 돌아도 같음). */
export async function sweepNoPublish(
  query: QueryFn,
  rules: NoPublishRule[] = [],
  cols: { deletedAt: boolean; archiveReason?: boolean },
): Promise<NoPublishSweep> {
  const out: NoPublishSweep = { checked: 0, archived: [] };
  if (!rules.length) return out;
  const scope = `source_type IS DISTINCT FROM 'broadcast' AND COALESCE(tier, 'publish') = 'publish' AND NOT (${keptAsIsSql()})`;
  try {
    const rows = (await query(
      `SELECT id, title, original_title, source, source_url FROM articles
        WHERE ${scope} AND NOT blocked${cols.deletedAt ? ' AND deleted_at IS NULL' : ''} ORDER BY id`,
    )) as Array<Record<string, any>>;
    for (const r of rows || []) {
      out.checked++;
      const rule = noPublishHit({ title: r.title || '', originalTitle: r.original_title, source: r.source, url: r.source_url }, rules);
      if (!rule || rules.some((x) => x.id === rule && (x.keep_ids || []).includes(Number(r.id)))) continue;
      const res = await query(
        `UPDATE articles SET tier = 'archive', updated_at = now()${setArchiveReason(cols.archiveReason, '$2')} WHERE id = $1 AND ${scope} RETURNING id`,
        cols.archiveReason ? [Number(r.id), rule] : [Number(r.id)],
      );
      if (returnedRows(res).length) out.archived.push({ id: Number(r.id), rule, title: String(r.title || '').slice(0, 120) });
    }
  } catch {
    out.error = true;
  }
  return out;
}
