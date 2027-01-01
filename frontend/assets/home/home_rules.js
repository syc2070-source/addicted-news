// NEWS-ADDICT-4 ■3 ■4 ■5 · NEWS-ADDICT-6 ■4 ■5 — 대문의 분야별 기사 · 방송 · 해외 뉴스를 고르는 규칙(순수 함수 · 화면 없음 · 시계를 읽지 않는다).
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.HomeRules = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var DAY = 86400000;

  function ymd(a) {
    return String((a && a.publishedAt) || '').slice(0, 10);
  }
  /** 같은 사안의 열쇠: 묶음이 있으면 묶음, 없으면 그 기사. */
  function eventKey(a) {
    return a.clusterId ? 'c' + a.clusterId : 'a' + a.id;
  }
  function keysOf(list) {
    var seen = {};
    (list || []).forEach(function (a) {
      seen[eventKey(a)] = 1;
      seen['a' + a.id] = 1;
    });
    return seen;
  }
  function has(seen, a) {
    return !!(seen[eventKey(a)] || seen['a' + a.id]);
  }
  function mark(seen, a) {
    seen[eventKey(a)] = 1;
    seen['a' + a.id] = 1;
  }
  function byDay(a, b) {
    return ymd(b).localeCompare(ymd(a));
  }

  /** 그 소식의 가장 새 날: 보이는 기사와 같은 소식 기사들 가운데 가장 늦은 보도일 */
  function newest(a) {
    return (a.clusterMembers || []).reduce(function (d, m) { return ymd(m) > d ? ymd(m) : d; }, ymd(a));
  }
  /** 사안의 차례: 전국 → 지역 → 기관 알림. 값이 없는 것은 앞세우지 않는다(기관 알림과 같은 차례). */
  var RANK = { national: 0, regional: 1 };
  function rankOf(a) {
    return Object.prototype.hasOwnProperty.call(RANK, a.scale) ? RANK[a.scale] : 2;
  }
  function byScale(a, b) {
    return rankOf(a) - rankOf(b) || byDay(a, b);
  }

  /**
   * 분야마다 take 건 — 국내 매체 기사만(NEWS-ADDICT-6 ■5). lists = [{ key, items(null = 못 읽음) }] · top = 주요 뉴스 · today = 'YYYY-MM-DD'.
   *  · 최근 days 날(오늘 포함 · 기본 7)에 새 국내 기사가 없으면 14일로 넓히고(NEWS-ADDICT-7 ■2), 그래도 없으면 rows 가 비고 quiet = true. 새 기사인지는 그 소식의 가장 새 날로 본다.
   *  · 차례: 전국 사안 → 지역 사안 → 기관 알림(값 없는 것도 여기), 그 안에서 새 것부터. 그 기간의 것이 모자라면 그 앞의 것으로 채운다.
   *  · 주요 뉴스에 나온 것은 빼되, 그것뿐인 분야는 그것을 보인다. 같은 사안은 분야끼리도 한 번만.
   * 돌려주는 seen = 보인 것(해외 칸이 뺀다).
   */
  function pickFields(lists, top, today, take, days) {
    var n = take || 3;
    var from = new Date(Date.parse(today + 'T00:00:00Z') - ((days || 7) - 1) * DAY).toISOString().slice(0, 10);
    var topSeen = keysOf(top);
    var seen = {};
    var wide = new Date(Date.parse(today + 'T00:00:00Z') - 13 * DAY).toISOString().slice(0, 10);
    var pick = function (f) {
      if (!f.items) return { key: f.key, failed: true, quiet: false, rows: [] };
      var home = f.items.filter(function (a) { return !a.isForeign; });
      var fresh = home.filter(function (a) { return newest(a) >= from; }).sort(byScale);
      if (!fresh.length) fresh = home.filter(function (a) { return newest(a) >= wide; }).sort(byScale);
      if (!fresh.length) return { key: f.key, failed: false, quiet: true, rows: [] };
      var rows = [];
      var add = function (list) {
        list.forEach(function (a) {
          if (rows.length >= n || has(seen, a)) return;
          mark(seen, a);
          rows.push(a);
        });
      };
      var rest = function (list) { return list.filter(function (a) { return !has(topSeen, a); }); };
      add(rest(fresh));
      if (!rows.length) add(fresh);
      if (rows.length) add(rest(home.filter(function (a) { return newest(a) < from; }).sort(byDay)));
      return { key: f.key, failed: false, quiet: false, rows: rows.sort(byScale) };
    };
    // after = 다른 칸을 다 고른 뒤에 고르는 칸(중독정책 — 다른 칸에 오르지 않은 것만). 돌려주는 차례는 lists 그대로.
    var fields = [];
    [false, true].forEach(function (after) {
      lists.forEach(function (f, i) { if (!!f.after === after) fields[i] = pick(f); });
    });
    return { fields: fields, seen: seen };
  }

  /** 해외 최신: 해외 매체 기사의 새 것부터 take 건. 위에서 보인 것 · 기관 알림은 빼고, 같은 매체는 한 건만(NEWS-ADDICT-6 ■4). */
  function pickWorld(items, top, seen, take) {
    var topSeen = keysOf(top);
    var outlets = {};
    return (items || []).filter(function (a) {
      var outlet = 's' + String(a.source || '').trim().toLowerCase();
      if (!a.isForeign || a.scale === 'notice' || has(topSeen, a) || has(seen || {}, a) || outlets[outlet]) return false;
      outlets[outlet] = 1;
      return true;
    }).slice(0, take || 6);
  }

  var FULL = /\[\s*(full|풀\s*영상|풀\s*버전|실시간)\s*\]/i;
  /** 원래 방송된 날(없으면 올라온 날). */
  function airedDay(a) {
    return String(a.airedOn || a.publishedAt || '').slice(0, 10);
  }
  /**
   * 같은 방송(episodeKey)은 한 편으로. 보일 영상 = 전체 영상 → 그림이 있는 것 → 먼저 들어온 것. others = 같은 방송의 다른 영상.
   * 차례 = 원래 방송된 날(새 것부터).
   */
  function foldEpisodes(items) {
    var order = [];
    var by = {};
    (items || []).forEach(function (a) {
      var k = a.episodeKey || 'v' + a.id;
      if (!by[k]) { by[k] = []; order.push(k); }
      by[k].push(a);
    });
    return order.map(function (k) {
      var g = by[k].slice().sort(function (a, b) {
        return Number(FULL.test(b.title || '')) - Number(FULL.test(a.title || '')) ||
          Number(!!b.imageUrl) - Number(!!a.imageUrl) || Number(a.id) - Number(b.id);
      });
      return { key: k, day: airedDay(g[0]), main: g[0], others: g.slice(1) };
    }).sort(function (a, b) { return b.day.localeCompare(a.day) || Number(b.main.id) - Number(a.main.id); });
  }

  return { pickFields: pickFields, pickWorld: pickWorld, foldEpisodes: foldEpisodes, eventKey: eventKey, airedDay: airedDay };
});
