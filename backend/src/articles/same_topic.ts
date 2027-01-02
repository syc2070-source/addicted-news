// ============================================================
// same_topic.ts (NEWS-ADDICT-9 ■4 다) — 한 칸에 같은 주제의 기사가 두 줄 나오지 않게(순수 함수 · 바깥 모델 0).
//  · 같은 소식 묶음(cluster)은 며칠 사이 같은 일만 모은다. 여기서는 묶이지 않았지만 주제가 같은 글
//    (같은 제도의 시행을 저마다 다른 제목으로 쓴 것)을 제목의 낱말로 알아본다.
//  · NEWS-ADDICT-10: 대문의 모든 분야 칸과 주요 뉴스가 쓴다. 제목이 저마다 달라도(「영천경마공원 …」 「렛츠런파크 영천 …」) 제목의 드문 낱말 하나가 같고
//    요약 앞부분까지 드문 낱말이 여럿 겹치면 같은 소식이다. 「추진」 「실시」처럼 어느 글에나 붙는 말은 반만 센다.
//  · 흔한 낱말(「예방」 「청소년」)은 여러 글에 나오므로 주제를 가르지 못한다 → 목록 안에서 드문 낱말을 더 무겁게 본다.
// ============================================================
import { TopRule, titleNouns } from './cluster_view';

export interface TopicDoc {
  nouns: string[];
  /** 제목 + 요약 앞부분의 낱말(요약이 없으면 제목만) */
  lead: string[];
  /** 'YYYY-MM-DD' */
  day: string;
}

/** 이만큼 떨어진 글은 같은 낱말을 써도 다른 때의 일로 본다 */
const DAYS_APART = 21;
/** 같은 주제로 보는 무게의 합(드문 낱말 하나 ≈ 1 · 흔한 낱말 ≈ 0). 사흘 안의 글끼리는 조금 덜 겹쳐도 같은 일로 본다 */
const ENOUGH = 1.6;
const ENOUGH_NEAR = 1.25;
const NEAR_DAYS = 3;
/** 제목 + 요약으로 볼 때: 제목끼리 겹친 드문 낱말의 무게(하나 이상) · 모두 더한 무게 · 이 날 수 안 */
const LEAD_RARE = 0.7;
const LEAD_ENOUGH = 3;
/** 이보다 흔한 낱말은 요약에서 겹쳐도 세지 않는다 */
const LEAD_COUNTS = 0.5;
const LEAD_DAYS = 10;
const LEAD_CHARS = 220;
/** 어느 글에나 붙는 말 → 반만 센다 */
const PLAIN = /^(?:추진|금지|실시|강화|확대|운영|개최|진행|지원|협력|대상|교육|캠페인|참여|활동|사업|연중|새해|성공|관련|위해|통해|대한|관한|위한|함께|올해|지난해|지난|최근|이번|밝혔다|했다|있다|기자|오전|오후|나왔다|나타났다|받았다|이는|이를|등을|에서|으로|보도|기사|제목|본문|내용|제공된|구체적인?|확인되?|확인된|않는다|등은|따르면|결과|구는|시는|군은)$/;
/** 제목이 한 글자 한자로 줄여 쓰는 나라 이름 */
const NATIONS: Record<string, string> = { 美: '미국', 英: '영국', 日: '일본', 中: '중국', 獨: '독일', 佛: '프랑스', 濠: '호주' };

export function topicDoc(title: string, day: string, rule: Pick<TopRule, 'institution_words' | 'institution_parents'>, summary = ''): TopicDoc {
  // 머리의 [말머리]는 titleNouns 가, 끝의 [새해 달라지는 것] 같은 꼬리말은 여기서 뺀다
  const plain = (s: string) => s.replace(/\[[^\]]*\]/g, ' ').replace(/[美英日中獨佛濠]/g, (c) => ` ${NATIONS[c]} `);
  const nouns = titleNouns(plain(title.replace(/\s-\s[^-]{1,40}$/, '')), rule);
  const more = summary ? titleNouns(plain(summary.slice(0, LEAD_CHARS)).replace(/\s-\s/g, ' '), rule) : [];
  return { nouns, lead: [...new Set([...nouns, ...more])], day };
}

/** 낱말 → 무게(0~1). 목록의 많은 글에 나올수록 가볍다. 제목끼리 볼 때와 요약까지 볼 때의 흔한 정도를 따로 센다. */
export interface TopicWeights {
  title: (word: string) => number;
  lead: (word: string) => number;
}

export function topicWeights(docs: TopicDoc[]): TopicWeights {
  const all = Math.log(Math.max(docs.length, 2));
  const weigh = (wordsOf: (d: TopicDoc) => string[]) => {
    const df = new Map<string, number>();
    for (const d of docs) for (const w of wordsOf(d)) df.set(w, (df.get(w) || 0) + 1);
    return (w: string) => Math.max(0, 1 - Math.log(df.get(w) || 1) / all) * (PLAIN.test(w) ? 0.5 : 1);
  };
  return { title: weigh((d) => d.nouns), lead: weigh((d) => d.lead) };
}

/** 겹친 낱말. 한쪽이 다른 쪽의 앞머리면 같은 말로 본다(「영천」 「영천시」 「영천경마공원」) → 짧은 쪽을 낸다 */
function sharedWords(a: string[], b: string[]): string[] {
  const out = new Set<string>();
  for (const x of a) for (const y of b) {
    if (x === y || (/^[가-힣]/.test(x) && (x.startsWith(y) || y.startsWith(x)))) out.add(x.length <= y.length ? x : y);
  }
  return [...out];
}

export function sameTopic(a: TopicDoc, b: TopicDoc, weight: TopicWeights): boolean {
  const days = Math.abs(Date.parse(a.day) - Date.parse(b.day)) / 86400000;
  if (days > DAYS_APART) return false;
  const shared = a.nouns.filter((w) => b.nouns.includes(w));
  const sum = (ws: number[]) => ws.reduce((n, w) => n + w, 0);
  if (shared.length >= 2 && sum(shared.map(weight.title)) >= (days <= NEAR_DAYS ? ENOUGH_NEAR : ENOUGH)) return true;
  if (days > LEAD_DAYS) return false;
  return sharedWords(a.nouns, b.nouns).some((w) => weight.lead(w) >= LEAD_RARE)
    && sum(sharedWords(a.lead, b.lead).map(weight.lead).filter((w) => w >= LEAD_COUNTS)) >= LEAD_ENOUGH;
}

/**
 * 같은 주제끼리 모아 모둠마다 맨 앞 글만 남긴다(차례는 그대로).
 * 둘째 글이 셋째 글과 같고 셋째가 첫째와 같으면 셋은 한 모둠이다(제목에 이름이 저마다 다르게 적힌 한 소식).
 */
export function oneTopicEach<T>(items: T[], docOf: (item: T) => TopicDoc, weight: TopicWeights): T[] {
  const docs = items.map(docOf);
  const head = items.map((_, i) => i);
  const top = (i: number): number => (head[i] === i ? i : top(head[i]));
  for (let i = 1; i < items.length; i++) {
    for (let j = 0; j < i; j++) {
      const [a, b] = [top(i), top(j)];
      if (a !== b && sameTopic(docs[i], docs[j], weight)) head[Math.max(a, b)] = Math.min(a, b);
    }
  }
  return items.filter((_, i) => head[i] === i);
}
