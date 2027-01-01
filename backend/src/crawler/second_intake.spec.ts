import { backfillClusters, loadClusterPool } from './event_cluster_store';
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
    expect(up.find((u) => u.params![0] === 2)?.params).toEqual([2, 'archive', INTAKE_ARCHIVED, null]);
    expect((await sweepSecondIntake(query, judge, { deletedAt: true, room: () => false })).waiting).toBe(3);
  });

  it('DB 오류여도 수집은 이어진다', async () => {
    expect(await sweepSecondIntake(() => Promise.reject(new Error('x')), () => Promise.resolve(ok), { deletedAt: false })).toMatchObject({ error: true });
  });
});

describe('NEWS-ADDICT-7 ■1 묶음과 바로 들어온 줄', () => {
  const flags = { deletedAt: true, tier: true, publishedTs: true, sourceGrade: true, cluster: true };
  const text = { fieldStopwords: [], ignoreLeads: [] };
  it('판정 없는 줄은 새 기사가 층을 물려받는 기억에 넣지 않는다', async () => {
    const sqls: string[] = [];
    await loadClusterPool(async (s) => (sqls.push(s), []), flags, text);
    expect(sqls[0]).toContain(`NOT IN (SELECT id FROM articles WHERE ${pendingSql()})`);
  });
  it('묶음 다시 세기는 901건의 줄에 쓰지 않는다 · 같은 묶음의 새 기사에는 쓴다', async () => {
    const at = '2026-12-31T03:00:00Z';
    const row = (id: number, kept: boolean) => ({
      id, title: '강원랜드 도박중독 예방센터 새로 문 열어', original_title: null, summary: '강원랜드가 도박중독 예방센터를 새로 열었다.', published_at: '2026-12-31',
      published_ts: at, cluster_id: null, cluster_size: null, source: `매체${id}`, source_url: `https://a${id}.kr/1`, source_grade: null, kept_as_is: kept,
    });
    const writes: unknown[][] = [];
    await backfillClusters(async (s, p) => (/^\s*UPDATE/.test(s) ? (writes.push(p ?? []), []) : [row(1, true), row(2, false)]), flags, text, 30, Date.parse(at));
    expect(writes).toHaveLength(1);
    expect(writes[0][0]).toEqual([2]);
    expect(writes[0][2]).toEqual([2]);
  });
});
