// backend/src/articles/articles.controller.ts
import { BadRequestException, Controller, Get, NotFoundException, Param, Query } from '@nestjs/common';
import { ArticlesService, kstDayRange, parseForeign, parseKind, parseTier } from './articles.service';
import { parseGroup } from './cluster_view';
import { parseDays } from './country_view';
import { FilterQuery, ListFilter, parseFilter } from './list_filter';

// 목록·검색은 기본 기사만 · ?kind=broadcast 면 방송만(NEWS-Q1 ■4ⓓ)
// 기본 publish 층만 · ?tier=archive 면 보관만(NEWS-Q2 ■6). 응답 칸 isFresh·publishedTs(■7).
// NEWS-Q3 ■3: 목록은 기본 사건 묶음 단위(?group=cluster) — 대표 1건 + clusterMembers(같은 소식) ·
//   ?group=none 은 옛 꼴(한 기사 한 줄 · 랩·Statory 입구용). 응답 칸 clusterId·clusterSize·representative.
// NEWS-ADDICT-9 ■5 가: 목록 · 분류 · 검색에 거르기 — ?field=(분야) ?category=(분류) ?country=(ISO3) ?days= ?from= ?to=(YYYY-MM-DD).
//   함께 쓰면 모두 맞는 글만 · 모르는 값은 400 · 거른 목록의 줄에는 fields · countries 칸이 붙는다.
//   Statory LT15 입구는 묶음 = 이슈 단위로 읽는다(GET /articles/cluster/:id 로 매체 목록).
@Controller('articles')
export class ArticlesController {
  constructor(private readonly articlesService: ArticlesService) {}

  private filterOf({ field, category, country, days, from, to }: FilterQuery): ListFilter {
    return parseFilter({ field, category, country, days, from, to }, kstDayRange(Date.now()).day);
  }

  /** 분야 · 나라로 거른 목록에는 그 칸을 붙인다 */
  private async shown<T extends { id: number }>(items: T[], f: ListFilter, kind?: string, tier?: string): Promise<T[]> {
    return Object.keys(f).length ? this.articlesService.withFacets(items, parseKind(kind), parseTier(tier)) : items;
  }

  // 최신 기사 (limit 개)
  @Get('latest')
  async getLatest(@Query('limit') limit?: string, @Query('kind') kind?: string, @Query('tier') tier?: string, @Query('group') group?: string, @Query() q: FilterQuery = {}) {
    const f = this.filterOf(q);
    return this.shown(await this.articlesService.getLatest(Number(limit) || 50, parseKind(kind), parseTier(tier), parseGroup(group), f), f, kind, tier);
  }

  // 대문 큰 수 — 가장 늦은 수집 날(KST)의 기사 · 방송 · 세계 수(NEWS-Q24 ■3 · 숫자만)
  @Get('today-counts')
  getTodayCounts() {
    return this.articlesService.getTodayCounts();
  }

  // 대문 「오늘 들어온 소식」 칸을 누르면 펼칠 목록 — today-counts 와 같은 날 · 같은 조건(NEWS-ADDICT-2 ■4)
  @Get('today-list')
  getTodayList() {
    return this.articlesService.getTodayList();
  }

  // TOP 뉴스 — 72시간 안 가장 많은 매체가 다룬 묶음(NEWS-Q3 ■2) · 없으면 7일(topWindow)
  @Get('top')
  getTopNews() {
    return this.articlesService.getTopNews();
  }

  // 지난 날의 주요 뉴스(NEWS-ADDICT-9 ■5 다) — ?date=YYYY-MM-DD · { day, first, last, items }
  @Get('top-past')
  getTopPast(@Query('date') date?: string) {
    const last = kstDayRange(Date.now()).day;
    const f = parseFilter({ from: date || last }, last);
    return this.articlesService.getTopOfDay(f.from!);
  }

  // 기획기사 (isFeature=true인 기사)
  @Get('featured')
  getFeatured() {
    return this.articlesService.getFeatured();
  }

  // 라파뉴스 (isRapha=true인 기사)
  @Get('rapha')
  getRaphaNews() {
    return this.articlesService.getRaphaNews();
  }

  // 이슈 (isIssue=true인 기사 · 없으면 묶음 단위 최신)
  @Get('issue')
  getIssueNews(@Query('limit') limit?: string, @Query('group') group?: string) {
    return this.articlesService.getIssueNews(Number(limit) || 5, parseGroup(group));
  }

  // 사건 묶음 하나 — 대표 + 매체별 제목·시각·원문(NEWS-Q3 ■3)
  @Get('cluster/:id')
  async getCluster(@Param('id') id: string) {
    const c = await this.articlesService.getCluster(Number(id));
    if (!c) throw new NotFoundException();
    return c;
  }

  // 대문 「분야별 기사」의 재료(NEWS-ADDICT-7 ■2) — { policy, alcohol, gambling, game, issue } 마다 국내 기사 목록
  @Get('home-fields')
  getHomeFields() {
    return this.articlesService.getHomeFields();
  }

  // 카테고리별 기사 (최신 페이지)
  @Get('category/:key')
  async getByCategory(
    @Param('key') key: string,
    @Query('limit') limit?: string,
    @Query('kind') kind?: string,
    @Query('tier') tier?: string,
    @Query('group') group?: string,
    @Query('foreign') foreign?: string,
    @Query() q: FilterQuery = {},
  ) {
    const f = this.filterOf(q);
    return this.shown(await this.articlesService.getByCategory(key, Number(limit) || 20, parseKind(kind), parseTier(tier), parseGroup(group), parseForeign(foreign), f), f, kind, tier);
  }

  // 카테고리별 기사 (페이징)
  @Get('category/:key/paged')
  async getByCategoryPaged(
    @Param('key') key: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('kind') kind?: string,
    @Query('tier') tier?: string,
    @Query('group') group?: string,
    @Query() q: FilterQuery = {},
  ) {
    const f = this.filterOf(q);
    const r = await this.articlesService.getByCategoryPaged(
      key,
      Number(page) || 1,
      Number(limit) || 20,
      parseKind(kind),
      parseTier(tier),
      parseGroup(group),
      f,
    );
    return { ...r, items: await this.shown(r.items, f, kind, tier) };
  }

  // 기사 검색
  @Get('search')
  async search(
    @Query('q') q: string,
    @Query('limit') limit?: string,
    @Query('kind') kind?: string,
    @Query('tier') tier?: string,
    @Query('group') group?: string,
    @Query() query: FilterQuery = {},
  ) {
    if (q !== undefined && typeof q !== 'string') throw new BadRequestException('q');
    const f = this.filterOf(query);
    return this.shown(await this.articlesService.search(q, Number(limit) || 20, parseKind(kind), parseTier(tier), parseGroup(group), f), f, kind, tier);
  }

  // 최신 페이지 (페이징) — 기본 묶음 단위 · ?group=none 옛 꼴
  @Get('latest-paged')
  async getLatestPaged(
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('kind') kind?: string,
    @Query('tier') tier?: string,
    @Query('group') group?: string,
    @Query('foreign') foreign?: string,
    @Query() q: FilterQuery = {},
  ) {
    const f = this.filterOf(q);
    const r = await this.articlesService.getLatestPaged(
      Number(page) || 1,
      Number(limit) || 20,
      parseKind(kind),
      parseTier(tier),
      parseGroup(group),
      parseForeign(foreign),
      f,
    );
    return { ...r, items: await this.shown(r.items, f, kind, tier) };
  }

  // 나라마다 기사 수(NEWS-ADDICT-5 ■3) — ?days=30|90|0(전체) · ?field=분야 열쇠
  @Get('countries')
  getCountries(@Query('days') days?: string, @Query('field') field?: string) {
    return this.articlesService.getCountries(parseDays(days), field);
  }

  // 한 나라의 기사 — 새 것부터 20건씩
  @Get('country/:iso3')
  async getCountry(@Param('iso3') iso3: string, @Query('days') days?: string, @Query('field') field?: string, @Query('page') page?: string) {
    const r = await this.articlesService.getCountry(iso3.toUpperCase(), parseDays(days), field, Math.max(1, Math.floor(Number(page)) || 1));
    if (!r) throw new NotFoundException();
    return r;
  }

  // 기사 한 편의 쪽(NEWS-ADDICT-9 ■5 마) — { article, others } · 실린 글만
  @Get(':id/page')
  async getPage(@Param('id') id: string) {
    const r = await this.articlesService.getArticlePage(Number(id));
    if (!r) throw new NotFoundException();
    return r;
  }

  // 기사 상세
  @Get(':id')
  getOne(@Param('id') id: string) {
    return this.articlesService.getOne(Number(id));
  }
}
