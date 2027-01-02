// ============================================================
// schema_probe.ts (NEWS-Q1) — 새 열을 쓰는 코드는 "열이 있는지 확인한 뒤에만" 켠다.
// synchronize:false 이고 스키마 변경은 오너가 묶음 SQL 로 적용하므로(docs/governance/sql),
// 열이 아직 없으면 옛 동작 그대로 돈다. 확인 실패도 "없음"으로 본다(fail-closed).
// ============================================================

export type QueryFn = (sql: string, params?: unknown[]) => Promise<Array<Record<string, unknown>>>;

export async function columnExists(query: QueryFn, table: string, column: string): Promise<boolean> {
  try {
    const rows = await query(
      `SELECT 1 FROM information_schema.columns
        WHERE table_schema = current_schema() AND table_name = $1 AND column_name = $2
        LIMIT 1`,
      [table, column],
    );
    return rows.length > 0;
  } catch {
    return false;
  }
}

export async function tableExists(query: QueryFn, table: string): Promise<boolean> {
  try {
    const rows = await query(
      `SELECT 1 FROM information_schema.tables WHERE table_schema = current_schema() AND table_name = $1 LIMIT 1`,
      [table],
    );
    return rows.length > 0;
  } catch {
    return false;
  }
}

/** NEWS-Q2: 묶음 SQL 1·2 의 열·표가 섰는지 한 번에. 하나하나 "있을 때만" 켠다. */
export interface SchemaFlags {
  deletedAt: boolean;
  kind: boolean;
  tier: boolean;
  publishedTs: boolean;
  sourceGrade: boolean;
  urlResolve: boolean;
  crawlRuns: boolean;
  /** NEWS-Q3 묶음 SQL 3: articles.cluster_id·cluster_size(둘 다 있을 때만 true) */
  cluster: boolean;
  /** NEWS-Q3 묶음 SQL 3: crawl_runs.cluster_stats */
  clusterStats: boolean;
  /** NEWS-ADDICT-9 ■4 나: articles.archive_reason(「보관한 까닭」) */
  archiveReason?: boolean;
}

/** 보관층으로 옮기는 UPDATE 의 SET 에 까닭을 더한다(열이 섰을 때만). value = SQL 값 자리(예: $2). */
export function setArchiveReason(on: boolean | undefined, value: string): string {
  return on ? `, archive_reason = ${value}` : '';
}

export async function probeSchema(query: QueryFn): Promise<SchemaFlags> {
  const [deletedAt, kind, tier, publishedTs, sourceGrade, urlResolve, crawlRuns, clusterId, clusterSize, clusterStats, archiveReason] = await Promise.all([
    columnExists(query, 'articles', 'deleted_at'),
    columnExists(query, 'articles', 'kind'),
    columnExists(query, 'articles', 'tier'),
    columnExists(query, 'articles', 'published_ts'),
    columnExists(query, 'articles', 'source_grade'),
    columnExists(query, 'articles', 'url_resolve'),
    tableExists(query, 'crawl_runs'),
    columnExists(query, 'articles', 'cluster_id'),
    columnExists(query, 'articles', 'cluster_size'),
    columnExists(query, 'crawl_runs', 'cluster_stats'),
    columnExists(query, 'articles', 'archive_reason'),
  ]);
  return {
    deletedAt, kind, tier, publishedTs, sourceGrade, urlResolve, crawlRuns,
    cluster: clusterId && clusterSize,
    clusterStats,
    archiveReason,
  };
}
