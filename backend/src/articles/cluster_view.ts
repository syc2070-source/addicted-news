// ============================================================
// cluster_view.ts (NEWS-Q3 ■2·■3) — 공개 목록을 사건 묶음 단위로 접는 순수 함수들.
//  · 목록 = 묶음마다 대표 1건 + 「같은 소식 N건」(clusterMembers) · 묶음 자리 = 그 묶음의 가장 새 기사 자리
//  · TOP = 72시간 안 묶음을 cluster_size 큰 순(동률 = 대표 source_grade → 새 보도) · 72시간 안 기사가 없으면 7일로 넓힘
// ============================================================
import { ClusterInfo, gradeRank } from '../crawler/event_cluster';
import { isSameArticle } from '../crawler/dedup';
import { pendingSql } from '../crawler/second_intake';
import { fieldProfile } from '../crawler/field_profile';
import { ScaleValue, groupScale } from '../crawler/article_scale';

export type GroupMode = 'cluster' | 'none';

export function parseGroup(value?: string): GroupMode {
  return value === 'none' ? 'none' : 'cluster';
}

/** 묶음 펼침에 보이는 매체별 한 줄. */
export interface LightRow {
  id: number;
  title: string;
  source: string;
  sourceUrl: string;
  publishedAt: string;
  publishedTs: Date | null;
  sourceGrade: string | null;
  category?: string | null;
  ts: number;
  /** NEWS-Q21 ■1: 요약이 있고 위젯 글이 아님(isTopSummaryOk) · false 면 TOP 에 보일 기사가 못 됨 · 모르면 undefined(옛 꼴) */
  summaryOk?: boolean;
  /** NEWS-ADDICT-4 ■2: 사안의 크기(요약 호출의 답) · 답이 없으면 null */
  scale?: ScaleValue | null;
  /** NEWS-ADDICT-4 ■2: 이 글이 되풀이해 쓰는 긴 낱말(repeatedTerms) — 묶이지 않은 같은 사안을 알아보는 데 쓴다 */
  terms?: string[];
  /** NEWS-ADDICT-7 ■4: 화면에 보일 매체 이름(source 는 저장된 값 그대로 · 묶음 셈에 쓴다) */
  outlet?: string;
}

export interface Group {
  key: string;
  /** 이 목록(걸러진 것) 안의 묶음 기사 — 목록 순서대로 */
  ids: number[];
  info: ClusterInfo | null;
}

/** 순서 있는 id 목록 → 묶음(처음 나온 자리 유지). 묶음 정보가 없거나 1건이면 혼자. */
export function groupIds(ids: number[], index: Map<number, ClusterInfo>): Group[] {
  const out: Group[] = [];
  const at = new Map<string, Group>();
  for (const id of ids) {
    const info = index.get(id);
    const key = info && info.size > 1 ? `c${info.clusterId}` : `a${id}`;
    const g = at.get(key);
    if (g) g.ids.push(id);
    else {
      const ng: Group = { key, ids: [id], info: info && info.size > 1 ? info : null };
      at.set(key, ng);
      out.push(ng);
    }
  }
  return out;
}

/** 묶음에서 목록에 보일 기사: 대표가 이 목록 안에 있으면 대표, 아니면 목록에서 처음 나온 기사. */
export function shownId(g: Group): number {
  if (g.info && g.ids.includes(g.info.representativeId)) return g.info.representativeId;
  return g.ids[0];
}

/**
 * 묶음의 나머지 기사(보도 시각 순 · 보이는 기사 뺌).
 * NEWS-Q6 ■2: 같은 기사 두 번(정규화 URL · 같은 매체 24h 닮은 제목)은 앞 것 하나만 보인다(지움 0 · 접기만).
 */
export function membersOf(info: ClusterInfo | null, shown: number, light: Map<number, LightRow>, max = 20): LightRow[] {
  if (!info) return [];
  const kept: LightRow[] = [];
  const shownRow = light.get(shown);
  const asNear = (r: LightRow) => ({ title: r.title, source: r.source, url: r.sourceUrl, ts: r.ts });
  for (const id of info.memberIds) {
    if (id === shown) continue;
    const r = light.get(id);
    if (!r) continue;
    const me = asNear(r);
    if ((shownRow && isSameArticle(asNear(shownRow), me)) || kept.some((k) => isSameArticle(asNear(k), me))) continue;
    kept.push(r);
    if (kept.length >= max) break;
  }
  return kept.map((r) => (r.outlet === undefined || r.outlet === r.source ? r : { ...r, source: r.outlet }));
}

export interface TopPick {
  id: number;
  size: number;
  window: '72h' | '7d';
}

/**
 * TOP 고르기: 창(72h → 없으면 7d) 안 보도된 기사들을 묶음으로 모아 cluster_size 큰 순 → 대표 등급 → 새 보도.
 * light = 최근 7일 공개 기사(보도 시각 포함).
 */
export function rankTop(
  light: Map<number, LightRow>,
  index: Map<number, ClusterInfo>,
  now: number,
  take = 3,
): TopPick[] {
  for (const [window, hours] of [['72h', 72], ['7d', 24 * 7]] as const) {
    const since = now - hours * 3600 * 1000;
    const inWin = [...light.values()].filter((r) => Number.isFinite(r.ts) && r.ts >= since && r.ts <= now + 3600 * 1000);
    if (!inWin.length) continue;
    const byKey = new Map<string, { rep: LightRow; size: number; newest: number }>();
    for (const r of inWin) {
      const info = index.get(r.id);
      const key = info && info.size > 1 ? `c${info.clusterId}` : `a${r.id}`;
      const repRow = info && info.size > 1 ? light.get(info.representativeId) || r : r;
      const cur = byKey.get(key);
      if (cur) cur.newest = Math.max(cur.newest, r.ts);
      else byKey.set(key, { rep: repRow, size: info?.size || 1, newest: r.ts });
    }
    return [...byKey.values()]
      .sort((a, b) => b.size - a.size || gradeRank(a.rep.sourceGrade) - gradeRank(b.rep.sourceGrade) || b.newest - a.newest)
      .slice(0, take)
      .map((g) => ({ id: g.rep.id, size: g.size, window }));
  }
  return [];
}

/**
 * NEWS-Q18 ■3(오너 결정 10-26): TOP 무게 규칙 — 상수는 분야 설정 top_rank(코드 변경 없이 조정).
 * 묶음 점수 = 전국 매체(묶음 안 한 곳이라도) + 기관 발표(묶음 안 제목 핵심어 · 출처 등급 institution/academic) + 지역 캠페인·홍보(보이는 제목) +
 *   같은 소식 건수(per_report × (묶음 수 − 1) · 상한 report_cap) + 제목 분야 핵심어 없음(off_topic_penalty · NEWS-Q19 ■3).
 *   동점 = 기관 수 → 최신 → 묶음 큰 것(NEWS-Q22 ■2) · 같은 사건 다른 묶음은 한 자리(NEWS-Q22 ■1 sameEvent). 창 72시간 · 묶음이 take 보다 적으면 7일.
 */
export interface TopRule {
  national_sources: string[];
  national_bonus: number;
  institution_words: string[];
  /** NEWS-Q20 ■2: 이름 뒤에 붙어 쓰이는 기관 낱말(「…의학회」 · 「…연구팀」) — 낱말 경계 없이 부분 맞춤 */
  institution_suffix_words?: string[];
  /** NEWS-Q22 ■1: 산하기관 · 줄임말 → 모기관(열쇠도 기관 낱말로 맞춤 · 짝 · 기관 수는 모기관 이름으로) */
  institution_parents?: Record<string, string>;
  institution_bonus: number;
  local_words: string[];
  /** 제목에 맞으면 지역(정규식 · 예: 머리 「OO군,」) */
  local_patterns?: string[];
  local_penalty: number;
  per_report: number;
  report_cap: number;
  /** NEWS-Q19 ■3: 묶음 제목(「 - 매체」 꼬리 뺌) 어디에도 topic_words 가 없으면 더함(예: -1) · 없거나 0 · topic_words 가 비면 끔 */
  off_topic_penalty?: number;
  /** 분야 핵심어(소문자 · field_profile topicTitleWords) — 설정 파일이 아니라 부르는 쪽이 채움 */
  topic_words?: string[];
  /** NEWS-ADDICT-3 ■3 첫째: 같은 사안을 다룬 서로 다른 매체 수가 많은 것이 위(받아 실은 같은 제목은 한 매체) · false 면 옛 차례(점수 먼저) */
  outlet_first?: boolean | 'all' | 'national' | 'score' | 'national_score';
  /** NEWS-ADDICT-3 ■3 둘째: 한 기관의 행사 알림(보이는 제목의 낱말) — enabled 면 아래로 · min_outlets 이상 매체가 다루면 알림으로 치지 않음 */
  event_notice?: EventNoticeRule;
  /**
   * NEWS-ADDICT-4 ■2: 전국 사안만 — 'scale' = 묶음의 크기가 전국 사안인 것만 · 'outlets' = 전국 매체 2곳 이상이 다룬 것만(크기를 둘 자리가 없을 때).
   * 켜져 있으면 최근 7일에서 고르고, 차례 = 전국 매체 수 → 새 것. 모자라면 있는 만큼만(0 이면 빈 목록).
   */
  national_only?: 'scale' | 'outlets';
  /** NEWS-ADDICT-5 ■5: 전국 매체가 이 수만큼은 다룬 일만 · 보일 기사도 전국 매체의 것(해외 매체 기사 0) */
  national_outlet_min?: number;
  /** 되풀이되어도 사안을 가르지 못하는 흔한 긴 낱말(repeatedTerms 가 뺀다) */
  common_terms?: string[];
  /** 빗댄 말 앞에 오는 꼴(정규식) — 「○○계의 △△」의 △△는 분야 낱말로 치지 않는다(national_only 일 때) */
  figurative_before?: string;
}

export interface EventNoticeRule {
  enabled: boolean;
  words: string[];
}

/** 매체 이름: 모음 사이트(구글 · 포털)로 들어온 기사는 제목 끝 「 - 매체」, 아니면 source. */
export function outletNameOf(r: Pick<LightRow, 'source' | 'title'>): string {
  const tail = titleOutlet(r.title);
  return squashName(tail || r.source);
}

/** 제목 몸(「 - 매체」 꼬리 · 머리 [태그] 뺌 · 글자와 숫자만 · 소문자) — 받아 실은 같은 기사를 알아보는 데 쓴다. */
export function titleBody(title: string): string {
  const tail = titleOutlet(title);
  let t = tail ? title.slice(0, title.length - tail.length - 3) : String(title || '');
  while (TITLE_TAG.test(t)) t = t.replace(TITLE_TAG, '');
  return t.toLowerCase().replace(/[^가-힣a-z0-9]/g, '');
}

/**
 * NEWS-ADDICT-3 ■3 첫째: 묶음을 다룬 서로 다른 매체의 수.
 * 같은 매체의 기사 여럿은 하나 · 제목 몸이 글자까지 같은 기사들(통신사 기사를 받아 실은 것)도 한 매체로 센다.
 */
export function outletCountOf(rows: Pick<LightRow, 'source' | 'title'>[]): number {
  const parent = new Map<string, string>();
  const find = (k: string): string => {
    let r = k;
    while (parent.get(r) !== r) r = parent.get(r)!;
    return r;
  };
  const join = (a: string, b: string) => {
    for (const k of [a, b]) if (!parent.has(k)) parent.set(k, k);
    parent.set(find(a), find(b));
  };
  for (const r of rows) {
    const o = `o:${outletNameOf(r)}`;
    const body = titleBody(r.title);
    join(o, body ? `t:${body}` : o);
  }
  const roots = new Set<string>();
  for (const k of parent.keys()) if (k.startsWith('o:')) roots.add(find(k));
  return roots.size;
}

/** NEWS-ADDICT-3 ■3 둘째: 보이는 제목(「 - 매체」 꼬리 뺌)에 행사 알림 낱말이 있는가. 규칙이 없으면 false(enabled 는 부르는 쪽이 본다). */
export function isEventNotice(title: string, rule?: EventNoticeRule): boolean {
  if (!rule || !rule.words || !rule.words.length) return false;
  const tail = titleOutlet(title);
  const t = tail ? title.slice(0, title.length - tail.length - 3) : String(title || '');
  return rule.words.some((w) => w && t.includes(w));
}

export interface TopScore {
  national: boolean;
  institution: boolean;
  local: boolean;
  offTopic: boolean;
  reports: number;
  score: number;
}

export interface WeightedPick extends TopPick {
  score: TopScore;
  newest: number;
  /** NEWS-Q20 ■2: 사건 열쇠(eventKey) — TOP 에 같은 열쇠는 한 자리 */
  event: string;
  /** NEWS-Q22 ■1·■2: 묶음 제목의 기관(모기관 이름) — 같은 사건 짝 · 동점 깨기(기관 수) */
  institutions: string[];
  /** NEWS-Q22 ■1: 같은 사건이라 이 자리에 빠진 다른 묶음의 보일 기사 id */
  sameEventIds: number[];
  /** NEWS-ADDICT-3 ■3: 서로 다른 매체 수(outletCountOf) · 행사 알림인가(규칙이 켜져 있을 때만 true) */
  outlets?: number;
  /** 그 가운데 전국 매체(national_sources) 수 */
  nationalOutlets?: number;
  notice?: boolean;
}

const OPINION = /^\s*\[(사설|칼럼|기고|시론|오피니언)\]/;

function squashName(s: string): string {
  return String(s || '').toLowerCase().replace(/[\s·.()\-_]/g, '');
}

/** 제목 끝 「 - 매체」 꼬리(구글뉴스 · 매체 이름이 source 에 없을 때) */
function titleOutlet(title: string): string {
  const t = String(title || '');
  const i = t.lastIndexOf(' - ');
  return i > 0 && t.length - i - 3 <= 30 ? t.slice(i + 3) : '';
}

export function isNationalRow(r: Pick<LightRow, 'source' | 'title'>, names: ReadonlySet<string>): boolean {
  return names.has(squashName(r.source)) || names.has(squashName(titleOutlet(r.title)));
}

const WORD_CHAR = /[가-힣A-Za-z0-9]/;

/**
 * NEWS-Q20 ■2(Q19 판정 ⑤): 낱말 경계 맞춤 — 바로 앞 글자가 한글 · 영문 · 숫자가 아니어야(「예방교육부터」의 「교육부」 ✗ · 「보건복지부」의 「복지부」 ✗).
 * 뒤는 조사가 붙으므로 열어 둠 · 다만 영문 낱말은 뒤도 영문이 아니어야(「WHOLE」의 「WHO」 ✗) · 「…부」 바로 뒤 「터」는 조사 「부터」라 ✗.
 */
export function hasWordAt(text: string, word: string): boolean {
  if (!word) return false;
  const t = String(text || '');
  for (let i = t.indexOf(word); i >= 0; i = t.indexOf(word, i + 1)) {
    if (i > 0 && WORD_CHAR.test(t[i - 1])) continue;
    const next = t[i + word.length] || '';
    if (/[A-Za-z]$/.test(word) && /[A-Za-z]/.test(next)) continue;
    if (word.endsWith('부') && next === '터') continue;
    return true;
  }
  return false;
}

/** NEWS-Q20 ■2: 한 사건 한 자리 — 사건 열쇠 = 묶음 id(2건 이상 묶음) · 아니면 기사 id */
export function eventKey(id: number, index: Map<number, ClusterInfo>): string {
  const info = index.get(id);
  return info && info.size > 1 ? `c${info.clusterId}` : `a${id}`;
}

/** NEWS-Q22 ■1: 기관 사전 = institution_words + 모기관 연결의 열쇠(산하기관 · 줄임말) */
export function institutionNames(rule: Pick<TopRule, 'institution_words' | 'institution_parents'>): string[] {
  return [...new Set([...rule.institution_words, ...Object.keys(rule.institution_parents || {})])];
}

/** NEWS-Q22 ■1: 묶음 제목들에 나온 기관(모기관 이름 · 낱말 경계 · 사설·칼럼 제외 · 학회·연구팀 같은 suffix 는 이름이 아니라 뺌) */
export function institutionsOf(rows: Pick<LightRow, 'title'>[], rule: Pick<TopRule, 'institution_words' | 'institution_parents'>): string[] {
  const parents = rule.institution_parents || {};
  const out = new Set<string>();
  for (const r of rows) {
    const t = r.title || '';
    if (OPINION.test(t)) continue;
    for (const w of institutionNames(rule)) if (hasWordAt(t, w)) out.add(parents[w] || w);
  }
  return [...out].sort();
}

const TITLE_TAG = /^\s*(\[[^\]]{1,12}\]|【[^】]{1,12}】|<[^>]{1,12}>)\s*/;
const TITLE_STOP = new Set(['단독', '속보', '종합', '기자', '뉴스', '사진', '포토', '영상', '인터뷰']);
// 낱말 끝 조사(긴 것 먼저) — 떼고 두 글자 이상 남을 때만
const PARTICLES = ['에서는', '으로는', '에게서', '까지', '부터', '에서', '에게', '으로', '에는', '과의', '와의', '은', '는', '이', '가', '을', '를', '의', '에', '와', '과', '도', '로', '만'];

/** NEWS-Q22 ■1: 제목 명사(대강) — 「 - 매체」 꼬리 · 머리 [태그] 뺌 · 한글/영문/숫자 덩어리 · 끝 조사 뗌 · 두 글자 이상 · 숫자로 시작 ✗ · 기관 낱말이 든 덩어리 ✗ */
export function titleNouns(title: string, rule: Pick<TopRule, 'institution_words' | 'institution_parents'>): string[] {
  const tail = titleOutlet(title);
  let t = tail ? title.slice(0, title.length - tail.length - 3) : String(title || '');
  while (TITLE_TAG.test(t)) t = t.replace(TITLE_TAG, '');
  const inst = institutionNames(rule);
  const out = new Set<string>();
  for (const raw of t.split(/[^가-힣A-Za-z0-9]+/)) {
    let w = raw.toLowerCase();
    if (/^[가-힣]+$/.test(w)) {
      const p = PARTICLES.find((x) => w.endsWith(x) && w.length - x.length >= 2);
      if (p) w = w.slice(0, w.length - p.length);
    }
    if (w.length < 2 || /^[0-9]/.test(w) || TITLE_STOP.has(w)) continue;
    if (inst.some((x) => w.includes(x.toLowerCase()))) continue;
    out.add(w);
  }
  return [...out];
}

const KST_DAY = (ts: number) => Math.floor((ts + 9 * 3600 * 1000) / (24 * 3600 * 1000));

export interface EventSig {
  institutions: string[];
  nouns: string[];
  newest: number;
}

/**
 * NEWS-Q22 ■1(CTO 결정): 두 묶음이 같은 사건 = 기관 하나 이상 같음(모기관 이름) + 가장 새 보도 KST 날짜 ±1 + 보이는 제목 명사(기관 낱말 제외) 겹침 2 이상.
 * 기관 하나로만 보면 같은 부처의 다른 사건까지 묶이므로 제목 명사를 함께 봄.
 */
export function sameEvent(a: EventSig, b: EventSig): boolean {
  if (!a.institutions.some((w) => b.institutions.includes(w))) return false;
  if (Math.abs(KST_DAY(a.newest) - KST_DAY(b.newest)) > 1) return false;
  return a.nouns.filter((w) => b.nouns.includes(w)).length >= 2;
}

/** NEWS-Q22 ■2(CTO 결정): 동점 깨기 = 점수 → 기관 수 많은 것(B) → 최신(C) → 묶음 큰 것(A · 옛 순서) */
export function compareTopPicks(
  a: { score: TopScore; institutions: string[]; newest: number; size: number },
  b: { score: TopScore; institutions: string[]; newest: number; size: number },
): number {
  return b.score.score - a.score.score || b.institutions.length - a.institutions.length || b.newest - a.newest || b.size - a.size;
}

/**
 * NEWS-ADDICT-4 ■2: 제목과 요약에 두 번 넘게 나오는 네 글자 이상의 낱말(끝 조사 뗌) — 「유사니코틴」 · 「도박사이트」처럼 사안을 가리키는 말.
 * 기관 이름과 설정의 흔한 말(common_terms)은 뺀다. 요약이 저마다 달라 묶음(cluster)이 갈린 같은 사안을 한 자리로 모으는 데만 쓴다.
 */
export function repeatedTerms(title: string, summary: string | null | undefined, rule: Pick<TopRule, 'institution_words' | 'institution_parents' | 'common_terms'>): string[] {
  const inst = institutionNames(rule);
  const common = new Set(rule.common_terms || []);
  const n = new Map<string, number>();
  for (const raw of `${title} ${summary || ''}`.split(/[^가-힣]+/)) {
    const p = PARTICLES.find((x) => raw.endsWith(x) && raw.length - x.length >= 2);
    const w = p ? raw.slice(0, raw.length - p.length) : raw;
    if (w.length < 4 || common.has(w) || inst.some((x) => w.includes(x))) continue;
    n.set(w, (n.get(w) || 0) + 1);
  }
  const out = [...n].filter(([, c]) => c >= 2).map(([w]) => w);
  // 제목의 큰 금액(1천억 원 이상)도 사안을 가리킨다: 「1조 4천억」 · 「1조4천억」 · 「1조4000억」 = 14000
  for (const m of title.matchAll(/(?:(\d+)\s*조\s*)?(?:(\d[\d,]*)\s*(천)?\s*억)?/g)) {
    const v = Number(m[1] || 0) * 10000 + Number((m[2] || '0').replace(/,/g, '')) * (m[3] ? 1000 : 1);
    if (v >= 1000) out.push(`${v}억`);
  }
  return out;
}

export function scoreTopGroup(rows: LightRow[], shown: LightRow, size: number, rule: TopRule): TopScore {
  const names = new Set(rule.national_sources.map(squashName));
  const anyWord = (t: string, words: string[]) => words.some((w) => w && t.includes(w));
  const national = rows.some((r) => isNationalRow(r, names));
  // 리뷰(Q18): 사설 · 칼럼 · 기고는 기관 발표로 치지 않음 · NEWS-Q20 ■2: 기관 낱말은 낱말 경계로(hasWordAt)
  // NEWS-Q22 ■1: 모기관 연결 열쇠(산하기관)는 가산에 안 씀 — 재생 10-15~28 에서 「마약퇴치운동본부 ○○지부 캠페인」 4편이 −2 → +2 로 TOP 에 듦
  const institution = rows.some(
    (r) =>
      !OPINION.test(r.title || '') &&
      (rule.institution_words.some((w) => hasWordAt(r.title || '', w)) ||
        anyWord(r.title || '', rule.institution_suffix_words || []) ||
        r.sourceGrade === 'institution' ||
        r.sourceGrade === 'academic'),
  );
  const patterns = (rule.local_patterns || []).map((p) => {
    try {
      return new RegExp(p);
    } catch {
      return null;
    }
  });
  const shownTitle = shown.title || '';
  // 리뷰(Q18): 기관 발표가 있으면 지역 감점 없음(「복지부 … 운영 확대」 · 「국회 토론회 개최」)
  const local =
    !institution && (anyWord(shownTitle, rule.local_words) || patterns.some((re) => !!re && re.test(shownTitle)));
  const reports = Math.min(rule.report_cap, rule.per_report * Math.max(0, size - 1));
  // NEWS-Q19 ■3: 묶음 제목 어디에도 분야 핵심어가 없으면 감점(느슨한 전국 기사가 +1 만으로 올라오지 않게)
  // 리뷰(Q19): 제목 끝 「 - 매체」 꼬리는 빼고 봄(「…인터넷신문」이 핵심어로 맞지 않게) · 보이는 제목 하나가 아니라 묶음 전부
  const words = rule.topic_words || [];
  const figurative = rule.national_only && rule.figurative_before ? new RegExp(`(?:${rule.figurative_before})[가-힣a-z]+`, 'g') : null;
  const onTopic = (t: string) => {
    const tail = titleOutlet(t);
    const plain = (tail ? t.slice(0, t.length - tail.length - 3) : t).toLowerCase();
    // NEWS-ADDICT-4 ■2: 「○○계의 △△」처럼 빗댄 낱말은 지우고 본다
    const body = figurative ? plain.replace(figurative, '') : plain;
    return words.some((w) => w && body.includes(w));
  };
  const offTopic = !!rule.off_topic_penalty && words.length > 0 && ![shown, ...rows].some((r) => onTopic(r.title || ''));
  const score =
    (national ? rule.national_bonus : 0) +
    (institution ? rule.institution_bonus : 0) +
    (local ? rule.local_penalty : 0) +
    (offTopic ? rule.off_topic_penalty || 0 : 0) +
    reports;
  return { national, institution, local, offTopic, reports, score: Math.round(score * 100) / 100 };
}

export function rankTopWeighted(
  light: Map<number, LightRow>,
  index: Map<number, ClusterInfo>,
  now: number,
  rule: TopRule,
  take = 3,
): WeightedPick[] {
  const names = new Set(rule.national_sources.map(squashName));
  let last: WeightedPick[] = [];
  // NEWS-ADDICT-3 ■3: 새 규칙(outlet_first)이 켜져 있으면 창을 7일로 넓혀 셋을 채우지 않는다(있는 만큼만)
  // NEWS-ADDICT-4 ■2: 전국 사안만 고르는 규칙은 처음부터 최근 7일
  const windows: ReadonlyArray<readonly ['72h' | '7d', number]> = rule.national_only ? [['7d', 24 * 7]] : rule.outlet_first ? [['72h', 72]] : [['72h', 72], ['7d', 24 * 7]];
  for (const [window, hours] of windows) {
    const since = now - hours * 3600 * 1000;
    const inWin = [...light.values()].filter((r) => Number.isFinite(r.ts) && r.ts >= since && r.ts <= now + 3600 * 1000);
    const byKey = new Map<string, { info: ClusterInfo | null; rows: LightRow[]; newest: number }>();
    for (const r of inWin) {
      const info = index.get(r.id);
      const key = eventKey(r.id, index);
      const g = byKey.get(key);
      if (g) {
        g.rows.push(r);
        g.newest = Math.max(g.newest, r.ts);
      } else byKey.set(key, { info: info && info.size > 1 ? info : null, rows: [r], newest: r.ts });
    }
    const picks = [...byKey].flatMap(([event, g]) => {
      // 묶음 기사 전부(창 밖 것 포함 · light 에 있는 만큼)로 무게를 봄
      const all = g.info ? g.info.memberIds.map((id) => light.get(id)).filter((x): x is LightRow => !!x) : g.rows;
      const rep = g.info ? light.get(g.info.representativeId) || g.rows[0] : g.rows[0];
      // NEWS-Q21 ■1: 보일 기사는 요약이 기사 글인 것만(위젯 요약 · 빈 요약 ✗) — 묶음 안에 하나도 없으면 TOP 자격 0
      const ok = (r: LightRow) => r.summaryOk !== false;
      // 대표가 전국 매체가 아니면 묶음 안 전국 매체 기사를 보임(가장 새 것)
      const nat =
        isNationalRow(rep, names) && ok(rep)
          ? rep
          : [...all].filter((r) => isNationalRow(r, names) && ok(r)).sort((a, b) => b.ts - a.ts)[0];
      const shown = nat || (ok(rep) ? rep : [...all].filter(ok).sort((a, b) => b.ts - a.ts)[0]);
      if (!shown) return [];
      const size = g.info?.size || 1;
      const institutions = institutionsOf(all, rule);
      const outlets = outletCountOf(all);
      const nationalOutlets = outletCountOf(all.filter((r) => isNationalRow(r, names)));
      if (rule.national_only === 'scale' && groupScale(all.map((r) => r.scale)) !== 'national') return [];
      if (rule.national_only === 'outlets' && nationalOutlets < 2) return [];
      if (rule.national_only && rule.national_outlet_min && (!nat || nationalOutlets < rule.national_outlet_min)) return [];
      const notice = !!rule.event_notice?.enabled && isEventNotice(shown.title || '', rule.event_notice);
      const pick: WeightedPick = { id: shown.id, size, window, score: scoreTopGroup(all, shown, rule.outlet_first === 'score' ? outlets : rule.outlet_first === 'national_score' ? Math.max(1, nationalOutlets) : size, rule), newest: g.newest, event, institutions, sameEventIds: [], outlets, nationalOutlets, notice };
      // 제목 어디에도 분야 낱말이 없는 묶음은 크기가 전국이어도 이 사이트의 주요 뉴스가 아니다
      if (rule.national_only && pick.score.offTopic) return [];
      return [{ pick, terms: [...new Set(all.flatMap((r) => r.terms || []))], sig: { institutions, nouns: titleNouns(shown.title || '', rule), newest: g.newest } }];
    });
    // NEWS-Q22 ■2: 동점 = 기관 수 → 최신 → 묶음 큰 것(Q18 리뷰의 옛 순서는 맨 끝)
    // NEWS-ADDICT-3 ■3: 행사 알림은 아래로(둘째 · 켜져 있을 때) → 매체 수 많은 것이 위(첫째) → 옛 차례(점수 → 기관 수 → 최신 → 묶음 크기)
    // outlet_first: true · 'all' = 모든 매체 수가 첫 열쇠 · 'national' = 전국 매체 수가 첫 열쇠 · 'score' = 점수의 「같은 소식」 가산을 기사 수가 아니라 매체 수로
    // · 'national_score' = 그 가산을 전국 매체 수로(12-13 ~ 12-26 재생에서 전국 사안 자리가 가장 많았던 꼴 · 지금 켜진 값) · false · 없음 = 옛 차례 그대로
    const mode = rule.outlet_first === true ? 'all' : rule.outlet_first || '';
    const outletKey = (p: WeightedPick) => (mode === 'all' ? p.outlets || 1 : mode === 'national' ? p.nationalOutlets || 0 : 0);
    picks.sort((a, b) =>
      rule.national_only
        ? (b.pick.nationalOutlets || 0) - (a.pick.nationalOutlets || 0) || b.pick.newest - a.pick.newest || a.pick.id - b.pick.id
        : Number(!!a.pick.notice) - Number(!!b.pick.notice) ||
        outletKey(b.pick) - outletKey(a.pick) ||
          compareTopPicks(a.pick, b.pick),
    );
    // NEWS-Q22 ■1: 같은 사건 다른 묶음은 앞 자리 하나만(뒤 것은 빼고 앞 것의 sameEventIds 에 적음)
    const chosen: typeof picks = [];
    for (const p of picks) {
      if (chosen.length >= take) break;
      // NEWS-ADDICT-4 ■2: 전국 사안만 고를 때는 되풀이하는 긴 낱말이 같은 것도 같은 사안(앞 자리 하나만)
      const twin = chosen.find((c) => sameEvent(c.sig, p.sig) || (!!rule.national_only && c.terms.some((t) => p.terms.includes(t))));
      if (twin) twin.pick.sameEventIds.push(p.pick.id);
      else chosen.push(p);
    }
    last = chosen.map((c) => c.pick);
    if (last.length >= take) return last;
  }
  return last;
}

/** NEWS-ADDICT-8 ■4: 값은 그대로 두고 화면에서만 빼는 번호(설정 sources.spam_publishers.hidden_ids) — 대문 · 분야 · 나라 · 검색 · 기사 보기 */
export function hiddenIdsSql(column: string): string {
  const ids = (fieldProfile().sources.spam_publishers?.hidden_ids ?? []).filter(Number.isInteger);
  return ids.length ? `${column} NOT IN (${ids.join(', ')})` : '';
}

/** 공개 조건(raw SQL · 기사만 · publish 층) — 묶음 계산용 가벼운 읽기에. */
export function visibleSql(flags: { deletedAt: boolean; tier: boolean }, alias = ''): string {
  const a = alias ? `${alias}.` : '';
  const parts = [`${a}blocked = false`, `(${a}source_type IS NULL OR ${a}source_type <> 'broadcast')`];
  if (flags.deletedAt) parts.push(`${a}deleted_at IS NULL`);
  if (flags.tier) parts.push(`${a}tier = 'publish'`, `NOT (${pendingSql(alias)})`);
  const hidden = hiddenIdsSql(`${a}id`);
  if (hidden) parts.push(hidden);
  return parts.join(' AND ');
}
