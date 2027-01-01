// NEWS-ADDICT-8: 회복 과정 기사 · 담배 칸 · 제도 기사 · 화면에서만 빼는 번호 · 요약 없는 기사 · 새 길의 목록 꼴
import * as fs from 'fs';
import * as path from 'path';
import { fieldProfile } from '../crawler/field_profile';
import { askRecovery, isRecoveryStory, judgeApart, recoveryCandidate, recoveryCategory } from '../crawler/recovery';
import { judgeIntake, sweepSecondIntake } from '../crawler/second_intake';
import { parseHtmlList } from '../crawler/feed_fetch';
import { categoryKeyFor } from './articles.service';
import { visibleSql } from './cluster_view';
import { fieldMatcher } from './country_view';
import { homeFieldLists, isInstitutional } from './home_fields';

const front = (...p: string[]) => fs.readFileSync(path.join(__dirname, '..', '..', '..', 'frontend', ...p), 'utf8');
const H = require(path.join(__dirname, '..', '..', '..', 'frontend', 'assets', 'home', 'home_rules.js'));
const p = fieldProfile();

describe('■1 회복 과정 기사', () => {
  const ask = (kind: unknown) => jest.fn(() => Promise.resolve(kind === null ? null : { kind }));
  it('회복 낱말이 있는 것만 묻는다', async () => {
    expect(recoveryCandidate('단약 3년, 자조모임에서 배운 것', '')).toBe(true);
    expect(recoveryCandidate('필로폰 밀반입 일당 검거', '경찰이 밝혔다')).toBe(false);
    expect(recoveryCandidate('44만 회 단주매매로 90억', '')).toBe(false);
    const a = ask('recovery');
    expect(await isRecoveryStory('필로폰 밀반입 일당 검거', '', a)).toBe(false);
    expect(a).not.toHaveBeenCalled();
  });
  it('recovery 만 싣는다 · 답이 없거나 몫이 없으면 그대로', async () => {
    const t = '중독 회복 시설 문 열어';
    expect(await isRecoveryStory(t, '', ask('recovery'))).toBe(true);
    for (const k of ['incident', 'other', 'x']) expect(await isRecoveryStory(t, '', ask(k))).toBe(false);
    expect(await isRecoveryStory(t, '', ask(null))).toBeNull();
    const a = ask('recovery');
    expect(await isRecoveryStory(t, '', a, () => false)).toBeNull();
    expect(a).not.toHaveBeenCalled();
    expect(await askRecovery(t, '', ask(null))).toBeNull();
    const off = { ...p, gate: { ...p.gate, recovery: { ...p.gate.recovery!, enabled: false } } };
    expect(await isRecoveryStory(t, '', ask('recovery'), undefined, off)).toBe(false);
  });
  it('바로 들어온 줄도 같은 물음을 지난다(실림 ∧ 회복 분류)', async () => {
    const row = { id: 1, title: '마약 중독 회복 중인 사람들의 이야기', summary: '회복 과정을 전한다', source: 'x', category: '알코올·약물중독' };
    const judge = () => Promise.resolve({ categoryFit: true, isIncident: true, confidence: 'high' as const });
    expect((await judgeIntake(row, judge)).tier).toBe('archive');
    expect(await judgeIntake(row, judge, undefined, ask('recovery'))).toMatchObject({ tier: 'publish', category: recoveryCategory() });
    expect((await judgeIntake(row, judge, undefined, ask('incident'))).tier).toBe('archive');
    // 물어야 하는데 답을 못 받으면 보관으로 굳히지 않고 기다린다
    expect((await judgeIntake(row, judge, undefined, ask(null))).tier).toBeNull();
    expect((await judgeIntake(row, judge, undefined, ask('recovery'), () => false)).tier).toBeNull();
    const writes: unknown[][] = [];
    const query = (sql: string, params?: unknown[]) => {
      if (/^UPDATE/.test(sql.trim())) { writes.push(params!); return Promise.resolve([[{ id: 1 }], 1]); }
      return Promise.resolve([{ ...row, original_title: null }]);
    };
    await sweepSecondIntake(query as any, judge, { deletedAt: true, ask: ask('recovery') });
    expect(writes[0]).toEqual([1, 'publish', 'intake_passed', '중독사회와 회복']);
  });
  it('같은 사람의 사건 기사와 회복 기사는 묶음 대표를 따르지 않는다', () => {
    const [drug, rec] = ['알코올·약물중독', recoveryCategory()];
    expect(judgeApart({ tier: 'archive', category: drug }, '마약 투약 혐의 딛고 회복 중인 근황')).toBe(true);
    expect(judgeApart({ tier: 'archive', category: drug }, '마약 투약 혐의 항소심 선고')).toBe(false);
    for (const t of ['대구지법 서부지원, 필로폰 투약 30대 징역형', '마약 투약 20대 징역 2년·치료감호 선고']) expect(judgeApart({ tier: 'archive', category: drug }, t)).toBe(false);
    expect(judgeApart({ tier: 'publish', category: rec }, '필로폰 투약 혐의로 구속')).toBe(true);
    expect(judgeApart({ tier: 'publish', category: rec }, '중독 회복 시설 문 열어')).toBe(false);
    expect(judgeApart({ tier: 'publish', category: drug }, '필로폰 투약 혐의로 구속')).toBe(false);
  });
  it('정오 수집의 두 길이 모두 되살리기를 지난다', () => {
    const src = fs.readFileSync(path.join(__dirname, '..', 'crawler', 'newsCrawler.ts'), 'utf8');
    expect(src.match(/await keepRecovery\(effectiveTier\(/g)).toHaveLength(2);
  });
});

describe('■2 ■3 대문 여섯 칸', () => {
  const ok = (title: string, scale: string | null = 'national') => isInstitutional({ title, scale }, p.home_policy);
  it('제도를 바꾸는 기사', () => {
    expect(ok('의료용 마약류 처방 전 확인 의무화…위반 시 과태료')).toBe(true);
    expect(ok('청소년 도박 예방 조례 개정안 본회의 통과', 'regional')).toBe(true);
    expect(ok('도박 예방 캠페인 조례 홍보')).toBe(false);
    expect(ok('청소년 SNS 규제해야')).toBe(false);
    expect(ok('“청소년 SNS 설계 규제해야” : 건강 - 재경일보')).toBe(false);
    for (const t of ['마약퇴치협의회 회의 열려', '이상한 약물에 취한 운전자', '고시원서 마약 투약 30대 체포', '예산군 청소년 도박 예방교육', '금지약물 복용 선수 징계', '마약 혐의 의원 국회 출석']) expect(ok(t)).toBe(false);
    expect(ok('수상한 도박사이트 규제 강화')).toBe(true);
    expect(ok('담배소비세 전환, 국회 본회의 통과')).toBe(true);
    expect(ok('의료용 마약류 확인 의무화', 'notice')).toBe(false);
    expect(ok('의료용 마약류 확인 의무화', null)).toBe(false);
    expect(ok('[법안 이야기] 필로폰 투약 30대 - 정책신문')).toBe(false);
  });
  it('담배 칸 · 정책 칸은 분류와 상관없이 제도 기사', () => {
    const m = fieldMatcher(p.news_fields!.rules, p.news_fields!.ignore);
    const items = [
      { title: '전자담배 과세 법안 통과', category: '중독정책', scale: 'national' },
      { title: '담배 끊기 교실', category: '중독정책', scale: 'notice' },
      { title: '도박사이트 규제 강화', category: '도박중독', scale: 'national' },
    ];
    const l = homeFieldLists(items, m, categoryKeyFor, p.home_policy);
    expect(l.policy.map((a) => a.title)).toEqual([items[0].title, items[2].title]);
    expect(l.tobacco.map((a) => a.title)).toEqual([items[0].title, items[1].title]);
  });
  it('자료를 주는 쪽이 모르는 칸은 그리지 않는다', () => {
    const r = H.pickFields([{ key: 'tobacco', items: undefined }, { key: 'x', items: null }], [], '2027-01-01', 3);
    expect(r.fields[0]).toMatchObject({ missing: true, failed: false });
    expect(r.fields[1]).toMatchObject({ failed: true });
  });
  it('새 길의 목록 꼴', () => {
    const src = (id: string) => p.sources.institutions.find((s) => s.id === id) as any;
    const a = src('inst-assembly-drug');
    expect(parseHtmlList('<a href="/napal/lgsltpa/lgsltpaOngoing/view.do?lgsltPaId=PRC_1"\n class="board_subject">마약류 관리에 관한 법률 일부개정법률안</a>', a.list_pattern, a.url))
      .toMatchObject([{ title: '마약류 관리에 관한 법률 일부개정법률안', link: 'https://pal.assembly.go.kr/napal/lgsltpa/lgsltpaOngoing/view.do?lgsltPaId=PRC_1' }]);
    const b = src('inst-lawmaking-drug');
    const row = '<tr><td><a href="/gcom/ogLmPp/88958?x=Y" title="마약류 시행규칙 입법예고" title="같음">마약류</a></td><td data-th="입법의견 접수기간">\n<p>2026. 10. 8.</p><p>~2026. 11. 17.</p></td></tr>';
    const [it1] = parseHtmlList(row, b.list_pattern, b.url);
    expect(it1.link).toBe('https://opinion.lawmaking.go.kr/gcom/ogLmPp/88958');
    expect(new Date(it1.isoDate).getTime()).toBe(new Date('2026. 10. 8').getTime());
  });
});

describe('■4 ~ ■9 화면', () => {
  it('값은 두고 읽을 때만 빼는 번호 열', () => {
    expect(p.sources.spam_publishers!.hidden_ids).toHaveLength(10);
    expect(visibleSql({ deletedAt: true, tier: true })).toContain('id NOT IN (6064, 6078,');
    expect(visibleSql({ deletedAt: true, tier: true }, 'x')).toContain('x.id NOT IN (6064,');
  });
  it('요약이 없으면 요약 줄을 두지 않는다 · 제목의 매체 꼬리를 뗀다', () => {
    expect(front('assets', 'home', 'home.js')).toContain("(first.summary || first.teaser || '').trim() ?");
    const main = front('_legacy', 'assets', 'js', 'main.js');
    expect(main).toContain("(hasSummary ? '<div class=\"full-article-summary\"");
    const body = main.slice(main.indexOf('function cutOutlet'), main.indexOf('function shownTitle'));
    const cut = new Function(`${body}; return cutOutlet;`)() as (t: string, s?: string) => string;
    expect(cut('건강경고 강화 - 아시아경제', '아시아경제')).toBe('건강경고 강화');
    expect(cut('건강경고 강화 - 뉴스1 - 뉴스1')).toBe('건강경고 강화');
    expect(cut('경고문구 강해졌다 - https://www.thedailyeconomy.kr/')).toBe('경고문구 강해졌다');
    expect(cut('호외 - 울산매일 - 울산최초, 최고의 조간신문', '울산매일 - 울산최초, 최고의 조간신문')).toBe('호외');
    expect(cut('난제들 - 61. 스마트폰 중독 - kmkj.kr', 'kmkj.kr')).toBe('난제들 - 61. 스마트폰 중독');
    expect(cut("빚, 그리고 이혼 - 도박 중독자의 '바닥'과 '회복' 이야기", '오마이뉴스')).toBe("빚, 그리고 이혼 - 도박 중독자의 '바닥'과 '회복' 이야기");
  });
  it('라파뉴스 고리는 실린 기사가 있을 때만', () => {
    expect(front('assets', 'home', 'head.css')).toContain(".nav a[href='/rapha.html'] { display: none; }");
    expect(front('assets', 'js', 'footer.js')).toContain("'/articles/rapha?limit=1'");
  });
});
