// NEWS-ADDICT-5 ■3 — 「국가별 중독뉴스」 화면. 지구본이나 나라 이름을 누르면 같은 화면에서 그 나라 기사가 새 것부터 20건씩 나온다.
// 자료 = 공개 API(/articles/countries · /articles/country/:iso3 · 읽기만). 주소 = /countries.html?c=나라&f=분야&d=기간.
(function () {
  'use strict';
  var R = window.CountryNewsRules;
  var API = window.API_BASE;
  var SOCIETY = 'https://www.addictionsociety.net';
  var FAILED = '소식을 불러오지 못했습니다. 잠시 뒤 다시 열어 주세요.';
  var LIST_FIRST = 12;
  var $ = function (id) { return document.getElementById(id); };
  var state = R.read(window.location.search);
  var counts = [], society = [], showAll = false, turn = 0;

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function json(url) {
    return fetch(url).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    });
  }
  function query(extra) {
    return '?days=' + state.d + (state.f ? '&field=' + state.f : '') + (extra || '');
  }
  // 제목 꼬리 「 - 매체」 떼기(매체는 따로 보임)
  function cleanTitle(t) {
    var s = String(t || ''), i = s.lastIndexOf(' - ');
    return i > 0 && s.length - i - 3 <= 30 ? s.slice(0, i) : s;
  }
  function nameOf(iso3) {
    for (var i = 0; i < counts.length; i++) if (counts[i].iso3 === iso3) return counts[i].name;
    return '';
  }

  var globe = window.NewsGlobe.mount($('cnGlobe'), {
    maxWidth: window.innerWidth < 900 ? 320 : 440,
    legendBox: $('cnLegend'),
    onPick: function (iso3) { choose({ c: iso3 }, true); },
    labels: {
      aria: '돌리는 세계 지도. 화살표 키로 돌립니다. 나라는 아래 나라 목록에서도 고를 수 있습니다.',
      noData: '기사 없음', open: '이 나라 기사 보기', failed: '세계 지도를 불러오지 못했습니다. 아래 나라 목록에서 골라 주세요.',
    },
  });

  function buttons(box, list, key) {
    list.forEach(function (x) {
      var b = el('button', 'cnBtn', x[1]);
      b.type = 'button';
      b.setAttribute('data-value', x[0]);
      b.addEventListener('click', function () { var s = {}; s[key] = x[0]; choose(s); });
      box.appendChild(b);
    });
  }
  function press() {
    $('cnOld').hidden = state.d !== '0';
    [['cnPeriods', 'd'], ['cnFields', 'f']].forEach(function (p) {
      $(p[0]).querySelectorAll('button').forEach(function (b) {
        b.setAttribute('aria-pressed', String(b.getAttribute('data-value') === state[p[1]]));
      });
    });
  }

  function drawCountries() {
    var box = $('cnCountries');
    box.textContent = '';
    (showAll ? counts : counts.slice(0, LIST_FIRST)).forEach(function (c) {
      var li = el('li');
      var a = el('a', 'cnCountry');
      a.href = R.href({ c: c.iso3, f: state.f, d: state.d });
      if (c.iso3 === state.c) a.setAttribute('aria-current', 'true');
      a.appendChild(el('span', 'cnName', c.name));
      a.appendChild(el('span', 'cnNum', c.count.toLocaleString()));
      a.addEventListener('click', function (e) {
        if (e.metaKey || e.ctrlKey || e.shiftKey) return;
        e.preventDefault();
        choose({ c: c.iso3 }, true);
        globe.turnTo(c.iso3);
      });
      li.appendChild(a);
      box.appendChild(li);
    });
    $('cnCount').textContent = '기사가 있는 나라 ' + counts.length + '곳';
    var more = $('cnAll');
    more.hidden = counts.length <= LIST_FIRST;
    more.textContent = showAll ? '줄여 보기' : '나라 ' + counts.length + '곳 모두 보기';
    more.setAttribute('aria-expanded', String(showAll));
  }

  function loadCountries() {
    var my = turn;
    return json(API + '/articles/countries' + query()).then(function (r) {
      if (my !== turn) return;
      counts = r.countries;
      globe.setCounts(counts);
      drawCountries();
    }).catch(function (e) {
      if (my !== turn) return;
      console.warn('나라 목록 실패', e);
      $('cnCount').textContent = FAILED;
    });
  }

  function row(a) {
    var li = el('li', 'cnRow');
    var t = el('a', 'cnTitle', cleanTitle(a.title));
    t.href = /^https?:\/\//i.test(a.sourceUrl) ? a.sourceUrl : '#';
    t.target = '_blank';
    t.rel = 'noopener noreferrer';
    li.appendChild(t);
    if ((a.summary || '').trim()) li.appendChild(el('p', 'cnSum', a.summary));
    var m = el('p', 'cnMeta');
    [a.source, a.publishedAt].concat(a.fields.map(function (f) { return R.nameOf(R.FIELDS, f); }).join(' · ')).forEach(function (x) { if (x) m.appendChild(el('span', null, x)); });
    li.appendChild(m);
    return li;
  }

  /** 한 나라의 기사 · page 1 이면 새로 그리고, 그 뒤는 아래에 잇는다 */
  function loadArticles(page) {
    var my = turn, list = $('cnRows'), more = $('cnMore');
    more.disabled = true;
    if (page === 1) {
      // 기다리는 동안 앞 나라의 기사가 남아 있지 않게 먼저 비운다
      list.textContent = '';
      $('cnHead').textContent = nameOf(state.c) || '국가별 중독뉴스';
      $('cnScope').textContent = '기사를 불러오는 중입니다.';
      ['cnEmpty', 'cnWiden', 'cnMore', 'cnSociety'].forEach(function (id) { $(id).hidden = true; });
      $('cnPanel').removeAttribute('data-country');
    }
    return json(API + '/articles/country/' + state.c + query('&page=' + page)).then(function (r) {
      if (my !== turn) return;
      var firstNew = null;
      r.items.forEach(function (a) { var li = row(a); if (!firstNew) firstNew = li; list.appendChild(li); });
      var scope = [state.f ? R.nameOf(R.FIELDS, state.f) : '', R.nameOf(R.PERIODS, state.d)].filter(Boolean).join(' · ');
      $('cnHead').textContent = r.name;
      $('cnScope').textContent = (state.d === '0' ? scope.replace(/전체$/, '전체 기간') : scope) + ' · 기사 ' + r.total.toLocaleString() + '건';
      document.title = r.name + ' · 국가별 중독뉴스 - 중독뉴스';
      var empty = $('cnEmpty');
      empty.hidden = r.total > 0;
      if (!r.total) {
        empty.textContent = '아직 이 나라 기사가 없습니다';
        // 다른 분야나 기간에는 있을 수 있다 — 좁혀 놓은 채면 넓히는 길을 함께
        $('cnWiden').hidden = !(state.f || state.d !== '0');
      } else $('cnWiden').hidden = true;
      more.hidden = page >= r.totalPages;
      more.disabled = false;
      more.setAttribute('data-next', String(page + 1));
      var soc = $('cnSociety');
      soc.hidden = society.indexOf(state.c) < 0;
      $('cnSocietyLink').href = SOCIETY + '/countries/' + state.c;
      if (page > 1 && firstNew) firstNew.querySelector('a').focus({ preventScroll: true });
      $('cnPanel').setAttribute('data-country', state.c);
      $('cnPanel').setAttribute('data-total', String(r.total));
    }).catch(function (e) {
      if (my !== turn) return;
      console.warn('나라 기사 실패', e);
      if (page === 1) {
        list.textContent = '';
        $('cnHead').textContent = nameOf(state.c) || state.c;
        $('cnScope').textContent = '';
        $('cnEmpty').hidden = false;
        $('cnEmpty').textContent = /404/.test(e.message) ? '아직 이 나라 기사가 없습니다' : FAILED;
        more.hidden = true;
        $('cnWiden').hidden = true;
        $('cnSociety').hidden = true;
      }
      more.disabled = false;
    });
  }

  function draw(fresh) {
    turn++;
    press();
    if (fresh) loadCountries();
    else drawCountries();
    return loadArticles(1);
  }

  /** 고른 것을 바꾼다 · toPanel = 좁은 화면이면 기사 목록으로 내려간다 */
  function choose(next, toPanel) {
    var was = state;
    state = Object.assign({}, state, next);
    if (R.href(was) !== R.href(state)) window.history.pushState(null, '', R.href(state));
    var show = function () { if (toPanel && window.innerWidth < 900) $('cnPanel').scrollIntoView({ block: 'start' }); };
    var loaded = draw(was.f !== state.f || was.d !== state.d);
    show();
    loaded.then(show);
  }

  buttons($('cnPeriods'), R.PERIODS, 'd');
  buttons($('cnFields'), R.FIELDS, 'f');
  $('cnAll').addEventListener('click', function () { showAll = !showAll; drawCountries(); });
  $('cnMore').addEventListener('click', function () { loadArticles(Number(this.getAttribute('data-next'))); });
  $('cnWiden').addEventListener('click', function () { choose({ f: '', d: '0' }); });
  window.addEventListener('popstate', function () { state = R.read(window.location.search); draw(true); });

  json('/data/society_countries.json?v=addict5').catch(function () { return { countries: [] }; }).then(function (r) {
    society = r.countries;
    if (state.c !== R.FIRST) globe.turnTo(state.c);
    draw(true);
  });
})();
