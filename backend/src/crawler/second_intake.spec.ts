import { INTAKE_ARCHIVED, IntakeRow, decideIntake, pendingSql, preDecision, sweepSecondIntake, titleOnTopic } from './second_intake';
import type { Judgment } from './judge_article';

const row = (title: string, summary = '', extra: Partial<IntakeRow> = {}): IntakeRow => ({ id: 1, title, summary, source: '네이버뉴스', category: '중독정책', ...extra });
const ok: Judgment = { categoryFit: true, isIncident: false, confidence: 'high' };

describe('NEWS-ADDICT-7 ■1 수집을 거치지 않고 들어온 줄', () => {
  it('901건(12-28 앞)은 조건에서 빠진다', () => {
    const s = pendingSql('a');
    expect(s).toContain("a.created_at >= '2026-12-28T00:00:00+09:00'");
    for (const c of ['raw_body', 'published_ts', 'source_grade', 'judge_status']) expect(s).toContain(`a.${c} IS NULL`);
  });

  it('제목에 분야 낱말이 없으면 판정이 좋아도 보관 · 「디지털 안전망」은 분야 낱말이 아니다', () => {
    expect(decideIntake(row('K팝 걸그룹 신곡 발매', '중독성 있는 후렴'), ok)).toMatchObject({ tier: 'archive', reason: 'title_off_topic' });
    expect(titleOnTopic('식약처 디지털 안전망 구축')).toBe(false);
    expect(titleOnTopic('청소년 디지털 중독 상담')).toBe(true);
  });

  it('주제가 맞으면 확신이 보통이어도 싣는다 · 사건 · 낮은 확신 · 무관은 보관 · 답이 없으면 그대로 둔다', () => {
    const r = row('알코올 중독 재활시설 개소', '알코올 중독 재활시설이 문을 열었다.');
    expect(decideIntake(r, ok).tier).toBe('publish');
    expect(decideIntake(r, { ...ok, confidence: 'medium' }).tier).toBe('publish');
    expect(decideIntake(r, { ...ok, confidence: 'low' }).tier).toBe('archive');
    expect(decideIntake(r, { ...ok, isIncident: true }).tier).toBe('archive');
    expect(decideIntake(r, { ...ok, categoryFit: false }).tier).toBe('archive');
    expect(decideIntake(r, {})).toEqual({ tier: null, reason: 'judgment_missing' });
  });

  it('묻지 않고 정해지는 것: 스팸 매체 · 분야 낱말 없음 · 일산화탄소 중독', () => {
    expect(preDecision(row('도박 중독 안내', '도박 중독', { originalTitle: '도박 중독 안내 - Calgary Roughnecks' }))?.reason).toBe('spam_publisher');
    expect(preDecision(row('새해 인사', '올해도 건강하세요'))?.reason).toBe('field_keywords');
    expect(preDecision(row('일산화탄소 중독 사고', '일산화탄소 중독'))?.tier).toBe('archive');
    expect(preDecision(row('알코올 중독 재활시설 개소', '알코올 중독'))).toBeNull();
  });

  it('훑기: 판정대로 적고 · 적을 때도 같은 조건을 대고 · 답이 없거나 몫이 없으면 기다린다', async () => {
    const calls: Array<{ sql: string; params?: unknown[] }> = [];
    const rows = [
      { id: 1, title: '알코올 중독 재활시설 개소', summary: '알코올 중독 재활시설' },
      { id: 2, title: 'K팝 걸그룹 중독 안무', summary: '중독' },
      { id: 3, title: '도박 중독 상담 확대', summary: '도박 중독' },
    ];
    const query = (sql: string, params?: unknown[]) => {
      calls.push({ sql, params });
      return Promise.resolve(sql.startsWith('SELECT') ? rows : [[{ id: params![0] }], 1]) as Promise<any>;
    };
    const judge = (t: string) => Promise.resolve<Judgment>(t.includes('걸그룹') ? { ...ok, categoryFit: false } : t.includes('도박') ? {} : ok);
    const r = await sweepSecondIntake(query, judge, { deletedAt: true });
    expect(r).toEqual({ checked: 3, passed: [1], archived: [2], waiting: 1 });
    const up = calls.filter((c) => c.sql.startsWith('UPDATE'));
    expect(up).toHaveLength(2);
    for (const u of up) {
      expect(u.sql).toContain(pendingSql());
      expect(u.sql).toContain('updated_at = now()');
    }
    expect(up.find((u) => u.params![0] === 2)?.params).toEqual([2, 'archive', INTAKE_ARCHIVED]);
    expect((await sweepSecondIntake(query, judge, { deletedAt: true, room: () => false })).waiting).toBe(3);
  });

  it('DB 오류여도 수집은 이어진다', async () => {
    expect(await sweepSecondIntake(() => Promise.reject(new Error('x')), () => Promise.resolve(ok), { deletedAt: false })).toMatchObject({ error: true });
  });
});
