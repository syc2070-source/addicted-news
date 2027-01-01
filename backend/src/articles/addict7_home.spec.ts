/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-return, @typescript-eslint/no-unsafe-argument */
// NEWS-ADDICT-7 — 분야별 칸(■2) · 매체 이름(■4) · 기계 말(■5) · 그림 없는 주요 뉴스(■7) · 판정을 기다리는 줄 숨김(■1).
import * as fs from 'fs';
import * as path from 'path';
import { visibleWhere } from './articles.service';
import { visibleSql } from './cluster_view';
import { fieldMatcher } from './country_view';
import { homeFieldLists } from './home_fields';
import { isNotOutlet, shownOutlet } from './outlet_name';
import { machineTalk, shownSummary } from './shown_summary';
import { fieldProfile } from '../crawler/field_profile';
import { buildExportSql } from '../export/export.service';
import { categoryKeyFor } from './articles.service';

const front = path.join(__dirname, '..', '..', '..', 'frontend');
const read = (...p: string[]) => fs.readFileSync(path.join(front, ...p), 'utf8');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const H = require(path.join(front, 'assets', 'home', 'home_rules.js'));
const today = '2027-01-01';
const a = (id: number, day: string, extra: any = {}) => ({ id, title: `t${id}`, publishedAt: day, isForeign: false, scale: null, source: '매체', ...extra });
const ids = (l: any[]) => l.map((x) => x.id);

describe('■2 분야별 기사', () => {
  const f = fieldProfile().news_fields!;
  const lists = (items: any[]) => homeFieldLists(items, fieldMatcher(f.rules, f.ignore), categoryKeyFor);

  it('세 칸은 기사의 분야로 · 정책 칸은 분류로 채운다 · 분류 값은 그대로', () => {
    const items = [
      a(1, today, { title: '불법도박 예방 대책', category: '중독정책' }),
      a(2, today, { title: '알코올 중독 재활시설', category: '중독사회와 회복' }),
      a(3, today, { title: '게임중독 상담', category: '도박중독' }),
      a(4, today, { title: '중독 관리 종합 대책', category: '중독정책' }),
    ];
    const r = lists(items);
    expect(ids(r.gambling)).toEqual([1]);
    expect(ids(r.alcohol)).toEqual([2]);
    expect(ids(r.game)).toEqual([3]);
    expect(ids(r.policy)).toEqual([1, 4]);
    expect(items[2].category).toBe('도박중독');
  });

  it('정책 칸에는 다른 칸에 오르지 않은 것만 · 보이는 차례는 그대로', () => {
    const x = a(1, today, { scale: 'national' });
    const y = a(2, today, { scale: 'notice' });
    const r = H.pickFields([{ key: 'policy', items: [x, y], after: true }, { key: 'gambling', items: [x] }], [], today, 3);
    expect(r.fields.map((v: any) => v.key)).toEqual(['policy', 'gambling']);
    expect(ids(r.fields[0].rows)).toEqual([2]);
    expect(ids(r.fields[1].rows)).toEqual([1]);
    expect(read('assets', 'home', 'home.js')).toContain("after: f[0] === 'policy'");
  });

  it('이레 안에 없으면 열나흘로 넓히고, 그래도 없으면 빈 칸', () => {
    const one = (day: string) => H.pickFields([{ key: 'k', items: [a(1, day)] }], [], today, 3).fields[0];
    expect(one('2026-12-19')).toMatchObject({ quiet: false });
    expect(one('2026-12-18')).toMatchObject({ quiet: true, rows: [] });
  });
});

describe('■4 매체 이름', () => {
  it('모음 사이트 이름 → 제목 꼬리 → 호스트의 이름 → 호스트', () => {
    const g = 'https://news.google.com/rss/articles/CBM';
    expect(shownOutlet('Google News (KR)', '부산교구 출범 - 가톨릭신문', g)).toBe('가톨릭신문');
    expect(shownOutlet('네이버뉴스', '제목 - 부제목', 'https://www.news1.kr/a/1')).toBe('뉴스1');
    expect(shownOutlet('네이버뉴스', '제목', 'http://www.unknown-paper.co.kr/1')).toBe('unknown-paper.co.kr');
    expect(shownOutlet('Google News', '제목 - gukjenews.com', g)).toBe('국제뉴스');
  });
  it('주소 꼴은 그 호스트의 이름으로 · 없으면 호스트만', () => {
    expect(shownOutlet('www.hidomin.com', 't', 'https://www.hidomin.com/1')).toBe('경북도민일보');
    expect(shownOutlet('https://www.example-news.kr/', 't', null)).toBe('example-news.kr');
  });
  it('보통 이름은 건드리지 않는다', () => {
    for (const s of ['연합뉴스', 'The Fix', 'U.S. News', 'STAT', 'KBS 뉴스']) expect(shownOutlet(s, '제목 - 딴 매체', 'https://x.y.com')).toBe(s);
    expect(shownOutlet(null, 't', null)).toBe('');
    expect(isNotOutlet('네이버뉴스')).toBe(true);
  });
  it('표의 이름에는 주소도 모음 사이트 이름도 없다', () => {
    const t = JSON.parse(fs.readFileSync(path.join(__dirname, '../../data/outlet_names.json'), 'utf8')).hosts as Record<string, string>;
    expect(Object.keys(t).length).toBeGreaterThan(400);
    expect(Object.values(t).filter((n) => isNotOutlet(n) && n !== 'Lasdrogas.info')).toEqual([]);
  });
});

describe('■5 요약을 지은 쪽의 사정을 말하는 문장', () => {
  const fact = '경찰은 도박사이트 운영자 9명을 붙잡았다.';
  it('어느 자리에 있든 그 문장만 뺀다', () => {
    for (const s of [
      '기사 일부만 확인된 만큼 구체적인 경위는 확인되지 않는다.',
      '확인된 범위가 제한적이다.',
      '다만 기사 본문이 짧아 세부 내용은 확인되지 않는다.',
      '구체적 내용은 원문 확인이 필요하다.',
      '기사에는 협약의 세부 내용이 담겨 있지 않다.',
      '제목과 일부 본문만 확인된 상태라 세부 내용은 제한적이다.',
    ]) expect([s, shownSummary(`${s} ${fact}`), shownSummary(`${fact} ${s}`)]).toEqual([s, fact, fact]);
  });
  it('기사 내용을 말하는 문장은 남는다', () => {
    for (const s of [
      '점검 결과 마약류관리법 위반 사항은 확인되지 않았다고 31일 밝혔다.',
      '제주 무사증 제도와 이번 범행의 관련성은 확인되지 않았다고도 설명했다.',
      '확인된 판돈만 568억 원에 달한다.',
      '기사에는 사망 원인이 확인되지 않은 가운데 우려가 나온다는 내용도 담겼다.',
      '위해 감소의 근거는 제한적이었다.',
      '기사에는 벌금 액수도 함께 실렸다.',
    ]) expect([s, machineTalk(s)]).toEqual([s, null]);
  });
  it('기사 내용인 문장은 빼지 않는다(검토에서 나온 줄)', () => {
    for (const t of [
      '기사에 따르면 그동안 행정기관이 제출 서류에 의존해 해지 여부를 제때 파악하기 어려웠고, 형평성 문제가 제기돼 왔다.',
      '택시기사의 마약 투약 여부는 확인되지 않았다.',
      '공개된 영상에는 피해자의 얼굴이 담겨 있지 않다.',
      '복용 전 의사에게 추가 정보를 확인해야 한다.',
    ]) expect(shownSummary(`${fact} ${t}`)).toBe(`${fact} ${t}`);
    expect(shownSummary('기사 제목과 일부 내용만 확인된 상태로, 게임 중독을 벗어난 사연을 다룬다.')).toBe('게임 중독을 벗어난 사연을 다룬다.');
  });
  it('기사 내용이 섞인 문장은 그 마디를 남긴다', () => {
    expect(shownSummary('이들은 부당이득을 취한 것으로 전해졌으며, 구체적인 수법은 확인된 범위에서만 알려졌다.')).toBe('이들은 부당이득을 취한 것으로 전해졌다.');
    expect(shownSummary('어떤 활동으로 상을 받았는지는 기사에 드러나지 않지만, 학생들이 직접 예방 활동에 나섰다는 점에서 의미가 있다.')).toBe('학생들이 직접 예방 활동에 나섰다는 점에서 의미가 있다.');
  });
  it('문장 머리의 「확인된 범위에서」는 그 말만 뗀다', () => {
    expect(shownSummary(`${fact} 확인된 범위에서 이 소식은 첫 사례다.`)).toBe(`${fact} 이 소식은 첫 사례다.`);
  });
  it('지시 글이 그런 문장을 쓰지 말라고 한다', () => expect(fieldProfile().prompts.summary_system).toContain('요약을 쓰는 쪽의 사정을 말하는 문장도 쓰지 않는다'));
});

describe('■7 그림 없는 주요 뉴스', () => {
  it('그림이 없으면 그림 칸을 만들지 않고 · 깨지면 치운다', () => {
    const js = read('assets', 'home', 'home.js');
    expect(js).toContain("(pic ? '<div class=\"topImage\">' + pic + '</div>' : '')");
    expect(js).toContain("box.parentNode.classList.add('noImage')");
    expect(read('assets', 'home', 'home.css')).toContain('.topCard.noImage { grid-template-columns: minmax(0, 1fr); }');
  });
});

describe('■1 판정을 기다리는 줄은 공개 쪽 어디에도 안 나간다', () => {
  it('목록 · 묶음 · 내보내기의 조건', () => {
    const w = visibleWhere({ id: 7 }, { kind: 'article', deletedAtAvailable: true, tierAvailable: true }) as any;
    expect(w.id.type).toBe('and');
    expect(visibleSql({ deletedAt: true, tier: true })).toContain('judge_status IS NULL');
    const e = buildExportSql({ since: null, kind: 'all', tier: 'publish', cursor: null }, { tier: true, sourceGrade: true, clusterId: true, deletedAt: true, publishedTs: true });
    expect(e.sql).toContain('judge_status IS NULL');
  });
});

describe('NEWS-ADDICT-7 ■4 점이 든 매체 이름과 차림표 꼬리', () => {
  it('Law.com 은 이름 그대로 · 소문자 주소는 이름으로 · 차림표 이름은 매체로 쓰지 않는다', () => {
    expect(shownOutlet('Law.com', 'x', 'https://www.law.com/1')).toBe('Law.com');
    expect(shownOutlet('GOV.UK', 'x', 'https://www.gov.uk/1')).toBe('GOV.UK');
    expect(shownOutlet('네이버뉴스', '중독 예방 - 분야별정보', 'https://zz-none.go.kr/1')).toBe('zz-none.go.kr');
  });
});
