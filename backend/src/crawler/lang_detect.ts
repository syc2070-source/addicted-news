// ============================================================
// lang_detect.ts (NEWS-ADDICT-9 ■5 나) — 글이 쓰인 말(ISO 639-1). 글자 꼴로 먼저 가르고, 로마자면 흔한 토막말로 가른다.
//  수집 코드는 로마자를 모두 'en' 으로 적어 왔다(스페인어 · 포르투갈어 · 네덜란드어 매체까지).
//  이미 저장된 값은 고치지 않고 보일 때만 바로잡는다. 새로 들어오는 글은 저장할 때 이 값을 쓴다.
// ============================================================

const SCRIPTS: ReadonlyArray<readonly [string, RegExp]> = [
  ['ko', /[가-힣]/g],
  ['ja', /[\u3040-\u30ff]/g],
  ['ru', /[\u0400-\u04ff]/g],
  ['ar', /[\u0600-\u06ff]/g],
  ['th', /[\u0e00-\u0e7f]/g],
  ['hi', /[\u0900-\u097f]/g],
  ['el', /[\u0370-\u03ff]/g],
  ['he', /[\u0590-\u05ff]/g],
  ['zh', /[\u4e00-\u9fff]/g],
];

/** 다른 말과 덜 겹치는 토막말 */
const WORDS: Record<string, string[]> = {
  en: ['the', 'of', 'and', 'to', 'for', 'with', 'is', 'are', 'on', 'from', 'by', 'at', 'how', 'what', 'after', 'as', 'its', 'new', 'in', 'a', 'i', 'my', 'about', 'his', 'her', 'was', 'not', 'would'],
  es: ['el', 'los', 'las', 'del', 'y', 'con', 'por', 'para', 'una', 'un', 'más', 'qué', 'cómo', 'sobre', 'es', 'al', 'en', 'de', 'la', 'su'],
  pt: ['o', 'os', 'do', 'da', 'dos', 'das', 'e', 'com', 'não', 'uma', 'um', 'em', 'no', 'na', 'são', 'mais', 'ao', 'pelo', 'de', 'para'],
  fr: ['le', 'les', 'des', 'du', 'et', 'une', 'un', 'pour', 'avec', 'dans', 'sur', 'est', 'au', 'aux', 'qui', 'la', 'de', 'en', 'ce'],
  de: ['der', 'die', 'das', 'und', 'mit', 'für', 'von', 'ist', 'ein', 'eine', 'im', 'auf', 'zu', 'nicht', 'den', 'dem', 'bei', 'wie'],
  it: ['il', 'lo', 'gli', 'della', 'di', 'e', 'con', 'per', 'una', 'un', 'nel', 'dei', 'che', 'alla', 'sono', 'più', 'la', 'le'],
  nl: ['het', 'een', 'van', 'voor', 'met', 'op', 'niet', 'zijn', 'bij', 'naar', 'de', 'en', 'aan', 'ook', 'wordt'],
  ca: ['els', 'les', 'amb', 'per', 'una', 'dels', 'al', 'més', 'què', 'del', 'la', 'de', 'el', 'és'],
  vi: ['và', 'của', 'không', 'các', 'những', 'cho', 'người', 'được', 'là', 'với', 'một'],
};

/** 토막말이 겹칠 때 가르는 꼴(끝 글자 · 그 말에만 있는 글자) */
const MARKS: Record<string, RegExp> = {
  es: /[ñ¿¡]|(?:ción|ciones|dad|ado|ada|ados|adas)(?![a-zà-ž])/g,
  pt: /[ãõ]|(?:ção|ções|dade)(?![a-zà-ž])/g,
  fr: /[èêœù]|(?:tion|ité|eurs?)(?![a-zà-ž])/g,
  de: /[äöüß]/g,
  it: /(?:zione|zioni|ità)(?![a-zà-ž])/g,
};

/** 모르면 fallback 그대로(짧은 제목 · 이름뿐인 제목). */
export function langOf(text: string | null | undefined, fallback: string | null = null): string | null {
  const s = String(text ?? '').replace(/\s-\s[^-]{1,40}$/, '');
  for (const [lang, re] of SCRIPTS) {
    const n = (s.match(re) || []).length;
    // 한자뿐인 일본어 제목(「厚労省 依存症対策」)은 글자로 가를 수 없다 → 본문으로 본 말을 그대로
    if (lang === 'zh' && fallback === 'ja') continue;
    if (n >= 2 && (lang === 'ko' || lang === 'ja' || n >= s.replace(/\s/g, '').length * 0.25)) return lang;
  }
  const words = s.toLowerCase().split(/[^a-z\u00c0-\u024f\u1e00-\u1eff]+/).filter(Boolean);
  const score = Object.entries(WORDS)
    .map(([lang, list]) => ({ lang, n: words.filter((w) => list.includes(w)).length, marks: (s.toLowerCase().match(MARKS[lang] || /$^/g) || []).length }))
    .map((x) => ({ lang: x.lang, n: x.n ? x.n + x.marks : 0 }))
    .sort((a, b) => b.n - a.n);
  const [first, second] = score;
  // 영어가 아니라고 하려면 두 낱말 넘게 · 둘째와 벌어져야 한다(이름 몇 글자로 말을 바꾸지 않게)
  if (first.lang === 'en') return first.n ? 'en' : fallback;
  const en = score.find((x) => x.lang === 'en')!.n;
  return first.n >= 2 && first.n > second.n && first.n > en ? first.lang : first.n >= 3 && en === 0 && second.n < first.n ? first.lang : fallback;
}
