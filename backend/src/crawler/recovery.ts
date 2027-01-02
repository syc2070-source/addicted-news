// ============================================================
// recovery.ts (NEWS-ADDICT-8 ■1 · 오너 결정 2027-01-01) — 회복 과정 기사는 「사건 · 고백은 싣지 않는다」 규칙에서 뺀다.
//  · 관문이 싣지 않기로 한 기사 가운데 제목이나 요약에 회복 낱말이 있는 것만 한 번 더 묻는다(하루 몇 건 · 호출 상한 안).
//  · 답 = recovery(회복 중인 사람의 이야기 · 회복 시설과 프로그램 · 치료와 지원 안내) | incident(검거 · 재판 · 연예인 고백 …) | other.
//  · recovery 만 싣고 분류를 회복 칸의 분류로 한다. 답을 못 받으면 저장하지 않고 다음 회차가 다시 본다.
//  · 낱말과 묻는 글은 분야 설정 gate.recovery.
// ============================================================
import { FieldProfile, fieldProfile } from './field_profile';
import { isIncidentReport } from './field_filter';
import { isQuestionTitle } from '../articles/home_fields';

export type RecoveryKind = 'recovery' | 'incident' | 'other';
/** 질문 하나 → JSON 하나(deepseek_summary.askDeepSeekJson 과 같은 꼴) */
export type AskFn = (system: string, user: string, keys: string[]) => Promise<Record<string, unknown> | null>;

/** 물음꼴 제목에 회복 과정을 뜻하는 말이 있는가를 보는 낱말 */
export function questionWords(p: FieldProfile = fieldProfile()): string {
  return [p.gate.recovery?.body_words, p.gate.recovery?.question_words].filter(Boolean).join('|');
}

/** 다시 물어볼 만한 글인가: 제목에 words · 또는 글에 body_words */
export function recoveryCandidate(title: string, body: string, p: FieldProfile = fieldProfile()): boolean {
  const r = p.gate.recovery;
  if (!r?.enabled) return false;
  // NEWS-ADDICT-9 ■4 마: 물음꼴 제목(「…치료를 받으면 면허가 취소되나요」)은 회복 과정을 뜻하는 말이 제목에 있을 때만 묻는다
  if (isQuestionTitle(title)) return new RegExp(questionWords(p), 'i').test(title || '');
  return new RegExp(r.words, 'i').test(title || '') || new RegExp(r.body_words, 'i').test((body || '').slice(0, 1500));
}

export async function askRecovery(title: string, body: string, ask: AskFn, p: FieldProfile = fieldProfile()): Promise<RecoveryKind | null> {
  const r = p.gate.recovery;
  if (!r) return null;
  const a = await ask(r.system, `제목: ${title}\n내용: ${(body || '').slice(0, 1500)}`, ['kind']);
  if (!a) return null;
  const k = String(a.kind ?? '').trim().toLowerCase();
  return k === 'recovery' || k === 'incident' ? k : 'other'; // 셋 밖의 답도 답이다(같은 줄을 끝없이 다시 묻지 않게)
}

/** 싣지 않기로 한 기사가 회복 과정 기사인가. room = 호출 몫이 남았나. null = 물어야 하는데 답을 못 받음. */
export async function isRecoveryStory(
  title: string, body: string, ask: AskFn, room: () => boolean = () => true, p: FieldProfile = fieldProfile(),
): Promise<boolean | null> {
  if (!recoveryCandidate(title, body, p)) return false;
  const kind = room() ? await askRecovery(title, body, ask, p) : null;
  return kind === null ? null : kind === 'recovery';
}

/**
 * 같은 사건 묶음의 대표를 따르지 않고 따로 판정할 기사인가(같은 사람의 사건 기사와 회복 기사가 한 묶음이 되는 일).
 *  · 대표가 안 실렸는데 이 제목에 회복 과정을 뜻하는 말(body_words · 좁은 쪽)이 있음 · 대표가 회복 기사로 실렸는데 이 제목은 사건임
 */
export function judgeApart(rep: { tier: string; category: string }, title: string, p: FieldProfile = fieldProfile()): boolean {
  const r = p.gate.recovery;
  if (!r?.enabled) return false;
  if (rep.tier !== 'publish') return new RegExp(r.body_words, 'i').test(title);
  return rep.category === recoveryCategory(p) && isIncidentReport(title);
}

/** 회복 칸의 분류 이름 */
export function recoveryCategory(p: FieldProfile = fieldProfile()): string {
  return p.gate.recovery?.category || p.categories.default;
}

/**
 * NEWS-ADDICT-9 ■4 마: 마땅한 분류가 없어 회복 분류로 떨어진 물음꼴 제목은 제목의 분야로 옮긴다.
 * 제목에 회복 과정을 뜻하는 말이 있거나 분야를 알 수 없으면 그대로.
 */
export function questionCategory(title: string, category: string, p: FieldProfile = fieldProfile()): string {
  const r = p.gate.recovery;
  if (!r || category !== recoveryCategory(p) || !isQuestionTitle(title) || new RegExp(questionWords(p), 'i').test(title)) return category;
  const hit = (p.news_fields?.rules || []).find((x) => r.question_category?.[x.key] && new RegExp(x.words, 'i').test(title));
  return hit ? r.question_category![hit.key] : category;
}
