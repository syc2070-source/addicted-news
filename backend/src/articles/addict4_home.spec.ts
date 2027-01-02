/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-return, @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-require-imports */
// NEWS-ADDICT-4 — 로고(■1) · 주요 뉴스는 전국 사안만(■2) · 분야별 기사(■3) · 방송 합치기(■4) · 대문 차례(■5) · 해외 출처(■6) · 「나라별」 고리(■7).
// 시계 · 시간대 · 요일에 기대지 않는다: 때는 모두 고정 값이다.
import * as fs from 'fs';
import * as path from 'path';
import { ClusterInfo } from '../crawler/event_cluster';
import { groupScale, scaleOf } from '../crawler/article_scale';
import { episodeOf } from '../crawler/episode_key';
import { fieldProfile, topicTitleWords } from '../crawler/field_profile';
import { judgeSystem } from '../crawler/judge_prompt';
import { buildExtrasUpdate } from '../crawler/row_extras';
import { planResolution } from '../crawler/url_resolve';
import { LightRow, TopRule, rankTopWeighted, repeatedTerms } from './cluster_view';

const front = path.join(__dirname, '..', '..', '..', 'frontend');
const read = (...p: string[]) => fs.readFileSync(path.join(front, ...p), 'utf8');
const H = require(path.join(front, 'assets', 'home', 'home_rules.js'));
const PAGES = ['about', 'category', 'countries', 'encyclopedia', 'feature', 'rapha', 'reports'].map((p) => `${p}.html`);

describe('NEWS-ADDICT-4 ■2 — 사안의 크기와 주요 뉴스', () => {
  const now = Date.parse('2026-12-26T13:00:00+09:00');
  const rule = { ...fieldProfile().top_rank!, topic_words: topicTitleWords() } as TopRule;
  const row = (id: number, title: string, source: string, hoursAgo: number, scale: LightRow['scale'], summary = ''): LightRow => ({
    id, title, source, sourceUrl: '', publishedAt: '', publishedTs: null, sourceGrade: 'press', category: null,
    ts: now - hoursAgo * 3600000, summaryOk: true, scale, terms: repeatedTerms(title, summary, rule),
  });
  const rank = (groups: LightRow[][], r: TopRule = rule) => {
    const light = new Map<number, LightRow>();
    const index = new Map<number, ClusterInfo>();
    groups.forEach((g, n) => {
      const info: ClusterInfo = { clusterId: String(n + 1), size: g.length, representativeId: g[0].id, memberIds: g.map((x) => x.id) };
      for (const x of g) {
        light.set(x.id, x);
        if (g.length > 1) index.set(x.id, info);
      }
    });
    return rankTopWeighted(light, index, now, r, 3);
  };

  it('설정: 크기로 고른다 · 크기는 요약 호출이 답하고 관문의 판정 글에는 들어가지 않는다', () => {
    expect(rule.national_only).toBe('scale');
    expect(fieldProfile().prompts.scale_system).toContain('national');
    // 의학회 지침을 풀어 쓴 건강 글도 알림(12-28 에 다시 오를 뻔한 것을 막음)
    expect(fieldProfile().prompts.scale_system).toContain('건강 상식 글로 본다');
    expect(judgeSystem()).not.toContain('scale');
  });

  it('답 읽기: 세 갈래만 받는다 · 묶음은 많은 쪽, 같으면 작은 쪽, 값이 없으면 모름', () => {
    expect(scaleOf('National', '중앙 부처 통계')).toEqual({ v: 'national', why: '중앙 부처 통계' });
    expect(scaleOf('big', 'x')).toBeNull();
    expect(scaleOf(undefined, undefined)).toBeNull();
    expect(groupScale(['national', null, 'national', 'notice'])).toBe('national');
    expect(groupScale(['national', 'notice'])).toBe('notice');
    expect(groupScale([null, undefined])).toBeNull();
  });

  it('전국 사안만 오른다: 알림 · 지역 · 값 없는 것은 자리가 비어도 오르지 않는다 · 0건이면 빈 목록', () => {
    const notice = [row(1, '금연펀드 성공률 47% - 뉴시스', '뉴시스', 2, 'notice'), row(2, '금연펀드 신규 모집 - 연합뉴스', '연합뉴스', 2, 'notice')];
    const region = [row(3, '도박 예방 조례 통과 - 조선일보', '조선일보', 3, 'regional')];
    const blank = [row(4, '음주 상식 - 동아일보', '동아일보', 1, null)];
    const nation = [row(5, '청소년 마약사범 5배 - 동아일보', '동아일보', 100, 'national')];
    expect(rank([notice, region, blank, nation]).map((p) => [p.id, p.window])).toEqual([[5, '7d']]);
    expect(rank([notice, region, blank])).toEqual([]);
  });

  it('차례: 다룬 전국 매체 수 → 새 것 · 최근 7일 밖은 뺀다', () => {
    const two = [row(1, '스웨덴 흡연율 4% - 연합뉴스', '연합뉴스', 150, 'national'), row(2, '금연국가 된 스웨덴 - 조선일보', '조선일보', 149, 'national')];
    const older = [row(3, '도박 사범 급증 - 한겨레', '한겨레', 50, 'national')];
    const newer = [row(4, '마약 대책 발표 - 동아일보', '동아일보', 5, 'national')];
    const out = [row(5, '알코올 통계 - 동아일보', '동아일보', 170, 'national')];
    const got = rank([older, newer, two, out]);
    expect(got.map((p) => p.nationalOutlets)).toEqual([2, 1, 1]);
    expect(got.slice(1).map((p) => p.id)).toEqual([4, 3]);
  });

  it('같은 사안은 한 번: 되풀이하는 긴 낱말 · 제목의 큰 금액이 같으면 한 자리', () => {
    const s = '유사니코틴 수입이 늘었다. 유사니코틴은 규제를 받지 않는다.';
    const a = [row(1, '전자담배 규제 한계 - 문화일보', '문화일보', 5, 'national', s)];
    const b = [row(2, '담배 범위 넓혀야 - 뉴스1', '뉴스1', 6, 'national', s)];
    expect(rank([a, b]).map((p) => p.id)).toEqual([1]);
    expect(repeatedTerms('1조 4천억대 도박판', '', rule)).toEqual(['14000억']);
    expect(repeatedTerms('1조4000억 불법도박 검거', '', rule)).toEqual(['14000억']);
    expect(repeatedTerms('예산 97억→119억', '', rule)).toEqual([]);
  });

  it('빗댄 낱말(「자동차계의 펜타닐」)뿐인 제목은 이 사이트의 주요 뉴스가 아니다', () => {
    expect(rank([[row(1, '“자동차계의 펜타닐”…미 하원 판매 금지법 가결 - 중앙일보', '중앙일보', 5, 'national')]])).toEqual([]);
    expect(rank([[row(1, '미 하원, 펜타닐 금지법 가결 - 중앙일보', '중앙일보', 5, 'national')]])).toHaveLength(1);
  });

  it('크기를 둘 칸이 없을 때의 길: 전국 매체 2곳 이상', () => {
    const one = [row(1, '마약 대책 - 동아일보', '동아일보', 5, null)];
    const two = [row(2, '도박 사범 급증 - 연합뉴스', '연합뉴스', 9, null), row(3, '불법 도박 늘어 - 조선일보', '조선일보', 8, null)];
    expect(rank([one, two], { ...rule, national_only: 'outlets' }).map((p) => p.nationalOutlets)).toEqual([2]);
  });

  it('저장: 있는 JSON 칸에 함께 적고, 주소를 다시 풀어도 남는다', () => {
    const flags = { tier: true, publishedTs: true, sourceGrade: true, urlResolve: true } as never;
    const scale = { v: 'national' as const, why: '전국 통계' };
    const x = { tier: 'publish' as const, publishedTs: null, sourceGrade: null, urlResolve: null, scale };
    const u = buildExtrasUpdate(1, x, flags)!;
    expect(u.sql).toContain('url_resolve = $2::jsonb');
    expect(JSON.parse(String(u.params[1]))).toEqual({ scale });
    const base = { id: 1, source_url: 'https://news.google.com/x', google_url: null, source: null, outlet_id: null, title: '', original_title: null };
    const at = new Date('2026-12-27T00:00:00Z');
    for (const to of [null, 'https://example.org/a'])
      expect(planResolution({ ...base, url_resolve: { scale } } as never, to, at).state.scale).toEqual(scale);
  });
});

describe('NEWS-ADDICT-4 ■3 — 분야별 기사', () => {
  const a = (id: number, day: string, x: Record<string, unknown> = {}) => ({ id, publishedAt: day, isForeign: false, clusterId: null, ...x });
  const today = '2026-12-27';

  it('분야마다 최신 3건 · 주요 뉴스에 나온 사안은 뺌 · 같은 사안은 분야끼리도 한 번', () => {
    const r = H.pickFields(
      [
        { key: 'policy', items: [a(1, '2026-12-26', { clusterId: '9' }), a(2, '2026-12-25'), a(3, '2026-12-24'), a(4, '2026-12-23'), a(5, '2026-12-22')] },
        { key: 'alcohol', items: [a(3, '2026-12-24'), a(6, '2026-12-22'), a(7, '2026-12-23', { isForeign: true }), a(8, '2026-12-10')] },
      ],
      [a(100, '2026-12-26', { clusterId: '9' })], today, 3,
    );
    expect(r.fields.map((f: any) => f.rows.map((x: any) => x.id))).toEqual([[2, 3, 4], [6, 8]]); // 7(해외 매체)은 오르지 않는다(ADDICT-6 ■5)
    expect(H.pickWorld([a(7, '2026-12-23', { isForeign: true }), a(9, '2026-12-22', { isForeign: true, source: '다른 매체' }), a(2, '2026-12-25')], [], r.seen, 6).map((x: any) => x.id)).toEqual([7, 9]);
  });

  it('최근 14일(오늘 포함 · NEWS-ADDICT-7)에 새 기사가 없으면 빈 칸 표시 · 주요 뉴스뿐이면 그것을 보인다 · 못 읽었으면 따로', () => {
    const top = [a(1, '2026-12-26')];
    const r = H.pickFields(
      [{ key: 'a', items: [a(5, '2026-12-13')] }, { key: 'b', items: [a(6, '2026-12-21')] }, { key: 'c', items: [a(1, '2026-12-26')] }, { key: 'd', items: null }],
      top, today, 3,
    );
    expect(r.fields.map((f: any) => [f.quiet, f.failed, f.rows.length])).toEqual([[true, false, 0], [false, false, 1], [false, false, 1], [false, true, 0]]);
  });

  it('대문의 분야 이름 = 설정의 분야 이름 · 없을 때의 글', () => {
    const js = read('assets', 'home', 'home.js');
    for (const c of fieldProfile().categories.list) expect(js).toContain(`'${c}'`);
    expect(JSON.parse(read('messages', 'ko.json')).fields.quiet).toBe('최근 14일 새 기사 없음');
  });
});

describe('NEWS-ADDICT-4 ■4 — 방송: 같은 방송은 한 편', () => {
  const ep = (id: number, title: string, source: string, body = '', publishedAt = '2026-12-15') =>
    episodeOf({ id, title, source, publishedAt, rawBody: body ? `게시 시각: 2026-12-15T09:00:00Z\n\n${body}` : null });

  it('열쇠: 방송사 · 원래 방송된 날 · 프로그램 — 제목 꼴이 달라도 같은 회차면 같다', () => {
    const k = ep(1, '도박에 빠진 노인들 | 추적60분 KBS 261211 방송', 'KBS 추적60분').episodeKey;
    expect(ep(2, '30년차 기술자의 사연 | 추적60분 KBS 261211 방송', 'KBS 추적60분').episodeKey).toBe(k);
    expect(ep(3, '병사는 도박 중 [풀영상] | 창 572회 (KBS 26.11.24.)', 'KBS 시사기획 창').episodeKey).toBe(
      ep(4, '초소에서 도박을? | KBS 시사기획 창 20261124 방송', 'KBS 다큐인사이트').episodeKey,
    );
  });

  it('날을 못 읽으면 저마다 한 편(짐작으로 합치지 않는다) · 날이 다르면 다른 편', () => {
    expect(ep(5, '도박 인터뷰 | 추적60분 KBS 방송', 'KBS 추적60분')).toEqual({ episodeKey: 'v|5', airedOn: null });
    expect(ep(6, 'x | 추적60분 KBS 261211 방송', 'KBS 추적60분').episodeKey).not.toBe(ep(7, 'x | 추적60분 KBS 260522 방송', 'KBS 추적60분').episodeKey);
  });

  it('접기: 회차마다 하나 · 전체 영상이 먼저 · 원래 방송된 날 차례', () => {
    const v = (id: number, title: string, episodeKey: string, airedOn: string | null, publishedAt: string) => ({ id, title, episodeKey, airedOn, publishedAt, imageUrl: 'x' });
    const r = H.foldEpisodes([
      v(1, '조각', 'K|1', '2026-12-11', '2026-12-16'), v(2, '[full] 본편', 'K|1', '2026-12-11', '2026-12-12'),
      v(3, '다른 편', 'v|3', null, '2026-12-13'), v(4, '[실시간] 옛 편', 'K|2', '2026-11-24', '2026-12-20'),
    ]);
    expect(r.map((e: any) => [e.main.id, e.day, e.others.length])).toEqual([[3, '2026-12-13', 0], [2, '2026-12-11', 1], [4, '2026-11-24', 0]]);
    // 열쇠가 없는 응답(백엔드가 옛 판)이면 영상마다 한 편
    expect(H.foldEpisodes([{ id: 1, publishedAt: '2026-12-01' }, { id: 2, publishedAt: '2026-12-01' }])).toHaveLength(2);
  });
});

describe('NEWS-ADDICT-4 ■1 ■5 ■6 ■7 — 로고 · 차례 · 출처 · 고리', () => {
  it('로고: 윤곽선뿐인 SVG 두 벌 · 글꼴 파일은 싣지 않는다 · 모든 페이지가 같은 그림과 대체 글을 쓴다', () => {
    for (const [f, color] of [['logo-white.svg', '#ffffff'], ['logo-black.svg', '#000000']]) {
      const svg = read('assets', 'home', f);
      expect(svg).toContain(`fill="${color}"`);
      expect(svg).not.toMatch(/<text|font-family|@font-face|<image/);
    }
    for (const p of PAGES) {
      expect(read(p)).toContain('<a class="brand" href="/"><img class="brandLogo" src="/assets/home/logo-white.svg?v=addict4" alt="중독뉴스"');
      expect(read(p)).not.toContain('brandKo');
      expect(read(p).match(/<nav class="nav"[^>]*>[\s\S]*?<\/nav>/)![0].match(/href="\/countries\.html"/g)).toHaveLength(1);
    }
    expect(read('assets', 'home', 'home.js')).toContain('<a class="brand" href="');
    const fonts: string[] = [];
    const walk = (d: string) => fs.readdirSync(d, { withFileTypes: true }).forEach((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : fonts.push(e.name)));
    walk(front);
    expect(fonts.filter((f) => /HMFMOLD|HMKMOLD|\.ttf$/i.test(f))).toEqual([]);
  });

  it('들어온 소식은 한 줄 · 주요 뉴스가 없으면 칸을 두지 않는다 · 규칙 파일은 시계를 읽지 않는다', () => {
    const js = read('assets', 'home', 'home.js');
    expect(js).toContain("if (!top.length) return '';");
    expect(js).not.toMatch(/chronicleSection|issueSection|class="tile/);
    expect(JSON.parse(read('messages', 'ko.json')).today.line).toBe('{when} 들어온 소식:');
    expect(read('assets', 'home', 'home_rules.js')).not.toMatch(/Date\.now|new Date\(\)/);
    for (const p of ['index.html', 'preview/home/index.html']) expect(read(p).indexOf('home_rules.js')).toBeLessThan(read(p).indexOf('/assets/home/home.js'));
  });

  it('해외 전문 출처: 번호와 주소가 겹치지 않고 모두 https', () => {
    const feeds = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'data', 'specialty_press_rss.json'), 'utf8')).feeds;
    expect(feeds).toHaveLength(21);
    for (const k of ['feed_id', 'outlet_id', 'rss_url']) expect(new Set(feeds.map((f: any) => f[k])).size).toBe(21);
    for (const f of feeds) expect(f.rss_url).toMatch(/^https:\/\//);
  });
});
