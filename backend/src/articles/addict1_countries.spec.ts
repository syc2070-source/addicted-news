import * as fs from 'fs';
import * as path from 'path';

// NEWS-ADDICT-1 ■5 — 대문에서 나라별 화면으로 가는 길 하나. 나라별 통계 화면의 시험은 그 코드와 함께 지웠다(NEWS-ADDICT-7 ■8).
const FRONT = path.join(__dirname, '../../../frontend');
const read = (p: string) => fs.readFileSync(path.join(FRONT, p), 'utf8');

describe('NEWS-ADDICT-1 ■5 — 대문의 길 하나', () => {
  it('대문 → 나라 목록: 머리 고리 하나(글 파일 nav.countries · 미리보기 글 파일에는 없음)', () => {
    const ko = JSON.parse(read('messages/ko.json')) as {
      nav: Record<string, string>;
    };
    expect(ko.nav.countries).toBe('국가별');
    const js = read('assets/home/home.js');
    // NEWS-ADDICT-2 ■5: 머리 고리 하나 + 나라별 중독뉴스 칸의 「열기」 하나
    expect(js.match(/href="\/countries\.html"/g)).toHaveLength(2);
    expect(js).toContain('n.countries ? \'<a href="/countries.html">\'');
    const pv = JSON.parse(read('messages/preview/ko.json')) as {
      nav: Record<string, string>;
    };
    expect(pv.nav.countries).toBeUndefined();
    // home.js 를 바꿨으므로 부르는 쪽의 ?v= 도 올렸다(하루 기억)
    expect(read('index.html')).toContain('/assets/home/home.js?v=addict11');
    expect(read('preview/home/index.html')).toContain(
      '/assets/home/home.js?v=addict11',
    );
  });

  it('지운 통계 코드와 자료를 부르는 화면이 없다 · 옛 통계 주소는 나라별 중독뉴스로 넘긴다(NEWS-ADDICT-7 ■8)', () => {
    for (const f of ['assets/countries', 'assets/globe/globe_mount.js', 'data/addict_store_export_v1.json', 'data/country_index.json'])
      expect(fs.existsSync(path.join(FRONT, f))).toBe(false);
    for (const p of ['index.html', 'countries.html', 'country.html', 'assets/home/home.js', 'assets/country_news/country_news.js', 'assets/globe/news_globe.js'])
      expect(read(p)).not.toMatch(/assets\/countries\/|globe_mount|addict_store_export|country_index/);
    expect(read('country.html')).toContain('location.replace(CountryNewsRules.href(');
  });
});
