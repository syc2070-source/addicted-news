// NEWS-ADDICT-1 ■5 · ADDICT-2 ■3 — 나라별 페이지의 규칙(순수 함수 · 화면 없음 · LLM 0).
// 브라우저에서는 window.CountryRules, 시험(backend jest)에서는 require 로 같은 파일을 읽는다.
// 자료 = /data/ 의 나라별 지표 파일 하나. 값은 고치지 않고 보이기만 한다. 화면 글에는 파일 이름 · 작업 말을 쓰지 않는다(ADDICT-2 ■3).
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.CountryRules = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var CONTRACT = 'addict_store_export_v1';
  // 분야 다섯 · 영역 넷(파일의 fields · layers 차례 그대로) → 화면 이름
  var FIELD_KO = { alcohol: '술', tobacco: '담배', drugs: '약물', gambling: '도박', gaming: '게임·디지털' };
  var LAYER_KO = { supply: '공급', use: '사용', harm: '피해', policy: '정책' };
  var NO_VALUE = '공식 수 없음';
  var NO_YEAR = '해 없음';
  var NO_CONTINENT = '대륙 표기 없음';
  // 「대상」 글이 이 말로 시작하면 나라 전체가 아니라 일부(업종 하나 · 주 하나)만 잰 값이다 → 값 옆에 이 말을 보인다
  var PARTIAL = '일부만 잰 값';
  // 법적 지위 다섯 갈래와 색(중독사회 사이트와 같은 값 · 색만으로 가르지 않게 범례와 안내 글에 갈래 이름이 함께 나온다)
  var STATUS = [['허용', '#1baf7a'], ['면허제', '#2a78d6'], ['국영 독점', '#c44a8a'], ['금지', '#eb6834'], ['규정 없음', '#8a8f96']];

  /** 파일이 약속한 꼴인가(아니면 까닭 글). */
  function checkExport(j) {
    if (!j || typeof j !== 'object') return '파일이 비었음';
    if (j.contract !== CONTRACT) return '자료 형식이 다름';
    if (!Array.isArray(j.fields) || !Array.isArray(j.layers) || !Array.isArray(j.countries)) return '자료 형식이 다름';
    return '';
  }

  function fieldName(f) { return FIELD_KO[f] || String(f); }
  function layerName(l) { return LAYER_KO[l] || String(l); }

  /** 나라 이름: 한국어 → 영어 → ISO3(빈 이름을 지어내지 않는다). */
  function countryName(c) {
    return String((c && (c.name_ko || c.name_en || c.iso3)) || '');
  }

  /** 수 → 글(천 단위 쉼표 · 소수는 둘째 자리까지 · 값은 그대로 두고 보이는 글만). */
  function formatNumber(v) {
    if (typeof v !== 'number' || !isFinite(v)) return '';
    var abs = Math.abs(v);
    var fixed;
    if (abs >= 100 || v === Math.round(v)) fixed = String(Math.round(v * 100) / 100);
    // 0.01 보다 작은 수는 0 으로 보이지 않게 유효 숫자 둘(0.004 → 0.004)
    else if (abs < 0.01) fixed = String(Number(v.toPrecision(2)));
    else fixed = v.toFixed(2).replace(/\.?0+$/, '');
    if (/e/i.test(fixed)) return fixed;
    var parts = fixed.split('.');
    parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return parts.join('.');
  }

  /**
   * 지표 하나 → 보일 글. 수가 있으면 수 + 단위 · 수가 없고 글 답이 있으면 글 그대로(kind 'text') · 둘 다 없으면 「공식 수 없음」.
   * 해와 출처는 늘 함께 낸다(해가 없으면 「해 없음」).
   */
  function indicatorView(i) {
    i = i || {};
    var hasNum = typeof i.value === 'number' && isFinite(i.value);
    var text = i.value_text == null ? '' : String(i.value_text).trim();
    var kind = hasNum ? 'number' : text ? 'text' : 'none';
    var unit = String(i.unit || '').trim();
    return {
      name: String(i.name || i.name_en || i.code || ''),
      kind: kind,
      value: kind === 'number' ? formatNumber(i.value) : kind === 'text' ? text : NO_VALUE,
      // 글 답의 단위 칸은 「글」이라 보이지 않는다
      unit: kind === 'number' ? unit : '',
      year: i.year == null || i.year === '' ? NO_YEAR : String(i.year),
      source: String(i.source || '').trim(),
      sourceUrl: /^https?:\/\//i.test(String(i.source_url || '')) ? String(i.source_url) : '',
      measures: String(i.measures || '').trim(),
      population: String(i.population || '').trim(),
      partial: String(i.population || '').trim().indexOf(PARTIAL) === 0,
      ourReading: i.our_reading === true,
    };
  }

  /** 나라의 칸 하나(분야 × 겹) — 없으면 null. */
  function cellOf(country, field, layer) {
    var cells = (country && country.cells) || [];
    for (var n = 0; n < cells.length; n++) {
      if (cells[n].field === field && cells[n].layer === layer) return cells[n];
    }
    return null;
  }

  /** 분야 다섯 × 겹 넷 표: 칸마다 지표 수(0 = 「공식 수 없음」) · 싣지 않은 지표 수. 차례는 파일의 fields · layers 그대로. */
  function matrix(j, country) {
    return (j.fields || []).map(function (f) {
      return {
        field: f,
        cells: (j.layers || []).map(function (l) {
          var c = cellOf(country, f, l);
          var n = c && Array.isArray(c.indicators) ? c.indicators.length : 0;
          return { layer: l, count: n, notCarried: (c && Number(c.not_carried)) || 0, indicators: n ? c.indicators : [] };
        }),
      };
    });
  }

  /** 나라 목록 한 줄: 분야마다 지표 수(겹을 합친 수). */
  function coverage(j, country) {
    return matrix(j, country).map(function (row) {
      return { field: row.field, count: row.cells.reduce(function (s, c) { return s + c.count; }, 0) };
    });
  }

  /** 대륙별 묶음(파일에 처음 나온 차례 · 대륙 칸이 빈 나라는 맨 뒤 한 묶음) · 묶음 안은 이름 가나다. */
  function byContinent(j) {
    var order = [];
    var groups = {};
    (j.countries || []).forEach(function (c) {
      var k = String(c.continent || '').trim() || NO_CONTINENT;
      if (!groups[k]) { groups[k] = []; order.push(k); }
      groups[k].push(c);
    });
    order.sort(function (a, b) { return (a === NO_CONTINENT) - (b === NO_CONTINENT); });
    return order.map(function (k) {
      return {
        continent: k,
        countries: groups[k].slice().sort(function (a, b) { return countryName(a).localeCompare(countryName(b), 'ko'); }),
      };
    });
  }

  /** 찾기: 한국어 이름 · 영어 이름 · ISO3 에 낱말이 들어 있는가(대소문자 무시). */
  function matches(country, q) {
    var s = String(q || '').trim().toLowerCase();
    if (!s) return true;
    return [country.name_ko, country.name_en, country.iso3].some(function (v) { return String(v || '').toLowerCase().indexOf(s) !== -1; });
  }

  function findCountry(j, iso3) {
    var k = String(iso3 || '').trim().toUpperCase();
    var list = (j && j.countries) || [];
    for (var n = 0; n < list.length; n++) if (String(list[n].iso3).toUpperCase() === k) return list[n];
    return null;
  }

  /** 자료 기준일(UTC ISO → KST 날짜) → 「2026년 12월 26일」. 읽히지 않으면 ''. */
  function asOfDate(iso) {
    var t = Date.parse(iso);
    if (isNaN(t)) return '';
    var d = new Date(t + 9 * 3600000).toISOString();
    return Number(d.slice(0, 4)) + '년 ' + Number(d.slice(5, 7)) + '월 ' + Number(d.slice(8, 10)) + '일';
  }

  // 출처 이름 → 화면에 적을 묶음(차례 고정). 어디에도 안 맞으면 「각국 감독 기관」.
  var SOURCE_GROUPS = [
    ['WHO', /\bWHO\b|World Health Organization/i],
    ['UNODC', /\bUNODC\b/i],
    ['세계은행', /World Bank/i],
  ];
  var SOURCE_OTHER = '각국 감독 기관';

  /** 출처 묶음 이름들(나라를 주면 그 나라의 지표만 · 안 주면 파일 전체). 지표가 하나도 없으면 []. */
  function sourceGroups(j, country) {
    var seen = {};
    var list = country ? [country] : (j && j.countries) || [];
    list.forEach(function (c) {
      (c.cells || []).forEach(function (cell) {
        (cell.indicators || []).forEach(function (i) {
          var s = String(i.source || '');
          if (!s) return;
          var name = SOURCE_OTHER;
          for (var n = 0; n < SOURCE_GROUPS.length; n++) if (SOURCE_GROUPS[n][1].test(s)) { name = SOURCE_GROUPS[n][0]; break; }
          seen[name] = true;
        });
      });
    });
    return SOURCE_GROUPS.map(function (g) { return g[0]; }).concat([SOURCE_OTHER]).filter(function (n) { return seen[n]; });
  }

  /** 페이지 머리의 자료 줄: 「자료: WHO, UNODC, 세계은행, 각국 감독 기관 · 2026년 12월 26일 기준」. */
  function sourceLine(j, country) {
    var groups = sourceGroups(j, country);
    var when = asOfDate(j && j.exported_at);
    return '자료: ' + (groups.length ? groups.join(', ') : '공식 수 없음') + (when ? ' · ' + when + ' 기준' : '');
  }

  /** 세계 지도용 작은 찾아보기: 나라마다 이름과 분야별 지표 수(0 인 분야는 뺀다). */
  function globeIndex(j) {
    var countries = {};
    (j.countries || []).forEach(function (c) {
      var f = {};
      coverage(j, c).forEach(function (x) { if (x.count) f[x.field] = x.count; });
      countries[c.iso3] = { ko: c.name_ko || '', en: c.name_en || '', f: f };
    });
    return { exported_at: j.exported_at || null, fields: (j.fields || []).slice(), countries: countries };
  }

  /** 주소의 f= 값이 이 파일의 분야이면 그 분야, 아니면 ''. */
  function fieldOf(j, f) {
    var k = String(f || '').trim().toLowerCase();
    return k && (j.fields || []).indexOf(k) !== -1 ? k : '';
  }

  /** 나라 페이지 주소 — 분야를 골랐으면 f= 를 붙인다. */
  function countryHref(iso3, field) {
    return '/country.html?c=' + encodeURIComponent(iso3) + (field ? '&f=' + encodeURIComponent(field) : '');
  }

  /** 고른 분야를 맨 위로, 나머지는 파일 차례 그대로. 고른 분야가 없으면 first = null(모든 분야를 펼쳐 보인다). */
  function splitFields(rows, field) {
    var first = null, rest = [];
    (rows || []).forEach(function (r) {
      if (field && r.field === field && !first) first = r;
      else rest.push(r);
    });
    return { first: first, rest: rest };
  }

  /** 「일부만 잰 값 — 카지노만(…) — 복권 · 경마는 빠진다 · …」 → 「카지노만(…)」(무엇만 쟀는지 한 마디). */
  function partialScope(population) {
    var s = String(population || '').trim();
    if (s.indexOf(PARTIAL) !== 0) return '';
    s = s.slice(PARTIAL.length).replace(/^[\s—–\-:·]+/, '');
    var cut = s.search(/\s[—–]\s/);
    return (cut > 0 ? s.slice(0, cut) : s).trim();
  }

  /**
   * 세계 지도에서 값으로 칠할 통계들(분야 하나) — 수 값이 있는 나라가 min 곳 이상인 것만, 나라 수 많은 차례로 most 개까지.
   * values = { ISO3: [값, 해] | [값, 해, 일부만 잰 범위] } · partial = 일부만 잰 값이 하나라도 있는가.
   */
  function globeMeasures(j, field, min, most) {
    var by = {}, order = [];
    (j.countries || []).forEach(function (c) {
      (c.cells || []).forEach(function (cell) {
        if (cell.field !== field) return;
        (cell.indicators || []).forEach(function (i) {
          if (!i.code) return;
          // 글 값 가운데 법적 지위 다섯 갈래는 갈래 색으로 칠한다(다른 글 값은 지도에 올리지 않는다)
          var text = i.value_text == null ? '' : String(i.value_text).trim();
          if (typeof i.value !== 'number' && STATUS.some(function (s) { return s[0] === text; })) {
            var k = by[i.code];
            if (!k) {
              k = by[i.code] = { code: i.code, name: String(i.name || i.code), unit: '', layer: cell.layer, values: {}, partial: false,
                categories: STATUS.map(function (s) { return { value: s[0], label: s[0], color: s[1] }; }) };
              order.push(k);
            }
            if (!k.values[c.iso3]) k.values[c.iso3] = [text, i.year == null || i.year === '' ? null : Number(i.year)];
            return;
          }
          if (typeof i.value !== 'number' || !isFinite(i.value)) return;
          var m = by[i.code];
          if (m && m.categories) return;
          if (!m) { m = by[i.code] = { code: i.code, name: String(i.name || i.code), unit: String(i.unit || '').trim(), layer: cell.layer, values: {}, partial: false }; order.push(m); }
          if (m.values[c.iso3]) return;
          var scope = partialScope(i.population);
          var year = i.year == null || i.year === '' ? null : Number(i.year);
          m.values[c.iso3] = scope ? [i.value, year, scope] : [i.value, year];
          if (scope) m.partial = true;
        });
      });
    });
    return order
      .map(function (m, n) { return { m: m, n: n, size: Object.keys(m.values).length }; })
      .filter(function (x) { return x.size >= (min || 5); })
      .sort(function (a, b) { return b.size - a.size || a.n - b.n; })
      .slice(0, most || 12)
      .map(function (x) { return x.m; });
  }

  /** 내보낸 때(UTC ISO) → 「2026-12-26 16:27 KST」. 읽히지 않으면 ''. (화면에는 쓰지 않는다 · 시험과 보고용) */
  function exportedAtKst(iso) {
    var t = Date.parse(iso);
    if (isNaN(t)) return '';
    return new Date(t + 9 * 3600000).toISOString().slice(0, 16).replace('T', ' ') + ' KST';
  }

  return {
    STATUS: STATUS, CONTRACT: CONTRACT, FIELD_KO: FIELD_KO, LAYER_KO: LAYER_KO, NO_VALUE: NO_VALUE, NO_YEAR: NO_YEAR, NO_CONTINENT: NO_CONTINENT, PARTIAL: PARTIAL,
    fieldOf: fieldOf, countryHref: countryHref, splitFields: splitFields, partialScope: partialScope, globeMeasures: globeMeasures,
    checkExport: checkExport, fieldName: fieldName, layerName: layerName, countryName: countryName, formatNumber: formatNumber,
    indicatorView: indicatorView, cellOf: cellOf, matrix: matrix, coverage: coverage, byContinent: byContinent, matches: matches,
    findCountry: findCountry, exportedAtKst: exportedAtKst, asOfDate: asOfDate, sourceGroups: sourceGroups, sourceLine: sourceLine, globeIndex: globeIndex,
  };
});
