// backend/src/articles/articles.service.ts
import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
  And,
  Between,
  Equal,
  FindOperator,
  FindOptionsOrder,
  FindOptionsWhere,
  In,
  IsNull,
  LessThan,
  LessThanOrEqual,
  MoreThanOrEqual,
  Like,
  Not,
  Or,
  Raw,
  Repository,
} from 'typeorm';
import { Article } from './article.entity';
import { columnExists } from '../crawler/schema_probe';
import { fieldProfile, topicTitleWords } from '../crawler/field_profile';
import { ClusterInfo, clusterDocs, clusterRules, docTs, leadOf, paraOf, pickRepresentative } from '../crawler/event_cluster';
import { questionWords } from '../crawler/recovery';
import { GroupMode, LightRow, eventKey, groupIds, hiddenIdsSql, membersOf, rankTop, rankTopWeighted, repeatedTerms, shownId, visibleSql } from './cluster_view';
import { isTopSummaryOk } from '../crawler/summary_widget';
import { ScaleValue, groupScale, scaleOf } from '../crawler/article_scale';
import { shownSummary } from './shown_summary';
import { shownOutlet } from './outlet_name';
import { ListFilter, facetIds } from './list_filter';
import { TopicWeights, oneTopicEach, topicDoc, topicWeights } from './same_topic';
import { cutMenuPath } from '../crawler/menu_path';
import { langOf } from '../crawler/lang_detect';
import { HOME_FIELD_DAYS, HOME_FIELD_TAKE, homeFieldLists } from './home_fields';
import { pendingSql } from '../crawler/second_intake';
import { EpisodeInfo, episodeOf } from '../crawler/episode_key';
import { COUNTRY_KO } from '../crawler/country_names';
import { CountryRow, countryCounts, countryPage, facetRows, fieldMatcher, sinceDay } from './country_view';

/** 카테고리 slug → 이름(분야 설정 categories.slugs · NEWS-Q2 ■1). */
export function categoryKeyFor(slug: string): string {
  return fieldProfile().categories.slugs[slug] || slug;
}

/** 지난 주요 뉴스를 볼 수 있는 첫날 — 사안의 크기 값과 이레 치 기사가 함께 있는 때부터 */
/** 주요 뉴스 셋을 고를 때 미리 뽑아 두는 수(같은 주제를 빼고도 셋이 남게) */
const TOP_SPARE = 10;
export const TOP_PAST_FIRST = '2026-10-17';

/** published_at(글 또는 Date) → 'YYYY-MM-DD' */
const dayText = (v: string | Date | null | undefined) => {
  if (!(v instanceof Date)) return String(v ?? '').slice(0, 10);
  // date 열은 서버의 0시로 읽힌다 → 서버 시각의 연 · 월 · 일이 저장된 날짜다
  return [v.getFullYear(), v.getMonth() + 1, v.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
};

/** 목록에 두 줄로 보일 요약 — 기계 말을 빼고 앞부분만(응답을 작게) */
function briefOf(text: string | null | undefined): string {
  const s = shownSummary(text).replace(/\s+/g, ' ').trim();
  return s.length > 160 ? `${s.slice(0, 160)}…` : s;
}

/** NEWS-Q24 ■3: 시각(ms) → 그 KST 날짜와 그날의 처음 · 끝(둘 다 포함). */
export function kstDayRange(ms: number): { day: string; from: Date; to: Date } {
  const day = new Date(ms + 9 * 3600 * 1000).toISOString().slice(0, 10);
  const from = new Date(`${day}T00:00:00.000+09:00`);
  return { day, from, to: new Date(from.getTime() + 24 * 3600 * 1000 - 1) };
}

/** 공개 목록 종류: 기본은 기사만, 방송은 ?kind=broadcast 로만(NEWS-Q1 ■4ⓓ). */
export type ArticleKind = 'article' | 'broadcast';

export function parseKind(value?: string): ArticleKind {
  return value === 'broadcast' ? 'broadcast' : 'article';
}

/** 매체 고르기(NEWS-ADDICT-6): ?foreign=0 국내 매체만 · ?foreign=1 해외 매체만 · 그 밖은 모두. */
export function parseForeign(value?: string): boolean | undefined {
  return value === '1' ? true : value === '0' ? false : undefined;
}

/** 관문 층: 기본 publish, 보관은 ?tier=archive 로만(NEWS-Q2 ■6). */
export type ArticleTier = 'publish' | 'archive';

export function parseTier(value?: string): ArticleTier {
  return value === 'archive' ? 'archive' : 'publish';
}

export interface VisibleOpts {
  kind: ArticleKind;
  deletedAtAvailable: boolean;
  tier?: ArticleTier;
  tierAvailable?: boolean;
}

/**
 * 공개 조회 공통 조건.
 *  · blocked=false (기존)
 *  · 종류: 방송 = source_type 'broadcast', 기사 = 그 밖(NULL 포함)
 *  · deleted_at 열이 있으면 deleted_at IS NULL 만(soft 삭제 숨김, NEWS-Q1 ■1ⓑ)
 *  · tier 열이 있으면 요청한 층만(기본 publish). 열이 없으면 publish 만 있는 셈 → archive 요청은 빈 결과.
 */
/** 판정을 기다리는 줄(second_intake.pendingSql)과 화면에서만 빼는 번호(hiddenIdsSql)를 뺀다 */
const notPending = () => Raw((id) => [`${id} NOT IN (SELECT w.id FROM articles w WHERE ${pendingSql('w')})`, hiddenIdsSql(id)]
  .filter(Boolean).join(' AND ')) as FindOperator<number>;

export function visibleWhere(extra: FindOptionsWhere<Article>, opts: VisibleOpts): FindOptionsWhere<Article> {
  const where: FindOptionsWhere<Article> = {
    ...extra,
    blocked: false,
    sourceType: opts.kind === 'broadcast' ? 'broadcast' : Or(IsNull(), Not('broadcast')),
  };
  if (opts.deletedAtAvailable) where.deletedAt = IsNull();
  const tier = opts.tier || 'publish';
  if (opts.tierAvailable) {
    where.tier = tier;
    // NEWS-ADDICT-7 ■1: 수집을 거치지 않고 들어와 아직 판정이 없는 줄은 싣지 않는다
    if (tier === 'publish') where.id = where.id === undefined ? notPending() : And(typeof where.id === 'number' ? Equal(where.id) : (where.id as FindOperator<number>), notPending());
  }
  else if (tier === 'archive') where.id = LessThan(0);
  return where;
}

/** 「최신」 표시(NEWS-Q2 ■7): 보도 시각(없으면 보도 날짜 KST 0시)이 freshness_hours 안이면 true. 지우지 않는다. */
export function isFresh(publishedTs: Date | null | undefined, publishedAt: string | Date | null | undefined, hours: number, now = new Date()): boolean {
  let t = publishedTs ? new Date(publishedTs).getTime() : NaN;
  if (Number.isNaN(t) && publishedAt) {
    // published_at 은 DB 에서 date 로 읽혀 Date 가 올 수 있다(API 응답 꼴 2026-10-09T00:00:00.000Z).
    const ymd = (publishedAt instanceof Date ? publishedAt.toISOString() : String(publishedAt)).slice(0, 10);
    t = /^\d{4}-\d{2}-\d{2}$/.test(ymd) ? Date.parse(`${ymd}T00:00:00+09:00`) : Date.parse(String(publishedAt));
  }
  if (Number.isNaN(t)) return false;
  return now.getTime() - t <= hours * 3600 * 1000 && t <= now.getTime() + 3600 * 1000;
}

/** 원제가 한국어인가(수집기도 같은 뜻으로 국내 · 해외를 가른다) */
const isKoreanTitle = (t: string | null | undefined) => /[가-힣]/.test(t || '');

/**
 * NEWS-ADDICT-1 ■2: 목록 차례 = 보도일 새 것부터 · 보도일이 빈 행은 맨 뒤에 들어온 차례(id)로.
 * (Postgres 는 DESC 에서 빈 값을 맨 앞에 둔다 — 그대로 두면 보도일 없는 기사가 목록 맨 위로 뜬다. 지금 열은 NOT NULL 이라 빈 값은 없다.)
 */
export const LIST_ORDER: FindOptionsOrder<Article> = { publishedAt: { direction: 'DESC', nulls: 'LAST' }, id: 'DESC' };

type Flags = { deletedAt: boolean; tier: boolean; publishedTs: boolean; sourceGrade: boolean; clusterId: boolean; urlResolve: boolean };

/** NEWS-Q3: 묶음 계산 기억(10분). 열(cluster_id) 없으면 최근 7일을 응답 때 계산한다. */
export const CLUSTER_TTL_MS = 10 * 60 * 1000;
export const CLUSTER_COMPUTE_DAYS = 7;
/** 묶음 단위 목록에서 훑는 최대 행 수(새 것부터). */
const GROUP_SCAN_MAX = 4000;

interface ClusterState {
  at: number;
  mode: 'column' | 'computed';
  index: Map<number, ClusterInfo>;
  light: Map<number, LightRow>;
}

type Decorated = Article & {
  publishedTs: Date | null;
  sourceGrade: string | null;
  isFresh: boolean;
  /** NEWS-ADDICT-6 ■4 ■5: 사안의 크기(값이 없으면 null) — 대문이 고르는 데 쓴다 */
  scale: ScaleValue | null;
  clusterId?: string | null;
  clusterSize?: number;
  representative?: boolean;
  clusterMembers?: LightRow[];
  topWindow?: '72h' | '7d';
};

@Injectable()
export class ArticlesService implements OnModuleInit {
  private readonly logger = new Logger(ArticlesService.name);
  private flags: Flags = { deletedAt: false, tier: false, publishedTs: false, sourceGrade: false, clusterId: false, urlResolve: false };
  private cluster: ClusterState | null = null;
  private clusterLoading: Promise<ClusterState> | null = null;

  constructor(
    @InjectRepository(Article)
    private readonly articleRepo: Repository<Article>,
  ) {}

  async onModuleInit() {
    await this.refreshSchemaFlags();
  }

  /** 묶음 SQL 열이 섰는지 확인(시작할 때 한 번). 확인 실패는 "없음"(옛 동작). */
  async refreshSchemaFlags() {
    const q = (sql: string, params?: unknown[]) => this.articleRepo.query(sql, params);
    const [deletedAt, tier, publishedTs, sourceGrade, clusterId, urlResolve] = await Promise.all([
      columnExists(q, 'articles', 'deleted_at'),
      columnExists(q, 'articles', 'tier'),
      columnExists(q, 'articles', 'published_ts'),
      columnExists(q, 'articles', 'source_grade'),
      columnExists(q, 'articles', 'cluster_id'),
      columnExists(q, 'articles', 'url_resolve'),
    ]);
    this.flags = { deletedAt, tier, publishedTs, sourceGrade, clusterId, urlResolve };
    this.logger.log(
      `articles 열: deleted_at ${deletedAt ? '있음(soft 삭제 숨김)' : '없음'} · tier ${tier ? '있음(보관 숨김)' : '없음'} · ` +
      `published_ts ${publishedTs ? '있음' : '없음'} · source_grade ${sourceGrade ? '있음' : '없음'} · ` +
      `cluster_id ${clusterId ? '있음(저장된 묶음)' : '없음(응답 때 최근 7일 계산)'}`,
    );
  }

  private where(extra: FindOptionsWhere<Article> = {}, kind: ArticleKind = 'article', tier: ArticleTier = 'publish') {
    return visibleWhere(extra, {
      kind, tier, deletedAtAvailable: this.flags.deletedAt, tierAvailable: this.flags.tier,
    });
  }

  // ---------- NEWS-Q3: 사건 묶음 ----------
  private q(sql: string, params?: unknown[]): Promise<any[]> {
    return this.articleRepo.query(sql, params);
  }

  private lightOf(r: any): LightRow {
    const publishedAt = r.published_at instanceof Date ? r.published_at.toISOString() : String(r.published_at ?? '');
    const publishedTs = r.published_ts ? new Date(r.published_ts) : null;
    return {
      id: Number(r.id),
      title: cutMenuPath(r.title || ''),
      source: r.source,
      sourceUrl: r.source_url,
      outlet: shownOutlet(r.source, r.original_title || r.title, r.source_url),
      publishedAt,
      publishedTs,
      sourceGrade: r.source_grade ?? null,
      category: r.category ?? null,
      ts: docTs(publishedTs, publishedAt),
      // NEWS-Q21 ■1: TOP 자격(요약 칸을 읽은 행만 · 안 읽었으면 모름)
      summaryOk: 'summary' in r ? isTopSummaryOk(r.summary) : undefined,
      // NEWS-ADDICT-4 ■2: 사안의 크기(url_resolve JSON 칸의 scale)
      scale: scaleOf(r.scale)?.v ?? null,
      terms: repeatedTerms(r.title || '', r.summary, fieldProfile().top_rank || { institution_words: [] }),
    };
  }

  /** 최근 7일 공개 기사(가벼운 칸 + 묶기 재료). */
  private async recentRows(days: number): Promise<any[]> {
    const f = this.flags;
    const since = new Date(Date.now() - days * 24 * 3600 * 1000);
    const ymd = since.toISOString().slice(0, 10);
    const cols = [
      'id', 'title', 'original_title', 'summary', 'teaser', 'source', 'source_url', 'published_at', 'category',
      f.publishedTs ? 'published_ts' : 'NULL AS published_ts',
      f.sourceGrade ? 'source_grade' : 'NULL AS source_grade',
      f.clusterId ? 'cluster_id, cluster_size' : 'NULL AS cluster_id, 1 AS cluster_size',
      f.urlResolve ? `url_resolve->'scale'->>'v' AS scale` : 'NULL AS scale',
    ].join(', ');
    const timeCond = f.publishedTs
      ? `(published_ts >= $1 OR (published_ts IS NULL AND published_at::text >= $2))`
      : `published_at::text >= $2`;
    return this.q(`SELECT ${cols} FROM articles WHERE ${visibleSql(f)} AND ${timeCond} ORDER BY id DESC LIMIT 3000`, [since, ymd]);
  }

  private async buildClusterState(): Promise<ClusterState> {
    const prof = fieldProfile();
    const rows = await this.recentRows(CLUSTER_COMPUTE_DAYS);
    const light = new Map<number, LightRow>(rows.map((r) => [Number(r.id), this.lightOf(r)]));
    let mode: ClusterState['mode'] = 'computed';
    let index = new Map<number, ClusterInfo>();

    if (this.flags.clusterId) {
      // 저장된 묶음(수집기가 최근 30일을 채움). 아직 비어 있으면 계산 길로.
      const f = this.flags;
      const stored: any[] = await this.q(
        `SELECT id, title, original_title, summary, source, source_url, published_at, category, cluster_id, cluster_size,
                ${f.publishedTs ? 'published_ts' : 'NULL AS published_ts'}, ${f.sourceGrade ? 'source_grade' : 'NULL AS source_grade'},
                ${f.urlResolve ? `url_resolve->'scale'->>'v' AS scale` : 'NULL AS scale'}
           FROM articles WHERE ${visibleSql(f)} AND cluster_id IS NOT NULL AND cluster_size > 1
          ORDER BY id DESC LIMIT 5000`,
      ).catch(() => []);
      if (stored.length) {
        mode = 'column';
        const byCluster = new Map<string, LightRow[]>();
        for (const r of stored) {
          const lr = this.lightOf(r);
          light.set(lr.id, lr);
          const k = String(r.cluster_id);
          (byCluster.get(k) || byCluster.set(k, []).get(k)!).push(lr);
        }
        for (const [clusterId, members] of byCluster) {
          if (members.length < 2) continue;
          const docs = members.map((m) => ({ id: m.id, title: m.title, ts: m.ts, grade: m.sourceGrade }));
          const sorted = [...members].sort((a, b) => a.ts - b.ts || a.id - b.id);
          const info: ClusterInfo = {
            clusterId,
            size: members.length,
            representativeId: pickRepresentative(docs).id,
            memberIds: sorted.map((m) => m.id),
          };
          for (const m of members) index.set(m.id, info);
        }
      }
    }
    if (mode === 'computed') {
      index = clusterDocs(
        rows.map((r) => ({
          id: Number(r.id),
          title: r.title,
          altTitle: r.original_title,
          lead: leadOf(r.summary || r.teaser),
          para: paraOf(r.summary || r.teaser),
          ts: light.get(Number(r.id))!.ts,
          grade: r.source_grade ?? null,
        })),
        { fieldStopwords: prof.keywords.dup_stopwords, ignoreLeads: [prof.prompts.fallback_summary_line] },
      );
    }
    return { at: Date.now(), mode, index, light };
  }

  /** 묶음 상태(10분 기억 · 동시에 여럿이 불러도 한 번만 계산). 실패하면 빈 묶음(옛 꼴로 보임). */
  async clusterState(): Promise<ClusterState> {
    if (this.cluster && Date.now() - this.cluster.at < CLUSTER_TTL_MS) return this.cluster;
    if (!this.clusterLoading) {
      this.clusterLoading = this.buildClusterState()
        .catch((e) => {
          this.logger.warn(`묶음 계산 실패(묶지 않고 보임): ${(e as Error).message}`);
          return { at: Date.now(), mode: 'computed' as const, index: new Map(), light: new Map() };
        })
        .then((s) => {
          this.cluster = s;
          this.clusterLoading = null;
          return s;
        });
    }
    return this.clusterLoading;
  }

  /** 응답에 publishedTs·sourceGrade(열 있을 때)·isFresh 칸을 붙인다. */
  private async decorate<T extends Article>(items: T[]): Promise<Decorated[]> {
    const hours = fieldProfile().freshness_hours;
    const extra = new Map<number, { ts: Date | null; grade: string | null; scale: ScaleValue | null }>();
    if ((this.flags.publishedTs || this.flags.sourceGrade || this.flags.urlResolve) && items.length) {
      try {
        const rows: Array<{ id: number; published_ts: Date | null; source_grade: string | null; scale: string | null }> = await this.articleRepo.query(
          `SELECT id, ${this.flags.publishedTs ? 'published_ts' : 'NULL AS published_ts'},
                  ${this.flags.sourceGrade ? 'source_grade' : 'NULL AS source_grade'},
                  ${this.flags.urlResolve ? `url_resolve->'scale'->>'v' AS scale` : 'NULL AS scale'}
             FROM articles WHERE id = ANY($1::int[])`,
          [items.map((a) => a.id)],
        );
        for (const r of rows) extra.set(Number(r.id), { ts: r.published_ts, grade: r.source_grade, scale: scaleOf(r.scale)?.v ?? null });
      } catch (e) {
        this.logger.warn(`published_ts·source_grade 읽기 실패(날짜로 대신): ${(e as Error).message}`);
      }
    }
    return items.map((a) => {
      const x = extra.get(a.id);
      const p = x?.ts ?? null;
      // NEWS-ADDICT-6 ■3: 원문이 잘렸다는 마지막 문장은 보일 때 뺀다(저장된 글은 그대로)
      const summary = shownSummary(a.summary);
      return Object.assign(a, {
        // NEWS-ADDICT-9: 제목에 붙은 차림 경로를 떼고, 글이 쓰인 말을 바로잡는다(저장된 값은 그대로)
        title: cutMenuPath(a.title || ''), lang: langOf(a.originalTitle || a.title, a.lang) as string,
        // NEWS-ADDICT-7 ■4: 매체 이름 자리의 주소 · 모음 사이트 이름은 보일 때 바꾼다 · 한국어로 쓴 기사는 국내 매체로 읽는다
        source: shownOutlet(a.source, a.originalTitle || a.title, a.sourceUrl), isForeign: a.isForeign && !isKoreanTitle(a.originalTitle),
        summary, teaser: a.teaser && summary !== a.summary ? summary.replace(/\s+/g, ' ').slice(0, 220) || null : a.teaser,
        publishedTs: p, sourceGrade: x?.grade ?? null, isFresh: isFresh(p, a.publishedAt, hours), scale: x?.scale ?? null,
      });
    });
  }

  private async decorateOne<T extends Article>(a: T | null) {
    if (!a) return a;
    const [d] = await this.decorate([a]);
    return d;
  }

  /** 묶음 칸(clusterId·clusterSize·representative)을 붙인다(group=none 에도 · 접지는 않음). */
  private withClusterFields(items: Decorated[], st: ClusterState): Decorated[] {
    for (const a of items) {
      const info = st.index.get(a.id);
      a.clusterId = info && info.size > 1 ? info.clusterId : null;
      a.clusterSize = info?.size || 1;
      // 같은 소식의 둘째 기사부터는 제 값이 없다 → 묶음의 값을 따른다
      if (info && info.size > 1) a.scale = groupScale(info.memberIds.map((id) => st.light.get(id)?.scale)) ?? a.scale;
      a.representative = !info || info.size < 2 || info.representativeId === a.id;
    }
    return items;
  }

  /**
   * 묶음 단위 목록(■2·■3): 조건에 맞는 id 를 새 것부터 훑어 묶음으로 접고, 페이지만큼 대표를 읽는다.
   * 반환 items 마다 clusterMembers(같은 소식 · 매체별 제목·시각·원문) 를 붙인다.
   */
  private async groupedPage(
    where: FindOptionsWhere<Article> | FindOptionsWhere<Article>[],
    page: number,
    limit: number,
  ): Promise<{ items: Decorated[]; total: number; rows: number; folded: number }> {
    const st = await this.clusterState();
    const idRows = await this.articleRepo.find({
      select: { id: true },
      where,
      order: LIST_ORDER,
      take: GROUP_SCAN_MAX,
    });
    const groups = groupIds(idRows.map((r) => r.id), st.index);
    const pageGroups = groups.slice((page - 1) * limit, (page - 1) * limit + limit);
    const shown = pageGroups.map((g) => shownId(g));
    const rows = shown.length ? await this.articleRepo.findBy({ id: In(shown) }) : [];
    const byId = new Map(rows.map((r) => [r.id, r]));
    const ordered = shown.map((id) => byId.get(id)).filter((a): a is Article => !!a);
    const items = this.withClusterFields(await this.decorate(ordered), st);
    pageGroups.forEach((g, i) => {
      const a = items.find((x) => x.id === shown[i]);
      if (!a) return;
      a.clusterMembers = membersOf(g.info, a.id, st.light);
      if (g.info) {
        a.clusterSize = g.info.size;
        a.representative = g.info.representativeId === a.id;
      }
    });
    // NEWS-Q11 ■1: 목록 요약 — 기사 행 수(훑은 만큼) · 묶음에 접힌 수(대표 한 줄 뒤로 들어간 기사)
    return { items, total: groups.length, rows: idRows.length, folded: idRows.length - groups.length };
  }

  /** NEWS-Q11 ■1: 페이지 응답의 요약 칸(묶음 단위면 접힌 수 · 아니면 접지 않음 = 0). */
  private pageSummary(r: { total: number; rows?: number; folded?: number }, grouped: boolean) {
    return grouped ? { rows: r.rows ?? r.total, folded: r.folded ?? 0 } : { rows: r.total, folded: 0 };
  }

  private async plainList(where: FindOptionsWhere<Article> | FindOptionsWhere<Article>[], take: number, skip = 0) {
    const [items, total] = await this.articleRepo.findAndCount({
      where,
      order: LIST_ORDER,
      skip,
      take,
    });
    const st = await this.clusterState();
    return { items: this.withClusterFields(await this.decorate(items), st), total };
  }

  /** 묶음으로 접을지: 기사 · publish 층 · group=cluster 일 때만(방송·보관은 옛 꼴). */
  private grouping(kind: ArticleKind, tier: ArticleTier, group: GroupMode): boolean {
    return group === 'cluster' && kind === 'article' && tier === 'publish';
  }

  // 최신 기사
  async getLatest(limit: number, kind: ArticleKind = 'article', tier: ArticleTier = 'publish', group: GroupMode = 'cluster', filter: ListFilter = {}) {
    const where = await this.filtered({}, kind, tier, filter);
    if (this.grouping(kind, tier, group)) return (await this.groupedPage(where, 1, limit)).items;
    return (await this.plainList(where, limit)).items;
  }

  /**
   * TOP 뉴스(NEWS-Q3 ■2 · NEWS-Q18 ■3): 분야 설정 top_rank 무게 점수 큰 순(동점 = 새 보도) · top_rank 가 없으면 옛 규칙(cluster_size 큰 순).
   * 72시간 안 묶음이 3 개보다 적으면 최근 7일로 넓히고 topWindow='7d' 로 표시. 관리자가 고른 isTop 은 72시간 안 것만 맨 앞에.
   */
  /** NEWS-ADDICT-10 ■3: 낱말이 얼마나 흔한가(최근 국내 기사에서 · 대문 분야 칸이 셀 때마다 새로 · 길어야 30분) */
  private topicSeen: { at: number; weight: TopicWeights } | null = null;

  private topicOf(a: { title?: string | null; summary?: string | null; publishedAt: string | Date }) {
    return topicDoc(a.title || '', dayText(a.publishedAt), fieldProfile().top_rank || { institution_words: [] }, a.summary || '');
  }

  /** 주요 뉴스에서 같은 주제의 글은 앞 것 하나만 */
  private async oneTopic<T extends { title: string; summary: string | null; publishedAt: string | Date }>(list: T[]): Promise<T[]> {
    if (list.length < 2) return list;
    if (!this.topicSeen || Date.now() - this.topicSeen.at > 30 * 60 * 1000) await this.getHomeFields().catch(() => null);
    return oneTopicEach(list, (a) => this.topicOf(a), this.topicSeen?.weight || topicWeights(list.map((a) => this.topicOf(a))));
  }

  async getTopNews() {
    const st = await this.clusterState();
    const manual = (await this.decorate(await this.articleRepo.find({
      where: this.where({ isTop: true }),
      order: { publishedAt: 'DESC' },
      take: 3,
    }))).filter((a) => a.isFresh);
    // NEWS-Q18 ■3: 분야 설정 top_rank 가 있으면 무게 규칙(전국 매체 · 기관 발표 · 지역 캠페인 · 같은 소식 건수) · 없으면 옛 규칙(묶음 크기)
    // NEWS-Q19 ■3: 제목 분야 핵심어는 설정의 기존 목록에서(topicTitleWords)
    const base = fieldProfile().top_rank;
    // NEWS-ADDICT-4 ■2: 전국 사안만 · 크기를 둔 칸이 없으면 「전국 매체 2곳 이상」으로 고른다
    const rule = base?.national_only === 'scale' && !this.flags.urlResolve ? { ...base, national_only: 'outlets' as const } : base;
    const more = rule?.national_only ? TOP_SPARE : 3; // 같은 주제를 뺀 뒤에도 셋이 되게 넉넉히(창이 하나인 규칙에서만)
    const picks = rule
      ? rankTopWeighted(st.light, st.index, Date.now(), { ...rule, topic_words: topicTitleWords() }, more)
      : rankTop(st.light, st.index, Date.now(), 3);
    // NEWS-Q20 ■2: 한 사건 한 자리 — 손으로 고른 TOP 과 같은 묶음(eventKey)인 자동 고름은 뺌 · 손으로 고른 것끼리도 같은 묶음이면 앞 것만
    const taken = new Set<string>();
    const manualOne = manual.filter((m) => {
      const k = eventKey(m.id, st.index);
      if (taken.has(k)) return false;
      taken.add(k);
      return true;
    });
    const ids = picks.map((p) => p.id).filter((id) => !taken.has(eventKey(id, st.index)));
    const rows = ids.length ? await this.articleRepo.findBy({ id: In(ids) }) : [];
    const byId = new Map(rows.map((r) => [r.id, r]));
    const auto = await this.decorate(ids.map((id) => byId.get(id)).filter((a): a is Article => !!a));
    const window = picks[0]?.window || '72h';
    const out = this.withClusterFields((await this.oneTopic([...manualOne, ...auto])).slice(0, 3), st);
    for (const a of out) {
      const info = st.index.get(a.id) || null;
      a.clusterMembers = membersOf(info && info.size > 1 ? info : null, a.id, st.light);
      a.topWindow = manual.includes(a) ? '72h' : window;
    }
    return out;
  }

  /**
   * NEWS-Q24 ■3: 대문 「오늘 들어온 소식」 큰 수(공개 · 실림만 · 목록 행 한계 없음). 날 = 기사 · 방송 가운데 가장 늦은 수집 날(KST).
   * 기사 = 국내 기사 · 세계 = isForeign 기사 · 방송 = 그날 들어온 방송 · broadcastsTotal = 실린 방송 모두.
   */
  async getTodayCounts() {
    const newest = (kind: ArticleKind) =>
      this.articleRepo.findOne({
        where: this.where({}, kind),
        order: { createdAt: 'DESC' },
        select: { id: true, createdAt: true },
      });
    const [a, b] = await Promise.all([newest('article'), newest('broadcast')]);
    const latest = Math.max(
      a?.createdAt?.getTime() ?? 0,
      b?.createdAt?.getTime() ?? 0,
    );
    const broadcastsTotal = await this.articleRepo.count({
      where: this.where({}, 'broadcast'),
    });
    if (!latest)
      return {
        day: null,
        articles: 0,
        broadcasts: 0,
        world: 0,
        broadcastsTotal,
      };
    const { day, from, to } = kstDayRange(latest);
    const scope = this.todayScope(from, to);
    const [articles, world, broadcasts] = await Promise.all([
      this.articleRepo.count({ where: scope.articles }),
      this.articleRepo.count({ where: scope.world }),
      this.countEpisodes(scope.broadcasts),
    ]);
    return { day, articles, broadcasts, world, broadcastsTotal };
  }

  /** NEWS-ADDICT-2 ■4: 「오늘 들어온 소식」 세 칸의 조건 — 수(today-counts)와 목록(today-list)이 같은 조건을 쓴다. */
  /** 국내 · 해외(NEWS-ADDICT-7): 해외로 표시됐어도 원제가 한국어면 국내로 센다 — 수집을 거치지 않고 들어온 줄의 표시가 틀려 있다. 표시 값은 고치지 않는다. */
  private byLang(extra: FindOptionsWhere<Article>, foreign: boolean, kind: ArticleKind = 'article', tier: ArticleTier = 'publish'): FindOptionsWhere<Article>[] {
    const title = (not: string) => Raw((a) => `COALESCE(${a}, '') ${not}~ '[가-힣]'`) as FindOperator<string>;
    if (foreign) return [this.where({ ...extra, isForeign: true, originalTitle: title('!') }, kind, tier)];
    return [this.where({ ...extra, isForeign: false }, kind, tier), this.where({ ...extra, isForeign: true, originalTitle: title('') }, kind, tier)];
  }

  private todayScope(from: Date, to: Date) {
    const createdAt = Between(from, to);
    return {
      articles: this.byLang({ createdAt }, false),
      world: this.byLang({ createdAt }, true),
      broadcasts: this.where({ createdAt }, 'broadcast'),
    };
  }

  /**
   * NEWS-ADDICT-2 ■4: 「오늘 들어온 소식」 칸을 누르면 펼칠 목록(공개 · today-counts 와 같은 날 · 같은 조건).
   * 칸마다 count = items 의 길이(행 한계 없음). 그날 들어온 것이 없는 칸은 가장 최근에 들어온 다섯 건과 그 날(KST)을 함께 준다.
   */
  async getTodayList() {
    const counts = await this.getTodayCounts();
    const empty = { count: 0, items: [], latestDay: null, latest: [] };
    if (!counts.day)
      return {
        day: null,
        broadcastsTotal: counts.broadcastsTotal,
        week: { articles: 0, broadcasts: 0, world: 0 },
        articles: empty,
        broadcasts: empty,
        world: empty,
      };
    const { from, to } = kstDayRange(
      new Date(`${counts.day}T12:00:00.000+09:00`).getTime(),
    );
    const scope = this.todayScope(from, to);
    const select = {
      id: true,
      title: true,
      originalTitle: true,
      summary: true,
      source: true,
      sourceUrl: true,
      publishedAt: true,
      createdAt: true,
    } as const;
    const rowOf = (a: Article) => ({
      id: Number(a.id),
      title: cutMenuPath(a.title || ''),
      summary: briefOf(a.summary),
      source: shownOutlet(a.source, a.originalTitle || a.title, a.sourceUrl),
      sourceUrl: a.sourceUrl,
      publishedAt: a.publishedAt ?? null,
      collectedDay: a.createdAt ? kstDayRange(a.createdAt.getTime()).day : null,
    });
    const bucket = async (
      where: FindOptionsWhere<Article> | FindOptionsWhere<Article>[],
      recent: FindOptionsWhere<Article> | FindOptionsWhere<Article>[],
      fold: (rows: ReturnType<typeof rowOf>[]) => Promise<ReturnType<typeof rowOf>[]> = async (r) => r,
    ) => {
      const items = await fold((
        await this.articleRepo.find({
          where,
          order: { createdAt: 'DESC', id: 'DESC' },
          select,
        })
      ).map(rowOf));
      if (items.length)
        return { count: items.length, items, latestDay: null, latest: [] };
      const latest = (await fold((
        await this.articleRepo.find({
          where: recent,
          order: { createdAt: 'DESC', id: 'DESC' },
          select,
          take: 20,
        })
      ).map(rowOf))).slice(0, 5);
      return {
        count: 0,
        items,
        latestDay: latest[0]?.collectedDay ?? null,
        latest,
      };
    };
    // NEWS-ADDICT-3 ■5: 최근 7일 수 — 그날을 넣은 KST 일곱 날(그날 − 6일 0시 ~ 그날 끝) · 오늘 수와 같은 조건
    const weekScope = this.todayScope(
      new Date(from.getTime() - 6 * 24 * 3600 * 1000),
      to,
    );
    const [articles, broadcasts, world, wa, wb, ww] = await Promise.all([
      bucket(scope.articles, this.byLang({}, false)),
      bucket(scope.broadcasts, this.where({}, 'broadcast'), (r) => this.foldBroadcasts(r)),
      bucket(scope.world, this.byLang({}, true)),
      this.articleRepo.count({ where: weekScope.articles }),
      this.countEpisodes(weekScope.broadcasts),
      this.articleRepo.count({ where: weekScope.world }),
    ]);
    return {
      day: counts.day,
      broadcastsTotal: counts.broadcastsTotal,
      week: { articles: wa, broadcasts: wb, world: ww },
      articles,
      broadcasts,
      world,
    };
  }

  // 기획기사
  async getFeatured() {
    return this.decorate(await this.articleRepo.find({
      where: this.where({ isFeature: true }),
      order: { publishedAt: 'DESC' },
      take: 5,
    }));
  }

  // 라파뉴스
  async getRaphaNews() {
    return this.decorate(await this.articleRepo.find({
      where: this.where({ isRapha: true }),
      order: { publishedAt: 'DESC' },
      take: 2,
    }));
  }

  // 이슈: 관리자가 고른 isIssue · 없으면 묶음 단위 최신(같은 소식은 한 줄)
  async getIssueNews(limit: number = 5, group: GroupMode = 'cluster') {
    const picked = await this.articleRepo.find({
      where: this.where({ isIssue: true }),
      order: { publishedAt: 'DESC' },
      take: limit,
    });
    if (picked.length) return this.withClusterFields(await this.decorate(picked), await this.clusterState());
    return this.getLatest(limit, 'article', 'publish', group);
  }

  // 카테고리별 기사
  async getByCategory(slug: string, limit: number, kind: ArticleKind = 'article', tier: ArticleTier = 'publish', group: GroupMode = 'cluster', foreign?: boolean, filter: ListFilter = {}) {
    const where = await this.filtered({ category: categoryKeyFor(slug) }, kind, tier, filter, foreign);
    if (this.grouping(kind, tier, group)) return (await this.groupedPage(where, 1, limit)).items;
    return (await this.plainList(where, limit)).items;
  }

  // 카테고리별 기사 (페이징)
  async getByCategoryPaged(
    slug: string, page: number, limit: number, kind: ArticleKind = 'article', tier: ArticleTier = 'publish', group: GroupMode = 'cluster', filter: ListFilter = {},
  ) {
    const where = await this.filtered({ category: categoryKeyFor(slug) }, kind, tier, filter);
    const grouped = this.grouping(kind, tier, group);
    const r = grouped ? await this.groupedPage(where, page, limit) : await this.plainList(where, limit, (page - 1) * limit);
    const { items, total } = r;
    return {
      items, total, page, limit, totalPages: Math.ceil(total / limit), group: grouped ? 'cluster' : 'none',
      ...this.pageSummary(r, grouped),
    };
  }

  // 기사 검색
  async search(q: string, limit: number, kind: ArticleKind = 'article', tier: ArticleTier = 'publish', group: GroupMode = 'cluster', filter: ListFilter = {}) {
    if (!q || q.trim().length < 2) {
      return [];
    }
    const where = [
      ...(await this.filtered({ title: Like(`%${q}%`) }, kind, tier, filter)),
      ...(await this.filtered({ summary: Like(`%${q}%`) }, kind, tier, filter)),
    ];
    if (this.grouping(kind, tier, group)) return (await this.groupedPage(where, 1, limit)).items;
    return (await this.plainList(where, limit)).items;
  }

  // 최신 기사 (페이징) — 기본 묶음 단위(group=cluster) · group=none 은 옛 꼴(랩·Statory 입구)
  async getLatestPaged(page: number, limit: number, kind: ArticleKind = 'article', tier: ArticleTier = 'publish', group: GroupMode = 'cluster', foreign?: boolean, filter: ListFilter = {}) {
    const where = await this.filtered({}, kind, tier, filter, foreign);
    const grouped = this.grouping(kind, tier, group);
    const r = grouped ? await this.groupedPage(where, page, limit) : await this.plainList(where, limit, (page - 1) * limit);
    const { items, total } = r;
    // NEWS-ADDICT-4 ■4: 방송 목록에는 같은 방송을 알아보는 열쇠와 원래 방송된 날을 붙인다
    if (kind === 'broadcast') {
      const eps = await this.episodes(items.map((a) => a.id));
      for (const a of items) Object.assign(a, eps.get(Number(a.id)) || { episodeKey: `v|${a.id}`, airedOn: null });
    }
    return {
      items, total, page, limit, totalPages: Math.ceil(total / limit), group: grouped ? 'cluster' : 'none',
      ...this.pageSummary(r, grouped),
    };
  }

  /** NEWS-ADDICT-4 ■4: 방송 id → 같은 방송 열쇠 · 원래 방송된 날. 본문(raw_body)은 여기서 읽기만 하고 응답에 싣지 않는다. 실패하면 빈 표(저마다 한 편). */
  private async episodes(ids: number[]): Promise<Map<number, EpisodeInfo>> {
    if (!ids.length) return new Map();
    try {
      const rows = await this.q(
        `SELECT id, title, source, left(published_at::text, 10) AS published_at, left(raw_body, 6000) AS raw_body FROM articles WHERE id = ANY($1::int[])`,
        [ids],
      );
      return new Map(rows.map((r) => [Number(r.id), episodeOf({ id: Number(r.id), title: r.title || '', source: r.source || '', publishedAt: r.published_at || '', rawBody: r.raw_body })]));
    } catch (e) {
      this.logger.warn(`방송 회차 읽기 실패(영상마다 한 편으로): ${(e as Error).message}`);
      return new Map();
    }
  }

  /** 조건에 맞는 방송 수 — 같은 방송이 여러 영상으로 들어온 것은 한 편으로 센다. */
  private async countEpisodes(where: FindOptionsWhere<Article>): Promise<number> {
    return (await this.foldBroadcasts(await this.articleRepo.find({ where, select: { id: true } }))).length;
  }

  /** 같은 방송은 한 번만(앞에 온 것) — 「들어온 소식」의 방송 수와 목록 */
  private async foldBroadcasts<T extends { id: number }>(rows: T[]): Promise<T[]> {
    const eps = await this.episodes(rows.map((r) => Number(r.id)));
    const seen = new Set<string>();
    return rows.filter((r) => {
      const k = eps.get(Number(r.id))?.episodeKey || `v|${r.id}`;
      return seen.has(k) ? false : !!seen.add(k);
    });
  }

  // ---------- NEWS-ADDICT-5 ■3: 나라별 뉴스 ----------
  private facetCache = new Map<string, { at: number; rows: Promise<CountryRow[]> }>();

  /**
   * 분야와 나라를 단 기사 표(종류 · 층마다 10분 기억 · 동시에 여럿이 불러도 한 번만 읽는다). 요약은 분야를 가르는 데만 쓰고 기억하지 않는다.
   */
  private facets(kind: ArticleKind = 'article', tier: ArticleTier = 'publish'): Promise<CountryRow[]> {
    const key = `${kind}/${tier}`;
    const had = this.facetCache.get(key);
    if (had && Date.now() - had.at < CLUSTER_TTL_MS) return had.rows;
    const f = this.flags;
    const conf = fieldProfile().news_fields;
    const open = kind === 'article' && tier === 'publish';
    const scope = open ? visibleSql(f) : [
      'blocked = false', kind === 'broadcast' ? `source_type = 'broadcast'` : `(source_type IS NULL OR source_type <> 'broadcast')`,
      f.deletedAt ? 'deleted_at IS NULL' : '', f.tier ? `tier = '${tier}'` : tier === 'archive' ? 'false' : '',
    ].filter(Boolean).join(' AND ');
    const rows = this.q(
      `SELECT id, title, original_title, summary, source, source_url, left(published_at::text, 10) AS day,
              ${f.clusterId ? 'cluster_id' : 'NULL AS cluster_id'}, ${f.urlResolve ? `url_resolve->'countries'` : 'NULL'} AS countries
         FROM articles WHERE ${scope}`,
    ).then((raw) => facetRows(raw, fieldMatcher(conf?.rules || [], conf?.ignore)));
    this.facetCache.set(key, { at: Date.now(), rows });
    rows.catch(() => this.facetCache.delete(key));
    return rows;
  }

  /** 나라가 달린 공개 기사 */
  private async countryList(): Promise<CountryRow[]> {
    return this.flags.urlResolve ? (await this.facets()).filter((r) => r.countries.length) : [];
  }

  /** NEWS-ADDICT-9 ■5 가: 목록의 조건 — 분류 · 기간은 열로, 분야 · 나라는 번호로 거른다. */
  private async filtered(
    extra: FindOptionsWhere<Article>, kind: ArticleKind, tier: ArticleTier, f: ListFilter = {}, foreign?: boolean,
  ): Promise<FindOptionsWhere<Article>[]> {
    const x: FindOptionsWhere<Article> = { ...extra };
    // 주소의 분류와 거르기의 분류가 다르면 둘 다 맞는 글은 없다
    if (f.category) x.category = x.category && x.category !== f.category ? In([]) : f.category;
    if (f.from || f.to) {
      const ends = [f.from && MoreThanOrEqual(f.from), f.to && LessThanOrEqual(f.to)].filter(Boolean) as FindOperator<string>[];
      x.publishedAt = (ends.length > 1 ? And(...ends) : ends[0]) as any;
    }
    if (f.field || f.country) x.id = In(facetIds(await this.facets(kind, tier), f) || []);
    return foreign === undefined ? [this.where(x, kind, tier)] : this.byLang(x, foreign, kind, tier);
  }

  /** NEWS-ADDICT-9 ■5 가: 거른 목록의 줄에는 무엇으로 걸렸는지(분야 · 나라)를 함께 준다. */
  async withFacets<T extends { id: number }>(items: T[], kind: ArticleKind = 'article', tier: ArticleTier = 'publish') {
    if (!items.length) return items;
    // 표시는 덧붙이는 것이라, 못 읽었거나 방금 들어와 아직 없는 글은 빈 표시로 속이지 않고 그대로 둔다
    const at = new Map((await this.facets(kind, tier).catch(() => [] as CountryRow[])).map((r) => [r.id, r] as const));
    return items.map((a) => { const r = at.get(Number(a.id)); return r ? Object.assign(a, { fields: r.fields, countries: r.countries }) : a; });
  }

  /** NEWS-ADDICT-9 ■5 나: 나라별 목록의 줄에 요약 · 사진 · 말 · 분류를 채운다. */
  private async withArticleCells(rows: CountryRow[]) {
    const full = rows.length ? await this.decorate(await this.articleRepo.findBy({ id: In(rows.map((r) => r.id)) })) : [];
    const byId = new Map(full.map((a) => [Number(a.id), a]));
    return rows.map((r) => {
      const a = byId.get(r.id);
      return {
        ...r, summary: a?.summary ?? '', imageUrl: a?.imageUrl ?? null, category: a?.category ?? null,
        lang: a?.lang ?? null, isForeign: a?.isForeign ?? false, originalTitle: a?.originalTitle ?? null, publishedTs: a?.publishedTs ?? null,
      };
    });
  }

  /**
   * NEWS-ADDICT-9 ■5 다: 지난 날의 주요 뉴스 — 그날(KST) 끝까지 들어온 기사에서 대문과 같은 규칙으로 고른다.
   * 오늘이면 대문과 같은 셋. 모르는 날 · 앞날 · 재료가 없던 날이면 빈 목록.
   */
  private pastCache = new Map<string, { at: number; items: Promise<Decorated[]> }>();
  async getTopOfDay(day: string): Promise<{ day: string; first: string; last: string; items: Decorated[] }> {
    const last = kstDayRange(Date.now()).day;
    const out = (items: Decorated[]) => ({ day, first: TOP_PAST_FIRST, last, items });
    if (day === last) return out(await this.getTopNews());
    if (day < TOP_PAST_FIRST || day > last) return out([]);
    const had = this.pastCache.get(day);
    if (had && Date.now() - had.at < 6 * 3600 * 1000) return out(await had.items);
    if (this.pastCache.size > 120) this.pastCache.clear();
    const items = this.topAt(kstDayRange(Date.parse(`${day}T12:00:00+09:00`)).to);
    this.pastCache.set(day, { at: Date.now(), items });
    items.catch(() => this.pastCache.delete(day));
    return out(await items);
  }

  private async topAt(end: Date): Promise<Decorated[]> {
    const f = this.flags;
    const base = fieldProfile().top_rank;
    if (!base) return [];
    const from = new Date(end.getTime() - CLUSTER_COMPUTE_DAYS * 24 * 3600 * 1000);
    const ymd = (d: Date) => kstDayRange(d.getTime()).day;
    const rows = await this.q(
      `SELECT id, title, original_title, summary, source, source_url, published_at, category,
              ${f.publishedTs ? 'published_ts' : 'NULL AS published_ts'}, ${f.sourceGrade ? 'source_grade' : 'NULL AS source_grade'},
              ${f.clusterId ? 'cluster_id' : 'NULL AS cluster_id'}, ${f.urlResolve ? `url_resolve->'scale'->>'v'` : 'NULL'} AS scale
         FROM articles WHERE ${visibleSql(f)} AND created_at <= $1 AND published_at::text >= $2 AND published_at::text <= $3
        ORDER BY id DESC LIMIT 3000`,
      [end, ymd(from), ymd(end)],
    );
    const light = new Map<number, LightRow>(rows.map((r) => [Number(r.id), this.lightOf(r)]));
    const groups = new Map<string, LightRow[]>();
    for (const r of rows) if (r.cluster_id) (groups.get(String(r.cluster_id)) || groups.set(String(r.cluster_id), []).get(String(r.cluster_id))!).push(light.get(Number(r.id))!);
    const index = new Map<number, ClusterInfo>();
    for (const [clusterId, m] of groups) {
      if (m.length < 2) continue;
      const info: ClusterInfo = {
        clusterId, size: m.length, memberIds: [...m].sort((a, b) => a.ts - b.ts || a.id - b.id).map((x) => x.id),
        representativeId: pickRepresentative(m.map((x) => ({ id: x.id, title: x.title, ts: x.ts, grade: x.sourceGrade }))).id,
      };
      for (const x of m) index.set(x.id, info);
    }
    const pick = (national_only: typeof base.national_only) => rankTopWeighted(light, index, end.getTime(), { ...base, national_only, topic_words: topicTitleWords() }, national_only ? TOP_SPARE : 3).map((p) => p.id);
    // 사안의 크기를 적지 않던 때의 날은 고를 것이 없다 → 전국 매체 두 곳 이상이 다룬 소식에서(크기를 둘 자리가 없을 때의 규칙 그대로)
    let ids = pick(base.national_only);
    if (!ids.length && base.national_only === 'scale') ids = pick('outlets');
    const found = ids.length ? await this.decorate(await this.articleRepo.findBy({ id: In(ids) })) : [];
    return (await this.oneTopic(ids.map((id) => found.find((a) => Number(a.id) === id)).filter((a): a is Decorated => !!a))).slice(0, 3)
      .map((a) => Object.assign(a, { clusterSize: index.get(Number(a.id))?.size || 1, clusterMembers: membersOf(index.get(Number(a.id)) || null, Number(a.id), light) }));
  }

  /**
   * NEWS-ADDICT-9 ■5 마: 기사 한 편의 쪽 — 제목 · 매체 · 날짜 · 요약 · 원문 주소와 같은 분야의 다른 기사. 실린 글이 아니면 null.
   * 본문 전문은 주지 않는다.
   */
  async getArticlePage(id: number) {
    if (!Number.isSafeInteger(id) || id < 1 || id > 2147483647) return null;
    const a = await this.decorateOne(await this.articleRepo.findOne({ where: [this.where({ id }), this.where({ id }, 'broadcast')] }));
    if (!a) return null;
    const conf = fieldProfile().news_fields;
    const fields = fieldMatcher(conf?.rules || [], conf?.ignore)(a.title, a.summary || '');
    const st = await this.clusterState();
    const same = new Set([id, ...(st.index.get(id)?.memberIds || [])]);
    const pool = (await this.facets()).filter((r) => !same.has(r.id) && r.fields.some((x) => fields.includes(x)));
    const groups = new Set<string>();
    const near = pool.filter((r) => {
      const k = eventKey(r.id, st.index);
      return groups.has(k) ? false : !!groups.add(k);
    }).slice(0, 6);
    const rest = near.length ? [] : (await this.groupedPage(this.where({ category: a.category }), 1, 7)).items.filter((x) => !same.has(Number(x.id))).slice(0, 6);
    return {
      article: {
        id, title: a.title, originalTitle: a.isForeign ? a.originalTitle : null, source: a.source, sourceUrl: a.sourceUrl, publishedAt: a.publishedAt,
        summary: a.summary, imageUrl: a.imageUrl, category: a.category, lang: a.lang, isForeign: a.isForeign, sourceType: a.sourceType ?? null, fields,
      },
      others: near.length ? near.map(({ id: n, title, source, publishedAt }) => ({ id: n, title, source, publishedAt }))
        : rest.map((x) => ({ id: Number(x.id), title: x.title, source: x.source, publishedAt: x.publishedAt })),
    };
  }

  private countryPick(days: number, field?: string) {
    const known = (fieldProfile().news_fields?.rules || []).some((r) => r.key === field);
    return { since: sinceDay(kstDayRange(Date.now()).day, days), field: known ? field : undefined };
  }

  /**
   * NEWS-ADDICT-7 ■2: 대문 「분야별 기사」의 재료 — 최근 HOME_FIELD_DAYS 날의 국내 기사를 칸마다 나눈다(묶음 단위 · 새 것부터).
   * 칸 = 기사의 분야(나라별 화면과 같은 낱말) · policy 와 issue 칸은 기사의 분류. 분류 값은 고치지 않는다.
   */
  async getHomeFields() {
    const since = sinceDay(kstDayRange(Date.now()).day, HOME_FIELD_DAYS);
    const where = this.where({ publishedAt: MoreThanOrEqual(since) as any });
    const { items } = await this.groupedPage(where, 1, HOME_FIELD_TAKE);
    const prof = fieldProfile();
    const { news_fields: conf, home_policy: policy } = prof;
    const home = items.filter((a) => !a.isForeign);
    const docs = new Map(home.map((a) => [a, this.topicOf(a)]));
    const weight = topicWeights([...docs.values()]);
    this.topicSeen = { at: Date.now(), weight };
    return homeFieldLists(home, fieldMatcher(conf?.rules || [], conf?.ignore), categoryKeyFor, {
      policy, overseas: prof.overseas_korean?.words, recoveryWords: questionWords(prof),
      oneTopic: (list) => oneTopicEach(list, (a) => docs.get(a)!, weight),
    });
  }

  /** 나라마다 기사 수(많은 순) */
  async getCountries(days: number, field?: string) {
    const p = this.countryPick(days, field);
    return { days, field: p.field ?? '', since: p.since || null, countries: countryCounts(await this.countryList(), p) };
  }

  /** 한 나라의 기사(새 것부터 20건씩) · 모르는 부호면 null */
  async getCountry(iso3: string, days: number, field: string | undefined, page: number) {
    if (!Object.prototype.hasOwnProperty.call(COUNTRY_KO, iso3)) return null;
    const p = this.countryPick(days, field);
    const r = countryPage(await this.countryList(), iso3, p, page, 20);
    return { iso3, name: COUNTRY_KO[iso3], days, field: p.field ?? '', page, limit: 20, ...r, items: await this.withArticleCells(r.items) };
  }

  /** 묶음 한 개(■3): id = 묶음 열쇠(cluster_id) 또는 묶음 안 아무 기사 id. 대표 + 매체 목록. */
  async getCluster(id: number) {
    const st = await this.clusterState();
    let info: ClusterInfo | null = st.index.get(id) || null;
    if (!info) {
      for (const v of st.index.values()) if (v.clusterId === String(id)) { info = v; break; }
    }
    const repId = info && info.size > 1 ? info.representativeId : id;
    const rep = await this.getOne(repId);
    if (!rep) return null;
    const light = info && info.size > 1
      ? info.memberIds.map((m) => st.light.get(m)).filter((r): r is LightRow => !!r)
      : [];
    // NEWS-Q4 ■3: 기사마다 같은 사건으로 본 근거(jaccard·noun·entity · 가장 이른 기사 = seed). 화면은 쓰지 않음.
    const rules = await this.memberRules(light.map((m) => m.id)).catch(() => new Map<number, string>());
    const members = light.map((m) => ({ ...m, source: m.outlet || m.source, rule: rules.get(m.id) ?? null }));
    return {
      clusterId: info && info.size > 1 ? info.clusterId : null,
      clusterSize: info?.size || 1,
      representative: rep,
      members,
      mode: st.mode,
    };
  }

  /** 묶음 기사들의 근거(묶음 하나 · 작은 읽기). */
  private async memberRules(ids: number[]): Promise<Map<number, string>> {
    if (ids.length < 2) return new Map();
    const prof = fieldProfile();
    const rows: any[] = await this.q(
      `SELECT id, title, original_title, summary, teaser, published_at,
              ${this.flags.publishedTs ? 'published_ts' : 'NULL AS published_ts'}
         FROM articles WHERE id = ANY($1::int[])`,
      [ids],
    );
    return clusterRules(
      rows.map((r) => ({
        id: Number(r.id), title: r.title, altTitle: r.original_title,
        lead: leadOf(r.summary || r.teaser), para: paraOf(r.summary || r.teaser),
        ts: docTs(r.published_ts, r.published_at),
      })),
      { fieldStopwords: prof.keywords.dup_stopwords, ignoreLeads: [prof.prompts.fallback_summary_line] },
    );
  }

  // 기사 상세 (종류·층 무관 · soft 삭제는 숨김)
  async getOne(id: number) {
    const where: FindOptionsWhere<Article> = { id, blocked: false };
    if (this.flags.deletedAt) where.deletedAt = IsNull();
    // NEWS-ADDICT-7 ■1: 판정을 기다리는 줄은 번호로 바로 열어도 보이지 않는다
    if (this.flags.tier) where.id = And(Equal(id), notPending());
    return this.decorateOne(await this.articleRepo.findOne({ where }));
  }
}
