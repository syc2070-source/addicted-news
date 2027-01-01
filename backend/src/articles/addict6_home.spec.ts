// NEWS-ADDICT-6 — 빗금 없는 지구본(■2) · 원문이 잘렸다는 말(■3) · 해외 최신(■4) · 분야별 차례(■5). 시계 · 시간대 · 요일에 기대지 않는다.
import * as fs from 'fs';
import * as path from 'path';
import { summarySystemKo, summarySystemTranslate } from '../crawler/deepseek_summary';
import { ArticlesService, parseForeign } from './articles.service';
import { shownSummary } from './shown_summary';

const front = path.join(__dirname, '..', '..', '..', 'frontend');
const read = (...p: string[]) => fs.readFileSync(path.join(front, ...p), 'utf8');
/* eslint-disable @typescript-eslint/no-require-imports */
const H = require(path.join(front, 'assets', 'home', 'home_rules.js'));
const today = '2026-12-27';
const a = (id: number, publishedAt: string, scale: string | null, x: object = {}) => ({ id, publishedAt, scale, title: `t${id}`, source: `매체${id}`, isForeign: false, clusterId: null, ...x });
const ids = (rows: any[]) => rows.map((r) => r.id);

describe('■3 원문이 잘렸다는 마지막 문장', () => {
  it('「원문」과 「끊겨 · 잘려 · 누락」이 함께 든 마지막 문장만 뺀다', () => {
    const cut = '아울러 도박 빚을 다룬 통계도 제시됐으나, 원문에 실린 수치는 중간에 끊겨 있다.';
    expect(shownSummary(`소년범이 늘었다. 5배다. ${cut}`)).toBe('소년범이 늘었다. 5배다.');
    expect(shownSummary('82명(이하 수치는 원문에서 잘려 확인되지 않음) 등도 내놓았다.')).toBe('');
    for (const s of ['원문이 끊겨 있다고 적었다. 그 뒤 수치가 나왔다.', '전기가 끊겨 있다.', '원문에 따르면 늘었다.', '한 줄\n두 줄.', '']) expect(shownSummary(s)).toBe(s);
    expect(shownSummary(null)).toBe('');
  });

  it('요약을 짓는 지시 글에 그 줄이 있다(한국어 · 외국어)', () => {
    for (const s of [summarySystemKo(), summarySystemTranslate()]) expect(s).toContain('원문이 잘렸다는 말을 요약에 쓰지 않는다. 잘린 대목은 요약에서 뺀다.');
  });
});

describe('공개 응답', () => {
  const make = (rows: any[]) => {
    const repo = { query: jest.fn(async (sql: string) => (/SELECT id, published_ts/.test(sql.replace(/\s+/g, ' ')) ? rows : [])) };
    const s: any = new ArticlesService(repo as never);
    s.flags = { deletedAt: true, tier: true, publishedTs: true, sourceGrade: true, clusterId: true, urlResolve: true };
    return s;
  };

  it('크기를 함께 주고, 잘렸다는 문장은 요약과 짧은 글에서 뺀다', async () => {
    const s = make([{ id: '1', published_ts: null, source_grade: null, scale: 'notice' }, { id: '2', published_ts: null, source_grade: null, scale: null }]);
    const text = '첫 줄이다. 원문은 여기서 끊겨 있다.';
    const [x, y] = await s.decorate([{ id: 1, summary: text, teaser: text, publishedAt: today }, { id: 2, summary: '온전하다.', teaser: '짧은 글', publishedAt: today }]);
    expect([x.scale, x.summary, x.teaser]).toEqual(['notice', '첫 줄이다.', '첫 줄이다.']);
    expect([y.scale, y.summary, y.teaser]).toEqual([null, '온전하다.', '짧은 글']);
  });

  it('같은 소식의 둘째 기사는 묶음의 크기를 따른다', () => {
    const info = { clusterId: '1', size: 2, representativeId: 1, memberIds: [1, 2] };
    const st = { index: new Map([[1, info], [2, info]]), light: new Map([[1, { scale: 'national' }], [2, { scale: null }]]) };
    const items = [{ id: 2, scale: null }, { id: 3, scale: 'regional' }];
    make([]).withClusterFields(items, st);
    expect(items.map((i) => i.scale)).toEqual(['national', 'regional']);
  });

  it('매체 고르기: 0 국내 · 1 해외 · 그 밖은 모두', () => {
    expect([parseForeign('0'), parseForeign('1'), parseForeign(undefined), parseForeign('x')]).toEqual([false, true, undefined, undefined]);
    const home = read('assets', 'home', 'home.js');
    expect(home).toContain("'?limit=40&foreign=0'");
    expect(home).toContain("'/articles/latest-paged?limit=60&page=1&foreign=1'");
  });
});

describe('■4 해외 최신', () => {
  it('기관 알림은 오르지 않고, 같은 매체는 새 것 한 건만', () => {
    const f = (id: number, day: string, scale: string | null, source: string) => a(id, day, scale, { isForeign: true, source });
    const list = [f(1, '2026-12-26', 'notice', 'GeneOnline'), f(2, '2026-12-25', 'national', 'The Fix'), f(3, '2026-12-25', 'national', 'The Fix'), f(4, '2026-12-24', 'regional', 'GeneOnline'), f(5, '2026-12-23', null, 'STAT'), a(6, '2026-12-26', 'national')];
    expect(ids(H.pickWorld(list, [], {}, 6))).toEqual([2, 4, 5]);
    expect(ids(H.pickWorld(list, [a(2, '2026-12-25', 'national')], {}, 6))).toEqual([3, 4, 5]);
  });
});

describe('■5 분야별 기사 칸', () => {
  const pick = (items: any[], top: any[] = []) => H.pickFields([{ key: 'k', items }], top, today, 3).fields[0];

  it('국내 매체만 · 전국 → 지역 → 기관 알림(값 없는 것도 여기), 그 안에서 새 것부터', () => {
    const f = pick([a(1, '2026-12-27', 'notice'), a(2, '2026-12-26', null), a(3, '2026-12-25', 'regional'), a(4, '2026-12-22', 'national'), a(5, '2026-12-24', 'national'), a(6, '2026-12-27', 'national', { isForeign: true })]);
    expect(ids(f.rows)).toEqual([5, 4, 3]);
    expect(ids(pick([a(1, '2026-12-25', 'notice'), a(2, '2026-12-26', null), a(3, '2026-12-24', 'regional')]).rows)).toEqual([3, 2, 1]);
  });

  it('대표 기사가 이레보다 앞서도 같은 소식의 새 기사가 있으면 빈 칸이 아니다', () => {
    const m = (day: string) => ({ clusterMembers: [{ publishedAt: day }] });
    expect(ids(pick([a(1, '2026-12-20', 'notice', m('2026-12-21'))]).rows)).toEqual([1]);
    expect(pick([a(1, '2026-12-12', 'notice', m('2026-12-13'))]).quiet).toBe(true);
  });

  it('최근 14일(NEWS-ADDICT-7)에 국내 기사가 없으면 빈 칸 · 모자라면 그 앞의 국내 기사로 채운다', () => {
    expect(pick([a(1, '2026-12-27', 'national', { isForeign: true }), a(2, '2026-12-13', 'national')])).toMatchObject({ quiet: true, rows: [] });
    expect(ids(pick([a(1, '2026-12-21', 'notice'), a(2, '2026-12-20', 'regional'), a(3, '2026-12-01', 'national'), a(4, '2026-12-19', 'notice')]).rows)).toEqual([2, 1, 4]);
  });
});

describe('■2 지구본', () => {
  it('기사가 없는 나라도 갈래 하나로 넘긴다 → 그리는 코드가 빗금을 칠 「값 없는 나라」가 없다', () => {
    const src = read('assets', 'globe', 'news_globe.js');
    expect(src).not.toContain('repeating-linear-gradient');
    expect(src).toContain("cats = { none: { value: 'none', label: L.noData, color: mod.COLORS.land } }");
    expect(src).toContain("shapes.countries.concat(points).forEach(function (c) { values[c.iso3] = 'none'; });");
    // 그리는 코드의 약속: 빗금은 자료가 있는데 값이 없는 나라에만
    expect(read('assets', 'globe', 'addict-globe.mjs')).toContain('if (data && !v && hatch) {');
  });
});
