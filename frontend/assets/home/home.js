// NEWS-Q23 ■2 · Q24 ■3 · 대문 한 벌: 운영 / (body data-home="live" = B · 글 /messages/ko.json · 바닥글은 index.html) ·
// 미리보기 /preview/home(A = 기본 · B = ?v=b · 글 /messages/preview/ko.json). 자료 = 공개 API(읽기만).
// 구간 순서(ADDICT-5): 주요 뉴스(전국 사안만 · 없으면 칸 숨김) → 들어온 소식 한 줄(누르면 목록) → 분야별 기사 → 나라별 중독뉴스(작은 지구본 · 나라 다섯 · 해외 최신) → 방송(같은 방송은 한 편) → 오늘의 중독백과 → 바닥.
// 구간은 모두 같은 칸(frame.css): 제목 띠 + 내용이 한 테두리 안에.
// 운영 수·로그(수집 소스 수 · 차단 · 수동 확인)는 읽지도 싣지도 않는다.
(function () {
  'use strict';
  var API = window.API_BASE;
  var SOCIETY = 'https://www.addictionsociety.net';
  var LIVE = document.body.getAttribute('data-home') === 'live';
  var planB = LIVE || new URLSearchParams(window.location.search).get('v') === 'b';
  var app = document.getElementById('app');
  var M = {};

  // 유형 판정(규칙만 · 제목에서 가장 많이 나온 유형 · 제목에 없으면 요약에서 · 같으면 아래 차례). 색만으로 가르지 않게 이름이 언제나 옆에 붙는다.
  var TYPE_RULES = [
    ['gambling', /도박|카지노|바카라|토토|사행|베팅|경마|gambl|casino|betting/gi],
    ['drug', /마약|약물|펜타닐|대마|필로폰|투약|오피오이드|위해\s?감소|해악\s?감소|drug|opioid|fentanyl|cannabis|overdose/gi],
    ['tobacco', /담배|흡연|금연|니코틴|베이프|노담|tobacco|nicotine|vap(e|ing)|smok/gi],
    ['alcohol', /알코올|음주|절주|단주|주류|alcohol|drink/gi],
    ['game', /게임|gaming/gi],
    ['smartphone', /스마트폰|디지털|인터넷\s?중독|도파민|스크롤|숏폼|과의존|과몰입|(^|[\s'"])폰(?=[은는이가을를과에의\s])|SNS|smartphone|social media/gi],
  ];

  function typeOf(a) {
    var fields = [a.title || '', a.summary || ''];
    for (var f = 0; f < fields.length; f++) {
      var best = 'none', bestN = 0;
      for (var i = 0; i < TYPE_RULES.length; i++) {
        var n = (fields[f].match(TYPE_RULES[i][1]) || []).length;
        if (n > bestN) { best = TYPE_RULES[i][0]; bestN = n; }
      }
      if (bestN) return best;
    }
    return 'none';
  }

  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function href(u) {
    var s = String(u || '');
    return /^https?:\/\//i.test(s) ? esc(s) : '#';
  }
  function fill(tpl, vars) {
    return String(tpl).replace(/\{(\w+)\}/g, function (_m, k) { return vars[k]; });
  }
  // 제목 꼬리 「 - 매체」 떼기(매체는 따로 보임 · 두 번 붙은 것까지)
  // 부제목은 남긴다: 주소이거나 매체 이름 꼴일 때만 뗀다
  function cleanTitle(title, source) {
    var t = String(title || '');
    var flat = function (s) { return String(s || '').toLowerCase().replace(/[^가-힣a-z0-9]/g, ''); };
    var before = '';
    var full = ' - ' + source;
    if (source && t.length > full.length && t.slice(-full.length) === full) { before = flat(source); t = t.slice(0, -full.length); }
    for (var n = 0; n < 2; n++) {
      var i = t.lastIndexOf(' - ');
      var tail = t.slice(i + 3);
      if (i <= 0 || tail.length > 40) break;
      var known = (flat(source) && flat(tail) === flat(source)) || /https?:|\.[a-z]{2,4}\b/i.test(tail);
      var phrase = tail.length > 30 || /["'“”‘’「」\[\]?!…,]|^\d/.test(tail) || tail.split(/\s+/).length > 4;
      if (!known && (n ? flat(tail) !== before : phrase)) break;
      before = flat(tail);
      t = t.slice(0, i);
    }
    return t;
  }
  function ymd(a) {
    return String(a.publishedAt || '').slice(0, 10);
  }
  function kstDay(iso) {
    var t = Date.parse(iso);
    return isNaN(t) ? '' : new Date(t + 9 * 3600 * 1000).toISOString().slice(0, 10);
  }
  function monthDay(day) {
    return Number(day.slice(5, 7)) + '월 ' + Number(day.slice(8, 10)) + '일';
  }
  function json(url) {
    return fetch(url).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    });
  }
  function api(path) {
    return json(API + path).catch(function (e) {
      console.warn('대문 자료 실패', path, e);
      return null;
    });
  }
  function typeTag(a) {
    var t = typeOf(a);
    return '<span class="type"><span class="dot ' + t + '"></span>' + esc(M.types[t]) + '</span>';
  }
  function metaLine(a) {
    return '<p class="meta">' + typeTag(a) + '<span>' + esc(a.source || '') + '</span><span>' + esc(ymd(a)) + '</span></p>';
  }
  function img(src) {
    return /^https?:\/\//i.test(String(src || '')) ? '<img src="' + esc(src) + '" alt="" loading="lazy" referrerpolicy="no-referrer">' : '';
  }

  function section(tone, kicker, title, desc, body) {
    return '<section class="section ' + tone + '">' +
      '<div class="sectionHead"><div class="inner">' +
        (kicker ? '<p class="kicker">' + esc(kicker) + '</p>' : '') +
        '<h2 class="title">' + esc(title) + '</h2>' +
        (desc ? '<p class="desc">' + esc(desc) + '</p>' : '') +
      '</div></div>' +
      '<div class="sectionBody"><div class="inner body">' + body + '</div></div>' +
    '</section>';
  }

  function sameBlock(a) {
    var members = a.clusterMembers || [];
    var n = a.clusterSize || 1;
    if (n < 2 || !members.length) return '';
    return '<details class="same"><summary>' + esc(fill(M.top.cluster, { n: n })) + '</summary><ul>' +
      members.map(function (m) {
        return '<li><a href="' + href(m.sourceUrl) + '" target="_blank" rel="noopener noreferrer">' + esc(cleanTitle(m.title, m.source)) + '</a> · ' + esc(m.source || '') + '</li>';
      }).join('') + '</ul></details>';
  }

  function topSection(top) {
    if (!top) return section('', M.top.kicker, M.top.title, '', '<p class="empty">' + esc(M.failed) + '</p>');
    if (!top.length) return ''; // ADDICT-4 ■2: 전국 사안이 없는 날은 칸을 두지 않는다
    var first = top[0];
    var win = first.topWindow === '7d' ? M.top.window7d : M.top.window72h;
    // NEWS-ADDICT-7 ■7: 그림이 없으면 그림 칸을 두지 않는다(글이 칸 너비를 다 쓴다)
    var pic = img(first.imageUrl);
    var card = '<article class="topCard' + (pic ? '' : ' noImage') + '">' +
      (pic ? '<div class="topImage">' + pic + '</div>' : '') +
      '<div class="topText">' + metaLine(first) +
        '<h3 class="topTitle"><a href="' + href(first.sourceUrl) + '" target="_blank" rel="noopener noreferrer">' + esc(cleanTitle(first.title, first.source)) + '</a></h3>' +
        ((first.summary || first.teaser || '').trim() ? '<p class="summary3">' + esc(first.summary || first.teaser) + '</p>' : '') +
        sameBlock(first) +
      '</div></article>';
    var minis = top.slice(1, 3).map(function (a, i) {
      return '<div class="mini"><span class="miniRank">' + (i + 2) + '</span>' +
        '<a class="miniTitle" href="' + href(a.sourceUrl) + '" target="_blank" rel="noopener noreferrer" title="' + esc(cleanTitle(a.title, a.source)) + '">' + esc(cleanTitle(a.title, a.source)) + '</a>' +
        metaLine(a) + '</div>';
    }).join('');
    return section('', M.top.kicker ? M.top.kicker + ' · ' + win : win, M.top.title, '', card + (minis ? '<div class="topMinis">' + minis + '</div>' : ''));
  }

  // 들어온 소식 한 줄(ADDICT-4 ■5): 「오늘 들어온 소식: 기사 6 · 방송 0 · 해외 0 / 최근 7일: 89 · 3 · 16」. 날 = 가장 늦은 수집 날(KST) — 정오 앞이면 어제이고 날짜가 그대로 보인다.
  // 수를 누르면 그날 들어온 목록이 아래에 펼쳐진다(단추 · 키보드로도). 수 = 목록의 길이(TodayRules.tiles).
  // 목록 응답(today-list)이 없으면(백엔드가 옛 판) 옛 수(today-counts)만 보이고 눌리지 않는다.
  var TODAY = { tiles: [], day: '', isToday: false, open: '' };
  function todaySection(list, counts) {
    var T = window.TodayRules;
    var day = T.dayOf(list, counts);
    if (!day) return '';
    var isToday = day === kstDay(new Date().toISOString());
    var tiles = T.tiles(list, counts);
    TODAY = { tiles: tiles, day: day, isToday: isToday, open: '' };
    var one = function (t) {
      var text = esc(M.today[t.key]) + ' <b>' + t.count + '</b>';
      return t.canOpen
        ? '<button type="button" class="todayBtn" data-today="' + t.key + '" aria-expanded="false" aria-controls="todayPanel">' + text + '</button>'
        : '<span class="todayNum">' + text + '</span>';
    };
    var weeks = tiles.map(function (t) { return t.week; });
    var week = weeks.every(function (w) { return w != null; })
      ? '<span class="todayWeek">/ ' + esc(M.today.week) + ': ' + weeks.join(' · ') + '</span>' : '';
    return '<section class="section todayLine"><div class="sectionBody"><p class="todayRowLine">' +
      '<span class="todayWhen">' + esc(fill(M.today.line, { when: isToday ? M.today.todayWord : monthDay(day) })) + '</span>' +
      tiles.map(one).join('<span class="todaySep">·</span>') + week + '</p>' +
      '<div class="todayPanel" id="todayPanel" role="region" aria-live="polite" hidden></div></div></section>';
  }

  function todayPanelHtml(t) {
    var p = window.TodayRules.panel(t);
    var label = M.today[t.key];
    var when = TODAY.isToday ? M.today.todayWord : monthDay(TODAY.day);
    var head, note = '';
    if (!p.empty) {
      head = fill(M.today.listTitle, { when: when, label: label, n: p.rows.length });
    } else {
      head = fill(M.today.noneTitle, { when: when });
      note = p.rows.length ? fill(M.today.noneLatest, { date: monthDay(p.latestDay), label: label, n: p.rows.length }) : M.today.noneEver;
    }
    var rows = p.rows.map(function (a) {
      return '<li class="todayRow"><a class="todayTitle" href="' + href(a.sourceUrl) + '" target="_blank" rel="noopener noreferrer">' + esc(cleanTitle(a.title, a.source)) +
        '<span class="todayOut"> ' + esc(M.today.out) + '</span></a>' +
        '<p class="meta"><span>' + esc(a.source) + '</span><span>' + esc(a.date) + '</span></p></li>';
    }).join('');
    return '<h3 class="todayHead" id="todayHead" tabindex="-1">' + esc(head) + '</h3>' +
      (note ? '<p class="todayNote">' + esc(note) + '</p>' : '') +
      (rows ? '<ol class="todayList">' + rows + '</ol>' : '');
  }

  function wireToday() {
    var panel = document.getElementById('todayPanel');
    var buttons = app.querySelectorAll('.todayBtn');
    if (!panel || !buttons.length) return;
    var set = function (key) {
      TODAY.open = key;
      for (var i = 0; i < buttons.length; i++) {
        buttons[i].setAttribute('aria-expanded', buttons[i].getAttribute('data-today') === key ? 'true' : 'false');
      }
      var t = null;
      for (var j = 0; j < TODAY.tiles.length; j++) if (TODAY.tiles[j].key === key) t = TODAY.tiles[j];
      if (!t) { panel.hidden = true; panel.innerHTML = ''; return; }
      panel.innerHTML = todayPanelHtml(t);
      panel.setAttribute('data-open', key);
      panel.hidden = false;
    };
    for (var i = 0; i < buttons.length; i++) {
      buttons[i].addEventListener('click', function () {
        var key = this.getAttribute('data-today');
        set(TODAY.open === key ? '' : key);
      });
    }
  }

  function rowsHtml(list) {
    return '<div class="rows">' + list.map(function (a) {
      return '<article class="row"><a class="rowTitle" href="' + href(a.sourceUrl) + '" target="_blank" rel="noopener noreferrer">' + esc(cleanTitle(a.title, a.source)) + '</a>' +
        ((a.summary || '').trim() ? '<p class="rowSummary">' + esc(a.summary) + '</p>' : '') + metaLine(a) + '</article>';
    }).join('') + '</div>';
  }

  // 분야별 기사(ADDICT-4 ■3 · ADDICT-6 ■5: 국내 매체만 · 전국 사안 먼저): 분야 이름은 자료의 이름 그대로(더 보기 = 그 분야 페이지).
  var FIELDS = [
    ['policy', '중독정책'], ['alcohol', '알코올·약물중독'], ['gambling', '도박중독'], ['game', '게임·디지털중독'], ['tobacco', '담배·니코틴', '/countries.html?c=KOR&f=tobacco'], ['issue', '중독사회와 회복'],
  ];

  function fieldsSection(picked) {
    var blocks = picked.fields.map(function (f, i) {
      if (f.missing) return ''; // 자료를 주는 쪽이 아직 옛 판이라 이 칸을 모른다
      var name = FIELDS[i][1];
      var more = FIELDS[i][2] || '/category.html?cat=' + encodeURIComponent(name);
      var rows = f.rows.length ? '<ul class="fieldRows">' + f.rows.map(function (a) {
        return '<li class="fieldRow"><a class="rowTitle" href="' + href(a.sourceUrl) + '" target="_blank" rel="noopener noreferrer">' + esc(cleanTitle(a.title, a.source)) + '</a>' +
          '<p class="meta"><span>' + esc(a.source || '') + '</span><span>' + esc(ymd(a)) + '</span></p>' + sameBlock(a) + '</li>';
      }).join('') + '</ul>' : '<p class="empty">' + esc(f.failed ? M.failed : f.quiet ? M.fields.quiet : M.fields.shown) + '</p>';
      return '<section class="fieldBlock" data-field="' + f.key + '"><h3 class="fieldHead"><span class="fieldDot ' + f.key + '"></span>' + esc(name) + '</h3>' + rows +
        '<p class="fieldMore"><a class="link" href="' + esc(more) + '" aria-label="' + esc(name + ' ' + M.fields.more) + '">' + esc(M.fields.more) + '</a></p></section>';
    }).join('');
    return section('', M.fields.kicker, M.fields.title, '', '<div class="fieldGrid">' + blocks + '</div>');
  }

  // 방송(ADDICT-4 ■4): 같은 방송은 한 편(HomeRules.foldEpisodes) · 최근 6편은 그림과 함께 · 나머지는 단추를 누르면 날짜 차례로 모두.
  function broadcastSection(broadcasts) {
    var list = window.HomeRules.foldEpisodes(broadcasts && broadcasts.items);
    if (!list.length) return section('toneDown', M.broadcast.kicker, M.broadcast.title, M.broadcast.desc, '<p class="empty">' + esc(broadcasts ? M.empty : M.failed) + '</p>');
    var meta = function (e) {
      return '<p class="meta">' + typeTag(e.main) + '<span>' + esc(e.main.source || '') + '</span><span>' + esc(e.day) + '</span></p>';
    };
    var others = function (e) {
      return e.others.length ? '<details class="same"><summary>' + esc(fill(M.broadcast.others, { n: e.others.length })) + '</summary><ul>' + e.others.map(function (a) {
        return '<li><a href="' + href(a.sourceUrl) + '" target="_blank" rel="noopener noreferrer">' + esc(a.title) + '</a></li>';
      }).join('') + '</ul></details>' : '';
    };
    var cards = '<div class="cards">' + list.slice(0, 6).map(function (e) {
      return '<article class="card" data-episode="' + esc(e.key) + '"><div class="cardImage">' + img(e.main.imageUrl) + '</div><div class="cardText">' +
        '<a class="cardTitle" href="' + href(e.main.sourceUrl) + '" target="_blank" rel="noopener noreferrer">' + esc(e.main.title) + '</a>' +
        meta(e) + others(e) + '</div></article>';
    }).join('') + '</div>';
    var past = list.slice(3); // 앞의 셋은 전화에서만(넓은 화면은 위 그림 칸에 이미 있다)
    var more = list.length > 3 ? '<p class="more' + (list.length > 6 ? '' : ' onlyPhone') + '"><button type="button" class="pastBtn" id="pastBtn" aria-expanded="false" aria-controls="pastList">' + esc(M.broadcast.past) + '</button></p>' +
      '<div class="pastList" id="pastList" hidden><ul>' + past.map(function (e, i) {
        return '<li class="event' + (i < 3 ? ' onlyPhone' : '') + '" data-episode="' + esc(e.key) + '"><span class="eventDate">' + esc(e.day) + '</span><span class="dot ' + typeOf(e.main) + '"></span>' +
          '<div class="eventBody"><a href="' + href(e.main.sourceUrl) + '" target="_blank" rel="noopener noreferrer">' + esc(e.main.title) + '</a>' +
          '<p class="meta"><span>' + esc(M.types[typeOf(e.main)]) + '</span><span>' + esc(e.main.source || '') + '</span></p>' + others(e) + '</div></li>';
      }).join('') + '</ul><p class="more"><a class="link" href="' + SOCIETY + '/timeline" target="_blank" rel="noopener noreferrer">' + esc(M.broadcast.timeline) + '</a></p></div>' : '';
    return section('toneDown', M.broadcast.kicker, M.broadcast.title, M.broadcast.desc, cards + more);
  }

  function wirePast() {
    var btn = document.getElementById('pastBtn');
    var box = document.getElementById('pastList');
    if (!btn || !box) return;
    btn.addEventListener('click', function () {
      box.hidden = !box.hidden;
      btn.setAttribute('aria-expanded', String(!box.hidden));
      btn.textContent = box.hidden ? M.broadcast.past : M.broadcast.pastClose;
    });
  }

  // NEWS-ADDICT-5 ■3: 나라별 중독뉴스 — 작은 지구본 옆에 기사 많은 나라 다섯 곳, 그 아래 「해외 최신」. 그리는 코드는 늦게 받는다(news_globe.js).
  // 나라마다의 수는 최근 90일. 수를 못 읽으면(백엔드가 옛 판) 지구본 없이 해외 최신만 보인다.
  function countrySection(grouped, top, seen, countries) {
    var c = M.countries;
    var five = ((countries && countries.countries) || []).slice(0, 5);
    var globe = five.length ? '<div class="cnHome"><div><div class="cnGlobe" id="homeGlobe"><p class="globeWait">' + esc(c.wait) + '</p></div></div>' +
      '<div><h3 class="cnListHead">' + esc(c.five) + ' <span>' + esc(c.period) + '</span></h3><ul class="cnCountries">' + five.map(function (x) {
        return '<li><a class="cnCountry" href="/countries.html?c=' + esc(x.iso3) + '"><span class="cnName">' + esc(x.name) + '</span><span class="cnNum">' + esc(fill(c.count, { n: x.count.toLocaleString() })) + '</span></a></li>';
      }).join('') + '</ul><p class="cnNote">' + esc(c.how) + '</p><p class="more"><a class="link" href="/countries.html">' + esc(c.open) + '</a></p></div></div>' : '';
    var list = window.HomeRules.pickWorld(grouped && grouped.items, top, seen, 6);
    var latest = list.length ? rowsHtml(list) : '<p class="empty">' + esc(grouped ? M.empty : M.failed) + '</p>';
    return section('', '', c.title, '', globe + '<h3 class="cnLatest">' + esc(c.latest) + '</h3>' + latest);
  }

  // 오늘의 중독백과(Q24 판 2): 옛 대문과 같은 길 · 같은 후보(최근 조류 우선, 없으면 전체). 「오늘의」이므로 새로 열어도 하루 한 항목(KST 날 번호로 고름).
  function encPick(items) {
    var pool = items.filter(function (x) { return x.trend; });
    var list = pool.length ? pool : items;
    var dayNo = Math.floor(Date.parse(kstDay(new Date().toISOString())) / 86400000);
    return list[dayNo % list.length];
  }

  function encyclopediaSection(items) {
    var t = items && items.length ? encPick(items) : null;
    var body = t
      ? '<article class="encCard"><h3 class="encTerm"><a href="/encyclopedia.html?id=' + encodeURIComponent(t.id) + '">' + esc(t.termKo) + '</a></h3>' +
        '<p class="encEn">' + esc(t.termEn) + '</p><p class="summary3">' + esc(t.definition) + '</p></article>' +
        '<p class="more"><a class="link" href="/encyclopedia.html?id=' + encodeURIComponent(t.id) + '">' + esc(M.enc.more) + '</a></p>'
      : '<p class="empty">' + esc(items ? M.empty : M.failed) + '</p>';
    return section('toneDown', M.enc.kicker, M.enc.title, '', body);
  }

  function headHtml() {
    var n = M.nav;
    var cat = function (name, label) {
      return '<a href="/category.html?cat=' + encodeURIComponent(name) + '">' + esc(label) + '</a>';
    };
    var band = LIVE ? '' : '<div class="band"><span>' + esc(M.band.label) + '</span>' +
        '<a href="/preview/home"' + (planB ? '' : ' aria-current="true"') + '>' + esc(M.band.a) + '</a>' +
        '<a href="/preview/home?v=b"' + (planB ? ' aria-current="true"' : '') + '>' + esc(M.band.b) + '</a></div>';
    var brandHref = LIVE ? '/' : '/preview/home' + (planB ? '?v=b' : '');
    return band +
      '<header class="head"><div class="headInner">' +
        '<a class="brand" href="' + brandHref + '"><img class="brandLogo" src="/assets/home/logo-white.svg?v=addict4" alt="' + esc(M.brand) + '" width="100" height="37"></a>' +
        '<nav class="nav"><a href="/" aria-current="page">' + esc(n.home) + '</a>' +
          cat('중독정책', n.policy) + cat('알코올·약물중독', n.alcohol) + cat('도박중독', n.gambling) +
          cat('게임·디지털중독', n.game) + cat('중독사회와 회복', n.issue) +
          (n.rapha ? '<a href="/rapha.html">' + esc(n.rapha) + '</a>' : '') +
          (n.feature ? '<a href="/feature.html">' + esc(n.feature) + '</a>' : '') +
          '<a href="/encyclopedia.html">' + esc(n.encyclopedia) + '</a><a href="/reports.html">' + esc(n.reports) + '</a>' +
          (n.countries ? '<a href="/countries.html">' + esc(n.countries) + '</a>' : '') +
          (n.about ? '<a href="/about.html">' + esc(n.about) + '</a>' : '') +
          '<a class="out" href="' + SOCIETY + '" target="_blank" rel="noopener noreferrer">' + esc(n.society) + '</a></nav>' +
      '</div></header>';
  }

  function bottomHtml(version) {
    if (LIVE) return ''; // 운영 바닥글은 index.html + footer.js
    var b = M.bottom;
    var publisher = (window.SITE_PUBLISHER && window.SITE_PUBLISHER.ko) || '';
    var commit = version && /^[0-9a-f]{7,40}$/.test(String(version.commit || '')) ? String(version.commit).slice(0, 7) : '';
    return '<footer class="bottom"><div class="bottomInner">' +
        '<p>' + esc(publisher) + ' · ' + esc(b.address) + '</p>' +
        '<p>' + esc(b.together) + ' <a href="' + SOCIETY + '" target="_blank" rel="noopener noreferrer">' + esc(b.society) + '</a> · ' +
          '<a href="https://statory.org" target="_blank" rel="noopener noreferrer">' + esc(b.statory) + '</a> · ' +
          '<a href="https://www.raphacom.net" target="_blank" rel="noopener noreferrer">' + esc(b.rapha) + '</a></p>' +
      '</div><div class="bottomInner bottomSmall">' +
        '<p>' + esc(b.copyright) + '</p>' +
        '<p>' + (commit ? esc(fill(b.build, { commit: commit })) + ' · ' : '') + '<a href="/admin.html" rel="nofollow">' + esc(b.admin) + '</a></p>' +
      '</div></footer>';
  }

  var encLoad = null;
  json(LIVE ? '/messages/ko.json' : '/messages/preview/ko.json').then(function (messages) {
    M = messages;
    document.title = M.pageTitle;
    if (planB) app.classList.add('planB');
    app.innerHTML = headHtml();
    // 백과 응답은 큼(900KB 남짓 · 옛 대문과 같은 길) — 다른 구간을 기다리게 하지 않고 따로 채운다. 글이 없는 미리보기는 부르지 않음.
    encLoad = M.enc ? api('/encyclopedia') : null;
    return Promise.all([
      api('/articles/top'),
      api('/articles/today-counts'),
      api('/articles/latest-paged?kind=broadcast&limit=100&page=1&group=none'),
      // NEWS-ADDICT-7 ■2: 칸마다의 기사(기사의 분야로 나눈 것). 못 읽으면 옛 길(분류)로.
      api('/articles/home-fields').then(function (by) {
        return by ? FIELDS.map(function (f) { return f[0] in by ? by[f[0]] : undefined; })
          : Promise.all(FIELDS.map(function (f) { return f[2] ? undefined : api('/articles/category/' + f[0] + '?limit=40&foreign=0'); }));
      }),
      api('/articles/latest-paged?limit=60&page=1&foreign=1'),
      LIVE ? null : json('/version.json').catch(function () { return null; }),
      api('/articles/today-list'),
      api('/articles/countries?days=90'),
    ]);
  }).then(function (r) {
    var top = r[0], counts = r[1], casts = r[2], byField = r[3], grouped = r[4], version = r[5], todayList = r[6], countries = r[7];
    var picked = window.HomeRules.pickFields(
      FIELDS.map(function (f, i) { return { key: f[0], items: byField[i] }; }), (top || []).slice(0, 3), kstDay(new Date().toISOString()), 3);
    app.innerHTML = headHtml() + '<main>' +
      topSection(top) + todaySection(todayList, counts) + fieldsSection(picked) +
      countrySection(grouped, (top || []).slice(0, 3), picked.seen, countries) + broadcastSection(casts) + (M.enc ? '<div id="encSlot"></div>' : '') +
      '</main>' + bottomHtml(version);
    app.setAttribute('data-ready', '1');
    wireToday();
    wirePast();
    var globeBox = document.getElementById('homeGlobe');
    if (globeBox && window.NewsGlobe) {
      // 지구본의 높이 = 너비(300px 안) — 범례는 나라별 중독뉴스 화면에 있다
      var legend = document.createElement('div');
      window.NewsGlobe.mount(globeBox, {
        labels: M.countries, legendBox: legend, maxWidth: 300,
        onPick: function (iso3) { window.location.assign('/countries.html?c=' + iso3); },
      }).setCounts(countries.countries);
    }
    if (encLoad) {
      encLoad.then(function (items) {
        document.getElementById('encSlot').outerHTML = encyclopediaSection(items);
      });
    }
    // 그림이 깨지면 빈 파랑 칸으로(외부 그림 · 대체 글 없음)
    var imgs = app.querySelectorAll('img');
    for (var i = 0; i < imgs.length; i++) {
      imgs[i].addEventListener('error', function () {
        var box = this.parentNode;
        this.remove();
        if (box && box.className === 'topImage') { box.parentNode.classList.add('noImage'); box.remove(); }
      });
    }
  }).catch(function (e) {
    // 글 파일을 못 읽었거나 그리다 깨짐 — 빈 화면 대신 한 줄(글 파일이 없으면 영어 한 줄)
    console.error('대문 실패', e);
    app.insertAdjacentHTML('beforeend', '<p class="empty" style="padding:24px">' + esc(M.failed || 'Failed to load.') + '</p>');
  });
})();
