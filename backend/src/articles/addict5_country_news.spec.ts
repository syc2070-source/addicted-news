// NEWS-ADDICT-5 — 나라 달기(■1 ■2) · 나라별 중독뉴스(■3) · 너비(■4) · 주요 뉴스에서 해외 매체 빼기(■5). 시계 · 시간대 · 요일에 기대지 않는다.
import * as fs from 'fs';
import * as path from 'path';
import { countriesOf } from '../crawler/article_country';
import { COUNTRY_KO } from '../crawler/country_names';
import { summarySystemKo, summarySystemTranslate } from '../crawler/deepseek_summary';
import { judgeSystem } from '../crawler/judge_prompt';
import { ClusterInfo } from '../crawler/event_cluster';
import { fieldProfile, topicTitleWords } from '../crawler/field_profile';
import { buildExtrasUpdate } from '../crawler/row_extras';
import { planResolution } from '../crawler/url_resolve';
import { LightRow, TopRule, rankTopWeighted } from './cluster_view';
import { CountryRaw, countryCounts, countryPage, countryRows, fieldMatcher, parseDays, sinceDay } from './country_view';

const front = path.join(__dirname, '..', '..', '..', 'frontend');
const read = (...p: string[]) => fs.readFileSync(path.join(front, ...p), 'utf8');
/* eslint-disable @typescript-eslint/no-require-imports */
const R = require(path.join(front, 'assets', 'country_news', 'country_news_rules.js'));

describe('나라 달기', () => {
  it('ISO3 만 · 겹친 부호는 하나 · 모르는 부호는 버림 · 넷 이상이면 비움 · 목록이 아니면 답 없음', () => {
    expect(countriesOf(['phl', 'KOR', 'PHL'])).toEqual(['PHL', 'KOR']);
    expect(countriesOf(['EU', 'XXX', 'toString'])).toEqual([]);
    expect(countriesOf(['KOR', 'USA', 'JPN', 'CHN'])).toEqual([]);
    expect(countriesOf([])).toEqual([]);
    for (const v of [undefined, null, 'KOR', { a: 1 }]) expect(countriesOf(v)).toBeNull();
  });

  it('물음은 요약 호출에만 있다 · 관문의 판정 글에는 없다', () => {
    const q = fieldProfile().prompts.country_system!;
    expect(q).toContain('매체의 나라가 아니라');
    expect(summarySystemKo()).toContain(q);
    expect(summarySystemTranslate()).toContain(q);
    expect(judgeSystem()).not.toContain('countries');
  });

  it('기존 JSON 칸에 다른 값과 함께 적고, 주소를 다시 풀어도 남는다 · 빈 목록도 답으로 적는다', () => {
    const flags = { tier: true, publishedTs: true, sourceGrade: true, urlResolve: true };
    const base = { tier: 'publish' as const, publishedTs: null, sourceGrade: null, urlResolve: null };
    const scale = { v: 'national' as const, why: '통계' };
    const u = buildExtrasUpdate(1, { ...base, scale, countries: ['KOR'] }, flags)!;
    expect(JSON.parse(String(u.params[1]))).toEqual({ scale, countries: ['KOR'] });
    expect(JSON.parse(String(buildExtrasUpdate(1, { ...base, countries: [] }, flags)!.params[1]))).toEqual({ countries: [] });
    expect(buildExtrasUpdate(1, { ...base, countries: null }, flags)).toBeNull();
    const row = { id: 1, source_url: 'https://news.google.com/x', google_url: null, source: null, outlet_id: null, title: 't', original_title: null, url_resolve: { status: 'pending', attempts: 1, at: '', scale, countries: ['PHL'] } };
    for (const to of [null, 'https://example.org/a']) {
      expect(planResolution(row as never, to, new Date('2026-12-27T00:00:00Z')).state).toMatchObject({ scale, countries: ['PHL'] });
    }
  });
});

describe('나라마다의 수와 목록', () => {
  const conf = fieldProfile().news_fields!;
  const fieldsOf = fieldMatcher(conf.rules, conf.ignore);
  const raw = (id: number, title: string, day: string, countries: unknown, cluster_id: string | null = null, summary = ''): CountryRaw => ({
    id, title, summary, source: '매체', source_url: `https://example.org/${id}`, day, cluster_id, countries,
  });
  const rows = countryRows([
    raw(1, '필리핀 온라인 도박 단속', '2026-12-20', ['PHL', 'KOR']),
    raw(2, '금연 캠페인', '2026-12-26', ['KOR']),
    raw(3, '금연 캠페인 열려', '2026-12-26', null, '7'),
    raw(4, '금연 캠페인 연다', '2026-12-25', ['KOR'], '7'),
    raw(5, '유럽연합 담배세', '2026-12-26', [], '7'),
    raw(6, '답 없는 기사', '2026-12-26', null),
    raw(7, '마약 압수', '2026-09-28', ['USA']),
    raw(8, '마약 압수', '2026-09-27', ['USA']),
  ], fieldsOf);

  it('답이 없는 기사는 같은 소식의 나라를 따르고, 「분명하지 않음」은 비워 둔다 · 새 것부터', () => {
    expect(rows.map((r) => r.id)).toEqual([3, 2, 4, 1, 7, 8]);
    expect(rows[0].countries).toEqual(['KOR']);
  });

  it('수 = 목록의 길이(기간 · 분야를 골라도) · 두 나라 일은 두 나라에 모두', () => {
    const since = sinceDay('2026-12-26', 90);
    expect(since).toBe('2026-09-28');
    for (const p of [{ since }, { since: '' }, { since: '', field: 'gambling' }, { since, field: 'tobacco' }]) {
      for (const c of countryCounts(rows, p)) {
        const page = countryPage(rows, c.iso3, p, 1, 20);
        expect(page.total).toBe(c.count);
        for (const a of page.items) if ('field' in p) expect(a.fields).toContain(p.field);
      }
    }
    expect(countryCounts(rows, { since }).map((c) => [c.name, c.count])).toEqual([['한국', 4], ['미국', 1], ['필리핀', 1]]);
    expect(countryPage(rows, 'KOR', { since: '' }, 2, 3).items.map((a) => a.id)).toEqual([1]);
    expect(countryPage(rows, 'FRA', { since: '' }, 1, 20)).toEqual({ total: 0, totalPages: 0, items: [] });
    expect([parseDays('30'), parseDays('0'), parseDays(undefined), parseDays('7')]).toEqual([30, 0, 90, 90]);
  });

  it('분야: 제목이 먼저 · 제목에 없으면 요약 · 「사행성 게임」은 도박', () => {
    expect(fieldsOf('청소년 도박 · 마약 예방', '')).toEqual(['drugs', 'gambling']);
    expect(fieldsOf('협의체 출범', '절주 상담과 음주 교육, 흡연')).toEqual(['alcohol']);
    expect(fieldsOf('불법 사행성 게임 예방 교육', '')).toEqual(['gambling']);
    expect(fieldsOf('게임 과몰입 상담', '')).toEqual(['gaming']);
    expect(fieldsOf('중독 예방 토크콘서트', '')).toEqual([]);
    expect(conf.rules.map((r) => r.key).sort()).toEqual(R.FIELDS.map((f: string[]) => f[0]).filter(Boolean).sort());
  });
});

describe('나라별 중독뉴스 화면', () => {
  it('주소: 처음 값은 한국 · 최근 90일 · 전체 분야 · 옛 통계 주소는 같은 나라와 분야로 넘어간다', () => {
    expect(R.read('')).toEqual({ c: 'KOR', f: '', d: '90' });
    expect(R.read('?c=usa&f=gambling&d=30')).toEqual({ c: 'USA', f: 'gambling', d: '30' });
    expect(R.read('?c=<x>&f=zzz&d=7')).toEqual({ c: 'KOR', f: '', d: '90' });
    expect(R.href(R.read('?c=USA&f=gambling'))).toBe('/countries.html?c=USA&f=gambling');
    for (const s of [{ c: 'PHL', f: 'drugs', d: '0' }, { c: 'KOR', f: '', d: '90' }]) expect(R.read(R.href(s).split('?')[1])).toEqual(s);
    expect(read('country.html')).toContain('location.replace(CountryNewsRules.href(CountryNewsRules.read(location.search)))');
  });

  it('통계 화면으로 가는 길이 없다(어느 페이지도 통계 파일을 부르지 않는다)', () => {
    const pages = fs.readdirSync(front).filter((f) => f.endsWith('.html'));
    for (const p of [...pages, 'preview/home/index.html']) {
      expect(read(p)).not.toMatch(/assets\/countries\/|globe_mount\.js|addict_store_export|country\.html|나라별 중독 통계/);
    }
    for (const f of ['assets/home/home.js', 'assets/country_news/country_news.js', 'assets/globe/news_globe.js']) {
      expect(read(f)).not.toMatch(/country\.html|country_index|addict_store_export/);
    }
  });

  it('색: 묶는 금은 한국을 빼고 정하고 한국은 늘 가장 짙다 · 범례에 한국의 수', () => {
    const src = read('assets', 'globe', 'news_globe.js');
    const win: any = {};
    new Function('window', 'document', src)(win, {});
    let given: number[] = [];
    const mod = {
      RAMP: ['a', 'b', 'c', 'd', 'e'],
      makeScale: (v: number[]) => ((given = v), { bins: [[1, 2], [3, 9]], classOf: (n: number) => (n <= 2 ? 0 : 1) }),
      rampColor: (i: number) => ['a', 'e'][i],
    };
    const p = win.NewsGlobe.paint([{ iso3: 'KOR', count: 1472 }, { iso3: 'USA', count: 9 }, { iso3: 'PHL', count: 2 }], mod);
    expect(given).toEqual([9, 2]);
    expect(p.home).toBe(1472);
    expect([p.colorOf('KOR', 1472), p.colorOf('KOR', 1), p.colorOf('USA', 9), p.colorOf('PHL', 2)]).toEqual(['e', 'e', 'e', 'a']);
    expect(win.NewsGlobe.paint([{ iso3: 'KOR', count: 3 }], mod)).toMatchObject({ bins: [], home: 3 });
    // 지구본이 쓰는 이름 = 목록이 쓰는 이름
    for (const [k, v] of Object.entries(win.NewsGlobe.NAMES)) expect(COUNTRY_KO[k]).toBe(v);
  });

  it('중독사회에 화면이 있는 나라 목록: 아는 부호만 · 없는 나라에는 줄을 내지 않는다', () => {
    const list = JSON.parse(read('data', 'society_countries.json')).countries as string[];
    expect(list.length).toBeGreaterThan(200);
    for (const c of list) expect(COUNTRY_KO[c]).toBeTruthy();
    expect(list).not.toContain('FLK');
    expect(read('assets', 'country_news', 'country_news.js')).toContain('soc.hidden = society.indexOf(state.c) < 0');
  });

  it('너비: 머리 띠와 칸이 같은 값(1200 · 48 · 600 아래 16)', () => {
    const frame = read('assets', 'home', 'frame.css');
    expect(frame).toMatch(/--frame-max: 1200px;/);
    expect(frame).toMatch(/--frame-side: 48px;/);
    expect(frame).toMatch(/--frame-side: 16px;/);
    const head = read('assets', 'home', 'head.css');
    expect(head).toContain('min(1200px, calc(100% - 96px))');
    expect(head).toContain('max-width: calc(100% - 32px)');
  });
});

describe('주요 뉴스 — 한국의 전국 매체가 다룬 일만', () => {
  const rule = { ...fieldProfile().top_rank!, topic_words: topicTitleWords() } as TopRule;
  const now = Date.parse('2026-12-28T13:00:00+09:00');
  const row = (id: number, title: string, source: string, hoursAgo: number): LightRow => ({
    id, title, source, sourceUrl: '', publishedAt: '', publishedTs: null, sourceGrade: null, ts: now - hoursAgo * 3600000, summaryOk: true, scale: 'national', terms: [],
  });
  const pick = (rows: LightRow[], index = new Map<number, ClusterInfo>()) => rankTopWeighted(new Map(rows.map((r) => [r.id, r])), index, now, rule, 3).map((p) => p.id);

  it('해외 매체만 다룬 전국 사안 · 전국 매체가 아닌 곳만 다룬 일은 오르지 않는다', () => {
    expect(rule.national_outlet_min).toBe(1);
    const rows = [row(1, '불법 베팅, 브라질인 유혹', 'O Estado de S. Paulo', 5), row(2, '마약수사 보완 입법 추진', '간호사신문', 5), row(3, '청소년 마약사범 5배', '동아일보', 90)];
    expect(pick(rows)).toEqual([3]);
    expect(pick(rows.slice(0, 2))).toEqual([]);
  });

  it('해외 매체와 전국 매체가 함께 다룬 일은 전국 매체의 기사로 보인다', () => {
    const rows = [row(1, '스웨덴 금연 국가', 'The Independent', 5), row(2, '스웨덴 금연 국가 됐다', '연합뉴스', 9)];
    const info: ClusterInfo = { clusterId: '1', size: 2, representativeId: 1, memberIds: [1, 2] };
    expect(pick(rows, new Map([[1, info], [2, info]]))).toEqual([2]);
  });
});
