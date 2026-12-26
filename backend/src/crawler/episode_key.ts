// ============================================================
// episode_key.ts (NEWS-ADDICT-4 ■4) — 같은 방송(한 회차)이 여러 영상으로 올라온 것을 한 편으로 세는 열쇠(규칙 · 새 호출 0 · 저장 0).
// 열쇠 = 방송사 | 원 방송일 | 프로그램. 원 방송일은 제목 → 설명의 「이 영상은 …에 방송된」 · 「방송일자 :」 줄에서 읽는다(broadcast_aired).
// 원 방송일을 읽지 못한 영상은 저마다 한 편이다(짐작으로 합치지 않는다).
// ============================================================
import { originalAirDate, parseBroadcastRawBody } from './broadcast_aired';

export interface EpisodeInfo {
  episodeKey: string;
  /** 원 방송일 YYYY-MM-DD(못 읽으면 null) */
  airedOn: string | null;
}

/** 한 방송사가 같은 날 내보낸 서로 다른 프로그램을 가르는 이름(제목과 설명에 있는 것만). */
const PROGRAMS = [
  '추적60분', '시사기획창', '시사기획', '취재파일4321', '다큐인사이트', '다큐프라임', '다큐잇', 'PD수첩', '그것이알고싶다', '궁금한이야기Y', '생로병사의비밀',
  '스트레이트', '실화탐사대', '명견만리', '다큐온', '세상의모든다큐', '월요기획', '시사직격', '뉴스토리', '명의', '탐사보도세븐', '스포트라이트', '꼬리에꼬리를무는그날이야기',
];

function programOf(text: string): string {
  const t = text.replace(/[\s〈〉＜＞<>「」『』[\]]/g, '');
  const hit = PROGRAMS.find((p) => t.includes(p));
  return hit === '시사기획' ? '시사기획창' : hit || '';
}

export function episodeOf(r: { id: number; title: string; source: string; publishedAt: string; rawBody?: string | null }): EpisodeInfo {
  const body = parseBroadcastRawBody(r.rawBody || '');
  // 제목 끝 「(KBS 26.11.24.)」 — broadcast_aired 는 방송사 이름이 든 괄호를 읽지 않는다(저장하는 날짜는 그대로 두고 여기서만 읽는다)
  const tail = /\((?:KBS|MBC|SBS|EBS)\s*(\d{2})\.(\d{1,2})\.(\d{1,2})\.?\)\s*$/i.exec(r.title);
  const aired = tail
    ? `20${tail[1]}-${tail[2].padStart(2, '0')}-${tail[3].padStart(2, '0')}`
    : originalAirDate(r.title, body.description, body.uploadedAt || r.publishedAt, 1)?.aired || null;
  if (!aired) return { episodeKey: `v|${r.id}`, airedOn: null };
  const outlet = r.source.replace(/\s+/g, '').toUpperCase().match(/^(KBS|MBC|SBS|EBS|JTBC|YTN|TVN|MBN|채널A|TV조선)/)?.[1] || r.source.trim();
  return { episodeKey: `${outlet}|${aired}|${programOf(r.title) || programOf(r.source) || programOf(body.description)}`, airedOn: aired };
}
