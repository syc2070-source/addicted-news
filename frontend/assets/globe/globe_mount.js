// NEWS-ADDICT-2 ■5 — 세계 지도(지구본)를 늦게 불러와 상자 안에 짓는다.
// 그리는 코드 = addict-globe.mjs(중독사회 저장소의 정본을 그대로 베낀 것 · 고치지 않는다) · 나라 모양 = ne110m-countries.json.
// 무거운 것(그리는 코드 17KB · 나라 모양 148KB)은 화면이 다 뜬 뒤, 상자가 화면 가까이 왔을 때만 받는다.
// 나라 자료는 작은 찾아보기(/data/country_index.json) 또는 부르는 쪽이 준 것(opts.index)을 쓴다.
(function () {
  'use strict';
  var V = 'addict2';
  var MODULE_URL = '/assets/globe/addict-globe.mjs?v=' + V;
  var SHAPES_URL = '/assets/globe/ne110m-countries.json?v=' + V;
  var INDEX_URL = '/data/country_index.json';
  var FIELD_KO = { alcohol: '술', tobacco: '담배', drugs: '약물', gambling: '도박', gaming: '게임·디지털' };

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function getJson(url) {
    return fetch(url).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    });
  }

  /** 찾아보기에서 칠할 값: 분야를 고르면 그 분야 지표 수, 아니면 모든 분야 지표 수. 0 인 나라는 뺀다(값 없음 = 빗금). */
  function valuesOf(index, field) {
    var out = {};
    Object.keys(index.countries || {}).forEach(function (iso3) {
      var f = index.countries[iso3].f || {};
      var n = field ? Number(f[field]) || 0 : Object.keys(f).reduce(function (s, k) { return s + (Number(f[k]) || 0); }, 0);
      if (n > 0) out[iso3] = n;
    });
    return out;
  }

  function build(box, opts, parts) {
    var mod = parts[0], shapes = parts[1], index = parts[2];
    var L = opts.labels || {};
    var fields = (index.fields || []).filter(function (f) { return FIELD_KO[f]; });
    box.textContent = '';
    var bar = null, buttons = [];
    if (opts.fieldButtons) {
      bar = el('div', 'globeFields');
      bar.setAttribute('role', 'group');
      bar.setAttribute('aria-label', L.fieldsAria || '분야 고르기');
      [''].concat(fields).forEach(function (f) {
        var b = el('button', 'globeField', f ? FIELD_KO[f] : (L.all || '전체'));
        b.type = 'button';
        b.setAttribute('data-field', f);
        b.setAttribute('aria-pressed', 'false');
        buttons.push(b);
        bar.appendChild(b);
      });
      box.appendChild(bar);
    }
    var stage = el('div', 'globeStage');
    box.appendChild(stage);
    var globe = mod.createGlobe(stage, {
      shapes: shapes,
      locale: 'ko',
      hrefFor: function (iso3) { return '/country.html?c=' + encodeURIComponent(iso3); },
      linkable: function (iso3) { return !!(index.countries && index.countries[iso3]); },
      labels: { aria: L.aria || '세계 지도', noData: L.noData || '자료 없음', source: '' },
      center: [127, 30],
    });
    var count = el('p', 'globeCount');
    count.setAttribute('aria-live', 'polite');
    box.appendChild(count);
    function setField(f) {
      var values = valuesOf(index, f);
      var n = Object.keys(values).length;
      globe.setData({ title: (f ? FIELD_KO[f] + ' · ' : '') + (L.legend || '자료가 있는 나라 · 지표 수'), unit: L.unit || '개', values: values });
      count.textContent = (f ? FIELD_KO[f] + ' 자료가 있는 나라 ' : '자료가 있는 나라 ') + n + '곳';
      box.setAttribute('data-field', f);
      box.setAttribute('data-painted', String(n));
      for (var i = 0; i < buttons.length; i++) buttons[i].setAttribute('aria-pressed', buttons[i].getAttribute('data-field') === f ? 'true' : 'false');
    }
    for (var i = 0; i < buttons.length; i++) {
      buttons[i].addEventListener('click', function () { setField(this.getAttribute('data-field')); });
    }
    setField('');
    box.setAttribute('data-globe', 'ready');
    return globe;
  }

  function load(box, opts) {
    if (box.getAttribute('data-globe')) return;
    box.setAttribute('data-globe', 'loading');
    Promise.all([
      import(MODULE_URL),
      getJson(SHAPES_URL),
      opts.index ? Promise.resolve(opts.index) : getJson(INDEX_URL),
    ]).then(function (parts) {
      build(box, opts, parts);
    }).catch(function (e) {
      console.warn('세계 지도 실패', e);
      box.setAttribute('data-globe', 'failed');
      box.textContent = '';
      box.appendChild(el('p', 'globeWait', (opts.labels && opts.labels.failed) || '세계 지도를 불러오지 못했습니다.'));
    });
  }

  /** 상자에 지구본을 짓는다 — 화면이 다 뜬 뒤, 상자가 화면 가까이(300px) 오면 그때 받는다. */
  function mount(box, opts) {
    opts = opts || {};
    var start = function () {
      if (typeof IntersectionObserver !== 'function') return load(box, opts);
      var io = new IntersectionObserver(function (entries) {
        for (var i = 0; i < entries.length; i++) {
          if (entries[i].isIntersecting) { io.disconnect(); load(box, opts); return; }
        }
      }, { rootMargin: '300px' });
      io.observe(box);
    };
    var later = function () {
      if (typeof requestIdleCallback === 'function') requestIdleCallback(start, { timeout: 1500 });
      else setTimeout(start, 200);
    };
    if (document.readyState === 'complete') later();
    else window.addEventListener('load', later);
  }

  window.NewsGlobe = { mount: mount, valuesOf: valuesOf, FIELD_KO: FIELD_KO };
})();
