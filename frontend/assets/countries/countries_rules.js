// NEWS-ADDICT-1 ■5 — 나라별 쪽의 규칙(순수 함수 · 화면 없음 · LLM 0).
// 브라우저에서는 window.CountryRules, 시험(backend jest)에서는 require 로 같은 파일을 읽는다.
// 자료 = /data/addict_store_export_v1.json (Statory 곳간 내보내기 · contract addict_store_export_v1). 값은 고치지 않고 보이기만 한다.
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.CountryRules = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var CONTRACT = 'addict_store_export_v1';
  // 곳간의 분야 다섯 · 겹 넷(파일의 fields · layers 차례 그대로) → 화면 이름
  var FIELD_KO = { alcohol: '술', tobacco: '담배', drugs: '약물', gambling: '도박', gaming: '게임·디지털' };
  var LAYER_KO = { supply: '공급', use: '사용', harm: '피해', policy: '정책' };
  var NO_VALUE = '공식 수 없음';
  var NO_YEAR = '해 없음';
  var NO_CONTINENT = '대륙 표기 없음';

  /** 파일이 약속한 꼴인가(아니면 까닭 글). */
  function checkExport(j) {
    if (!j || typeof j !== 'object') return '파일이 비었음';
    if (j.contract !== CONTRACT) return 'contract 가 ' + CONTRACT + ' 가 아님';
    if (!Array.isArray(j.fields) || !Array.isArray(j.layers) || !Array.isArray(j.countries)) return 'fields · layers · countries 가 목록이 아님';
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

  /** 내보낸 때(UTC ISO) → 「2026-12-26 16:27 KST」. 읽히지 않으면 ''. */
  function exportedAtKst(iso) {
    var t = Date.parse(iso);
    if (isNaN(t)) return '';
    return new Date(t + 9 * 3600000).toISOString().slice(0, 16).replace('T', ' ') + ' KST';
  }

  return {
    CONTRACT: CONTRACT, FIELD_KO: FIELD_KO, LAYER_KO: LAYER_KO, NO_VALUE: NO_VALUE, NO_YEAR: NO_YEAR, NO_CONTINENT: NO_CONTINENT,
    checkExport: checkExport, fieldName: fieldName, layerName: layerName, countryName: countryName, formatNumber: formatNumber,
    indicatorView: indicatorView, cellOf: cellOf, matrix: matrix, coverage: coverage, byContinent: byContinent, matches: matches,
    findCountry: findCountry, exportedAtKst: exportedAtKst,
  };
});
