// ============================================================
// keyword_archive.ts (NEWS-ADDICT-1 ■1) — 낱말만 스친 기사를 보관층으로(LLM 0 · 앞으로 들어올 기사만 · 지움 0).
//  figurative_only = 분야의 홑 낱말(설정 word)이 빗댄 꼴(바로 뒤 figurative_after: ~성 · ~적 · ~됐다 …)로만 나오고 다른 분야 낱말이 하나도 없다.
//  body_once       = 센 낱말(strong)이 제목에 없고 본문에 한 자리만 있다.
// 글 = 제목 + 본문 앞 body_chars 자(저장하는 raw_body 와 같은 길이 — 잰 것과 도는 것이 같게).
// 규칙마다 enabled 가 true 일 때만 돈다(분야 설정 gate.keyword_archive · 없으면 끔).
// ============================================================
import { fieldProfile } from './field_profile';
import type { FieldProfile } from './field_profile';
import {
  contextKeywordHit,
  strongHit,
  strongKeywordList,
} from './field_filter';

export type KeywordArchiveConfig = NonNullable<
  FieldProfile['gate']['keyword_archive']
>;
export type KeywordArchiveRuleId = 'figurative_only' | 'body_once';

const DEFAULT_BODY_CHARS = 6000;

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** 낱말이 나오는 자리 [시작, 끝) 전부 — 맞춤 규칙은 field_filter.textHasKeyword 와 같다(한글·구문 = 부분문자열 · 영문 한 낱말 = 낱말 경계). */
export function spansOf(
  text: string,
  keyword: string,
): Array<[number, number]> {
  const key = (keyword || '').toLowerCase().trim();
  const out: Array<[number, number]> = [];
  if (!key) return out;
  // eslint-disable-next-line no-control-regex
  if (/[^\u0000-\u007f]/.test(key) || key.includes(' ')) {
    let i = text.indexOf(key);
    while (i !== -1) {
      out.push([i, i + key.length]);
      i = text.indexOf(key, i + 1);
    }
    return out;
  }
  const re = new RegExp(
    `(^|[^a-z0-9])(${escapeRegex(key)})(?=[^a-z0-9]|$)`,
    'gi',
  );
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    const start = m.index + m[1].length;
    out.push([start, start + key.length]);
    re.lastIndex = start + 1;
  }
  return out;
}

/** 겹치는 자리를 하나로(긴 낱말 안의 짧은 낱말 — 「전자담배」 안의 「담배」는 한 자리). */
function mergedCount(spans: Array<[number, number]>): number {
  const s = [...spans].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  let n = 0;
  let end = -1;
  for (const [a, b] of s) {
    if (a >= end) n++;
    end = Math.max(end, b);
  }
  return n;
}

function bodyOf(body: string, cfg: KeywordArchiveConfig): string {
  const chars =
    Number(cfg.body_chars) > 0 ? Number(cfg.body_chars) : DEFAULT_BODY_CHARS;
  return (body || '').slice(0, chars);
}

/** 센 낱말이 본문(글 text)에 나오는 자리 — 조건부 낱말(금주)은 조건을 채울 때만 센다. */
function strongSpans(
  title: string,
  body: string,
  text: string,
): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  for (const { key, context } of strongKeywordList()) {
    const sp = spansOf(text, key);
    if (!sp.length) continue;
    if (context && !contextKeywordHit(title, body, key, context)) continue;
    out.push(...sp);
  }
  return out;
}

/** 규칙 2: 홑 낱말(word)이 빗댄 꼴로만 나오고 다른 분야 낱말(다른 strong · 묶음 낱말 · field_words_extra)이 없다. */
export function figurativeOnly(
  title: string,
  body: string,
  cfg: KeywordArchiveConfig,
  p: FieldProfile = fieldProfile(),
): boolean {
  const f = cfg.figurative_only;
  const word = String(f?.word || '')
    .toLowerCase()
    .trim();
  const after = (f?.figurative_after || [])
    .map((s) => String(s || '').toLowerCase())
    .filter(Boolean);
  if (!word || !after.length) return false;
  const b = bodyOf(body, cfg);
  const text = `${title || ''} ${b}`.toLowerCase();
  const occ = spansOf(text, word);
  if (!occ.length) return false;
  if (!occ.every(([, end]) => after.some((s) => text.startsWith(s, end))))
    return false;
  // 다른 분야 낱말: 센 낱말(홑 낱말 빼고) — 홑 낱말을 품은 긴 낱말도 여기서 걸린다
  for (const { key, context } of strongKeywordList()) {
    if (key === word || !spansOf(text, key).length) continue;
    if (context && !contextKeywordHit(title, b, key, context)) continue;
    return false;
  }
  const groups = Object.entries(p.keywords.groups || {})
    .filter(([k, v]) => !k.startsWith('_') && Array.isArray(v))
    .flatMap(([, v]) => v as string[]);
  const others = [...groups, ...(f?.field_words_extra || [])];
  return !others.some((w) => spansOf(text, w).length > 0);
}

/** 규칙 3: 센 낱말이 제목에 없고 본문에 한 자리만. */
export function bodyOnce(
  title: string,
  body: string,
  cfg: KeywordArchiveConfig,
): boolean {
  if (strongHit(title, '') !== null) return false;
  const b = bodyOf(body, cfg);
  if (!b.trim()) return false;
  return mergedCount(strongSpans(title, b, b.toLowerCase())) === 1;
}

/** 재기용: enabled 와 상관없이 두 규칙을 댄다. */
export function keywordArchiveProbe(
  title: string,
  body: string,
  cfg: KeywordArchiveConfig,
  p: FieldProfile = fieldProfile(),
): Record<KeywordArchiveRuleId, boolean> {
  return {
    figurative_only: figurativeOnly(title, body, cfg, p),
    body_once: bodyOnce(title, body, cfg),
  };
}

/** 켜진 규칙 가운데 처음 걸린 것(없으면 null). 본문이 없으면(Statory 초록 · 방송) 대지 않는다. */
export function keywordArchiveHit(
  title: string,
  body: string | null | undefined,
  p: FieldProfile = fieldProfile(),
): KeywordArchiveRuleId | null {
  const cfg = p.gate.keyword_archive;
  if (!cfg || !body || !body.trim()) return null;
  if (
    cfg.figurative_only?.enabled === true &&
    figurativeOnly(title, body, cfg, p)
  )
    return 'figurative_only';
  if (cfg.body_once?.enabled === true && bodyOnce(title, body, cfg))
    return 'body_once';
  return null;
}
