// ============================================================
// same_topic.ts (NEWS-ADDICT-9 ■4 다) — 한 칸에 같은 주제의 기사가 두 줄 나오지 않게(순수 함수 · 바깥 모델 0).
//  · 같은 소식 묶음(cluster)은 며칠 사이 같은 일만 모은다. 여기서는 묶이지 않았지만 주제가 같은 글
//    (같은 제도의 시행을 저마다 다른 제목으로 쓴 것)을 제목의 낱말로 알아본다.
//  · 흔한 낱말(「예방」 「청소년」)은 여러 글에 나오므로 주제를 가르지 못한다 → 목록 안에서 드문 낱말을 더 무겁게 본다.
// ============================================================
import { TopRule, titleNouns } from './cluster_view';

export interface TopicDoc {
  nouns: string[];
  /** 'YYYY-MM-DD' */
  day: string;
}

/** 이만큼 떨어진 글은 같은 낱말을 써도 다른 때의 일로 본다 */
const DAYS_APART = 21;
/** 같은 주제로 보는 무게의 합(드문 낱말 하나 ≈ 1 · 흔한 낱말 ≈ 0). 사흘 안의 글끼리는 조금 덜 겹쳐도 같은 일로 본다 */
const ENOUGH = 1.6;
const ENOUGH_NEAR = 1.25;
const NEAR_DAYS = 3;
/** 제목이 한 글자 한자로 줄여 쓰는 나라 이름 */
const NATIONS: Record<string, string> = { 美: '미국', 英: '영국', 日: '일본', 中: '중국', 獨: '독일', 佛: '프랑스', 濠: '호주' };

export function topicDoc(title: string, day: string, rule: Pick<TopRule, 'institution_words' | 'institution_parents'>): TopicDoc {
  // 머리의 [말머리]는 titleNouns 가, 끝의 [새해 달라지는 것] 같은 꼬리말은 여기서 뺀다
  const body = title.replace(/\s-\s[^-]{1,40}$/, '').replace(/\[[^\]]*\]/g, ' ').replace(/[美英日中獨佛濠]/g, (c) => ` ${NATIONS[c]} `);
  return { nouns: titleNouns(body, rule), day };
}

/** 낱말 → 무게(0~1). 목록의 많은 글에 나올수록 가볍다. */
export function topicWeights(docs: TopicDoc[]): (word: string) => number {
  const df = new Map<string, number>();
  for (const d of docs) for (const w of d.nouns) df.set(w, (df.get(w) || 0) + 1);
  const all = Math.log(Math.max(docs.length, 2));
  return (w) => Math.max(0, 1 - Math.log(df.get(w) || 1) / all);
}

export function sameTopic(a: TopicDoc, b: TopicDoc, weight: (word: string) => number): boolean {
  const days = Math.abs(Date.parse(a.day) - Date.parse(b.day)) / 86400000;
  if (days > DAYS_APART) return false;
  const shared = a.nouns.filter((w) => b.nouns.includes(w));
  return shared.length >= 2 && shared.reduce((n, w) => n + weight(w), 0) >= (days <= NEAR_DAYS ? ENOUGH_NEAR : ENOUGH);
}

/** 앞에 온 글과 같은 주제인 글을 뺀다(차례는 그대로). */
export function oneTopicEach<T>(items: T[], docOf: (item: T) => TopicDoc, weight: (word: string) => number): T[] {
  const kept: Array<{ item: T; doc: TopicDoc }> = [];
  for (const item of items) {
    const doc = docOf(item);
    if (!kept.some((k) => sameTopic(k.doc, doc, weight))) kept.push({ item, doc });
  }
  return kept.map((k) => k.item);
}
