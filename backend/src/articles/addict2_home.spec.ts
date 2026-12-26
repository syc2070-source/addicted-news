// NEWS-ADDICT-2 — 대문 「오늘 들어온 소식」 펼치기(■4) · 세계 지도(■5) · 화면 글(■3) · 판 꼬리표(■6).
// 시계 · 시간대 · 요일에 기대지 않는다: 때는 모두 고정 값(UTC 로 적은 ISO)이고, 날짜 셈은 코드가 KST 로 직접 한다.
import * as crypto from 'crypto';
import * as fs from 'fs';
import * as path from 'path';
import { ArticlesService } from './articles.service';

const front = path.join(__dirname, '..', '..', '..', 'frontend');
const read = (...p: string[]) =>
  fs.readFileSync(path.join(front, ...p), 'utf8');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const T = require(path.join(front, 'assets', 'home', 'today_rules.js')) as {
  KEYS: string[];
  monthDay: (d: unknown) => string;
  tiles: (
    list: unknown,
    counts: unknown,
  ) => Array<{
    key: string;
    count: number;
    canOpen: boolean;
    items: unknown[];
    latest: unknown[];
    latestDay: string | null;
  }>;
  panel: (t: unknown) => {
    empty: boolean;
    rows: unknown[];
    latestDay: string | null;
  };
  dayOf: (list: unknown, counts: unknown) => string | null;
};
// eslint-disable-next-line @typescript-eslint/no-require-imports
const R = require(
  path.join(front, 'assets', 'countries', 'countries_rules.js'),
) as {
  sourceLine: (j: unknown, c?: unknown) => string;
  sourceGroups: (j: unknown, c?: unknown) => string[];
  asOfDate: (iso: unknown) => string;
  globeIndex: (j: unknown) => {
    exported_at: string | null;
    fields: string[];
    countries: Record<
      string,
      { ko: string; en: string; f: Record<string, number> }
    >;
  };
  findCountry: (j: unknown, iso3: string) => unknown;
};
// eslint-disable-next-line @typescript-eslint/no-require-imports
const V = require(path.join(front, 'build_version.js')) as {
  versionOf: (
    sha: unknown,
    nowMs: number,
  ) => { commit: string; built: string; by: string } | null;
};

const row = (
  id: number,
  createdIso: string,
  extra: Record<string, unknown> = {},
) => ({
  id,
  title: `제목 ${id}`,
  source: '매체',
  sourceUrl: `https://example.org/${id}`,
  publishedAt: '2026-12-25',
  createdAt: new Date(createdIso),
  ...extra,
});

/** 흉내 저장소: 부른 조건을 적어 두고, 조건의 isForeign · sourceType 으로 정해 둔 줄을 돌려준다. */
function fakeRepo(data: {
  articles: unknown[];
  world: unknown[];
  broadcasts: unknown[];
  recentWorld: unknown[];
  recentBroadcasts: unknown[];
  newest: Date;
}) {
  const calls: Array<{
    fn: string;
    where: Record<string, unknown>;
    take?: number;
  }> = [];
  const bucketOf = (where: Record<string, unknown>) =>
    where.sourceType === 'broadcast'
      ? 'broadcasts'
      : where.isForeign === true
        ? 'world'
        : 'articles';
  const repo = {
    calls,
    findOne: jest.fn(() => Promise.resolve({ id: 1, createdAt: data.newest })),
    count: jest.fn((o: { where: Record<string, unknown> }) => {
      calls.push({ fn: 'count', where: o.where });
      if (!('createdAt' in o.where)) return Promise.resolve(51); // 방송 모두
      return Promise.resolve(data[bucketOf(o.where)].length);
    }),
    find: jest.fn((o: { where: Record<string, unknown>; take?: number }) => {
      calls.push({ fn: 'find', where: o.where, take: o.take });
      const b = bucketOf(o.where);
      if ('createdAt' in o.where) return Promise.resolve(data[b]);
      return Promise.resolve(
        b === 'world'
          ? data.recentWorld
          : b === 'broadcasts'
            ? data.recentBroadcasts
            : [],
      );
    }),
  };
  return repo;
}

describe('NEWS-ADDICT-2 ■4 — 칸의 수와 펼친 목록의 건수', () => {
  // 가장 늦게 들어온 때 = 2026-12-26 12:16 KST (UTC 03:16)
  const data = {
    newest: new Date('2026-12-26T03:16:00.000Z'),
    articles: [
      row(11, '2026-12-26T03:15:00.000Z'),
      row(12, '2026-12-26T03:14:00.000Z'),
      row(13, '2026-12-26T03:13:00.000Z'),
    ],
    world: [],
    broadcasts: [],
    // 2026-12-24T15:30Z = KST 12-25 00:30 → 들어온 날은 12-25(UTC 날짜 12-24 로 읽으면 틀린다)
    recentWorld: [
      row(21, '2026-12-24T15:30:00.000Z'),
      row(22, '2026-12-23T03:00:00.000Z'),
      row(23, '2026-12-22T03:00:00.000Z'),
      row(24, '2026-12-21T03:00:00.000Z'),
      row(25, '2026-12-20T03:00:00.000Z'),
    ],
    recentBroadcasts: [],
  };

  it('목록 문은 수 문과 같은 날 · 같은 조건을 쓴다(칸마다 조건이 글자까지 같다)', async () => {
    const repo = fakeRepo(data);
    const service = new ArticlesService(repo as never);
    const list = await service.getTodayList();
    expect(list.day).toBe('2026-12-26');
    const dayCalls = repo.calls.filter((c) => 'createdAt' in c.where);
    for (const kind of ['articles', 'world', 'broadcasts']) {
      const pick = (fn: string) =>
        dayCalls.filter(
          (c) =>
            c.fn === fn &&
            (kind === 'broadcasts'
              ? c.where.sourceType === 'broadcast'
              : c.where.sourceType !== 'broadcast' &&
                c.where.isForeign === (kind === 'world')),
        );
      // NEWS-ADDICT-3 ■5: 수 문은 둘 — 그날 수와 최근 7일 수(같은 조건 · 날 범위만 넓다)
      // NEWS-ADDICT-4 ■4: 방송 수는 같은 방송을 한 편으로 세려고 count 대신 find 로 읽는다(그날 수 · 그날 목록 · 7일 수)
      const count = kind === 'broadcasts' ? 0 : 2;
      expect(pick('count')).toHaveLength(count);
      expect(pick('find')).toHaveLength(3 - count);
      const same = [...pick('count'), ...pick('find')].map((c) => JSON.stringify(c.where));
      expect(new Set(same).size).toBe(2); // 그날 · 최근 7일 두 가지 조건뿐
      for (const c of pick('find')) expect(c.take).toBeUndefined(); // 행 한계 없음 → 수와 목록이 어긋날 수 없다
    }
  });

  it('칸의 수 = 펼친 목록의 건수(백엔드 응답 · 프런트 규칙 둘 다)', async () => {
    const service = new ArticlesService(fakeRepo(data) as never);
    const [list, counts] = [
      await service.getTodayList(),
      await service.getTodayCounts(),
    ];
    expect(list.articles.count).toBe(list.articles.items.length);
    expect(list.articles.count).toBe(counts.articles);
    expect(list.world.count).toBe(counts.world);
    expect(list.broadcasts.count).toBe(counts.broadcasts);
    const tiles = T.tiles(list, counts);
    expect(tiles.map((t) => t.key)).toEqual([
      'articles',
      'broadcasts',
      'world',
    ]);
    for (const t of tiles) {
      expect(t.canOpen).toBe(true);
      const p = T.panel(t);
      expect(t.count).toBe(p.empty ? 0 : p.rows.length);
    }
    expect(tiles[0].count).toBe(3);
  });

  it('0편인 칸: 가장 최근 다섯 건과 그 날(KST) — 그날 목록은 비어 있다', async () => {
    const service = new ArticlesService(fakeRepo(data) as never);
    const list = await service.getTodayList();
    expect(list.world.count).toBe(0);
    expect(list.world.items).toEqual([]);
    expect(list.world.latest).toHaveLength(5);
    expect(list.world.latestDay).toBe('2026-12-25');
    expect(list.broadcasts).toEqual({
      count: 0,
      items: [],
      latestDay: null,
      latest: [],
    });
    const world = T.tiles(list, null).find((t) => t.key === 'world');
    const p = T.panel(world);
    expect(p.empty).toBe(true);
    expect(p.rows).toHaveLength(5);
    expect(T.monthDay(p.latestDay)).toBe('12월 25일');
  });

  it('다섯 건만 준다(같은 방송을 접은 뒤 다섯 · 스무 건까지만 읽음) · 목록 줄에는 제목 · 매체 · 날짜 · 원문 주소가 있다', async () => {
    const repo = fakeRepo(data);
    const list = await new ArticlesService(repo as never).getTodayList();
    const recent = repo.calls.filter(
      (c) => c.fn === 'find' && !('createdAt' in c.where),
    );
    expect(recent.length).toBeGreaterThan(0);
    for (const c of recent) expect(c.take).toBe(20);
    expect(list.world.latest).toHaveLength(5);
    expect(list.articles.items[0]).toEqual({
      id: 11,
      title: '제목 11',
      source: '매체',
      sourceUrl: 'https://example.org/11',
      publishedAt: '2026-12-25',
      collectedDay: '2026-12-26',
    });
  });

  it('목록 응답이 없으면(백엔드가 옛 판) 옛 수만 보이고 칸은 눌리지 않는다', () => {
    const tiles = T.tiles(null, {
      day: '2026-12-26',
      articles: 6,
      broadcasts: 0,
      world: 0,
    });
    expect(tiles.map((t) => [t.count, t.canOpen])).toEqual([
      [6, false],
      [0, false],
      [0, false],
    ]);
    expect(T.dayOf(null, { day: '2026-12-26' })).toBe('2026-12-26');
    expect(T.dayOf(null, null)).toBeNull();
  });

  it('규칙 파일은 시계를 읽지 않는다 · 대문은 목록 문을 부르고 단추로 그린다', () => {
    const rules = read('assets', 'home', 'today_rules.js');
    expect(rules).not.toMatch(/Date\.now|new Date\(/);
    const js = read('assets', 'home', 'home.js');
    expect(js).toContain("api('/articles/today-list')");
    expect(js).toContain('<button type="button" class="todayBtn"');
    expect(js).toContain('aria-expanded="false" aria-controls="todayPanel"');
    expect(js).toContain('id="todayPanel" role="region"');
    for (const page of [
      read('index.html'),
      read('preview', 'home', 'index.html'),
    ]) {
      expect(page.indexOf('today_rules.js')).toBeGreaterThan(-1);
      expect(page.indexOf('today_rules.js')).toBeLessThan(
        page.indexOf('/assets/home/home.js'),
      );
    }
  });
});

describe('NEWS-ADDICT-2 ■5 — 세계 지도', () => {
  // 줄바꿈은 LF 로 맞춰 센다(이 PC 의 git 이 꺼낼 때 CRLF 로 바꿔도 같은 값)
  const sha = (...p: string[]) =>
    crypto
      .createHash('sha256')
      .update(read(...p).replace(/\r\n/g, '\n'), 'utf8')
      .digest('hex');
  const big = JSON.parse(read('data', 'addict_store_export_v1.json')) as {
    exported_at: string;
    fields: string[];
    countries: Array<{ iso3: string }>;
  };
  const index = JSON.parse(read('data', 'country_index.json')) as ReturnType<
    typeof R.globeIndex
  >;

  it('그리는 코드와 나라 모양은 정본을 그대로 베낀 것이다(중독사회 origin/main a6330e3 · ADDICT-3 에서 다시 가져옴 · 고치면 이 시험이 깨진다)', () => {
    expect(sha('assets', 'globe', 'addict-globe.mjs')).toBe(
      '8174c99f05840e6756a2225d800e7f96d502dcfff6c0092e63852b4035a9c03d',
    );
    expect(sha('assets', 'globe', 'ne110m-countries.json')).toBe(
      '5fac0ea1d0536e753648d1b148e7f53b894717606d2e202597e3b64c5fd8d37c',
    );
  });

  it('작은 찾아보기는 큰 자료 파일에서 규칙으로 지은 것과 같다(같은 기준일 · 같은 나라 · 같은 수)', () => {
    expect(index).toEqual(R.globeIndex(big));
    expect(index.exported_at).toBe(big.exported_at);
    expect(Object.keys(index.countries)).toHaveLength(big.countries.length);
  });

  it('분야를 고르면 그 분야 지표가 있는 나라가 모두 칠해진다(찾아보기의 수 = 큰 파일에서 센 수)', () => {
    const cells = big.countries as unknown as Array<{
      iso3: string;
      cells: Array<{ field: string; indicators?: unknown[] }>;
    }>;
    for (const f of big.fields) {
      const want = cells
        .filter((c) =>
          c.cells.some((x) => x.field === f && (x.indicators || []).length > 0),
        )
        .map((c) => c.iso3)
        .sort();
      const got = Object.keys(index.countries)
        .filter((k) => (index.countries[k].f[f] || 0) > 0)
        .sort();
      expect(got).toEqual(want);
    }
  });

  it('나라 모양이 있는 나라 가운데 페이지가 있는 나라만 눌린다 · 대문과 나라별 페이지가 지도를 늦게 부른다', () => {
    const shapes = JSON.parse(
      read('assets', 'globe', 'ne110m-countries.json'),
    ) as { countries: Array<{ iso3: string }> };
    const withPage = shapes.countries.filter((c) => index.countries[c.iso3]);
    expect(withPage.length).toBeGreaterThan(150);
    expect(withPage.some((c) => c.iso3 === 'KOR')).toBe(true);
    const mount = read('assets', 'globe', 'globe_mount.js');
    expect(mount).toContain('import(MODULE_URL)'); // 그리는 코드는 쓸 때 받는다
    expect(mount).toContain('IntersectionObserver');
    expect(mount).toContain("'/country.html?c='");
    for (const page of [read('index.html'), read('countries.html')]) {
      expect(page).toContain('globe_mount.js');
      expect(page).not.toContain('addict-globe.mjs'); // 처음 받는 것에 그리는 코드가 없다
      expect(page).not.toContain('ne110m-countries.json');
    }
    const home = read('assets', 'home', 'home.js');
    expect(home.indexOf('globeSection() + topSection(')).toBeGreaterThan(-1); // ADDICT-3 ■8: 맨 위(주요 뉴스보다 위)
    expect(read('assets', 'countries', 'countries.js')).toContain(
      'fieldButtons: true',
    );
  });
});

describe('NEWS-ADDICT-2 ■3 — 화면 글', () => {
  const big = JSON.parse(read('data', 'addict_store_export_v1.json')) as {
    exported_at: string;
  };

  it('자료 줄: 출처 묶음과 기준일(파일에서 읽은 날 · KST)', () => {
    expect(R.sourceLine(big)).toBe(
      `자료: WHO, UNODC, 세계은행, 각국 감독 기관 · ${R.asOfDate(big.exported_at)} 기준`,
    );
    // UTC 15:30 = KST 다음 날 00:30
    expect(R.asOfDate('2026-12-25T15:30:00Z')).toBe('2026년 12월 26일');
    expect(R.asOfDate('2026-12-26T07:27:38Z')).toBe('2026년 12월 26일');
    expect(R.asOfDate('모름')).toBe('');
    const j = {
      exported_at: '2026-01-05T00:00:00Z',
      countries: [
        {
          cells: [
            {
              indicators: [
                { source: 'World Bank World Development Indicators (API)' },
                { source: '어느 나라 감독 기관' },
              ],
            },
          ],
        },
      ],
    };
    expect(R.sourceGroups(j)).toEqual(['세계은행', '각국 감독 기관']);
    expect(R.sourceLine(j)).toBe(
      '자료: 세계은행, 각국 감독 기관 · 2026년 1월 5일 기준',
    );
  });

  // 화면 글 = HTML 의 글과 속성 · 글 파일(messages)의 값 · 스크립트의 한글 문자열(주석은 아님). 옛 대문(_legacy) · 자료 · 글꼴은 뺀다.
  const WORDS: Array<[string, RegExp]> = [
    ['곳간', /곳간/],
    ['겹', /겹(?!치|쳐|친|칠)/],
    ['서류철', /서류철/],
    ['글쇠', /글쇠/],
    ['실린', /실린/],
    ['내보내기', /내보내기|내보낸/],
    ['내부 파일 이름', /addict_store_export_v1/],
    ['컴퓨터 이름', /statory-desktop/],
    ['쪽(페이지)', /(^|[\s(「"'·])쪽(?![가-힣])|[0-9이그한] 쪽/],
  ];
  const jsStrings = (src: string) => {
    const s = src
      .replace(/\/\*[\s\S]*?\*\//g, ' ')
      .replace(/(^|[^:'"\\])\/\/[^\n]*/g, '$1');
    const out: string[] = [];
    for (const m of s.matchAll(
      /'((?:[^'\\\n]|\\.)*)'|"((?:[^"\\\n]|\\.)*)"|`((?:[^`\\]|\\.)*)`/g,
    )) {
      const t = m[1] ?? m[2] ?? m[3];
      if (/[가-힣]/.test(t)) out.push(t);
    }
    return out;
  };
  const screenTexts = () => {
    const texts: Array<[string, string]> = [];
    const walk = (d: string) => {
      for (const e of fs.readdirSync(d, { withFileTypes: true })) {
        const f = path.join(d, e.name);
        const rel = path.relative(front, f).replace(/\\/g, '/');
        if (e.isDirectory()) {
          if (!['_legacy', 'node_modules', 'fonts', 'data'].includes(e.name))
            walk(f);
        } else if (e.name.endsWith('.html')) {
          const s = fs
            .readFileSync(f, 'utf8')
            .replace(/<script[\s\S]*?<\/script>/gi, (m) => {
              for (const t of jsStrings(m)) texts.push([rel, t]);
              return ' ';
            })
            .replace(/<style[\s\S]*?<\/style>/gi, ' ')
            .replace(/<!--[\s\S]*?-->/g, ' ');
          for (const m of s.matchAll(
            /(?:alt|title|placeholder|aria-label|content)="([^"]*)"/g,
          ))
            texts.push([rel, m[1]]);
          for (const t of s.replace(/<[^>]+>/g, '\n').split('\n'))
            if (t.trim()) texts.push([rel, t.trim()]);
        } else if (/^messages\/.*\.json$/.test(rel)) {
          const visit = (v: unknown) => {
            if (typeof v === 'string') texts.push([rel, v]);
            else if (v && typeof v === 'object')
              Object.values(v).forEach(visit);
          };
          visit(JSON.parse(fs.readFileSync(f, 'utf8')));
        } else if (/\.(js|mjs)$/.test(e.name)) {
          for (const t of jsStrings(fs.readFileSync(f, 'utf8')))
            texts.push([rel, t]);
        }
      }
    };
    walk(front);
    return texts;
  };

  it('화면 글에 작업 말이 0개다', () => {
    const texts = screenTexts();
    expect(texts.length).toBeGreaterThan(500); // 훑기가 비어 있지 않다
    const hits: string[] = [];
    for (const [where, t] of texts)
      for (const [name, re] of WORDS)
        if (re.test(t)) hits.push(`${where} · ${name} · ${t.slice(0, 80)}`);
    expect(hits).toEqual([]);
  });

  it('훑기 규칙이 낱말을 실제로 잡는다(거꾸로 확인)', () => {
    const bad = [
      'Statory 곳간 내보내기',
      '분야 다섯 × 겹 넷',
      '이 쪽은 자바스크립트가',
      '실린 방송 모두',
      '화살표 글쇠',
      'addict_store_export_v1 · statory-desktop',
      '서류철',
    ];
    for (const t of bad) expect(WORDS.some(([, re]) => re.test(t))).toBe(true);
    const fine = [
      '왼쪽 · 오른쪽',
      '뒤쪽 가리기',
      '같은 소식이 겹치지 않게',
      '안쪽 폭',
    ];
    for (const t of fine)
      expect(WORDS.some(([, re]) => re.test(t))).toBe(false);
  });
});

describe('NEWS-ADDICT-2 ■6 — 판 꼬리표', () => {
  it('배포할 때 그 배포의 커밋과 때(KST)로 쓴다 — 때는 받은 값만 쓴다', () => {
    // UTC 2026-12-26 15:05 = KST 12-27 00:05
    expect(
      V.versionOf(
        '22ad36d0c9e1f4a7b8c2d3e4f5a6b7c8d9e0f1a2',
        Date.UTC(2026, 11, 26, 15, 5),
      ),
    ).toMatchObject({
      commit: '22ad36d',
      built: '2026-12-27T00:05+09:00',
      by: 'deploy',
    });
    expect(V.versionOf('', 0)).toBeNull();
    expect(V.versionOf('main', 0)).toBeNull();
  });

  it('Vercel 이 배포마다 그 파일을 돌린다 · 저장소의 version.json 은 그대로 읽히는 꼴이다', () => {
    const vercel = JSON.parse(read('vercel.json')) as {
      buildCommand: string;
      outputDirectory: string;
    };
    expect(vercel.buildCommand).toBe('node build_version.js');
    expect(vercel.outputDirectory).toBe('.');
    const v = JSON.parse(read('version.json')) as {
      commit: string;
      built: string;
    };
    expect(v.commit).toMatch(/^[0-9a-f]{7,40}$/);
    expect(v.built).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}\+09:00$/);
  });
});
