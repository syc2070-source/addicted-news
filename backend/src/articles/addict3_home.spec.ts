/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-return, @typescript-eslint/no-unsafe-argument */
// NEWS-ADDICT-3 — 구획(■1) · 구간 제목(■2) · 주요 뉴스 규칙(■3) · 분야를 고른 나라 페이지(■4) · 오늘과 최근 7일(■5) · 일부만 잰 값(■6) · 지구본(■8).
// 시계 · 시간대 · 요일에 기대지 않는다: 때는 모두 고정 값이고, 날짜 셈은 코드가 KST 로 직접 한다.
import * as crypto from 'crypto';
import * as fs from 'fs';
import * as path from 'path';
import { ArticlesService } from './articles.service';
import { fieldProfile, topicTitleWords } from '../crawler/field_profile';
import { ClusterInfo } from '../crawler/event_cluster';
import {
  LightRow,
  TopRule,
  isEventNotice,
  outletCountOf,
  rankTopWeighted,
  titleBody,
} from './cluster_view';

const front = path.join(__dirname, '..', '..', '..', 'frontend');
const read = (...p: string[]) =>
  fs.readFileSync(path.join(front, ...p), 'utf8');
const sha = (...p: string[]) =>
  crypto
    .createHash('sha256')
    .update(read(...p).replace(/\r\n/g, '\n'))
    .digest('hex');
/* eslint-disable @typescript-eslint/no-require-imports */
const T = require(path.join(front, 'assets', 'home', 'today_rules.js'));
const R = require(
  path.join(front, 'assets', 'countries', 'countries_rules.js'),
);

describe('NEWS-ADDICT-3 ■3 — 주요 뉴스: 같은 사안을 다룬 서로 다른 매체 수', () => {
  const base = {
    ...fieldProfile().top_rank!,
    national_only: undefined, // NEWS-ADDICT-4 의 새 규칙을 끈 앞 규칙(뺄 때 돌아가는 자리)
    topic_words: topicTitleWords(),
  } as TopRule;
  const now = Date.parse('2026-12-26T13:00:00+09:00');
  const row = (
    id: number,
    title: string,
    source: string,
    hoursAgo: number,
  ): LightRow => ({
    id,
    title,
    source,
    sourceUrl: '',
    publishedAt: '',
    publishedTs: null,
    sourceGrade: 'press',
    category: null,
    ts: now - hoursAgo * 3600000,
    summaryOk: true,
  });
  const state = (groups: LightRow[][]) => {
    const light = new Map<number, LightRow>();
    const index = new Map<number, ClusterInfo>();
    groups.forEach((g, n) => {
      const info: ClusterInfo = {
        clusterId: String(n + 1),
        size: g.length,
        representativeId: g[0].id,
        memberIds: g.map((r) => r.id),
      };
      for (const r of g) {
        light.set(r.id, r);
        if (g.length > 1) index.set(r.id, info);
      }
    });
    return { light, index };
  };

  it('설정: 전국 매체 수로 세는 꼴이 켜져 있고, 행사 알림 규칙은 꺼져 있다(표본 50건에서 72% — 80% 에 못 미침)', () => {
    const r = fieldProfile().top_rank!;
    expect(r.outlet_first).toBe('national_score');
    expect(r.event_notice?.enabled).toBe(false);
    expect(r.event_notice?.words.length).toBeGreaterThan(10);
  });

  it('매체 수: 같은 매체의 기사 여럿은 하나 · 제목이 글자까지 같은 받아 실은 기사는 한 매체 · 모음 사이트는 제목 끝 매체 이름으로', () => {
    expect(titleBody('[속보] 마약 사범, 5배 늘어 - 연합뉴스')).toBe(
      '마약사범5배늘어',
    );
    // 같은 매체 두 건
    expect(
      outletCountOf([
        { source: '연합뉴스', title: '청소년 마약 사범 5배' },
        { source: '연합뉴스', title: '청소년 마약 사범 10년 새 5배(종합)' },
      ]),
    ).toBe(1);
    // 통신사 기사를 그대로 받아 실은 두 매체 = 한 매체
    expect(
      outletCountOf([
        { source: '연합뉴스', title: '청소년 마약 사범 5배 늘어' },
        { source: '가나일보', title: '청소년 마약 사범 5배 늘어' },
        { source: '다라신문', title: '청소년 마약 사범 5배 늘어 - 다라신문' },
      ]),
    ).toBe(1);
    // 저마다 쓴 세 매체
    expect(
      outletCountOf([
        { source: 'Google News (KR)', title: '마약 사범 급증 - 동아일보' },
        { source: 'Google News (KR)', title: '10대 마약 5배로 - 조선일보' },
        { source: '한겨레', title: '촉법소년 마약 비중 2배' },
      ]),
    ).toBe(3);
  });

  it('차례: 지역 매체 다섯 곳이 실은 알림보다 전국 매체 두 곳이 저마다 쓴 사안이 위(옛 규칙에서는 거꾸로)', () => {
    const local = [
      row(
        1,
        '가나센터, 청소년 중독 예방 실무협의체 구성 - 뉴시스',
        '뉴시스',
        30,
      ),
      row(2, '가나센터 중독 예방 협의체 꾸려 - 다라일보', '다라일보', 29),
      row(3, '청소년 중독 예방 협의체 출범 - 마바신문', '마바신문', 28),
      row(4, '가나센터 중독 예방 네트워크 - 사아뉴스', '사아뉴스', 27),
      row(5, '중독 예방 협의체 첫 회의 - 자차일보', '자차일보', 26),
    ];
    const national = [
      row(11, '청소년 마약 사범 10년 새 5배 - 동아일보', '동아일보', 20),
      row(12, '10대 마약 사범 급증, 촉법소년 2배 - 연합뉴스', '연합뉴스', 19),
    ];
    const { light, index } = state([local, national]);
    const neu = rankTopWeighted(light, index, now, base, 3);
    expect(neu.map((p) => p.id)).toEqual([11, 1]);
    expect(neu[0].nationalOutlets).toBe(2);
    expect(neu[0].outlets).toBe(2);
    expect(neu[1].outlets).toBe(5);
    expect(neu[1].nationalOutlets).toBe(1);
    const old = rankTopWeighted(
      light,
      index,
      now,
      { ...base, outlet_first: false },
      3,
    );
    expect(old.map((p) => p.id)).toEqual([1, 11]);
  });

  it('셋에 못 미치면 있는 만큼만: 새 규칙은 창을 7일로 넓혀 채우지 않는다(옛 규칙은 넓혔다)', () => {
    const a = [row(1, '마약 사범 급증 - 동아일보', '동아일보', 10)];
    const b = [row(2, '도박 중독 상담 늘어 - 연합뉴스', '연합뉴스', 100)];
    const c = [row(3, '알코올 중독 치료 병상 부족 - 한겨레', '한겨레', 120)];
    const { light, index } = state([a, b, c]);
    const neu = rankTopWeighted(light, index, now, base, 3);
    expect(neu.map((p) => [p.id, p.window])).toEqual([[1, '72h']]);
    const old = rankTopWeighted(
      light,
      index,
      now,
      { ...base, outlet_first: false },
      3,
    );
    expect(old).toHaveLength(3);
    expect(old[0].window).toBe('7d');
  });

  it('행사 알림 낱말(둘째 규칙): 낱말은 맞아도 꺼져 있으면 차례를 바꾸지 않고, 켜면 아래로 간다', () => {
    const rule = base.event_notice!;
    expect(
      isEventNotice('가나군, 금연클리닉 참여 주민 모집 - 연합뉴스', rule),
    ).toBe(true);
    expect(isEventNotice('청소년 마약 사범 10년 새 5배', rule)).toBe(false);
    // 낱말이 매체 이름에만 있으면 알림이 아니다
    expect(isEventNotice('마약 사범 급증 - 캠페인뉴스', rule)).toBe(false);
    // 80% 에 못 미친 까닭의 보기: 「실시간」 · 「도박사이트 운영」도 낱말에 걸린다
    expect(isEventNotice('극미량 펜타닐 실시간 탐지 센서 개발', rule)).toBe(
      true,
    );
    const notice = [
      row(1, '식약처, 마약 예방 현장 간담회 - 뉴스1', '뉴스1', 5),
    ];
    const plain = [row(2, '마약 사범 급증 - 동아일보', '동아일보', 6)];
    const { light, index } = state([notice, plain]);
    expect(
      rankTopWeighted(light, index, now, base, 3).map((p) => p.id),
    ).toEqual([1, 2]);
    const on = { ...base, event_notice: { ...rule, enabled: true } };
    const picks = rankTopWeighted(light, index, now, on, 3);
    expect(picks.map((p) => [p.id, p.notice])).toEqual([
      [2, false],
      [1, true],
    ]);
  });
});

describe('NEWS-ADDICT-3 ■5 — 오늘 수와 최근 7일 수', () => {
  it('칸의 수 줄: 「오늘 0편 · 최근 7일 23편」 — 세 칸이 같은 꼴 · 7일 수가 없으면 앞 마디만', () => {
    const list = {
      day: '2026-12-26',
      week: { articles: 89, broadcasts: 3, world: 16 },
      articles: { items: [{ id: 1 }, { id: 2 }] },
      broadcasts: { items: [], latest: [] },
      world: { items: [], latest: [] },
    };
    const tiles = T.tiles(list, null);
    expect(tiles.map((t: any) => T.countLine(t, '오늘', '편'))).toEqual([
      '오늘 2편 · 최근 7일 89편',
      '오늘 0편 · 최근 7일 3편',
      '오늘 0편 · 최근 7일 16편',
    ]);
    const old = T.tiles({ ...list, week: undefined }, null);
    expect(T.countLine(old[0], '12월 25일', '편')).toBe('12월 25일 2편');
    expect(T.weekOf({ week: { articles: 'x' } }, 'articles')).toBeNull();
  });

  it('백엔드: 7일 수는 그날을 넣은 KST 일곱 날 · 오늘 수와 같은 조건(날 범위만 다르다)', async () => {
    const calls: Array<{ fn: string; where: any }> = [];
    const latest = new Date('2026-12-26T03:10:00.000Z'); // 12-26 12:10 KST
    const repo = {
      query: () => Promise.resolve([{ exists: true }]),
      findOne: () => Promise.resolve({ createdAt: latest }),
      find: (o: any) => {
        calls.push({ fn: 'find', where: o.where });
        const v = o.where.createdAt?.value;
        const n = v && o.where.sourceType === 'broadcast' && v[1].getTime() - v[0].getTime() > 2 * 86400000 ? 23 : 0;
        return Promise.resolve(Array.from({ length: n }, (_, i) => ({ id: i + 1 })));
      },
      count: (o: any) => {
        calls.push({ fn: 'count', where: o.where });
        const w = o.where;
        if (!w.createdAt) return Promise.resolve(51);
        const days =
          (w.createdAt.value[1].getTime() - w.createdAt.value[0].getTime()) /
          86400000;
        return Promise.resolve(days > 2 ? 23 : 0);
      },
    };
    const list = await new ArticlesService(repo as never).getTodayList();
    expect(list.day).toBe('2026-12-26');
    expect(list.week).toEqual({ articles: 23, broadcasts: 23, world: 23 });
    const ranges = calls
      .filter((c) => c.fn === 'count' && c.where.createdAt)
      .map((c) => c.where.createdAt.value.map((d: Date) => d.toISOString()));
    const week = ranges.filter((r) => r[0] === '2026-12-19T15:00:00.000Z');
    const day = ranges.filter((r) => r[0] === '2026-12-25T15:00:00.000Z');
    // ADDICT-4 ■4: 방송은 같은 방송을 한 편으로 세려고 목록으로 읽는다(count 가 아니라 find)
    expect([week.length, day.length]).toEqual([2, 2]);
    const castWeek = calls.filter((c) => c.fn === 'find' && c.where.sourceType === 'broadcast' && c.where.createdAt?.value[0].toISOString() === '2026-12-19T15:00:00.000Z');
    expect(castWeek).toHaveLength(1);
    // 끝은 같은 때(12-26 의 마지막 순간 KST)
    expect(new Set(ranges.map((r) => r[1])).size).toBe(1);
  });
});

describe('NEWS-ADDICT-3 ■4 ■6 — 분야를 고른 나라 페이지 · 일부만 잰 값', () => {
  const j = JSON.parse(read('data', 'addict_store_export_v1.json'));

  it('주소의 분야: 아는 분야만 받는다 · 고리에 분야를 싣는다', () => {
    expect(R.fieldOf(j, 'gambling')).toBe('gambling');
    expect(R.fieldOf(j, 'GAMBLING ')).toBe('gambling');
    expect(R.fieldOf(j, 'x')).toBe('');
    expect(R.fieldOf(j, null)).toBe('');
    expect(R.countryHref('KOR', 'gambling')).toBe(
      '/country.html?c=KOR&f=gambling',
    );
    expect(R.countryHref('KOR', '')).toBe('/country.html?c=KOR');
  });

  it('고른 분야가 맨 위 · 나머지는 파일 차례 · 안 골랐으면 모두 펼친다(first 없음)', () => {
    const kor = R.findCountry(j, 'KOR');
    const m = R.matrix(j, kor);
    const picked = R.splitFields(m, 'gambling');
    expect(picked.first.field).toBe('gambling');
    expect(picked.rest.map((r: any) => r.field)).toEqual([
      'alcohol',
      'tobacco',
      'drugs',
      'gaming',
    ]);
    const none = R.splitFields(m, '');
    expect(none.first).toBeNull();
    expect(none.rest).toHaveLength(5);
    const js = read('assets', 'countries', 'countries.js');
    expect(js).toContain(
      "R.fieldOf(j, new URLSearchParams(location.search).get('f'))",
    );
    expect(js).toContain("el('details', 'ctyField ctyFold')");
    expect(js).toContain('R.countryHref(c.iso3, picked)');
    expect(read('assets', 'globe', 'globe_mount.js')).toContain(
      'hrefOf(iso3, state.field)',
    );
  });

  it('일부만 잰 값: 「대상」이 그 말로 시작하면 값 옆에 보일 표시가 선다 · 무엇만 쟀는지 한 마디', () => {
    const bra = R.findCountry(j, 'BRA');
    const views = bra.cells
      .filter((c: any) => c.field === 'gambling')
      .flatMap((c: any) => c.indicators)
      .map((i: any) => R.indicatorView(i));
    const partial = views.filter((v: any) => v.partial);
    expect(partial.length).toBeGreaterThan(0);
    for (const v of partial)
      expect(v.population.indexOf('일부만 잰 값')).toBe(0);
    expect(R.indicatorView({ value: 1, population: '나라 전체' }).partial).toBe(
      false,
    );
    expect(
      R.partialScope('일부만 잰 값 — 카지노만(허가 22곳) — 복권은 빠진다'),
    ).toBe('카지노만(허가 22곳)');
    expect(R.partialScope('나라 전체')).toBe('');
    expect(read('assets', 'countries', 'countries.js')).toContain(
      "el('span', 'indTag partial', R.PARTIAL)",
    );
  });

  it('글 값(온라인 도박의 법적 지위)은 글 그대로 보인다', () => {
    const kor = R.findCountry(j, 'KOR');
    const legal = kor.cells
      .flatMap((c: any) => c.indicators)
      .find((i: any) => /법적 지위/.test(i.name));
    const v = R.indicatorView(legal);
    expect([v.kind, v.value, v.unit]).toEqual(['text', '금지', '']);
  });

  it('지구본에 칠할 통계: 수 값이 있는 나라가 다섯 곳 이상인 것만 · 일부만 잰 값은 범위 글을 달고 간다', () => {
    const ms = R.globeMeasures(j, 'gambling');
    expect(ms.length).toBeGreaterThan(0);
    for (const m of ms)
      expect(Object.keys(m.values).length).toBeGreaterThanOrEqual(5);
    const withScope = ms.filter((m: any) => m.partial);
    expect(withScope.length).toBeGreaterThan(0);
    const some = Object.values(withScope[0].values).filter(
      (v: any) => v.length === 3,
    );
    expect(some.length).toBeGreaterThan(0);
    // 법적 지위는 다섯 갈래 색으로(글 값 그대로 · 색은 갈래마다 하나)
    const legal = ms.find((m: any) => m.categories);
    expect(legal.name).toBe('온라인 도박의 법적 지위');
    expect(legal.categories.map((c: any) => c.value)).toEqual([
      '허용',
      '면허제',
      '국영 독점',
      '금지',
      '규정 없음',
    ]);
    expect(new Set(legal.categories.map((c: any) => c.color)).size).toBe(5);
    expect(legal.values.KOR[0]).toBe('금지');
    expect(R.globeMeasures(j, 'none')).toEqual([]);
  });
});

describe('NEWS-ADDICT-3 ■1 ■2 ■8 — 한 틀 · 구간 제목 · 지구본', () => {
  const pages = [
    'index.html',
    'about.html',
    'countries.html',
    'country.html',
    'category.html',
    'feature.html',
    'rapha.html',
    'reports.html',
    'encyclopedia.html',
  ];

  it('모든 페이지가 같은 틀 파일을 맨 뒤에 부른다 · 줄기 너비는 하나(1240px)', () => {
    for (const p of pages) {
      const html = read(p);
      const links = [
        ...html.matchAll(/<link rel="stylesheet" href="([^"]+)"/g),
      ].map((m) => m[1]);
      expect(links[links.length - 1]).toBe('/assets/home/frame.css?v=addict4');
      // 머리 띠: 대문은 home.js 가 짓고, 나머지는 페이지에 적혀 있다
      if (p !== 'index.html') expect(html).toContain('class="head"');
    }
    const css = read('assets', 'home', 'frame.css');
    expect(css.match(/--frame-max:\s*([^;]+);/)![1]).toBe('1240px');
    expect(read('assets', 'home', 'head.css')).toContain('max-width: 1240px');
    // 줄기보다 넓은 너비를 따로 적은 곳이 없다
    expect(css).not.toMatch(/100vw|max-width:\s*1[3-9]\d\dpx/);
  });

  it('구간 제목은 신문 말 · 옛 제목은 화면 글 어디에도 없다', () => {
    const m = JSON.parse(read('messages', 'ko.json'));
    expect([
      m.top.title,
      m.fields.title,
      m.broadcast.title,
      m.world.title,
      m.globe.title,
    ]).toEqual([
      '주요 뉴스',
      '분야별 기사',
      '방송',
      '해외 뉴스',
      '나라별 중독 통계',
    ]);
    const all =
      read('messages', 'ko.json') +
      read('messages', 'preview', 'ko.json') +
      read('assets', 'home', 'home.js') +
      read('assets', 'countries', 'countries.js') +
      pages.map((p) => read(p)).join('');
    for (const old of [
      'TOP NEWS',
      '지금 가장 무게 있는 소식',
      '오늘 들어온 소식',
      '중독이슈 최신',
      '중독을 다룬 방송',
      '세계의 중독 소식',
      '방송으로 거슬러 보기',
      '나라별 중독 지표',
      '오늘의 새 소식',
      '분야별 최신 기사',
      '지난 방송',
    ]) {
      // 제목 자리(글 파일의 값 · 태그 안 · 코드의 글)에 옛 제목이 없다
      for (const shape of [`"${old}"`, `>${old}<`, `'${old}'`])
        expect(all).not.toContain(shape);
    }
  });

  it('대문 차례: 지구본 칸이 주요 뉴스보다 위 · 좁은 화면에서는 지구본을 작게', () => {
    const home = read('assets', 'home', 'home.js');
    expect(home).toContain(
      'globeSection() + topSection(top) + todaySection(todayList, counts)',
    );
    expect(home).toContain('maxWidth: window.innerWidth < 900 ? 260 : 400');
    expect(home).toContain('fieldButtons: true');
  });

  it('그리는 코드 · 나라 모양 · 작은 나라의 점은 정본 그대로다(중독사회 origin/main a6330e3)', () => {
    expect(sha('assets', 'globe', 'addict-globe.mjs')).toBe(
      '8174c99f05840e6756a2225d800e7f96d502dcfff6c0092e63852b4035a9c03d',
    );
    expect(sha('assets', 'globe', 'small-countries.json')).toBe(
      '8e414625e4d5c55ea746b9566d5cdcd7c04f0169205cf16eb3a721e2e11a9984',
    );
    expect(sha('assets', 'globe', 'ne110m-countries.json')).toBe(
      '5fac0ea1d0536e753648d1b148e7f53b894717606d2e202597e3b64c5fd8d37c',
    );
    const points = JSON.parse(
      read('assets', 'globe', 'small-countries.json'),
    ).points;
    expect(points).toHaveLength(51);
    const mount = read('assets', 'globe', 'globe_mount.js');
    for (const s of [
      'points:',
      'partial:',
      'open:',
      'small-countries.json',
      'valueLabel',
      'categories: m.categories',
    ])
      expect(mount).toContain(s);
    // 가져온 코드가 가진 것: 작은 나라의 점 · 터치 · 값 다섯 묶음 · 일부만 잰 값
    const mjs = read('assets', 'globe', 'addict-globe.mjs');
    for (const s of [
      'points',
      'pressAction',
      'makeScale',
      'scope',
      'onKey',
      'categories',
      'partialDot',
    ])
      expect(mjs).toContain(s);
  });
});
