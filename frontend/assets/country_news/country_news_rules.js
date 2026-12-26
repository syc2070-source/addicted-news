// NEWS-ADDICT-5 ■3 — 「나라별 중독뉴스」의 주소와 고르기(순수 함수 · 화면 없음).
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.CountryNewsRules = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var FIELDS = [['', '전체'], ['alcohol', '술'], ['tobacco', '담배'], ['drugs', '약물'], ['gambling', '도박'], ['gaming', '게임·디지털']];
  var PERIODS = [['30', '최근 30일'], ['90', '최근 90일'], ['0', '전체']];
  var FIRST = 'KOR';
  var known = function (list, v) { return list.some(function (x) { return x[0] === v; }); };

  /** 주소의 물음 글 → { c, f, d }. 모르는 값은 처음 값(한국 · 전체 분야 · 90일)으로. */
  function read(search) {
    var q = new URLSearchParams(search || '');
    var c = String(q.get('c') || '').toUpperCase();
    var f = q.get('f') || '', d = q.get('d') || '90';
    return { c: /^[A-Z]{3}$/.test(c) ? c : FIRST, f: known(FIELDS, f) ? f : '', d: known(PERIODS, d) ? d : '90' };
  }
  /** 고른 것 → 주소. 처음 값은 적지 않는다(나라는 늘 적는다). */
  function href(s) {
    return '/countries.html?c=' + s.c + (s.f ? '&f=' + s.f : '') + (s.d !== '90' ? '&d=' + s.d : '');
  }
  function nameOf(list, v) {
    for (var i = 0; i < list.length; i++) if (list[i][0] === v) return list[i][1];
    return '';
  }
  return { FIELDS: FIELDS, PERIODS: PERIODS, FIRST: FIRST, read: read, href: href, nameOf: nameOf };
});
