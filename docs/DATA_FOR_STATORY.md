# 기사 표를 읽는 법 — Statory 용

> **이 꼴(칸 이름 · JSON 의 열쇠 · 값)을 바꿀 때는 이 문서를 함께 고친다.**
> 지은 때: 2026-12-28(NEWS-ADDICT-6 ■1). 수는 이날 새벽 01시쯤(KST) 읽기만 해서 센 값이다.

표 이름은 `articles`(Postgres) 하나다. 줄 하나가 기사 하나다. Statory 는 읽기만 한다. 접속 값은 여기 적지 않는다.

## 1. 한눈에

| 알고 싶은 것 | 칸 | 꼴 | 비어 있을 때의 뜻 |
|---|---|---|---|
| 분야(중독뉴스 분류) | `category` | 글. 지금 쓰는 값 다섯: `중독정책` · `알코올·약물중독` · `도박중독` · `게임·디지털중독` · `중독사회와 회복` | 비지 않는다 |
| 어느 나라 일인가 | `url_resolve -> 'countries'` | JSON 목록 · ISO3 대문자 · 0~3개 (`["PHL","KOR"]`) | 아래 3번 |
| 사안의 크기 | `url_resolve -> 'scale' ->> 'v'` | `national`(전국 사안) · `regional`(지역 사안) · `notice`(기관 알림) | 아래 4번 |
| 크기의 까닭 | `url_resolve -> 'scale' ->> 'why'` | 한국어 한 줄 | 〃 |
| 요약 | `summary` | 한국어 글(해외 기사도 한국어) | 아래 5번 |
| 실림 · 보관 | `tier` | `publish`(실림) · `archive`(보관) | 비지 않는다 |
| 보관한 까닭 | `archive_reason` | 글(아래 6번) | 실린 기사이거나, 2027-01-02 저녁 전에 보관한 기사 |
| 둘째 수집기가 넣은 줄 | `raw_body` · `published_ts` · `source_grade` | **셋이 모두 NULL** | 아래 7번 |
| 해외 매체인가 | `is_foreign` | 참/거짓. 원문이 한국어가 아니면 참(둘째 수집기의 줄에서는 믿을 수 없다 — 한국 기사가 참으로 든 것이 있다) | — |
| 방송인가 | `source_type = 'broadcast'` | 글 | NULL 이면 기사로 친다 |
| 보도일 | `published_at` | 날짜 | 비지 않는다. `2026-01-01` 은 날짜를 모를 때 들어간 값인 것이 많다 |
| 들어온 때 | `created_at` | 시각(UTC 로 저장) | 비지 않는다 |
| 같은 소식 | `cluster_id` · `cluster_size` | 글 · 수. `cluster_id` 가 같으면 같은 소식 | NULL = 묶지 않은 기사 |

`url_resolve` 는 원래 구글뉴스 주소를 푼 기록을 두는 JSON 칸이다(`status` · `at` · `attempts`). 새 칸을 만들지 않으려고 `countries` 와 `scale` 을 여기 함께 둔다. 그래서 `url_resolve` 가 있어도 `countries` · `scale` 이 없을 수 있다.

## 2. 분야

- `category` 는 기사 한 편에 하나다. 술 · 담배 · 약물은 갈리지 않는다(담배 기사는 대부분 `중독정책`). 곳간 분야와의 대응은 `docs/FIELD_MAP_STORE.md`.
- 옛 값이 남아 있다: `시사 이슈` 203 · `AI 관련 정책과 중독` 31 · `AI중독` 2 · `공동체` 1.
- 국가별 중독뉴스의 단추(술 · 담배 · 약물 · 도박 · 게임·디지털)는 **표에 없다**. 읽을 때 제목의 낱말로 가르고, 제목에 없으면 요약에서 가장 많이 나온 것으로 한다. 낱말은 `backend/data/field_profiles/addiction.json` 의 `news_fields`, 셈은 `backend/src/articles/country_view.ts` 의 `fieldMatcher`.

## 3. 어느 나라 일인가 — `url_resolve -> 'countries'`

- 매체의 나라가 아니라 **일이 벌어진 나라**다. 한국 신문이 쓴 필리핀 기사는 `["PHL"]`.
- 두 가지 빈 것을 가른다:
  - `[]` — 물었고, 한 나라로 정할 수 없다는 답(나라가 드러나지 않음 · 네 나라 이상 · 국제기구의 일).
  - 열쇠가 없음 — **묻지 않았거나 답을 못 받음**. 「나라 없음」으로 세지 않는다.
- 같은 소식의 둘째 기사부터는 모델에 묻지 않아 열쇠가 없다. 같은 `cluster_id` 에서 값이 있는 기사의 나라를 따른다(우리 화면도 읽을 때 그렇게 한다 — 표에는 적지 않는다).
- 채운 범위: 실린 기사만 채웠다. 국내 매체는 보도일 2026-06-30 부터 · 해외 매체는 전부 · 방송은 없음 · 둘째 수집기의 줄은 없음. 보관된 기사에는 2026-12-27 정오 수집부터 붙는다. 값이 있는 줄 3,818.
- `lang` 은 2027-01-02 저녁 전에 들어온 줄에서는 로마자 글이 모두 `en` 이다(스페인어 · 포르투갈어 매체도). 공개 API 는 읽을 때 바로잡아 준다(`backend/src/crawler/lang_detect.ts`).
- `region` 은 매체의 지역이다. 나라로 쓰지 않는다(`KR` · `kr` 처럼 꼴도 섞여 있다).

## 4. 사안의 크기 — `url_resolve -> 'scale'`

- `{"v": "national", "why": "…"}`. 2026-12-27 정오 수집부터 새 기사에 붙는다.
- 앞 기사는 일부만 있다: 국내는 보도일 12-20 무렵부터, 해외 매체의 실린 기사는 11-29 부터. 값이 있는 줄 280. **그 앞은 비어 있는 것이 정상이다.**
- 같은 소식 안에서는 값이 있는 기사들의 다수를 따른다. 수가 같으면 `notice` → `regional` → `national` 차례로 앞의 것(`backend/src/crawler/article_scale.ts` 의 `groupScale`).
- 사람이 읽은 답과 맞은 비율: 새로 뽑은 60건에서 53건(88.3%). 같은 글을 두 번 물으면 60건에 6~10건은 답이 달라진다. 낱낱의 값보다 모아서 쓰는 데 맞다.

## 5. 요약 — `summary`

- 빈 글(`''`)일 수 있다. 같은 소식의 둘째 기사는 모델의 요약이 아니라 **원문 앞부분**이다.
- 저장된 글에는 「원문이 끊겨 있다」 같은 문장이 남아 있는 것이 있다. 우리 화면과 공개 API 는 마지막 문장에 「원문」과 「끊겨 · 잘려 · 누락」이 함께 있으면 그 문장을 빼고 보인다(`backend/src/articles/shown_summary.ts`). 표를 바로 읽으면 빼지 않은 글이 나온다.
- 본문은 `raw_body` 다. 앞부분만 있는 기사가 있다(본문이 있는 3,094줄 가운데 169줄이 1,200자 언저리에서 끝난다).

## 6. 실림과 보관 — `tier`

- 사이트에 보이는 기사: `tier = 'publish' AND blocked = false AND deleted_at IS NULL`.
- `archive` 는 관문에서 사건 · 사고이거나 확신이 낮다고 본 기사다. 사이트에는 나오지 않는다. 지운 것이 아니다.
- 거부한 기사는 이 표에 없다(`rejected_articles` 표).
- 보관한 까닭 `archive_reason`(2027-01-02 에 더한 열): 그 뒤에 새로 보관한 줄에만 적는다. 앞서 보관한 1,600여 줄은 비어 있다(채우지 않는다).

| 값 | 뜻 |
|---|---|
| `is_incident` · `keyword_incident` | 사건 · 사고 기사(판정 · 낱말) |
| `low_confidence` 처럼 `confidence` 가 든 값 | 확신이 낮음 |
| `cluster:…` | 같은 소식의 대표 기사가 보관되어 함께 보관. 뒤는 대표의 까닭이거나 `#대표의 id` |
| `old_dated` | 보도일이 너무 오래됨 |
| `keyword_…` | 낱말만 스친 기사 |
| `spam_publisher` · `lawyer_referral` · `work_review` · `not_addiction_drunk_driving` | 싣지 않기로 정한 출처 · 변호사 알선 홍보 · 업무 후기형 · 음주운전 단속 |
| `broadcast:clip` 처럼 `broadcast:` 로 시작 | 방송의 예고 · 클립, 또는 중독이 일부만 나오는 편 |
| 그 밖의 영문 낱말 | 판정 규칙의 이름 그대로(`backend/src/crawler/tier.ts` · `second_intake.ts`) |
- 지금: 실림 5,890 · 보관 1,510 · 모두 7,400(방송 포함).

## 7. 둘째 수집기가 넣은 901건

기록에 없는 둘째 수집기가 아홉 날(10-23 · 11-19 · 11-20 · 11-25 · 11-26 · 11-27 · 11-28 · 12-03 · 12-13)에 넣은 줄이다. 관문을 거친 흔적이 없고, 중독과 상관없는 기사가 섞여 있다.

```sql
-- 둘째 수집기의 줄(2026-12-28 에 표 전체에서 901줄 · 날짜와 시각으로 가린 901줄과 하나도 다르지 않음)
raw_body IS NULL AND published_ts IS NULL AND source_grade IS NULL
  AND created_at < '2026-12-28T00:00:00+09:00'   -- 2027-01-01 에 더함(아래)
```

- 2026-12-31 과 2027-01-01 에 같은 수집기가 175줄을 더 넣었다. 이 줄들은 901건이 아니다. `judge_status` 로 가른다: `intake_passed`(판정을 통과 · 실림) · `intake_archived`(보관). 비어 있으면 판정을 기다리는 줄이고 사이트에는 나오지 않는다.
- `origin = 'statory'` 로 가르면 안 된다. 901건 가운데 570건만 그렇고, 이 값이 있는 줄은 표 전체에 1,074건이다.
- 이 줄들에는 아무 값도 쓰지 않는다. 셀 때는 빼는 것을 권한다.

## 8. 읽기 보기

```sql
SELECT id, title, source, is_foreign, category, published_at,
       url_resolve -> 'countries'      AS countries,
       url_resolve -> 'scale' ->> 'v'  AS scale,
       cluster_id, summary
  FROM articles
 WHERE tier = 'publish' AND blocked = false AND deleted_at IS NULL
   AND (source_type IS NULL OR source_type <> 'broadcast')
   AND NOT (raw_body IS NULL AND published_ts IS NULL AND source_grade IS NULL
            AND judge_status IS DISTINCT FROM 'intake_passed')
 ORDER BY published_at DESC, id DESC;

-- 필리핀 일을 다룬 기사
 ... AND url_resolve -> 'countries' @> '["PHL"]'::jsonb
```

## 9. 보기 줄 셋(실제 줄 · 긴 글은 …로 줄임)

해외 매체 · 값이 모두 있음:

```json
{"id": 9228, "title": "네덜란드 청소년, 베이핑 끊으려 전문 도움 요청 역대 최다", "source": "NL Times",
 "source_type": "aggregator", "origin": "crawler", "is_foreign": true, "lang": "en", "region": "global",
 "category": "중독정책", "tier": "publish", "published_at": "2026-12-26", "published_ts": "2026-12-26T17:40:00Z",
 "source_grade": "press", "cluster_id": "9228", "cluster_size": 1,
 "url_resolve": {"at": "2026-12-27T03:05:19.590Z", "status": "ok", "attempts": 1, "countries": ["NLD"],
                 "scale": {"v": "national", "why": "네덜란드 전국 청소년 치료 통계"}},
 "summary": "2026년 네덜란드에서 12~23세 청소년·청년 최소 934명이 베이핑 중독을 끊기 위해 …"}
```

국내 · 같은 소식의 둘째 기사(나라와 크기를 묻지 않음 → `cluster_id` 9223 의 값을 따른다):

```json
{"id": 9224, "title": "약물 중독위험 청소년, 우울감 호소 많아…42% 식욕억제제 경험 - news.sbs.co.kr", "source": "news.sbs.co.kr",
 "source_type": "aggregator", "origin": "crawler", "is_foreign": false, "lang": "ko", "region": "kr",
 "category": "알코올·약물중독", "tier": "publish", "published_at": "2026-12-27", "published_ts": "2026-12-27T00:49:02Z",
 "source_grade": "aggregator", "cluster_id": "9223", "cluster_size": 2,
 "url_resolve": {"at": "2026-12-27T03:01:41.909Z", "status": "pending", "attempts": 1},
 "summary": "▲ 식욕억제제 (자료화면). 습관적으로 약물을 사용하는 청소년 가운데 …"}
```

둘째 수집기의 줄(세 칸이 모두 NULL):

```json
{"id":6128,"title":"연수구, 중독 재활부터 사회 복귀까지 지원 성과로 보건복지부 장관 표창","source":"Google News",
 "source_type":"aggregator","origin":"statory","is_foreign":true,"lang":"en","region":"KR",
 "category":"중독사회와 회복","tier":"publish","published_at":"2026-01-01",
 "published_ts":null,"source_grade":null,"raw_body":null,"cluster_id":null,"cluster_size":1,
 "url_resolve":null,"summary":"인천 연수구가 중독 재활과 사회 복귀를 아우르는 지원 체계를 운영한 성과…"}
```
