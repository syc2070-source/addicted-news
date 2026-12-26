import { fieldProfile } from './field_profile';
import { matchesFieldKeywords, negativeHit } from './field_filter';
import {
  bodyOnce,
  figurativeOnly,
  keywordArchiveHit,
  keywordArchiveProbe,
  spansOf,
} from './keyword_archive';
import { statoryPublishedAt } from './statory_date';
import { seededSample, SEED, R1_WORDS } from '../../test/addict1_measure';
import { LIST_ORDER } from '../articles/articles.service';

// NEWS-ADDICT-1 ■1 · ■2 — 중독 아닌 기사 거르기(앞으로만) · 보도일 채움 끄기. 시계를 읽지 않는다.
const profile = fieldProfile();
const cfg = profile.gate.keyword_archive!;

describe('NEWS-ADDICT-1 ■1 — 규칙 1: 제외어 「CO 중독」 꼴', () => {
  it('설정에 낱말 넷 · 긴 낱말 속에서도 막는 쪽(anywhere)에도 같이', () => {
    const neg = profile.keywords.negative.ko || [];
    const anywhere = profile.keywords.negative_boundary?.anywhere || [];
    for (const w of R1_WORDS) {
      expect(neg).toContain(w);
      expect(anywhere).toContain(w);
    }
    expect(R1_WORDS).toEqual([
      'co 중독',
      'co중독',
      '일산화탄소(co) 중독',
      'co(일산화탄소) 중독',
    ]);
  });

  it('걸림: 「CO 중독 예방」 · 「CO중독」 · 「CO 중독사고」 · 「일산화탄소(CO) 중독」 — 수집에서 떨어진다', () => {
    expect(
      negativeHit(
        '가스안전공사 경기중부지사, 겨울철 CO 중독 예방 현장 안전관리 강화',
        '',
      ),
    ).toBe('co 중독');
    expect(negativeHit('캠핑장 CO중독 예방 나서', '')).toBe('co중독');
    expect(negativeHit('동절기 CO 중독사고 예방 활동 전개', '')).toBe(
      'co 중독',
    );
    expect(negativeHit('겨울철 가스보일러 일산화탄소(CO) 중독 사고', '')).toBe(
      '일산화탄소(co) 중독',
    );
    expect(
      matchesFieldKeywords(
        '가스안전公 충북본부, 캠핑장 겨울철 CO 중독 예방 나선다',
        '',
      ),
    ).toBe(false);
  });

  it('안 걸림: 다른 중독 기사 · 옛 제외어는 그대로', () => {
    expect(negativeHit('청소년 도박중독 예방 교육', '')).toBeNull();
    expect(negativeHit('알코올 중독 치료 병상 확대', '')).toBeNull();
    expect(negativeHit('겨울철 일산화탄소 중독 주의', '')).toBe(
      '일산화탄소 중독',
    );
  });
});

describe('NEWS-ADDICT-1 ■1 — 규칙 2: 홑 「중독」이 빗댄 꼴로만 · 다른 분야 낱말 없음 → 보관', () => {
  it('설정: 낱말 · 빗댄 꼴 일곱 · 본문 6000자 · 켜짐', () => {
    expect(cfg.body_chars).toBe(6000);
    expect(cfg.figurative_only).toEqual({
      enabled: true,
      word: '중독',
      figurative_after: ['성', '적', '됐', '된', '되', '돼', '될'],
      field_words_extra: ['의존증', '과몰입'],
    });
  });

  it('걸림: 중독성 있는 후렴구 · 중독적인 맛 · 중독됐다', () => {
    expect(
      figurativeOnly(
        '엔하이픈, 스핀오프 싱글 발표',
        '빌보드는 중독성 있는 후렴구가 깊은 인상을 남긴다고 평가했다.',
        cfg,
      ),
    ).toBe(true);
    expect(
      figurativeOnly(
        '신작 과자 출시',
        '한 번 먹으면 멈출 수 없는 중독적인 맛이라는 평가다.',
        cfg,
      ),
    ).toBe(true);
    expect(
      figurativeOnly(
        '새 드라마에 중독됐다는 시청자들',
        '주말마다 정주행한다.',
        cfg,
      ),
    ).toBe(true);
    expect(
      keywordArchiveHit(
        '엔하이픈, 스핀오프 싱글 발표',
        '빌보드는 중독성 있는 후렴구가 깊은 인상을 남긴다고 평가했다.',
      ),
    ).toBe('figurative_only');
  });

  it('안 걸림: 빗댄 꼴이 아닌 「중독」이 한 자리라도 있음(중독 치료 · 중독자 · 중독 현상)', () => {
    expect(
      figurativeOnly(
        '신작 드라마 호평',
        '중독된다는 반응이 많다. 중독 치료가 필요하다는 농담도 나온다.',
        cfg,
      ),
    ).toBe(false);
    expect(
      figurativeOnly(
        '레버리지 ETF 중독 현상…시장 하락에도 설정액 급증',
        '투자자 쏠림이 심화되고 있다.',
        cfg,
      ),
    ).toBe(false);
    expect(
      figurativeOnly('중독자 가족 모임', '서로의 경험을 나눴다.', cfg),
    ).toBe(false);
  });

  it('안 걸림: 다른 분야 낱말이 있음(센 낱말 · 묶음 낱말 · 의존증 · 과몰입) — 관문이 판정', () => {
    expect(
      figurativeOnly('니코틴의 중독성', '전자담배 액상에 든 성분이다.', cfg),
    ).toBe(false);
    expect(
      figurativeOnly('중독성 강한 숏폼', '스마트폰 사용 시간이 늘었다.', cfg),
    ).toBe(false);
    expect(
      figurativeOnly('마약에 중독된 10대', '재활 시설이 부족하다.', cfg),
    ).toBe(false);
    expect(figurativeOnly('중독성 논란', '도박중독 상담이 늘었다.', cfg)).toBe(
      false,
    );
    expect(
      figurativeOnly('중독성 있는 콘텐츠', '청소년 과몰입 우려가 나온다.', cfg),
    ).toBe(false);
  });

  it('안 걸림: 「중독」이 없음 · 본문이 없으면 대지 않음(Statory 초록 · 방송)', () => {
    expect(figurativeOnly('신곡 발매', '멜로디가 인상적이다.', cfg)).toBe(
      false,
    );
    expect(keywordArchiveHit('중독성 있는 후렴구', null)).toBeNull();
    expect(keywordArchiveHit('중독성 있는 후렴구', '   ')).toBeNull();
  });

  it('본문은 앞 6000자만 읽는다(저장하는 raw_body 와 같은 길이)', () => {
    const far = '가'.repeat(6000) + ' 마약 단속';
    expect(figurativeOnly('중독성 있는 신곡', far, cfg)).toBe(true);
    expect(figurativeOnly('중독성 있는 신곡', '마약 단속 ' + far, cfg)).toBe(
      false,
    );
  });
});

describe('NEWS-ADDICT-1 ■1 — 규칙 3: 센 낱말이 제목에 없고 본문에 한 자리만(잰 뒤 켜지 않음)', () => {
  it('설정: 꺼짐 — 30일 표본 25건 가운데 「중독 기사임」 23(92%)', () => {
    expect(cfg.body_once).toEqual({ enabled: false });
  });

  it('규칙 자체: 제목에 없음 ∧ 본문 한 자리 = 참 · 겹친 낱말(도박중독 안의 중독)은 한 자리', () => {
    expect(
      bodyOnce(
        '빌라 화재 20대 송치',
        '집안에서 담배를 피우다 불이 났다고 진술했다.',
        cfg,
      ),
    ).toBe(true);
    expect(bodyOnce('청소년 상담 늘어', '도박중독 상담이 늘었다.', cfg)).toBe(
      true,
    );
    expect(
      bodyOnce(
        '청소년 상담 늘어',
        '도박중독 상담이 늘었다. 마약 상담도 늘었다.',
        cfg,
      ),
    ).toBe(false);
    expect(
      bodyOnce('마약 단속 강화', '경찰이 밝혔다. 필로폰 압수량이 늘었다.', cfg),
    ).toBe(false);
    expect(bodyOnce('행사 안내', '', cfg)).toBe(false);
  });

  it('꺼져 있으므로 저장 때는 보관으로 보내지 않는다(재기용 probe 는 켜짐과 상관없이 댄다)', () => {
    const title = '빌라 화재 20대 송치';
    const body = '집안에서 담배를 피우다 불이 났다고 진술했다.';
    expect(keywordArchiveProbe(title, body, cfg).body_once).toBe(true);
    expect(keywordArchiveHit(title, body)).toBeNull();
    // 켜면 걸린다(설정만 바꿔 대어 봄)
    const on = {
      ...profile,
      gate: {
        ...profile.gate,
        keyword_archive: { ...cfg, body_once: { enabled: true } },
      },
    };
    expect(keywordArchiveHit(title, body, on)).toBe('body_once');
  });

  it('잰 표본이 왜 높았나: 「도박」 홑낱말은 센 낱말이 아니라 도박 예방 기사가 걸린다', () => {
    expect(
      bodyOnce(
        '광산구, 청소년 불법 도박 예방 캠페인',
        '도박은 호기심에서 시작해도 중독과 사회 문제로 이어질 수 있다.',
        cfg,
      ),
    ).toBe(true);
  });

  it('낱말 자리: 영문 한 낱말은 낱말 경계 · 한글은 부분문자열', () => {
    expect(spansOf('the opioid crisis and opioids', 'opioid')).toEqual([
      [4, 10],
    ]);
    expect(spansOf('전자담배와 담배', '담배')).toHaveLength(2);
    expect(spansOf('rehabilitation', 'rehab')).toEqual([]);
  });
});

describe('NEWS-ADDICT-1 ■1 — 표본 뽑기(씨앗 20261230 · 다시 돌려도 같은 표본)', () => {
  it('같은 씨앗 = 같은 차례 · 들어온 차례와 무관 · n 보다 적으면 전부', () => {
    const rows = Array.from({ length: 100 }, (_, i) => ({ id: i + 1 }));
    const a = seededSample(rows, 40, SEED).map((r) => r.id);
    const b = seededSample([...rows].reverse(), 40, SEED).map((r) => r.id);
    expect(SEED).toBe(20261230);
    expect(a).toEqual(b);
    expect(new Set(a).size).toBe(40);
    expect(a).not.toEqual(rows.slice(0, 40).map((r) => r.id));
    expect(seededSample(rows.slice(0, 3), 40, SEED)).toHaveLength(3);
  });
});

describe('NEWS-ADDICT-1 ■2 — Statory 검색 길 보도일: 「해-01-01」 채움 끔', () => {
  it('해만 있으면 보도일 없음(null) — 01-01 로 채우지 않는다', () => {
    expect(statoryPublishedAt({ pub_year: 2026 })).toEqual({
      basis: 'year_only',
      publishedAt: null,
      year: 2026,
    });
    expect(statoryPublishedAt({ pub_year: '2013' })).toEqual({
      basis: 'year_only',
      publishedAt: null,
      year: 2013,
    });
  });

  it('날짜가 읽히면 그 날(해보다 먼저) · 시각이면 KST 날짜', () => {
    expect(
      statoryPublishedAt({
        pub_year: 2026,
        source_meta: { published: '2026-11-19' },
      }),
    ).toEqual({ basis: 'date', publishedAt: '2026-11-19' });
    expect(
      statoryPublishedAt({
        pub_year: 2026,
        source_meta: { published_at: '2026-11-19T20:30:00Z' },
      }),
    ).toEqual({ basis: 'date', publishedAt: '2026-11-20' });
    expect(
      statoryPublishedAt({
        source_meta: { pubdate: 'Thu, 19 Nov 2026 03:00:00 GMT' },
      }),
    ).toEqual({ basis: 'date', publishedAt: '2026-11-19' });
  });

  it('읽히지 않는 날짜 글은 버리고 해로 · 아무것도 없으면 none(옛 규칙 = 수집일)', () => {
    expect(
      statoryPublishedAt({
        pub_year: 2024,
        source_meta: { published: '어제' },
      }),
    ).toEqual({ basis: 'year_only', publishedAt: null, year: 2024 });
    expect(statoryPublishedAt({})).toEqual({
      basis: 'none',
      publishedAt: null,
    });
    expect(statoryPublishedAt({ pub_year: 0 })).toEqual({
      basis: 'none',
      publishedAt: null,
    });
    expect(statoryPublishedAt({ pub_year: 'abc', source_meta: null })).toEqual({
      basis: 'none',
      publishedAt: null,
    });
  });

  it('목록 차례: 보도일이 빈 행은 맨 뒤 · 그 안에서는 들어온 차례(id)', () => {
    expect(LIST_ORDER).toEqual({
      publishedAt: { direction: 'DESC', nulls: 'LAST' },
      id: 'DESC',
    });
  });
});
