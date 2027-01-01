// ============================================================
// outlet_name.ts (NEWS-ADDICT-7 ■4) — 보일 때만 고치는 매체 이름(저장된 값은 그대로).
//  · 매체 이름 자리에 주소(https://… · www.…)나 모음 사이트 이름(Google News (KR) · 네이버뉴스)이 든 줄만 고친다.
//  · 차례: 제목 꼬리 「 - 매체」 → 원문 주소의 호스트로 찾은 이름(data/outlet_names.json) → 호스트 그대로.
//    구글뉴스가 아닌 모음은 제목 꼬리가 매체가 아닐 수 있어(부제목) 호스트의 이름을 먼저 본다.
// ============================================================
import * as fs from 'fs';
import * as path from 'path';
import { titleTail } from '../crawler/spam_publisher';

const ADDRESS = /^https?:\/\/|^www\.|^[\w-]+(\.[\w-]+)*\.[a-z]{2,}\/?$/i;
const COLLECTOR = /^(google ?news|구글 ?뉴스|네이버 ?뉴스|naver ?news|다음 ?뉴스|daum|네이트|nate|gdelt|mediacloud)(\s*\(.*\))?$/i;
const COLLECTOR_HOST = /(^|\.)(google|naver|daum|nate|gdeltproject)\.(com|net|org)$/i;
/** 주소처럼 생겼지만 그것이 이름인 매체(Law.com · GOV.UK · Phys.org): 큰 글자가 든 점 이름 */
const DOTTED_NAME = /^(?=.*[A-Z])[\w-]+(\.[\w-]+)+$/;
/** 제목 꼬리에 오지만 매체가 아닌 말(기관 누리집의 차림표 이름) */
const NOT_TAIL = /^(분야별 ?정보|보도자료|공지사항|알림마당|자료실|새 ?소식|뉴스|홈)$/;
const MAX_TAIL = 60;

let table: Record<string, string> | null = null;
function names(): Record<string, string> {
  if (!table) {
    const file = path.join(__dirname, '../../data/outlet_names.json');
    table = (JSON.parse(fs.readFileSync(file, 'utf8')) as { hosts: Record<string, string> }).hosts;
  }
  return table;
}

function hostOf(v: string): string {
  const s = v.trim();
  try {
    return new URL(/^https?:\/\//i.test(s) ? s : `http://${s}`).hostname.replace(/^www\./i, '');
  } catch {
    return '';
  }
}

/** 호스트 → 매체 이름. 없으면 앞 마디를 하나씩 떼며 찾는다(news.jtbc.co.kr → jtbc.co.kr). */
function nameOfHost(host: string): string {
  const t = names();
  const parts = host.toLowerCase().split('.');
  for (let i = 0; i + 1 < parts.length; i++) {
    const k = parts.slice(i).join('.');
    if (Object.prototype.hasOwnProperty.call(t, k)) return t[k];
  }
  return '';
}

/** 매체 이름이 아니라 주소나 모음 사이트 이름인가 */
export function isNotOutlet(name: string): boolean {
  const s = name.trim();
  return !s || (ADDRESS.test(s) && !(DOTTED_NAME.test(s) && !/^www\./i.test(s))) || COLLECTOR.test(s);
}

export function shownOutlet(source: string | null | undefined, title: string | null | undefined, url: string | null | undefined): string {
  const s = String(source ?? '').trim();
  if (!s || !isNotOutlet(s)) return s;
  // 주소 꼴의 이름(「www.hidomin.com」 · 「https://www.ppss.kr/」)은 그 자신이 매체의 주소다
  if (ADDRESS.test(s)) {
    const own = hostOf(s);
    if (own && !COLLECTOR_HOST.test(own)) return nameOfHost(own) || own;
  }
  const tail = titleTail(String(title ?? ''));
  const named = tail && tail.length <= MAX_TAIL && !isNotOutlet(tail) && !NOT_TAIL.test(tail) ? tail : '';
  const host = hostOf(String(url ?? ''));
  const original = host && !COLLECTOR_HOST.test(host) ? host : '';
  const byHost = original ? nameOfHost(original) : '';
  const google = /google|구글/i.test(s);
  const tailHost = tail && ADDRESS.test(tail) ? hostOf(tail) : '';
  return (google ? named || byHost : byHost || named) || (tailHost && nameOfHost(tailHost)) || original || tailHost || host || s;
}
