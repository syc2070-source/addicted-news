// NEWS-ADDICT-2 ■4 — 대문 「오늘 들어온 소식」 칸과 펼친 목록의 규칙(순수 함수 · 화면 없음 · 시계를 읽지 않는다).
// 칸의 수와 펼친 목록의 건수는 같은 응답(/articles/today-list)의 같은 목록에서 나온다 → 어긋날 수 없다.
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.TodayRules = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var KEYS = ['articles', 'broadcasts', 'world'];

  /** 「2026-12-26」 → 「12월 26일」. 읽히지 않으면 ''. */
  function monthDay(day) {
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(day || ''));
    return m ? Number(m[2]) + '월 ' + Number(m[3]) + '일' : '';
  }

  function rows(list) {
    return (Array.isArray(list) ? list : []).map(function (a) {
      return {
        id: a.id,
        title: String(a.title || ''),
        summary: String(a.summary || ''),
        source: String(a.source || ''),
        sourceUrl: String(a.sourceUrl || ''),
        date: String(a.publishedAt || '').slice(0, 10),
      };
    });
  }

  /**
   * 세 칸. list = /articles/today-list 응답(없으면 null) · counts = /articles/today-counts 응답(없으면 null).
   * 목록 응답이 있으면 수 = 목록의 길이(펼칠 수 있음). 없으면 옛 수만 보인다(펼칠 수 없음).
   */
  function tiles(list, counts) {
    return KEYS.map(function (key) {
      var b = list && list[key];
      if (b && Array.isArray(b.items)) {
        var items = rows(b.items);
        return { key: key, count: items.length, week: weekOf(list, key), canOpen: true, items: items, latestDay: b.latestDay || null, latest: rows(b.latest) };
      }
      return { key: key, count: Number(counts && counts[key]) || 0, week: null, canOpen: false, items: [], latestDay: null, latest: [] };
    });
  }

  /** 최근 7일 수(응답의 week 칸) — 없거나 수가 아니면 null(그러면 화면에 적지 않는다). */
  function weekOf(list, key) {
    var w = list && list.week;
    var n = w ? Number(w[key]) : NaN;
    return isFinite(n) && n >= 0 ? n : null;
  }

  /** 칸의 수 줄: 「오늘 0편 · 최근 7일 23편」. 7일 수가 없으면 앞 마디만. when = 「오늘」 또는 「12월 25일」. */
  function countLine(tile, when, unit) {
    var head = when + ' ' + tile.count + unit;
    return tile.week == null ? head : head + ' · 최근 7일 ' + tile.week + unit;
  }

  /** 펼친 자리에 보일 것: 그날 목록(있으면) 또는 「없음 + 가장 최근 다섯 건」. */
  function panel(tile) {
    if (tile.items.length) return { empty: false, rows: tile.items, latestDay: null };
    return { empty: true, rows: tile.latest.slice(0, 5), latestDay: tile.latestDay };
  }

  /** 응답의 날(없으면 옛 수 응답의 날). */
  function dayOf(list, counts) {
    return (list && list.day) || (counts && counts.day) || null;
  }

  return { KEYS: KEYS, monthDay: monthDay, tiles: tiles, panel: panel, dayOf: dayOf, weekOf: weekOf, countLine: countLine };
});
