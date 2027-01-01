import * as path from 'path';
import { exportRowOf, buildExportSql } from './export.service';
import {
  outletCountryOf,
  outletCountryTable,
  regionMap,
  regionOf,
} from './place';

// NEWS-ADDICT-1 ■3 · ■4: region 읽기 대응표 · 매체의 나라(계산값) · 내보내기 문 칸
const FRONT = path.join(__dirname, '../../../frontend');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const R = require(path.join(FRONT, 'assets/paper/paper_rules.js')) as {
  countryOf(a: { source?: string; sourceUrl?: string }): string;
};

describe('NEWS-ADDICT-1 ■3 — region 읽기 대응(DB 값 그대로 · 읽는 쪽 한 표)', () => {
  it('대소문자 두 벌이 한 벌로: KR = kr · GLOBAL = global', () => {
    expect(regionOf('KR')).toEqual({
      group: 'KR',
      country: 'KOR',
      known: true,
    });
    expect(regionOf('kr')).toEqual(regionOf('KR'));
    expect(regionOf(' Kr ')).toEqual(regionOf('KR'));
    expect(regionOf('GLOBAL')).toEqual(regionOf('global'));
  });

  it('두 벌 적는 법이 한 묶음으로: US · CA · north_america / EU · UK · europe / AS · JP · asia_pacific / AU · oceania', () => {
    expect(regionOf('US')).toEqual({
      group: 'NORTH_AMERICA',
      country: 'USA',
      known: true,
    });
    expect(regionOf('north_america')).toEqual({
      group: 'NORTH_AMERICA',
      country: null,
      known: true,
    });
    expect(regionOf('CA').group).toBe('NORTH_AMERICA');
    expect([
      regionOf('EU').group,
      regionOf('UK').group,
      regionOf('europe').group,
    ]).toEqual(['EUROPE', 'EUROPE', 'EUROPE']);
    expect(regionOf('UK').country).toBe('GBR');
    expect([
      regionOf('AS').group,
      regionOf('JP').group,
      regionOf('asia_pacific').group,
    ]).toEqual(['ASIA_PACIFIC', 'ASIA_PACIFIC', 'ASIA_PACIFIC']);
    expect([regionOf('AU').group, regionOf('oceania').group]).toEqual([
      'OCEANIA',
      'OCEANIA',
    ]);
  });

  it('12-26 에 표에 있던 19 가지 값이 모두 대응표에 있다', () => {
    const seen = [
      'kr',
      'KR',
      'US',
      'global',
      'AS',
      'EU',
      'JP',
      'specialty',
      'europe',
      'asia_pacific',
      'latin_america',
      'oceania',
      'middle_east_africa',
      'OTHER',
      'north_america',
      'GLOBAL',
      'UK',
      'AU',
      'CA',
    ];
    expect(seen).toHaveLength(19);
    for (const v of seen) expect(regionOf(v).known).toBe(true);
    // 표의 열쇠는 모두 소문자(대소문자를 가리지 않으므로)
    for (const k of Object.keys(regionMap())) expect(k).toBe(k.toLowerCase());
  });

  it('표에 없는 값 · 빈 값 = UNSPECIFIED(지어내지 않음) · specialty 는 지역이 아님', () => {
    expect(regionOf('mars')).toEqual({
      group: 'UNSPECIFIED',
      country: null,
      known: false,
    });
    expect(regionOf('')).toEqual({
      group: 'UNSPECIFIED',
      country: null,
      known: false,
    });
    expect(regionOf(null)).toEqual({
      group: 'UNSPECIFIED',
      country: null,
      known: false,
    });
    expect(regionOf('specialty')).toEqual({
      group: 'UNSPECIFIED',
      country: null,
      known: true,
    });
  });
});

describe('NEWS-ADDICT-1 ■4 — 매체의 나라(매체 이름 표 → 주소 꼬리 · 계산만)', () => {
  it('매체 이름 표가 먼저 · 대소문자 무시', () => {
    expect(
      outletCountryOf('The New York Times', 'https://www.nytimes.com/x'),
    ).toEqual({ name: '미국', iso3: 'USA', basis: 'outlet' });
    expect(
      outletCountryOf('La Tercera', 'https://www.latercera.com/x'),
    ).toEqual({ name: '칠레', iso3: 'CHL', basis: 'outlet' });
    expect(outletCountryOf('Euronews', 'https://www.euronews.com/x')).toEqual({
      name: '유럽',
      iso3: null,
      basis: 'outlet',
    });
  });

  it('표에 없으면 주소 꼬리 · 긴 꼬리 먼저(.co.uk) · 국내는 .kr(백엔드만의 꼬리)', () => {
    expect(
      outletCountryOf('어느 신문', 'https://news.example.co.uk/a'),
    ).toEqual({ name: '영국', iso3: 'GBR', basis: 'tld' });
    expect(outletCountryOf('어느 신문', 'https://example.com.au/a')).toEqual({
      name: '호주',
      iso3: 'AUS',
      basis: 'tld',
    });
    expect(
      outletCountryOf('연합뉴스', 'https://www.yna.co.kr/view/AKR1'),
    ).toEqual({ name: '한국', iso3: 'KOR', basis: 'tld' });
  });

  it('모르면 null — .com · 구글뉴스 주소 · 빈 주소 · 호출부호 짐작 0', () => {
    expect(
      outletCountryOf(
        'Google News (KR)',
        'https://news.google.com/rss/articles/abc',
      ),
    ).toBeNull();
    expect(outletCountryOf('KBS World', 'https://world.kbs.com/x')).toBeNull();
    expect(outletCountryOf('', '')).toBeNull();
    expect(outletCountryOf(null, null)).toBeNull();
  });

  it('프런트 표(paper_rules.js)와 같은 값 — 매체 이름 · 주소 꼬리 모두', () => {
    const t = outletCountryTable();
    expect(Object.keys(t.outlets).length).toBeGreaterThan(50);
    for (const [name, country] of Object.entries(t.outlets)) {
      expect(R.countryOf({ source: name, sourceUrl: '' })).toBe(country);
      expect(outletCountryOf(name.toUpperCase(), '')?.name).toBe(country);
    }
    for (const [tld, country] of t.tld) {
      const url = `https://paper.example${tld}/a`;
      // 긴 꼬리가 먼저 걸리는 것까지 두 벌이 같다
      expect(outletCountryOf('표에 없는 매체', url)?.name).toBe(
        R.countryOf({ source: '표에 없는 매체', sourceUrl: url }),
      );
      expect(R.countryOf({ source: '표에 없는 매체', sourceUrl: url })).toBe(
        country,
      );
    }
    // 프런트에 있고 백엔드에 없는 매체가 없는가: 프런트 표의 이름 수를 파일 글에서 센다
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const src = (require('fs') as typeof import('fs')).readFileSync(
      path.join(FRONT, 'assets/paper/paper_rules.js'),
      'utf8',
    );
    const block = src.slice(
      src.indexOf('var OUTLET_COUNTRY = {'),
      src.indexOf('var TLD_COUNTRY = ['),
    );
    const frontNames = (block.match(/'[^']+':\s*'[^']+'/g) || []).length;
    expect(frontNames).toBe(Object.keys(t.outlets).length);
  });

  it('나라 이름마다 ISO3 칸이 있다(유럽만 null)', () => {
    const t = outletCountryTable();
    const names = new Set([
      ...Object.values(t.outlets),
      ...t.tld.map((x) => x[1]),
      ...(t.tld_backend_only || []).map((x) => x[1]),
    ]);
    for (const n of names)
      expect(Object.prototype.hasOwnProperty.call(t.iso3, n)).toBe(true);
    expect(
      Object.entries(t.iso3)
        .filter(([, v]) => v === null)
        .map(([k]) => k),
    ).toEqual(['유럽']);
    for (const v of Object.values(t.iso3))
      if (v !== null) expect(v).toMatch(/^[A-Z]{3}$/);
  });
});

describe('NEWS-ADDICT-1 ■4 — 내보내기 문 v0 에 칸 일곱(늘리기만)', () => {
  const base = {
    id: 1,
    title: '제목',
    source: 'The Wall Street Journal',
    published_at: '2026-12-20',
    source_url: 'https://www.wsj.com/a',
    category: '중독정책',
    source_type: 'world_press',
    keywords: null,
    published_ts: null,
    tier: 'publish',
    source_grade: 'press',
    cluster_id: null,
  };

  it('region(한 벌) · regionCountry · regionRaw(DB 값 그대로) · lang · outletCountry 셋', () => {
    const r = exportRowOf(
      { ...base, region: 'north_america', lang: 'en' },
      'addiction',
    );
    expect(r.region).toBe('NORTH_AMERICA');
    expect(r.regionCountry).toBeNull();
    expect(r.regionRaw).toBe('north_america');
    expect(r.lang).toBe('en');
    expect([
      r.outletCountry,
      r.outletCountryIso3,
      r.outletCountryBasis,
    ]).toEqual(['미국', 'USA', 'outlet']);
  });

  it('kr 과 KR 은 같은 region · 원래 값은 regionRaw 에 남는다', () => {
    const a = exportRowOf(
      {
        ...base,
        source: '연합뉴스',
        source_url: 'https://www.yna.co.kr/view/1',
        region: 'kr',
        lang: 'ko',
      },
      'addiction',
    );
    const b = exportRowOf(
      {
        ...base,
        source: '연합뉴스',
        source_url: 'https://www.yna.co.kr/view/1',
        region: 'KR',
        lang: 'ko',
      },
      'addiction',
    );
    expect([a.region, a.regionCountry]).toEqual(['KR', 'KOR']);
    expect([b.region, b.regionCountry]).toEqual(['KR', 'KOR']);
    expect([a.regionRaw, b.regionRaw]).toEqual(['kr', 'KR']);
    expect(a.outletCountryIso3).toBe('KOR');
  });

  it('모르는 것은 null · UNSPECIFIED(지어내지 않음)', () => {
    const r = exportRowOf(
      {
        ...base,
        source: 'Google News',
        source_url: 'https://news.google.com/rss/articles/x',
        region: null,
        lang: null,
      },
      'addiction',
    );
    expect([r.region, r.regionCountry, r.regionRaw, r.lang]).toEqual([
      'UNSPECIFIED',
      null,
      null,
      null,
    ]);
    expect([
      r.outletCountry,
      r.outletCountryIso3,
      r.outletCountryBasis,
    ]).toEqual([null, null, null]);
  });

  it('SELECT 는 region · lang 을 읽는다(본문 · 요약은 여전히 읽지 않음)', () => {
    const { sql } = buildExportSql(
      { since: null, kind: 'all', tier: 'publish', cursor: null },
      {
        tier: true,
        sourceGrade: true,
        clusterId: true,
        deletedAt: true,
        publishedTs: true,
      },
    );
    expect(sql).toMatch(/keywords, region, lang/);
    expect(sql.split(' FROM ')[0]).not.toMatch(/raw_body|summary|teaser/);
  });
});
