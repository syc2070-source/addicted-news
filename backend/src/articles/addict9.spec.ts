// NEWS-ADDICT-9: 두 줄 머리 · 기사 모양 · 방송 카드 · 보관한 까닭 · 싣지 않는 글 · 목록 거르기 · 지난 주요 뉴스 · 기사별 화면
import * as fs from 'fs';
import * as path from 'path';
import * as zlib from 'zlib';
import { fieldProfile } from '../crawler/field_profile';
import { hwpxLink, hwpxText, isPolicyBriefing, policyNewsText, pressBody, withoutNotices } from '../crawler/gov_article';
import { langOf } from '../crawler/lang_detect';
import { cutMenuPath } from '../crawler/menu_path';
import { noPublishHit, sweepNoPublish } from '../crawler/no_publish';
import { questionCategory, recoveryCandidate } from '../crawler/recovery';
import { buildExtrasUpdate } from '../crawler/row_extras';
import { sweepSecondIntake } from '../crawler/second_intake';
import { setArchiveReason } from '../crawler/schema_probe';
import { ArticlesService, categoryKeyFor } from './articles.service';
import { facetRows, fieldMatcher } from './country_view';
import { homeFieldLists, isInstitutional, isQuestionTitle } from './home_fields';
import { facetIds, parseFilter } from './list_filter';
import { oneTopicEach, sameTopic, topicDoc, topicWeights } from './same_topic';

const dir = path.join(__dirname, '..', '..', '..', 'frontend');
const front = (...p: string[]) => fs.readFileSync(path.join(dir, ...p), 'utf8');
const K = require(path.join(dir, 'assets', 'home', 'news_card.js'));
const p = fieldProfile();

// NEWS-ADDICT-11: 오너가 정한 글 — 한 글자도 바꾸지 않는다
const SLOGAN = '중독은 개인의 도덕적 실패가 아니라 사회 전체의 구조적 위험 신호입니다.';

describe('■1 두 줄 머리', () => {
  const pages = ['about', 'article_page', 'category', 'countries', 'encyclopedia', 'feature', 'rapha', 'reports', 'top-news'].map((n) => `${n}.html`);
  it('윗줄 오른쪽은 관리자와 중독사회 둘뿐 · 나머지 차림은 모두 아랫줄 · 아래 바닥글에는 관리자가 없다', () => {
    for (const f of pages) {
      const head = /<header class="head">[\s\S]*?<\/header>/.exec(front(f))![0];
      const side = /<p class="headSide">([\s\S]*?)<\/p>/.exec(head)![1];
      expect([...side.matchAll(/href="([^"]+)"/g)].map((m) => m[1])).toEqual(['/admin.html', 'https://www.addictionsociety.net']);
      expect(front(f)).not.toContain('모아 전합니다');
      expect(head).toContain('<img class="brandLogo" src="/assets/home/logo-white.svg?v=addict4" alt="중독뉴스"');
      expect(head).not.toMatch(/tagline|brandEn/);
      expect(head.split(`<p class="slogan">${SLOGAN}</p>`)).toHaveLength(2);
      expect((/<nav[\s\S]*<\/nav>/.exec(head)![0].match(/<a /g) || []).length).toBe(12);
      expect(front(f).split('/admin.html').length).toBe(2);
      expect(front(f)).not.toContain('나라별');
    }
    expect(front('assets/home/home.js').split(`<p class="slogan">${SLOGAN}</p>`)).toHaveLength(2);
    expect(front('index.html')).not.toContain('/admin.html');
    for (const m of ['messages/ko.json', 'messages/preview/ko.json']) expect(front(m)).not.toContain('나라별');
  });
  it('슬로건(ADDICT-12): 굵기 700 · 로고 그림과 같은 흰색 · 15px / 13px', () => {
    const css = front('assets', 'home', 'head.css');
    const rules = [...css.matchAll(/\.head \.slogan \{([^}]*)\}/g)].map((m) => m[1]);
    expect(rules[0]).toMatch(/font-size: 0\.9375rem; font-weight: 700;.* color: #fff;/);
    expect(front('assets', 'home', 'logo-white.svg')).toContain('fill="#ffffff"');
    expect(rules.slice(1).join()).toContain('font-size: 0.8125rem');
    expect(rules.slice(1).join()).not.toMatch(/font-weight|color/);
  });
  it('로고 높이(ADDICT-10): 넓은 화면 64px 이상 · 전화 48px 이상 · 옛 높이(37.2 · 28)의 1.6배 이상', () => {
    const px = [...front('assets', 'home', 'head.css').matchAll(/\.brandLogo \{[^}]*height: ([\d.]+)px/g)].map((m) => Number(m[1]));
    expect(px).toHaveLength(2);
    expect(px[0]).toBeGreaterThanOrEqual(Math.max(64, 37.2 * 1.6));
    expect(px[1]).toBeGreaterThanOrEqual(Math.max(48, 28 * 1.6));
  });
});

describe('■2 ■3 기사 모양과 방송 카드', () => {
  it('사진이 없으면 사진 칸이 없고 요약이 없으면 요약 줄이 없다', () => {
    expect(K.photo({ imageUrl: '' }, 'x')).toBe('');
    expect(K.photo({ imageUrl: 'javascript:alert(1)' }, 'x')).toBe('');
    expect(K.photo({ imageUrl: 'https://a.b/"><c.jpg' }, 'x')).not.toContain('"><c');
    expect(K.summary({ summary: '  ' }, 2)).toBe('');
    const stock = (f: string) => /var STOCK = (.+);/.exec(front(...f.split('/')))![1];
    expect(stock('assets/home/news_card.js')).toBe(stock('_legacy/assets/js/main.js'));
    for (const u of ['https://static.munhwa.com/img/ogImage.jpg', 'https://imggo.seoul.co.kr/img/go_share.png', 'https://pal.assembly.go.kr/og_assembly.png']) expect(K.photo({ imageUrl: u }, 'x')).toBe('');
    for (const u of ['https://i.ytimg.com/vi/a/hqdefault.jpg', 'https://a.b/2026/blogimage.jpg', 'https://a.b/og_image/12/photo.jpg']) expect(K.photo({ imageUrl: u }, 'x')).not.toBe('');
    expect(K.summary({ summary: '<b>가</b>' }, 2)).toBe('<p class="sum sum2">&lt;b&gt;가&lt;/b&gt;</p>');
  });
  it('전화에서 요약을 숨기는 규칙이 없다 · 사진이 있는 첫 기사는 두 줄, 없으면 세 줄', () => {
    for (const f of ['frame.css', 'home.css']) {
      for (const m of front('assets', 'home', f).matchAll(/([^{}]+)\{[^{}]*display: none[^{}]*\}/g)) expect(m[1]).not.toMatch(/\.sum|rowSummary|fieldRow|\.row:/);
    }
    expect(front('assets', 'home', 'home.css')).toContain('.lead.hasPhoto .sum3 { -webkit-line-clamp: 2;');
  });
  it('채움 그림을 만드는 코드가 없다', () => {
    const main = front('_legacy', 'assets', 'js', 'main.js');
    expect(main).not.toMatch(/data:image|titleCard|cat-.*\.svg/);
    const photoBox = new Function(`${main.slice(main.indexOf('function photoBox'), main.indexOf('// ====', main.indexOf('function photoBox')))}; return photoBox;`)();
    expect(photoBox({ imageUrl: null }, 'x')).toBe('');
    expect(photoBox({ imageUrl: 'https://a.b/c.jpg' }, 'x')).toContain('<div class="x"><img src="https://a.b/c.jpg"');
  });
  it('방송: 넓은 화면 한 줄 넷 · 그림 높이 150px 이하 · 전화 한 줄 둘', () => {
    const css = front('assets', 'home', 'home.css');
    expect(css).toContain('.cards { display: grid; grid-template-columns: repeat(4,');
    expect(css).toContain('.cards { grid-template-columns: repeat(2,');
    expect(Number(/\.cardImage \{[^}]*max-height: (\d+)px/.exec(css)![1])).toBeLessThanOrEqual(150);
  });
});

describe('■4 가 정책브리핑 본문', () => {
  it('이름이 비슷한 다른 매체는 아니다', () => {
    expect(isPolicyBriefing('https://www.korea.kr/news/policyNewsView.do?newsId=1')).toBe(true);
    for (const u of ['https://www.gokorea.kr/1', 'https://thekorea.kr/1', 'https://korea.kr.evil.com/', 'x']) expect(isPolicyBriefing(u)).toBe(false);
  });
  it('본문 칸만 읽고 안내 줄은 뺀다 · 지워진 쪽은 빈 글', () => {
    const html = '<p>이 누리집은 대한민국 공식 전자정부 누리집입니다.</p><div class="article view_cont"><div><p>식약처는 마약류 &lsquo;안심 수거&rsquo;를 넓힌다.</p></div><p>이 자료는 텍스트에 한하여 쓸 수 있습니다.</p></div><div>관련 기사</div>';
    expect(policyNewsText(html)).toBe('식약처는 마약류 ‘안심 수거’를 넓힌다.');
    expect(policyNewsText('<div>없음</div>')).toBe('');
    expect(withoutNotices('첫 문장이다. 둘째 문장이다. 이 자료는 텍스트에 한하여 쓸 수 있습니다.')).toBe('첫 문장이다.\n둘째 문장이다.');
    expect(withoutNotices('삭제되었거나 조회가 되지 않는 자료입니다.')).toBe('');
  });
  it('보도자료는 붙임 hwpx 의 글을 읽는다', () => {
    const xml = Buffer.from('<hs:sec><hp:p><hp:t>보도시점</hp:t></hp:p><hp:p><hp:t>보건복지부는 중독 치료 기관을 늘리는 계획을 오늘 발표하고 새해부터 차례로 시행하기로 했다고 밝혔다.</hp:t></hp:p></hs:sec>');
    const body = zlib.deflateRawSync(xml);
    const name = Buffer.from('Contents/section0.xml');
    const local = Buffer.alloc(30); local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(8, 8); local.writeUInt32LE(body.length, 18); local.writeUInt16LE(name.length, 26);
    const cen = Buffer.alloc(46); cen.writeUInt32LE(0x02014b50, 0); cen.writeUInt16LE(8, 10); cen.writeUInt32LE(body.length, 20); cen.writeUInt16LE(name.length, 28);
    const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(1, 10); end.writeUInt32LE(30 + name.length + body.length, 16);
    const text = hwpxText(Buffer.concat([local, name, body, cen, name, end]));
    expect(text.split('\n')[0]).toBe('보도시점');
    expect(pressBody(text)).toMatch(/^보건복지부는/);
    expect(hwpxText(Buffer.from('not a zip'))).toBe('');
    const page = (h: string) => `<a href="${h}/common/download.do?fileId=1&amp;tblKey=GMN">자료.hwpx</a>`;
    expect(hwpxLink(page(''), 'https://www.korea.kr/x')).toBe('https://www.korea.kr/common/download.do?fileId=1&tblKey=GMN');
    expect(hwpxLink(page('https://evil.example'), 'https://www.korea.kr/x')).toBeNull();
  });
});

describe('■4 나 보관한 까닭', () => {
  const on = { deletedAt: true, kind: true, tier: true, publishedTs: false, sourceGrade: false, urlResolve: false, clusterId: false, clusterSize: false, clusterStats: false, archiveReason: true };
  const row = { tier: 'archive' as const, publishedTs: null, sourceGrade: null, urlResolve: null, archiveReason: 'is_incident' };
  it('보관하는 줄에만 · 열이 있을 때만 적는다', () => {
    expect(JSON.stringify(buildExtrasUpdate(1, row as any, on as any))).toContain('archive_reason');
    expect(JSON.stringify(buildExtrasUpdate(1, { ...row, tier: 'publish' } as any, on as any))).not.toContain('archive_reason');
    expect(JSON.stringify(buildExtrasUpdate(1, row as any, { ...on, archiveReason: false } as any))).not.toContain('archive_reason');
    expect(setArchiveReason(false, '$2')).toBe('');
  });
  it('바로 들어온 줄: 보관이면 까닭, 실림이면 빈 값', async () => {
    for (const [incident, tier] of [[true, 'archive'], [false, 'publish']] as const) {
      const writes: Array<{ sql: string; params: unknown[] }> = [];
      const query = (sql: string, params?: unknown[]) => {
        if (/^UPDATE/.test(sql.trim())) { writes.push({ sql, params: params! }); return Promise.resolve([[{ id: 1 }], 1]); }
        return Promise.resolve([{ id: 1, title: '청소년 도박 중독 예방 정책 토론', original_title: null, summary: '도박 중독 예방 정책을 다룬다', source: 'x', source_url: 'https://a.b/c', category: '도박중독' }]);
      };
      await sweepSecondIntake(query as any, () => Promise.resolve({ categoryFit: true, isIncident: incident, confidence: 'high' as const }), { deletedAt: true, archiveReason: true });
      expect(writes[0].params[1]).toBe(tier);
      expect(writes[0].sql).toContain('archive_reason = $5');
      if (tier === 'archive') expect(writes[0].params[4]).toBeTruthy(); else expect(writes[0].params[4]).toBeNull();
    }
  });
});

describe('■4 다 같은 주제 한 줄', () => {
  const rule = p.top_rank || { institution_words: [] };
  const docs = ['의료용 마약류 DUR 확인 의무화…심평원, 제도 안착 총력 - 의학신문', '의료용 마약류 처방 전 DUR 확인 의무화…위반 시 최대 100만원',
    '인권위 권고 불수용한 법무부', '합성니코틴 담배 유해성분 공개 추진', '무주군 청소년 중독 예방 조례안 통과', '담뱃갑 경고문구 더 강해졌다',
    '구급차 보험 의무화 입법 추진', '도박 예방교육 법안 발의'].map((t, i) => topicDoc(t, `2027-01-0${(i % 2) + 1}`, rule));
  const w = topicWeights(docs);
  it('제목이 달라도 같은 제도면 같은 주제 · 흔한 낱말만 겹치면 다른 주제', () => {
    expect(sameTopic(docs[0], docs[1], w)).toBe(true);
    expect(sameTopic(docs[3], docs[5], w)).toBe(false);
    expect(oneTopicEach([0, 1, 2, 3], (i: number) => docs[i], w)).toEqual([0, 2, 3]);
  });
  it('석 주 넘게 떨어지면 다른 때의 일', () => {
    expect(sameTopic(docs[0], { ...docs[1], day: '2026-11-01' }, w)).toBe(false);
  });
});

describe('■4 라 마 고르기', () => {
  it('제도의 빈틈을 다룬 탐사 기사는 제도 기사', () => {
    for (const t of ['무인 전자담배점, 청소년 판매 사각지대', '유사니코틴 과세 공백에 세수 샜다', '법망 비웃는 유사 니코틴', '단속 허점 노린 불법 도박']) {
      expect(isInstitutional({ title: t, scale: 'national' }, p.home_policy)).toBe(true);
    }
    for (const t of ['마약 유통 불법망 적발', '끊을 방법 밖에 없다 도박', '게임중독 치료 방법 한계', '담배 끊는 방법 공백']) expect(isInstitutional({ title: t, scale: 'national' }, p.home_policy)).toBe(false);
    expect(isInstitutional({ title: '개인 의지의 한계를 넘어', scale: 'national' }, p.home_policy)).toBe(false);
  });
  it('변호사 알선 홍보 · 업무 후기는 싣지 않는다 · 법률 매체와 보통 기사는 걸리지 않는다', () => {
    const hit = (title: string, source = 'x', url = 'https://a.b/c') => noPublishHit({ title, source, url }, p.gate.no_publish);
    expect(hit('도박 양형기준, 무엇이 바뀌었나 - 로톡', 'Google News (KR)')).toBe('lawyer_referral');
    expect(hit('검색 기록의 덫', '네이버뉴스', 'https://lawtalknews.co.kr/article/1')).toBe('lawyer_referral');
    expect(hit('중독관리센터 근무 후기')).toBe('work_review');
    for (const t of ['식약처, 마약류 식욕억제제 체험 후기 광고 금지', '불법도박 이용 후기 게시글 차단 법안 발의', '도박 피해 청소년에 무료 법률 상담 지원', '업무 후기 공모전에서 드러난 음주 문화']) expect(hit(t)).toBeNull();
    expect(hit('도박중독 치료 판결 - 법률신문', '법률신문')).toBeNull();
    expect(hit('대형마트 마약 예방 업무협약')).toBeNull();
  });
  it('이미 실린 것은 보관층으로 · 901건은 건드리지 않는 조건이 붙는다', async () => {
    const sqls: string[] = [];
    const query = (sql: string) => {
      sqls.push(sql);
      return Promise.resolve(/^UPDATE/.test(sql.trim()) ? [[{ id: 7 }], 1] : [{ id: 7, title: '양형기준 - 로톡', original_title: null, source: 'x', source_url: '' }, { id: 8, title: '보통 기사', source: 'x' }]);
    };
    const r = await sweepNoPublish(query as any, p.gate.no_publish, { deletedAt: true, archiveReason: true });
    expect(r).toMatchObject({ checked: 2, archived: [{ id: 7, rule: 'lawyer_referral' }] });
    for (const s of sqls) expect(s).toContain('raw_body IS NULL');
    expect(sqls[1]).toContain('archive_reason = $2');
    expect(sqls.join()).not.toMatch(/\bDELETE\b/i);
  });
  it('물음꼴 제목은 회복 과정을 뜻하는 말이 있을 때만 회복으로', () => {
    expect(isQuestionTitle('알코올 중독 치료를 받으면 운전면허가 취소되나요 - 매체')).toBe(true);
    expect(isQuestionTitle('단약 3년, 배운 것')).toBe(false);
    expect(recoveryCandidate('알코올 치료를 받으면 면허가 취소되나요', '중독 치료')).toBe(false);
    expect(recoveryCandidate('회복 중인 사람은 무엇으로 버틸까', '')).toBe(true);
    for (const t of ['술 없이 살 수 있을까? 10년째 단주 중인 김씨의 하루', '“다시 시작할 수 있나요?” 도박중독 극복한 30대의 이야기', 'Can you get sober after 20 years? One woman did']) expect(recoveryCandidate(t, '')).toBe(true);
    for (const t of ['가족의 회복, 우리는 하나', '마약류 치료보호기관 인가']) expect(isQuestionTitle(t)).toBe(false);
    const rec = p.gate.recovery!.category;
    expect(questionCategory('알코올 중독이면 면허가 취소되나요', rec)).toBe('알코올·약물중독');
    expect(questionCategory('도박중독 회복 시설은 어디에 있나요?', rec)).toBe(rec);
    expect(questionCategory('알코올 중독이면 면허가 취소되나요', '중독정책')).toBe('중독정책');
  });
  it('해외 한인 매체의 글은 국내 분야 칸에 들지 않는다 · 코리아타임스(국내)는 그대로', () => {
    const item = (title: string, source: string, sourceUrl: string) => ({ title, source, sourceUrl, category: '도박중독', scale: 'regional' });
    const l = homeFieldLists([
      item('IL 저소득층 복권 도박 6배', '네이버뉴스', 'https://www.koreadaily.com/article/1'), item('한인 도박 상담', '미주중앙일보', 'https://x.y/1'),
      item('도박 예방 교육', '코리아타임스', 'https://www.koreatimes.co.kr/1'),
    ], fieldMatcher(p.news_fields!.rules), categoryKeyFor, { policy: p.home_policy, overseas: p.overseas_korean!.words });
    expect(l.gambling.map((a) => a.title)).toEqual(['도박 예방 교육']);
  });
  it('제목에 붙은 차림 경로만 뗀다', () => {
    expect(cutMenuPath('마약제로, 대한민국! 응원합니다 - 영상 | 멀티미디어 - 대한민국 정책브리핑')).toBe('마약제로, 대한민국! 응원합니다 - 대한민국 정책브리핑');
    expect(cutMenuPath('‘OFF 마약’ 캠페인 열어 > 뉴스 - 더코리아')).toBe('‘OFF 마약’ 캠페인 열어 - 더코리아');
    for (const t of ['마약 없는 캠퍼스 - 진일보 | 전남일보', '도박 중독 - 두 얼굴', '음주 > 흡연? 어느 쪽이 더 해로울까', '술 소비 남성 > 여성 - KBS', 'Teen vaping > smoking - CNN', 'A | B - Outlet']) expect(cutMenuPath(t)).toBe(t);
  });
});

describe('■5 목록 거르기 · 말', () => {
  const today = '2027-01-02';
  it('모르는 값은 알리고, 기간은 오늘을 넣은 날 수', () => {
    for (const q of [{ field: 'zzz' }, { country: 'ZZZ' }, { days: '1.5' }, { category: '없음' }, { from: '2026-02-30' }, { field: ['a', 'b'] as any }, { country: 'constructor' }, { category: 'toString' }]) {
      expect(() => parseFilter(q, today)).toThrow();
    }
    expect(parseFilter({}, today)).toEqual({});
    expect(parseFilter({ days: '7', category: 'policy', country: 'usa' }, today)).toEqual({ from: '2026-12-27', category: '중독정책', country: 'USA' });
    expect(parseFilter({ days: '7', from: '2026-01-01', to: '2026-12-30' }, today)).toEqual({ from: '2026-12-27', to: '2026-12-30' });
  });
  it('분야와 나라로 고른 번호 — 나라가 없는 기사도 분야로는 나온다', () => {
    const raw = (id: number, title: string, countries: unknown) => ({ id, title, summary: '', source: 'x', source_url: '', day: '2027-01-01', cluster_id: null, countries });
    const rows = facetRows([raw(1, '도박 중독', ['USA']), raw(2, '도박 예방', null), raw(3, '금연 지원', ['USA'])], fieldMatcher(p.news_fields!.rules));
    expect(facetIds(rows, { field: 'gambling' })!.sort()).toEqual([1, 2]);
    expect(facetIds(rows, { field: 'gambling', country: 'USA' })).toEqual([1]);
    expect(facetIds(rows, { from: '2026-01-01' })).toBeNull();
  });
  it('거르기에 걸린 것이 없으면 빈 목록(거르지 않은 목록이 아니다)', async () => {
    const calls: any[] = [];
    const repo = { query: jest.fn(async () => []), find: jest.fn(async (o: any) => { calls.push(o); return []; }), findBy: jest.fn(async () => []) };
    const s = new ArticlesService(repo as any);
    await s.getLatest(5, 'article', 'publish', 'cluster', { field: 'gambling' });
    expect(calls[0].where[0].id.value).toEqual([]);
    expect(await s.getTopOfDay('2020-01-01')).toMatchObject({ items: [] });
    expect(await s.getArticlePage(NaN)).toBeNull();
  });
  it('글이 쓰인 말', () => {
    const cases: Array<[string, string]> = [
      ['En Colombia, la primera sala de consumo supervisado de Sudamérica', 'es'], ['Urgência, pacto federativo e questão fiscal: os argumentos contra a MP', 'pt'],
      ['More than $47m of cocaine seized in third major interception in a week', 'en'], ['ギャンブル依存症 対処法を助言 家族会、岡山 - 山陽新聞', 'ja'], ['在线赌博软件市场规模，份额和增长报告', 'zh'], ['스냅, 미 지방정부 SNS 소송 합의', 'ko'],
    ];
    for (const [t, want] of cases) expect(langOf(t, 'en')).toBe(want);
    expect(langOf('GAID', 'en')).toBe('en');
    expect(langOf('厚労省 依存症対策 推進計画', 'ja')).toBe('ja');
  });
});

describe('■5 다 마 새 화면 둘', () => {
  it('본문 전체를 싣지 않고 원문으로 잇는다 · 글은 모두 지킨다', () => {
    const js = front('assets', 'home', 'article.js');
    expect(js).toContain('K.href(a.sourceUrl)');
    expect(js).not.toMatch(/rawBody|raw_body/);
    for (const m of js.matchAll(/\+ (a|o)\.(\w+) \+/g)) throw new Error(`지키지 않은 글: ${m[0]}`);
  });
  it('대문 제목은 그대로 원문으로 간다', () => {
    const js = front('assets', 'home', 'home.js');
    for (const c of ['rowTitle', 'miniTitle', 'todayTitle']) expect(js).toMatch(new RegExp(`class="${c}" href="' \\+ href\\(a\\.sourceUrl\\)`));
  });
});
