// NEWS-ADDICT-9 ■5 다 — 지난 주요 뉴스를 날짜로 찾아보기. 주소 = /top-news.html?d=YYYY-MM-DD · 자료 = /articles/top-past(읽기만).
(function () {
  'use strict';
  var K = window.NewsCard;
  var $ = function (id) { return document.getElementById(id); };
  var TITLE = document.title;
  var DAY = 86400000, turn = 0;
  var today = new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);
  var first = $('pastDate').min;
  var day = '';

  function shift(d, n) { return new Date(Date.parse(d) + n * DAY).toISOString().slice(0, 10); }
  function words(d) { return Number(d.slice(0, 4)) + '년 ' + Number(d.slice(5, 7)) + '월 ' + Number(d.slice(8, 10)) + '일'; }
  function valid(d) { return /^\d{4}-\d{2}-\d{2}$/.test(d || '') && !isNaN(Date.parse(d)) && d >= first && d <= today; }

  function card(a, i) {
    var pic = K.photo(a, 'pastImage');
    return '<li class="pastItem' + (pic ? ' hasPhoto' : '') + '">' + pic + '<div class="pastText">' +
      '<h3><a class="miniTitle" href="' + K.href(a.sourceUrl) + '" target="_blank" rel="noopener noreferrer">' + K.esc(K.cleanTitle(a.title, a.source)) + '</a></h3>' +
      K.summary(a, 3) +
      '<p class="meta"><span>' + K.esc(a.source || '') + '</span><span>' + K.esc(K.ymd(a)) + '</span><a class="link" href="/article.html?id=' + K.esc(a.id) + '">공유용 화면</a></p></div></li>';
  }

  function show(d, push) {
    day = valid(d) ? d : today;
    var my = ++turn;
    $('pastDate').value = day;
    $('pastPrev').disabled = day <= first;
    $('pastNext').disabled = day >= today;
    $('pastHead').textContent = words(day) + ' 주요 뉴스';
    document.title = words(day) + ' ' + TITLE;
    $('pastNote').textContent = '불러오는 중입니다.';
    $('pastList').innerHTML = '';
    if (push) window.history.pushState(null, '', '/top-news.html?d=' + day);
    $('pastBox').removeAttribute('data-ready');
    fetch(window.API_BASE + '/articles/top-past?date=' + day)
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(function (r) {
        if (my !== turn) return;
        $('pastNote').textContent = r.items.length ? '' : '이 날은 주요 뉴스로 고른 기사가 없습니다.';
        $('pastList').innerHTML = r.items.map(card).join('');
        K.dropBroken($('pastList'));
      })
      .catch(function (e) {
        if (my !== turn) return;
        console.warn('지난 주요 뉴스 실패', e);
        $('pastNote').textContent = '소식을 불러오지 못했습니다. 잠시 뒤 다시 열어 주세요.';
      })
      .then(function () { if (my === turn) $('pastBox').setAttribute('data-ready', '1'); });
  }

  $('pastDate').max = today;
  $('pastPrev').addEventListener('click', function () { show(shift(day, -1), true); });
  $('pastNext').addEventListener('click', function () { show(shift(day, 1), true); });
  $('pastDate').addEventListener('change', function () { if (valid(this.value)) show(this.value, true); else this.value = day; });
  var fromUrl = function () { return new URLSearchParams(window.location.search).get('d'); };
  window.addEventListener('popstate', function () { show(fromUrl(), false); });
  show(fromUrl(), false);
})();
