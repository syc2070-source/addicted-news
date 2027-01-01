// ============================================================
// shown_summary.ts (NEWS-ADDICT-6 ■3 · NEWS-ADDICT-7 ■5) — 보일 때만 고치는 요약(저장된 글은 그대로).
//  · 마지막 문장에 「원문」과 「끊겨 · 잘려 · 누락」이 함께 있으면 그 문장을 뺀다(마지막 문장만 본다).
//  · 기사 내용이 아니라 요약을 지은 쪽의 사정을 말하는 문장을 뺀다(어느 자리든):
//    「기사 일부만 확인된 만큼 … 확인되지 않는다」 「확인된 범위가 제한적이다」 「원문 확인이 필요하다」.
//    누가 밝혔다 · 말했다로 끝나는 문장(「위반 사항은 확인되지 않았다고 밝혔다」)은 기사 내용이므로 빼지 않는다.
//  · 그런 문장뿐인 요약은 빈 글이 된다(기계 말을 보이느니 비운다).
// ============================================================
const CUT = /끊겨|잘려|누락/;

/** 기사에 적힌 누군가의 말 */
const SAID = /(다고|라고|라며|다며|다는|냐고|자고)\s?\S{0,8}\s?(밝혔|전했|말했|설명했|주장했|덧붙였|강조했|지적했|답했|발표했|보고했|보도했|해명했|반박했|적었|했)/;
/** 「기사에 따르면 …」으로 여는 문장은 기사 내용이다 */
const ACCORDING = /(기사|보도|매체|자료|발표|관계자|경찰|당국)[^ ]{0,2}에 따르면/;
/** 글의 재료를 가리키는 말. 「택시기사」 「보도자료」 「공개된 영상」은 재료가 아니다 */
const MATERIAL =
  '(?:(?<![가-힣])(?:기사|보도(?!됐|되|된|했|하|자료)|본문|원문|제목)|(?:제공된|전달된|주어진|공개된|제시된|확인된|확인되는|확인 가능한) (?:기사|보도|본문|원문|제목|정보|내용|재료|문구|자료|텍스트|범위|것|부분))';
const ABSENT =
  '(?:확인되지 않|확인할 수 없|확인하기 어(?!려웠)|파악되지 않|파악할 수 없|파악하기 어(?!려웠)|알 수 없|드러나지 않|(?:담겨|담고|실려|들어) 있지 않|담기지 않|나와 있지 않|제시되지 않|제시돼 있지 않|제시되어 있지 않|포함(?:돼|되어) 있지 않|언급되지 않|알려진 바가? 없|전해진 내용이 없|설명은 없)';

const MACHINE: ReadonlyArray<{ id: string; re: RegExp }> = [
  // 본문이 짧아 · 기사에는 … 확인되지 않는다 / 담겨 있지 않다
  { id: 'absent', re: new RegExp(`${MATERIAL}.*${ABSENT}(?!은 (?:가운데|채|상태|상황))`) },
  // 세부 내용은 … 확인되지 않는다(지금 꼴로 끝나는 것만 — 지난 꼴은 사건의 사실일 수 있다)
  { id: 'details', re: /(세부|구체적).*(확인|파악)되지 않는다[.。]?$/ },
  // 확인된 범위에서만 · 범위를 넘어 · 범위가 제한
  { id: 'range', re: /(확인(된|되는)|확인 가능한) (범위|내용|정보)[^.]{0,12}(에서만|에 한정|까지만|제한적|를 넘|을 넘|이상으로|이상은|에 그[쳐친치])/ },
  // 제목과 본문 일부만 확인된 상태라 … 제한적이다 · 어렵다
  { id: 'partial', re: /(제목|본문|기사)[^.]{0,20}만 확인된 (상태|만큼).*(제한적|어렵|수 없|필요)/ },
  // 원문(을 통해) 확인이 필요하다
  { id: 'original', re: /(원문|추가 보도|후속 보도)[^.]{0,24}(확인이 필요|확인할 필요|확인해야|참고해야|참고할 필요)/ },
  // 원문 확인 없이 … 어렵다 · 이 재료만으로 … 어렵다 · 확인된 범위에서 … 수 없다
  { id: 'limits', re: /(원문 확인 없이|(?:이|현재|주어진|본문) 재료|확인된 범위(?:에서|가)|서술할 (?:수 있는 )?재료)[^.]*(수 없|어렵|부적절|없다)/ },
  // 요약을 쓸 수 없다 · 추정하지 않는다 · 재료가 부족하다
  { id: 'writer', re: /요약(을 제공할 수 없|이 가능|하기 어렵|할 수 없)|(추정|추측)(해|하여)[^.]{0,16}(채우|서술|단정)|(논하|판단하|서술하|해석하)기에는[^.]{0,12}(부족|어렵)|재료가 부족/ },
];

/** 그 문장이 걸리는 꼴의 이름(없으면 null) — 재는 쪽도 쓴다 */
export function machineTalk(sentence: string): string | null {
  if (SAID.test(sentence) || ACCORDING.test(sentence)) return null;
  return MACHINE.find((m) => m.re.test(sentence))?.id ?? null;
}

/** 문장으로 나눈다(소수점 · 줄임점 안에서는 나누지 않는다) */
export function sentencesOf(text: string): string[] {
  return text.trim().split(/(?<=[.!?。])\s+/);
}

/** 문장 머리의 「확인된 범위에서」 「제목과 일부 내용만 확인된 상태로,」는 그 말만 뗀다 — 뒤는 기사 내용이다 */
const LEAD = /^(?:(?:제목만으로 )?확인(?:된|되는) 범위에서(?:는| 보면)?,?|(?:기사 |기사의 )?제목과 [^,.]{0,14}만 확인된 상태(?:로|라|에서),)\s+/;

/** 남길 마디에 이 말이 있으면 그 마디도 요약을 지은 쪽의 사정이다 */
const ABOUT_TEXT = /본문|원문|제목|제공|확인|범위|재료|추정|요약|발췌/;
const pastEnd = (ch: string) => (ch.charCodeAt(0) - 0xac00) % 28 === 20; // 받침 ㅆ(했 · 됐 · 있)

/**
 * 걸린 문장에 기사 내용인 마디가 섞여 있으면 그 마디만 남긴다(없으면 빈 글).
 *  「부당이득을 취한 것으로 전해졌으며, 구체적 수법은 …」 → 「부당이득을 취한 것으로 전해졌다.」
 *  「…는 기사에 드러나지 않지만, 학생들이 직접 나섰다는 점에서 의미가 있다.」 → 뒤 마디
 */
export function factOf(sentence: string): string {
  for (const m of [...sentence.matchAll(/([가-힣])(?:으며|으나|지만),\s+/g)].reverse()) {
    const head = sentence.slice(0, m.index + 1);
    if (pastEnd(m[1]) && head.length >= 15 && !ABOUT_TEXT.test(head) && !machineTalk(`${head}다.`)) return `${head}다.`;
  }
  const tail = /(?:않지만|않으나|않았지만|않았으나|없지만|없으나),\s+(.{15,})$/.exec(sentence)?.[1] ?? '';
  return tail && !ABOUT_TEXT.test(tail) && !machineTalk(tail) ? tail : '';
}

export function shownSummary(text: string | null | undefined): string {
  const s = String(text ?? '');
  const parts = sentencesOf(s);
  const last = parts[parts.length - 1];
  const cut = last.includes('원문') && CUT.test(last);
  const kept = parts
    .filter((_, i) => !(cut && i === parts.length - 1))
    .map((p) => (machineTalk(p) ? factOf(p) : p.replace(LEAD, '')))
    .filter(Boolean);
  const out = kept.join(' ').trim();
  return kept.length === parts.length && kept.every((p, i) => p === parts[i]) ? s : out;
}
