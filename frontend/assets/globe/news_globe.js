// NEWS-ADDICT-5 ■3 — 기사가 있는 나라를 칠하는 지구본. 그리는 코드는 addict-globe.mjs(중독사회 정본 그대로 · 고치지 않는다).
//  · 색 = 기사 수 다섯 단. 금은 한국을 빼고 정하고, 한국은 늘 가장 짙은 색(범례에 한국의 수를 따로 적는다).
//  · 기사가 없는 나라는 무늬 없이 옅은 바탕색 하나(ADDICT-6 ■2) — 그리는 코드는 값이 없는 나라에 빗금을 치므로, 「기사 없음」도 갈래 하나로 넘긴다.
//  · 나라를 누르면 주소로 가지 않고 onPick(iso3) 을 부른다. 터치도 한 번 누르면 바로 고른다.
//  · 무거운 것(그리는 코드 · 나라 모양 · 작은 나라 점)은 상자가 화면 가까이 왔을 때만 받는다.
(function () {
  'use strict';
  var V = 'addict6';
  var DIR = '/assets/globe/';
  var HOME = 'KOR';
  // 모양 자료의 이름 가운데 화면에서 달리 쓰는 것(backend country_names.ts 와 같다)
  var NAMES = {
    KOR: '한국', CHN: '중국', TWN: '대만', PRK: '북한', TUR: '튀르키예', AUS: '호주', NCL: '뉴칼레도니아', COD: '콩고민주공화국', COG: '콩고공화국',
    ZAF: '남아프리카공화국', CAF: '중앙아프리카공화국', DOM: '도미니카공화국', CZE: '체코',
  };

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
  function named(c) {
    return NAMES[c.iso3] ? Object.assign({}, c, { name_ko: NAMES[c.iso3] }) : c;
  }

  /**
   * 나라마다 색과 범례. counts = [{ iso3, count }] · mod = 그리는 코드(makeScale · rampColor · RAMP).
   * bins = [{ lo, hi, color }](한국 뺀 묶음) · home = 한국의 수(없으면 0) · colorOf(iso3, 수)
   */
  function paint(counts, mod) {
    var rest = counts.filter(function (c) { return c.iso3 !== HOME; });
    var scale = rest.length ? mod.makeScale(rest.map(function (c) { return c.count; })) : null;
    var dark = mod.RAMP[mod.RAMP.length - 1];
    var bins = scale ? scale.bins.map(function (b, i) { return { lo: b[0], hi: b[1], color: mod.rampColor(i, scale.bins.length) }; }) : [];
    var home = counts.filter(function (c) { return c.iso3 === HOME; })[0];
    return {
      bins: bins,
      home: home ? home.count : 0,
      dark: dark,
      colorOf: function (iso3, n) { return iso3 === HOME ? dark : bins[scale.classOf(n)].color; },
    };
  }

  function drawLegend(box, p) {
    box.textContent = '';
    var item = function (bg, text) {
      var it = el('span', 'ngKey');
      var sw = el('span', 'ngSwatch');
      sw.style.background = bg;
      it.appendChild(sw);
      it.appendChild(el('span', null, text));
      box.appendChild(it);
    };
    p.bins.forEach(function (b) { item(b.color, b.lo === b.hi ? b.lo.toLocaleString() + '건' : b.lo.toLocaleString() + ' – ' + b.hi.toLocaleString() + '건'); });
    if (p.home) item(p.dark, NAMES[HOME] + ' ' + p.home.toLocaleString() + '건');
  }

  function build(box, opts, parts, state) {
    var mod = parts[0];
    var shapes = Object.assign({}, parts[1], { countries: parts[1].countries.map(named) });
    var points = ((parts[2] && parts[2].points) || []).map(named);
    var L = opts.labels;
    // 손가락으로 누른 것은 click 이 온 뒤에 고른다 — 손을 뗄 때 바로 고르면 화면이 움직여, 뒤따르는 click 이 그 자리에 온 다른 것을 누른다
    var finger = null, waiting = '';
    var pick = function (iso3) { if (finger) waiting = iso3; else opts.onPick(iso3); };
    box.textContent = '';
    box.classList.add('newsGlobe');
    var globe = mod.createGlobe(box, {
      shapes: shapes, points: points, locale: 'ko', maxWidth: opts.maxWidth || 440, center: [127, 30],
      hrefFor: function (iso3) { return '/countries.html?c=' + iso3; },
      onPick: pick,
      labels: { aria: L.aria, noData: L.noData, open: L.open },
    });
    var canvas = box.querySelector('canvas');
    // 터치는 그리는 코드가 안내 칸을 먼저 보인다 — 그 안내의 고리를 이어서 눌러 한 번에 고르게 한다(안내 칸은 감춤)
    canvas.addEventListener('pointerdown', function (e) { finger = e.pointerType === 'mouse' ? null : [e.clientX, e.clientY]; waiting = ''; }, true);
    canvas.addEventListener('pointercancel', function () { finger = null; });
    canvas.addEventListener('click', function (e) {
      if (!finger) return;
      var moved = Math.abs(e.clientX - finger[0]) + Math.abs(e.clientY - finger[1]) > 6;
      var a = box.querySelector('.addict-globe-info a');
      finger = null;
      if (waiting) opts.onPick(waiting);
      else if (a && !moved) a.click();
    });
    var legend = el('div', 'ngLegend');
    (opts.legendBox || box).appendChild(legend);

    state.paint = function (counts) {
      var p = paint(counts, mod);
      var values = {}, cats = { none: { value: 'none', label: L.noData, color: mod.COLORS.land } };
      shapes.countries.concat(points).forEach(function (c) { values[c.iso3] = 'none'; });
      counts.forEach(function (c) {
        // 같은 수라도 한국은 색이 다를 수 있다 → 열쇠에 나라를 넣는다
        var k = c.iso3 === HOME ? HOME : String(c.count);
        values[c.iso3] = k;
        cats[k] = { value: k, label: '기사 ' + c.count.toLocaleString() + '건', color: p.colorOf(c.iso3, c.count) };
      });
      globe.setData({ title: '', values: values, categories: Object.keys(cats).map(function (k) { return cats[k]; }) });
      drawLegend(legend, p);
      box.setAttribute('data-painted', String(counts.length));
    };
    state.turn = function (iso3) {
      var at = null;
      points.forEach(function (c) { if (c.iso3 === iso3) at = [c.lon, c.lat]; });
      shapes.countries.forEach(function (c) {
        if (c.iso3 !== iso3) return;
        var best = -1;
        c.rings.forEach(function (r) {
          var w = 180, e = -180, s = 90, n = -90;
          for (var i = 0; i < r.length; i += 2) { w = Math.min(w, r[i]); e = Math.max(e, r[i]); s = Math.min(s, r[i + 1]); n = Math.max(n, r[i + 1]); }
          if ((e - w) * (n - s) > best) { best = (e - w) * (n - s); at = [(w + e) / 2, (s + n) / 2]; }
        });
      });
      if (at) globe.rotateTo(at[0], Math.max(-50, Math.min(50, at[1])));
    };
    if (state.counts) state.paint(state.counts);
    if (state.at) state.turn(state.at);
    box.setAttribute('data-globe', 'ready');
  }

  /** 상자에 지구본을 짓는다. opts = { labels{aria,noData,open,failed}, onPick, maxWidth, legendBox } → { setCounts(counts), turnTo(iso3) } */
  function mount(box, opts) {
    var state = { counts: null, at: '', paint: null, turn: null };
    var load = function () {
      Promise.all([
        import(DIR + 'addict-globe.mjs?v=' + V),
        getJson(DIR + 'ne110m-countries.json?v=' + V),
        getJson(DIR + 'small-countries.json?v=' + V).catch(function () { return null; }),
      ]).then(function (parts) { build(box, opts, parts, state); }).catch(function (e) {
        console.warn('세계 지도 실패', e);
        box.setAttribute('data-globe', 'failed');
        box.textContent = '';
        box.appendChild(el('p', 'globeWait', opts.labels.failed));
      });
    };
    var start = function () {
      if (typeof IntersectionObserver !== 'function') return load();
      var io = new IntersectionObserver(function (entries) {
        if (entries.some(function (x) { return x.isIntersecting; })) { io.disconnect(); load(); }
      }, { rootMargin: '300px' });
      io.observe(box);
    };
    if (document.readyState === 'complete') start();
    else window.addEventListener('load', start);
    return {
      setCounts: function (counts) { state.counts = counts; if (state.paint) state.paint(counts); },
      turnTo: function (iso3) { state.at = iso3; if (state.turn) state.turn(iso3); },
    };
  }

  window.NewsGlobe = { mount: mount, paint: paint, NAMES: NAMES };
})();
