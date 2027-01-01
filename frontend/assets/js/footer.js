// NEWS-Q20 ■1 · ■4: 바닥글 — 발행 표기(config.js SITE_PUBLISHER · 쪽 lang 으로 ko/en) + 작은 판 표시(version.json).
// version.json 은 assets 밖이라 하루 기억(assets/*)에 걸리지 않음 · 못 읽으면 판 표시만 비움(손님 화면 다른 곳 영향 0).
(function () {
  // NEWS-ADDICT-8 ■5 ■7: 지금 보는 분야를 차림표에 표시하고 보이게 민다 · 라파뉴스는 실린 기사가 있을 때만 차림표에 둔다.
  function nav() {
    var cat = new URLSearchParams(window.location.search).get('cat');
    var mark = function () {
      var box = document.querySelector('.nav');
      if (!box) return;
      if (cat && /category\.html$/.test(window.location.pathname)) {
        var links = box.querySelectorAll('a[href*="cat="]');
        for (var i = 0; i < links.length; i++) {
          if (new URL(links[i].href).searchParams.get('cat') === cat) links[i].setAttribute('aria-current', 'page');
        }
      }
      var now = box.querySelector('[aria-current="page"]');
      if (now) box.scrollLeft = Math.max(0, now.offsetLeft - box.offsetLeft - 60);
    };
    mark();
    // 옆으로 미는 차림표에서 글쇠로 옮겨 간 자리가 가려지지 않게
    document.addEventListener('focusin', function (e) {
      var a = e.target && e.target.closest ? e.target.closest('.nav a') : null;
      if (a && a.parentNode.scrollWidth > a.parentNode.clientWidth) a.scrollIntoView({ inline: 'center', block: 'nearest' });
    });
    if (!window.API_BASE || !window.fetch) return;
    fetch(window.API_BASE + '/articles/rapha?limit=1')
      .then(function (r) { return r.ok ? r.json() : []; })
      .then(function (list) {
        if (!Array.isArray(list) || !list.length) return;
        document.documentElement.classList.add('hasRapha');
        mark();
      })
      .catch(function () {});
  }
  function fill() {
    var pub = window.SITE_PUBLISHER;
    var lang = (document.documentElement.lang || 'ko').toLowerCase().indexOf('ko') === 0 ? 'ko' : 'en';
    if (pub && pub[lang]) {
      var names = document.querySelectorAll('.footer-publisher-name');
      for (var i = 0; i < names.length; i++) names[i].textContent = pub[lang];
    }
    nav();
    var el = document.getElementById('footer-build');
    if (!el || !window.fetch) return;
    fetch('version.json', { cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (v) {
        if (!v || !/^[0-9a-f]{7,40}$/.test(String(v.commit || ''))) return;
        var built = String(v.built || '').replace('T', ' ').slice(0, 16);
        el.textContent = '판 ' + String(v.commit).slice(0, 7) + (built ? ' · ' + built : '');
      })
      .catch(function () {});
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', fill);
  else fill();
})();
