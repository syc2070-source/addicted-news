import * as fs from 'fs';
import * as path from 'path';

// NEWS-ADDICT-1 ■5 — 나라별 쪽(정적 HTML): 규칙 파일 · 실린 자료의 꼴 · 쪽 둘 · 대문의 길 하나. 시계를 읽지 않는다.
const FRONT = path.join(__dirname, '../../../frontend');
const read = (p: string) => fs.readFileSync(path.join(FRONT, p), 'utf8');

interface View {
  name: string;
  kind: 'number' | 'text' | 'none';
  value: string;
  unit: string;
  year: string;
  source: string;
  sourceUrl: string;
  measures: string;
  population: string;
  ourReading: boolean;
}
interface Rules {
  CONTRACT: string;
  NO_VALUE: string;
  NO_YEAR: string;
  NO_CONTINENT: string;
  FIELD_KO: Record<string, string>;
  LAYER_KO: Record<string, string>;
  checkExport(j: unknown): string;
  countryName(c: unknown): string;
  formatNumber(v: unknown): string;
  indicatorView(i: unknown): View;
  matrix(
    j: unknown,
    c: unknown,
  ): {
    field: string;
    cells: {
      layer: string;
      count: number;
      notCarried: number;
      indicators: unknown[];
    }[];
  }[];
  coverage(j: unknown, c: unknown): { field: string; count: number }[];
  byContinent(
    j: unknown,
  ): { continent: string; countries: { iso3: string }[] }[];
  matches(c: unknown, q: string): boolean;
  findCountry(j: unknown, iso3: string): { iso3: string } | null;
  exportedAtKst(iso: string): string;
}
// eslint-disable-next-line @typescript-eslint/no-require-imports
const R = require(
  path.join(FRONT, 'assets/countries/countries_rules.js'),
) as Rules;

const J = {
  version: 1,
  contract: 'addict_store_export_v1',
  exported_at: '2026-12-26T07:27:38Z',
  source: 'statory-desktop',
  fields: ['alcohol', 'tobacco', 'drugs', 'gambling', 'gaming'],
  layers: ['supply', 'use', 'harm', 'policy'],
  countries: [
    {
      iso3: 'KOR',
      name_ko: '대한민국',
      name_en: 'Republic of Korea',
      continent: '아시아',
      cells: [
        {
          field: 'alcohol',
          layer: 'use',
          not_carried: 0,
          indicators: [
            {
              code: 'A',
              name: '술 총 1인당 소비량',
              value: 8.263907845,
              unit: '순알코올 L',
              year: 2024,
              population: '15세 이상',
              source: 'WHO GHO',
              source_url: 'https://ghoapi.azureedge.net/api/A',
              measures: '1인당 순알코올 소비량',
              our_reading: false,
            },
          ],
        },
        {
          field: 'alcohol',
          layer: 'policy',
          not_carried: 11,
          indicators: [
            {
              code: 'B',
              name: '국가 술 정책 문서를 채택했는가',
              value: null,
              value_text: 'Yes',
              unit: '글',
              year: 2023,
              population: '',
              source: 'WHO GHO',
              source_url: 'https://ghoapi.azureedge.net/api/B',
              measures: '나라의 답',
              our_reading: true,
            },
          ],
        },
        { field: 'drugs', layer: 'harm', not_carried: 0, indicators: [] },
      ],
      policy_summary: [
        { field: 'alcohol', items_total: 33, items_with_value: 33 },
      ],
      not_carried_indicators: 11,
      card_counts: { alcohol: 205 },
      news_counts: { alcohol: 3 },
    },
    {
      iso3: 'GIB',
      name_ko: '',
      name_en: '',
      continent: '',
      cells: [],
      policy_summary: [],
      card_counts: {},
      news_counts: {},
    },
    {
      iso3: 'ABW',
      name_ko: '아루바',
      name_en: 'Aruba',
      continent: '북아메리카',
      cells: [],
      policy_summary: [],
      card_counts: {},
      news_counts: {},
    },
  ],
};

describe('NEWS-ADDICT-1 ■5 — 나라별 쪽 규칙(countries_rules.js)', () => {
  it('파일 꼴 확인: 계약 이름이 다르거나 목록이 아니면 까닭 글 → 화면은 「자료 준비 중」', () => {
    expect(R.checkExport(J)).toBe('');
    expect(R.checkExport(null)).not.toBe('');
    expect(R.checkExport({ ...J, contract: 'other' })).not.toBe('');
    expect(R.checkExport({ ...J, countries: {} })).not.toBe('');
  });

  it('분야 다섯 × 겹 넷 표: 파일의 차례 그대로 · 칸이 없거나 지표가 0 이면 수 0(화면 「공식 수 없음」)', () => {
    const m = R.matrix(J, J.countries[0]);
    expect(m.map((r) => r.field)).toEqual([
      'alcohol',
      'tobacco',
      'drugs',
      'gambling',
      'gaming',
    ]);
    for (const r of m)
      expect(r.cells.map((c) => c.layer)).toEqual([
        'supply',
        'use',
        'harm',
        'policy',
      ]);
    expect(m[0].cells.map((c) => c.count)).toEqual([0, 1, 0, 1]);
    expect(m[0].cells[3].notCarried).toBe(11);
    expect(m[2].cells.map((c) => c.count)).toEqual([0, 0, 0, 0]); // 지표가 빈 칸
    expect(m[1].cells.every((c) => c.count === 0)).toBe(true); // 칸 자체가 없음
    expect(R.NO_VALUE).toBe('공식 수 없음');
    expect(R.coverage(J, J.countries[0]).map((f) => f.count)).toEqual([
      2, 0, 0, 0, 0,
    ]);
  });

  it('수 옆에는 늘 해와 출처: 수 지표 = 값 · 단위 · 해 · 출처 · 출처 주소 · 무엇을 잰 수인가', () => {
    const v = R.indicatorView(J.countries[0].cells[0].indicators[0]);
    expect(v).toMatchObject({
      kind: 'number',
      value: '8.26',
      unit: '순알코올 L',
      year: '2024',
      source: 'WHO GHO',
      sourceUrl: 'https://ghoapi.azureedge.net/api/A',
      measures: '1인당 순알코올 소비량',
      population: '15세 이상',
    });
  });

  it('글로 된 답은 글 그대로(수로 바꾸지 않음) · 단위 「글」은 보이지 않음', () => {
    const v = R.indicatorView(J.countries[0].cells[1].indicators[0]);
    expect(v).toMatchObject({
      kind: 'text',
      value: 'Yes',
      unit: '',
      year: '2023',
      ourReading: true,
    });
  });

  it('값이 없으면 「공식 수 없음」 · 해가 없으면 「해 없음」 · http(s) 가 아닌 출처 주소는 고리로 만들지 않음', () => {
    const v = R.indicatorView({
      name: 'x',
      value: null,
      year: null,
      source: 's',
      source_url: 'javascript:alert(1)',
    });
    expect(v).toMatchObject({
      kind: 'none',
      value: '공식 수 없음',
      year: '해 없음',
      sourceUrl: '',
    });
    expect(R.indicatorView({ name: 'x', value: 0, year: 2020 }).value).toBe(
      '0',
    );
  });

  it('수 보이기: 천 단위 쉼표 · 소수 둘째 자리 · 아주 작은 수는 0 으로 뭉개지 않음', () => {
    expect(R.formatNumber(260273)).toBe('260,273');
    expect(R.formatNumber(96.09182149)).toBe('96.09');
    expect(R.formatNumber(136859.456)).toBe('136,859.46');
    expect(R.formatNumber(0.29)).toBe('0.29');
    expect(R.formatNumber(0.004)).toBe('0.004');
    expect(R.formatNumber(19.6)).toBe('19.6');
    expect(R.formatNumber(null)).toBe('');
    expect(R.formatNumber(NaN)).toBe('');
  });

  it('이름: 한국어 → 영어 → ISO3(빈 이름을 지어내지 않음) · 찾기는 세 칸 모두 · 대소문자 무시', () => {
    expect(R.countryName(J.countries[0])).toBe('대한민국');
    expect(R.countryName(J.countries[1])).toBe('GIB');
    expect(R.matches(J.countries[0], 'korea')).toBe(true);
    expect(R.matches(J.countries[0], 'kor')).toBe(true);
    expect(R.matches(J.countries[0], '대한')).toBe(true);
    expect(R.matches(J.countries[0], '일본')).toBe(false);
    expect(R.matches(J.countries[0], '  ')).toBe(true);
    expect(R.findCountry(J, 'kor')?.iso3).toBe('KOR');
    expect(R.findCountry(J, 'ZZZ')).toBeNull();
  });

  it('대륙 묶음: 파일 차례 · 대륙 칸이 빈 나라는 맨 뒤 한 묶음', () => {
    const g = R.byContinent(J);
    expect(g.map((x) => x.continent)).toEqual([
      '아시아',
      '북아메리카',
      R.NO_CONTINENT,
    ]);
    expect(g[2].countries.map((c) => c.iso3)).toEqual(['GIB']);
  });

  it('내보낸 때는 KST 로 적는다(자료의 값 · 시계를 읽지 않음)', () => {
    expect(R.exportedAtKst('2026-12-26T07:27:38Z')).toBe(
      '2026-12-26 16:27 KST',
    );
    expect(R.exportedAtKst('아무 글')).toBe('');
  });
});

describe('NEWS-ADDICT-1 ■5 — 실린 자료(frontend/data/addict_store_export_v1.json)', () => {
  const file = path.join(FRONT, 'data/addict_store_export_v1.json');
  const j = JSON.parse(fs.readFileSync(file, 'utf8')) as typeof J & {
    countries: Array<(typeof J)['countries'][number]>;
  };

  it('약속한 꼴: contract · 분야 다섯 · 겹 넷 · 나라마다 iso3 · cells', () => {
    expect(R.checkExport(j)).toBe('');
    expect(j.fields).toEqual([
      'alcohol',
      'tobacco',
      'drugs',
      'gambling',
      'gaming',
    ]);
    expect(j.layers).toEqual(['supply', 'use', 'harm', 'policy']);
    expect(j.countries.length).toBeGreaterThan(0);
    for (const c of j.countries) {
      expect(c.iso3).toMatch(/^[A-Z]{3}$/);
      expect(Array.isArray(c.cells)).toBe(true);
    }
    expect(new Set(j.countries.map((c) => c.iso3)).size).toBe(
      j.countries.length,
    );
  });

  it('분야 · 겹 이름이 화면 이름표에 모두 있다 · 칸의 분야 · 겹은 파일 머리의 목록 안', () => {
    for (const f of j.fields) expect(R.FIELD_KO[f]).toBeTruthy();
    for (const l of j.layers) expect(R.LAYER_KO[l]).toBeTruthy();
    for (const c of j.countries)
      for (const cell of c.cells) {
        expect(j.fields).toContain(cell.field);
        expect(j.layers).toContain(cell.layer);
      }
  });

  it('지표마다 값(수 또는 글)과 출처가 있고, 출처 주소는 http(s)', () => {
    let n = 0;
    for (const c of j.countries)
      for (const cell of c.cells)
        for (const i of cell.indicators as Array<Record<string, unknown>>) {
          n++;
          const v = R.indicatorView(i);
          expect(v.kind).not.toBe('none');
          expect(v.source).not.toBe('');
          expect(v.sourceUrl).toMatch(/^https?:\/\//);
        }
    expect(n).toBeGreaterThan(0);
  });
});

describe('NEWS-ADDICT-1 ■5 — 접어 둔 통계 화면(NEWS-ADDICT-5 ■3 ㄱ) · 대문의 길 하나', () => {
  it('접어 둔 두 화면은 docs/folded 에 그대로 있다(사이트에는 싣지 않는다)', () => {
    for (const [p, mode] of [
      ['countries.html', 'list'],
      ['country.html', 'one'],
    ] as const) {
      const html = read(`../docs/folded/NEWS-ADDICT-5_country_stats/${p}`);
      expect(html).toContain(`id="countries-app" data-page="${mode}"`);
      expect(html).toContain('/assets/home/head.css');
      expect(html).toContain('/assets/countries/countries.css');
      expect(html.indexOf('countries_rules.js')).toBeLessThan(
        html.indexOf('countries/countries.js'),
      );
      expect(html).toContain(
        '<a href="/countries.html" aria-current="page">나라별</a>',
      );
      expect(html).not.toMatch(/noindex/i);
      expect(html).toContain('id="footer-build"');
    }
  });

  it('대문 → 나라 목록: 머리 고리 하나(글 파일 nav.countries · 미리보기 글 파일에는 없음)', () => {
    const ko = JSON.parse(read('messages/ko.json')) as {
      nav: Record<string, string>;
    };
    expect(ko.nav.countries).toBe('나라별');
    const js = read('assets/home/home.js');
    // NEWS-ADDICT-2 ■5: 머리 고리 하나 + 나라별 중독뉴스 칸의 「열기」 하나
    expect(js.match(/href="\/countries\.html"/g)).toHaveLength(2);
    expect(js).toContain('n.countries ? \'<a href="/countries.html">\'');
    const pv = JSON.parse(read('messages/preview/ko.json')) as {
      nav: Record<string, string>;
    };
    expect(pv.nav.countries).toBeUndefined();
    // home.js 를 바꿨으므로 부르는 쪽의 ?v= 도 올렸다(하루 기억)
    expect(read('index.html')).toContain('/assets/home/home.js?v=addict5');
    expect(read('preview/home/index.html')).toContain(
      '/assets/home/home.js?v=addict5',
    );
  });

  it('화면 코드는 글을 textContent 로만 넣는다(innerHTML 0) · 자료 주소는 하나 · 지구본 코드 0', () => {
    const js = read('assets/countries/countries.js');
    expect(js).not.toMatch(/innerHTML|insertAdjacentHTML|document\.write/);
    expect(js).toContain("var DATA_URL = '/data/addict_store_export_v1.json'");
    expect(js).toContain('자료 준비 중');
    // NEWS-ADDICT-2 ■5: 세계 지도는 따로 둔 불러오기(globe_mount.js)로만 부른다 — 그리는 꾸러미를 이 파일에 들이지 않는다
    expect(js + read('assets/countries/countries_rules.js')).not.toMatch(
      /three\.js|d3-geo|orthographic/i,
    );
    expect(js).toContain('window.NewsGlobe.mount(');
  });
});
