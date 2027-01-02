// ============================================================
// menu_path.ts (NEWS-ADDICT-9 ■4 마) — 제목에 붙어 온 누리집 차림 경로를 뗀다(순수 함수).
//  「… 응원합니다 - 영상 | 멀티미디어 - 대한민국 정책브리핑」 → 「… 응원합니다 - 대한민국 정책브리핑」
//  「… 캠페인 > 뉴스 - 더코리아」 → 「… 캠페인 - 더코리아」
//  이미 저장된 제목은 고치지 않고 보일 때만 뗀다. 새로 들어오는 글은 저장할 때 뗀다(원제는 그대로).
// ============================================================

/** 차림 이름: 짧고(12자 안) 문장 부호가 없는 말 */
const NAME = '[^|>»›\\-"“”‘’\\[\\]?!.,…]{1,12}';
/** 「 > 뉴스」 「 > 시애틀 뉴스/핫이슈」 */
const ARROWS = new RegExp(`(?:\\s+(?:>|»|›|&gt;)\\s*${NAME})+$`);
/** 꺾쇠 뒤가 차림이라고 볼 말(「남성 > 여성」 같은 비교는 그대로 둔다) */
const MENU_IN = /뉴스|영상|포토|사진|멀티미디어|기사|칼럼|오피니언|사회|정치|경제|문화|전체|게시판|공지|보도자료|이슈|전국|지역|국제|종합|소식|알림/;
/** 「 - 영상 | 멀티미디어」 */
const BARS = new RegExp(`\\s+-\\s+(${NAME})((?:\\s*\\|\\s*${NAME})+)$`);

/** 막대로 이은 말은 매체 이름일 수도 있다(「진일보 | 전남일보」) → 차림에 쓰는 말이 하나는 있어야 뗀다 */
const MENU = /^(?:뉴스|영상|포토|사진|동영상|멀티미디어|기사|칼럼|오피니언|사회|정치|경제|문화|전체|홈|게시판|공지사항|보도자료|이슈|전국|지역|국제|건강)$/;

export function cutMenuPath(title: string): string {
  const t = String(title ?? '');
  const at = t.lastIndexOf(' - ');
  // 맨 끝 「 - 매체」는 두고 그 앞을 본다. 경로가 맨 끝에 있으면(「… - 영상 | 멀티미디어」) 통째로 본다.
  const tail = at > 0 && !/[|>»›]/.test(t.slice(at)) ? t.slice(at) : '';
  const body = tail ? t.slice(0, at) : t;
  let cut = body.replace(ARROWS, (path) => (MENU_IN.test(path) ? '' : path));
  const m = BARS.exec(cut);
  if (m && [m[1], ...m[2].split('|')].some((n) => MENU.test(n.trim()))) cut = cut.slice(0, m.index);
  return cut !== body && cut.trim().length >= 6 ? cut.trimEnd() + tail : t;
}
