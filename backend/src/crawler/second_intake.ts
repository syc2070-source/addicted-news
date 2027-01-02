// ============================================================
// second_intake.ts (NEWS-ADDICT-7 ■1) — 정오 수집을 거치지 않고 표에 바로 들어온 줄에도 같은 판정을 댄다.
//  · 가르는 법: raw_body · published_ts · source_grade 가 모두 빈 줄(docs/DATA_FOR_STATORY.md 7번). 지금 수집 코드가 넣는 줄은 source_grade 가 늘 있다.
//  · SINCE 앞의 901건은 읽지도 고치지도 않는다.
//  · 판정이 나기 전(judge_status 가 빈 줄)에는 공개 화면에 싣지 않는다(pendingSql — 읽는 쪽이 쓴다).
//  · 판정: 제외어 · 주제 거름 → 판정 호출(정오 수집과 같은 글 · 같은 층 결정) → 제목에 분야 낱말이 있는지.
//    이 길의 줄은 본문이 없고 짧은 요약뿐이라, 본문 한 자리에 분야 낱말이 스친 글을 요약이 분야 기사처럼 적어 놓는다 → 제목도 본다.
//  · 통과 = 실림 그대로 · 그 밖 = 보관(지움 0). 판정을 못 받으면 그대로 두고 다음 회차가 다시 묻는다.
// ============================================================
import { QueryFn, returnedRows } from './broadcast_episode';
import { decideTier } from './tier';
import { FieldProfile, fieldProfile } from './field_profile';
import { fieldMatcher } from '../articles/country_view';
import { hasFieldKeyword, isIncidentReport, negativeHit } from './field_filter';
import { spamPublisherOf } from './spam_publisher';
import { topicExcludeHit } from './topic_exclude';
import { SECOND_INTAKE_SINCE } from './kept_rows';
import { noPublishHit } from './no_publish';
import { setArchiveReason } from './schema_probe';
import type { Judgment } from './judge_article';
import { AskFn, isRecoveryStory, recoveryCategory } from './recovery';

/** judge_status 에 적는 값 */
export const INTAKE_PASSED = 'intake_passed';
export const INTAKE_ARCHIVED = 'intake_archived';

/** 정오 수집을 거치지 않은 줄(SINCE 뒤 · 방송 아님) */
export function secondIntakeSql(alias = ''): string {
  const a = alias ? `${alias}.` : '';
  return `${a}raw_body IS NULL AND ${a}published_ts IS NULL AND ${a}source_grade IS NULL AND ${a}created_at >= '${SECOND_INTAKE_SINCE}' ` +
    `AND ${a}source_type IS DISTINCT FROM 'broadcast'`;
}

/** 아직 판정이 없는 줄 — 공개 화면이 뺀다 */
export function pendingSql(alias = ''): string {
  const a = alias ? `${alias}.` : '';
  return `${secondIntakeSql(alias)} AND ${a}judge_status IS NULL`;
}

export interface IntakeRow {
  id: number;
  title: string;
  originalTitle?: string | null;
  summary: string | null;
  source: string | null;
  category: string | null;
  url?: string | null;
}

export interface IntakeDecision {
  /** null = 판정을 못 받음(그대로 둔다) */
  tier: 'publish' | 'archive' | null;
  reason: string | null;
  /** NEWS-ADDICT-8 ■1: 회복 과정 기사로 되살릴 때 바꿀 분류 */
  category?: string;
}

/** 제목에 분야 낱말이 있나 — 나라별 화면의 분야 낱말(news_fields)이나 핵심 낱말(keywords.core). */
export function titleOnTopic(title: string, p: FieldProfile = fieldProfile()): boolean {
  // 분야 낱말이 아닌 쓰임은 먼저 지운다(설정 — 「디지털 안전망」 「디지털 전환」의 디지털)
  const ignore = p.gate.second_intake_title_ignore;
  const t = (title || '').toLowerCase().replace(ignore ? new RegExp(ignore, 'g') : /$^/, ' ');
  const rules = p.news_fields?.rules ?? [];
  if (fieldMatcher(rules, p.news_fields?.ignore)(t, '').length) return true;
  return (p.keywords.core ?? []).some((w) => t.includes(w.toLowerCase()));
}

/** 제목과 요약의 제외어: 제목은 모두 · 요약은 설정이 고른 꼴(일산화탄소 · 식품으로 탈이 난 일 …)만 — 요약에 「다이어트」가 스친 약물 기사를 떨어뜨리지 않게. */
function excludedWord(title: string, body: string, p: FieldProfile): boolean {
  if (negativeHit(title, '') !== null) return true;
  const hit = negativeHit('', body);
  const only = p.gate.second_intake_body_negatives;
  return hit !== null && !!only && new RegExp(only).test(hit.replace(/\s/g, ''));
}

/** 호출 없이 정해지는 것(스팸 출처 · 제외어 · 주제 거름). 정해지지 않으면 null. */
export function preDecision(r: IntakeRow, p: FieldProfile = fieldProfile()): IntakeDecision | null {
  const title = r.originalTitle || r.title;
  const body = r.summary || '';
  if (spamPublisherOf(title, r.source, p.sources.spam_publishers?.names ?? [])) return { tier: 'archive', reason: 'spam_publisher' };
  if (!hasFieldKeyword(`${r.title} ${title}`, body) || excludedWord(r.title, body, p)) return { tier: 'archive', reason: 'field_keywords' };
  const ex = topicExcludeHit(r.title, body.slice(0, 600), p.gate.topic_exclude ?? []);
  const never = ex ?? noPublishHit({ title: r.title, originalTitle: r.originalTitle, source: r.source, url: r.url }, p.gate.no_publish);
  return never ? { tier: 'archive', reason: never } : null;
}

/** 판정 → 층. 정오 수집의 층 결정(decideTier)을 그대로 쓰되, 거부도 지우지 않고 보관으로 둔다. */
export function decideIntake(r: IntakeRow, j: Judgment, p: FieldProfile = fieldProfile()): IntakeDecision {
  const d = decideTier(j, {
    keywordIncident: isIncidentReport(r.title), hasKeyword: hasFieldKeyword(r.title, r.summary || ''), gate: p.gate,
  });
  if (d.reason === 'judgment_missing') return { tier: null, reason: d.reason };
  // 주제가 맞고 사건이 아니라는 답이면 두 가지는 떨어뜨리지 않는다 —
  // ① 본문이 없어 확신만 보통인 것 ② 제목에 「투약」 「징역」 같은 낱말이 있어도 확신이 높은 것(법을 풀이하는 글)
  const fits = j.categoryFit === true && j.isIncident === false;
  const kept = fits && (isIncidentReport(r.title) ? j.confidence === 'high' : j.confidence === 'medium');
  if (d.tier !== 'publish' && !kept) return { tier: 'archive', reason: d.reason };
  if (!titleOnTopic(r.title, p)) return { tier: 'archive', reason: 'title_off_topic' };
  return { tier: 'publish', reason: null };
}

export type JudgeFn = (title: string, body: string, category: string, note: string) => Promise<Judgment>;

/** ask 가 있으면 보관으로 가는 줄을 회복 과정 기사인지 한 번 더 묻는다(NEWS-ADDICT-8 ■1 · recovery.ts). */
export async function judgeIntake(r: IntakeRow, judge: JudgeFn, p: FieldProfile = fieldProfile(), ask?: AskFn, room?: () => boolean): Promise<IntakeDecision> {
  const pre = preDecision(r, p);
  if (pre) return pre;
  const d = decideIntake(r, await judge(r.title, r.summary || r.title, r.category || '', p.gate.second_intake_note ?? ''), p);
  if (d.tier !== 'archive' || !ask) return d;
  const story = await isRecoveryStory(r.title, r.summary || '', ask, room, p);
  if (story === null) return { tier: null, reason: 'recovery_unanswered' }; // 답을 못 받음 → 다음 회차가 다시
  if (!story) return d;
  return { tier: 'publish', reason: null, category: recoveryCategory(p) };
}

export interface IntakeSweep {
  checked: number;
  passed: number[];
  archived: number[];
  /** 판정을 못 받아 다음 회차로 넘긴 수(그동안 싣지 않는다) */
  waiting: number;
  error?: boolean;
}

/** 한 회차에 판정하는 가장 많은 수 · 한꺼번에 묻는 수 */
export const INTAKE_MAX = 200;
const INTAKE_LANES = 6;
/** 수집 맨 앞에서 쓰는 가장 많은 호출(하루 상한 400 가운데 · 보통 날 수집이 쓰는 수는 50~120) */
export const INTAKE_FIRST_CALLS = 120;
/** 수집 맨 앞 판정의 시간 한도 — 넘으면 나머지는 끝에서 */
export const INTAKE_FIRST_MS = 8 * 60 * 1000;

/**
 * 판정 없는 줄을 읽어 판정하고 층과 표시를 적는다. 적을 때도 같은 조건을 다시 댄다(901건 · 그 사이 바뀐 줄은 안 건드림).
 * room = 호출 몫이 남았나(하루 상한). 남지 않으면 나머지는 다음 회차가 본다.
 */
export async function sweepSecondIntake(
  query: QueryFn,
  judge: JudgeFn,
  opts: { deletedAt: boolean; archiveReason?: boolean; room?: () => boolean; max?: number; profile?: FieldProfile; ask?: AskFn },
): Promise<IntakeSweep> {
  const out: IntakeSweep = { checked: 0, passed: [], archived: [], waiting: 0 };
  let stop = false;
  try {
    const rows = (await query(
      `SELECT id, title, original_title, summary, source, source_url, category FROM articles
        WHERE ${pendingSql()} AND COALESCE(tier, 'publish') = 'publish' AND blocked = false${opts.deletedAt ? ' AND deleted_at IS NULL' : ''}
        ORDER BY id ASC LIMIT $1`,
      [opts.max ?? INTAKE_MAX],
    )) as Array<Record<string, any>>;
    out.checked = rows.length;
    const queue = rows.slice();
    const lane = async () => {
      for (let r = queue.shift(); r && !stop; r = queue.shift()) {
        const row: IntakeRow = {
          id: Number(r.id), title: r.title || '', originalTitle: r.original_title, summary: r.summary, source: r.source, category: r.category, url: r.source_url,
        };
        const pre = preDecision(row, opts.profile);
        const d = pre ?? (opts.room && !opts.room() ? null : await judgeIntake(row, judge, opts.profile, opts.ask, opts.room));
        if (!d || !d.tier) { out.waiting++; continue; }
        const done = returnedRows<{ id: number }>(await query(
          `UPDATE articles SET tier = $2, judge_status = $3, category = COALESCE($4, category), updated_at = now()${setArchiveReason(opts.archiveReason, '$5')} WHERE id = $1 AND ${pendingSql()} RETURNING id`,
          [row.id, d.tier, d.tier === 'publish' ? INTAKE_PASSED : INTAKE_ARCHIVED, d.category ?? null, ...(opts.archiveReason ? [d.tier === 'archive' ? d.reason : null] : [])],
        ));
        if (done.length) (d.tier === 'publish' ? out.passed : out.archived).push(row.id);
      }
    };
    // 한 줄기가 표에 쓰다 실패하면 나머지도 새로 묻지 않는다
    await Promise.all(Array.from({ length: INTAKE_LANES }, () => lane().catch((e) => { stop = true; throw e; })));
  } catch {
    out.error = true;
  }
  return out;
}
