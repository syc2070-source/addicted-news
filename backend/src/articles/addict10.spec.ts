// NEWS-ADDICT-10: 같은 주제 줄이기(요약까지 · 모든 칸) · 기사별 공유 미리보기(Vercel 서버 기능)
import * as fs from 'fs';
import * as path from 'path';
import { fieldProfile } from '../crawler/field_profile';
import { categoryKeyFor } from './articles.service';
import { fieldMatcher } from './country_view';
import { homeFieldLists } from './home_fields';
import { oneTopicEach, sameTopic, topicDoc, topicWeights } from './same_topic';

const dir = path.join(__dirname, '..', '..', '..', 'frontend');
const p = fieldProfile();
const rule = p.top_rank || { institution_words: [] };
// 실제로 대문 도박 칸 · 담배 칸에 함께 섰던 글
const rows: Array<[string, string, string]> = [
  ['한국마사회, 영천 지역기관과 ‘중독예방 협력’...고위험군 조기 발견·치유 연계', '2026-12-29', '한국마사회가 영천경마공원 이용자와 지역주민의 도박문제 예방을 위해 지역 전문기관들과 협력에 나섰다. 영천시보건소, 경북도박문제예방치유센터, 영천시정신건강복지센터와 중독예방 사업을 공동 추진하는 업무협약을 맺었다.'],
  ['하반기 청소년 도박·마약 자진신고와 상담 264명', '2026-12-27', '경찰은 하반기 자진신고 기간에 청소년 264명이 신고하거나 상담했다고 밝혔다.'],
  ['마사회·영천시 도박중독 예방 협력…지역사회 안전망 구축 - 데일리안', '2026-12-27', '한국마사회가 영천시보건소, 경북도박문제예방치유센터, 영천시정신건강복지센터와 중독예방 사업 공동 추진을 위한 업무협약을 체결했다.'],
  ['렛츠런파크 영천, 영천시보건소 등과 도박 중독 문제 예방 협력체계 MOU', '2026-12-24', '렛츠런파크 영천이 영천시보건소, 경북도박문제예방치유센터와 업무협약을 체결했다. 영천경마공원 이용자와 지역주민이 대상이다.'],
  ['화성시의회, 청소년 인터넷 도박 중독 예방 조례 개정안 통과', '2026-12-27', '화성시의회가 본회의에서 조례 개정안을 의결했다.'],
  ['영동군 생활밀착형 금연절주 환경조성', '2026-12-30', '영동군보건소는 주민들을 위해 생활밀착형 금연 환경을 만든다.'],
  ['영동군보건소 생활밀착형 금연·절주 환경 조성', '2026-12-30', '영동군보건소는 음식점과 카페 35곳에서 주민들을 만난다.'],
  ['펜타닐에 섞이는 동물용 마취제…약국서 처방전 없이 판매 금지 추진', '2026-12-31', ''],
  ['일리노이주, 대마초 냄새만으로 차량 수색 금지 추진', '2026-12-31', ''],
  ['강원랜드, 겨울방학 앞두고 청소년 중독예방 교육', '2026-12-18', ''],
];
const docs = rows.map(([t, d, s]) => topicDoc(t, d, rule, s));
// 낱말의 흔한 정도는 실제 목록(수백 줄)에서 센다 → 흔한 말만 든 줄을 더해 그 모습을 흉내 낸다
const common = Array.from({ length: 200 }, (_, i) => topicDoc(`청소년 도박 마약 중독 예방 캠페인 가나${i} 다라${i}`, '2026-12-01', rule, '청소년 도박 중독 예방 지역 협력 업무협약'));
const w = topicWeights([...docs, ...common.slice(0, 120), ...Array.from({ length: 80 }, (_, i) => topicDoc(`마바${i} 사아${i}`, '2026-12-01', rule))]);

describe('■3 같은 주제 줄이기', () => {
  it('이름이 저마다 다르게 적힌 한 소식은 한 줄', () => {
    const kept = oneTopicEach(rows.map((_, i) => i), (i) => docs[i], w);
    expect(kept).toEqual([0, 1, 4, 5, 7, 8, 9]);
  });
  it('「금지 추진」처럼 흔한 말만 겹치면 다른 소식 · 열흘 넘게 떨어지면 요약이 겹쳐도 다른 때의 일', () => {
    expect(sameTopic(docs[7], docs[8], w)).toBe(false);
    expect(sameTopic(docs[0], { ...docs[3], day: '2026-12-10' }, w)).toBe(false);
  });
  it('대문의 여섯 칸 모두에 쓴다', () => {
    const seen: number[] = [];
    homeFieldLists([{ title: '도박 예방 법안 통과', category: '중독사회와 회복', scale: 'national' }], fieldMatcher(p.news_fields!.rules), categoryKeyFor, {
      policy: p.home_policy, oneTopic: (x) => { seen.push(x.length); return x; },
    });
    expect(seen).toHaveLength(6);
  });
});

describe('■4 기사별 공유 미리보기', () => {
  const fn = require(path.join(dir, 'api', 'article.js'));
  const real = global.fetch;
  afterEach(() => { global.fetch = real; });
  const open = async (url: string, answers: Array<{ status: number; body: unknown }>) => {
    let n = 0;
    global.fetch = (async () => {
      const a = answers[Math.min(n++, answers.length - 1)];
      return { ok: a.status === 200, status: a.status, json: async () => a.body, text: async () => JSON.stringify(a.body) };
    }) as any;
    const res: any = { head: {}, setHeader(k: string, v: string) { this.head[k] = v; }, end(t: string) { this.body = t; } };
    await fn({ url }, res);
    return { ...res, calls: n };
  };
  const article = { id: 7, title: '제목 "가" <나> - 매체', source: '매체', summary: '요약 $& 글이다. '.repeat(40), imageUrl: 'https://a.b/c.jpg', publishedAt: '2027-01-01' };

  it('그 기사의 제목 · 요약 앞부분 · 사진이 머리에 든다(글은 지킨다 · 본문 전체는 없다)', async () => {
    const r = await open('/article.html?id=7', [{ status: 200, body: { article } }]);
    expect(r.statusCode).toBe(200);
    expect(r.body).toContain('<meta property="og:title" content="제목 &quot;가&quot; &lt;나&gt;">');
    expect(r.body).toContain('<meta property="og:image" content="https://a.b/c.jpg">');
    const about = /og:description" content="([^"]*)"/.exec(r.body)![1];
    expect(about).toMatch(/^요약 \$&amp; 글이다\./);
    expect(about.replace(/&amp;/g, '&').length).toBeLessThanOrEqual(160);
    expect(r.body).not.toContain('기사 - 중독뉴스');
    expect(r.body).toContain('id="artBox"');
  });
  it('매체 로고뿐이면 사진을 싣지 않는다 · 요약이 없으면 매체와 날짜', async () => {
    const r = await open('/article.html?id=7', [{ status: 200, body: { article: { ...article, summary: '', imageUrl: 'https://static.munhwa.com/img/ogImage.jpg' } } }]);
    expect(r.body).not.toContain('og:image');
    expect(r.body).toContain('og:description" content="매체 · 2027-01-01"');
  });
  it('없는 번호와 잘못된 번호는 404 · 잘못된 번호는 서버에 묻지 않는다', async () => {
    expect((await open('/article.html?id=9', [{ status: 404, body: {} }])).statusCode).toBe(404);
    for (const id of ['', 'abc', '0', '1%2F..', '99999999999']) expect(await open(`/article.html?id=${id}`, [])).toMatchObject({ statusCode: 404, calls: 0 });
  });
  it('잠깐 막히면 한 번 더 묻고, 그래도 안 되면 화면은 내되 기억하지 않는다', async () => {
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    expect((await open('/article.html?id=7', [{ status: 500, body: {} }, { status: 200, body: { article } }])).body).toContain('og:image');
    const r = await open('/article.html?id=7', [{ status: 500, body: {} }]);
    expect(r).toMatchObject({ statusCode: 200, calls: 2 });
    expect(r.head['Cache-Control']).toBe('no-store');
  });
  it('주소는 그대로 article.html · 같은 이름의 파일은 없다(있으면 서버 기능이 불리지 않는다)', () => {
    const v = JSON.parse(fs.readFileSync(path.join(dir, 'vercel.json'), 'utf8'));
    expect(v.rewrites[0]).toEqual({ source: '/article.html', destination: '/api/article' });
    expect(v.functions['api/article.js'].includeFiles).toBe('article_page.html');
    expect(fs.existsSync(path.join(dir, 'article.html'))).toBe(false);
  });
});
