// ============================================================
// gov_article.ts (NEWS-ADDICT-9 ■4 가) — 대한민국 정책브리핑(korea.kr)의 본문을 읽는다.
//  · 정책뉴스: 본문은 .view_cont 안에 있다. 쪽 전체를 읽으면 「이 누리집은 대한민국 공식 …」 같은 화면 글이 섞인다.
//  · 보도자료: 쪽에는 문서 보개(iframe)만 있고 글이 없다 → 붙임 .hwpx 를 받아 글만 꺼낸다(zip + xml · 새 의존성 0).
//  · 못 읽으면 빈 글을 돌려주고, 부른 쪽은 지금까지의 길을 그대로 간다.
// ============================================================
import axios from 'axios';
import * as zlib from 'zlib';

/** 이름이 비슷한 다른 매체(gokorea.kr · thekorea.kr)는 아니다 */
export function isPolicyBriefing(url: string): boolean {
  try {
    return /^(?:www\.|m\.)?korea\.kr$/i.test(new URL(url).hostname);
  } catch {
    return false;
  }
}

const NAMED: Record<string, string> = { middot: '·', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', hellip: '…', ndash: '–', mdash: '—', bull: '•', rarr: '→', times: '×' };

const entities = (s: string) =>
  s.replace(/&([a-z]+);/g, (all, n) => NAMED[n] ?? all).replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n) > 0x10ffff ? 32 : Number(n))).replace(/&amp;/g, '&');

const tidy = (s: string) => entities(s).replace(/[ \t\u00a0]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{2,}/g, '\n').trim();

/** 기사 글이 아닌 안내 줄 */
const NOTICE = /이 누리집은 대한민국 공식|이 자료는 텍스트에 한하여|출처를 반드시 표기|저작권법\s*제\s*37조|정책브리핑의 정책뉴스자료는|자유롭게 이용이 가능|사진의 경우 제3자|콘텐츠 영역|뷰어 프로그램|^첨부파일|첨부파일.{0,15}(?:뷰어|내려받|다운)|^재생버튼을 누르시면|^처음\s*으로$|^말하기 속도$|^본문$/;
/** 지워진 쪽의 안내 글 */
const GONE = /삭제되었거나 조회가 되지 않는 자료/;

/** 안내 줄을 뺀 글(지워진 쪽이면 빈 글) */
export function withoutNotices(text: string): string {
  if (GONE.test(text)) return '';
  return text.split(/\n|(?<=[.!?])\s+(?=\S)/).map((l) => l.trim().replace(/^처음\s*으로\s+/, '')).filter((l) => l && !NOTICE.test(l)).join('\n');
}

/** class 에 name 이 든 div 의 안쪽 HTML(겹친 div 를 세어 짝을 찾음) */
function innerDiv(html: string, name: string): string {
  const open = new RegExp(`<div[^>]*class=["'][^"']*\\b${name}\\b[^"']*["'][^>]*>`, 'i').exec(html);
  if (!open) return '';
  const from = open.index + open[0].length;
  const tags = /<(\/?)div\b[^>]*>/gi;
  tags.lastIndex = from;
  for (let depth = 1, m = tags.exec(html); m; m = tags.exec(html)) {
    depth += m[1] ? -1 : 1;
    if (!depth) return html.slice(from, m.index);
  }
  return '';
}

export function policyNewsText(html: string): string {
  const inner = innerDiv(html, 'view_cont')
    .replace(/<(script|style|figcaption|iframe)\b[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<br\s*\/?>|<\/(?:p|div|li|h\d|tr)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ');
  return withoutNotices(tidy(inner));
}

/** 붙임 가운데 글을 꺼낼 수 있는 것(.hwpx)의 주소 */
export function hwpxLink(html: string, base: string): string | null {
  for (const m of html.matchAll(/<a\b[^>]*href=["']([^"']*\/common\/download\.do\?[^"']*)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    const near = html.slice(Math.max(0, m.index! - 400), m.index! + m[0].length);
    if (/\.hwpx/i.test(m[0]) || /\.hwpx[^<]*<[^>]*>\s*(?:<[^>]*>\s*)*$/i.test(near.slice(0, near.length - m[0].length))) {
      const u = new URL(entities(m[1]), base);
      if (isPolicyBriefing(u.href)) return u.href;
    }
  }
  return null;
}

const MAX_PART = 6 * 1024 * 1024;

/** zip 안의 글 파일을 이름으로 골라 읽는다(목차를 따라감 · 저장 0 과 deflate 8 만). */
export function unzipText(buf: Buffer, want: RegExp): Array<{ name: string; text: string }> {
  const out: Array<{ name: string; text: string }> = [];
  const end = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 5, 6]));
  if (end < 0 || end + 20 > buf.length) return out;
  let at = buf.readUInt32LE(end + 16);
  for (let n = buf.readUInt16LE(end + 10); n > 0 && at + 46 <= buf.length && buf.readUInt32LE(at) === 0x02014b50; n--) {
    const method = buf.readUInt16LE(at + 10);
    const size = buf.readUInt32LE(at + 20);
    const nameLen = buf.readUInt16LE(at + 28);
    const local = buf.readUInt32LE(at + 42);
    const name = buf.toString('utf8', at + 46, at + 46 + nameLen);
    at += 46 + nameLen + buf.readUInt16LE(at + 30) + buf.readUInt16LE(at + 32);
    if (!want.test(name) || local + 30 > buf.length) continue;
    const from = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    const raw = buf.subarray(from, from + size);
    try {
      out.push({ name, text: (method === 8 ? zlib.inflateRawSync(raw, { maxOutputLength: MAX_PART }) : raw).toString('utf8') });
    } catch {
      /* 이 조각만 건너뜀 */
    }
  }
  return out.sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }));
}

export function hwpxText(buf: Buffer): string {
  const xml = unzipText(buf, /^Contents\/section\d+\.xml$/i).map((p) => p.text).join('\n');
  const text = xml.replace(/<\/hp:p>/g, '\n').replace(/<hp:(?:tab|lineBreak)\b[^>]*\/?>/g, ' ').replace(/<[^>]+>/g, '');
  return withoutNotices(tidy(text));
}

/** 보도자료의 머리 표(보도시점 · 배포 · 담당 부서)를 지나 글이 시작하는 곳부터 */
export function pressBody(text: string): string {
  const lines = text.split('\n');
  const first = lines.findIndex((l) => l.length >= 50 && /[다요음함]\.?["”’)]*\s*$|[가-힣]{2,}(?:은|는|이|가)\s/.test(l));
  return (first > 0 ? lines.slice(first) : lines).join('\n');
}

export async function policyBriefingBody(html: string, url: string): Promise<string> {
  const text = policyNewsText(html);
  if (text.length >= 120) return text;
  const link = hwpxLink(html, url);
  if (!link) return '';
  try {
    const res = await axios.get(link, {
      timeout: 10000, maxRedirects: 3, responseType: 'arraybuffer', maxContentLength: 20 * 1024 * 1024,
      headers: { 'User-Agent': 'Mozilla/5.0', Referer: url }, validateStatus: (s) => s === 200,
    });
    const body = pressBody(hwpxText(Buffer.from(res.data)));
    return body.length >= 120 ? body : '';
  } catch {
    return '';
  }
}
