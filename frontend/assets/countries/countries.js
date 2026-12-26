// NEWS-ADDICT-1 ■5 — 나라별 쪽(나라 목록 countries.html · 나라 한 곳 country.html?c=KOR).
// 자료는 /data/addict_store_export_v1.json 하나(Statory 곳간 내보내기). 값은 고치지 않는다. 글은 모두 textContent 로 넣는다.
(function () {
  'use strict';
  var R = window.CountryRules;
  var DATA_URL = '/data/addict_store_export_v1.json';
  var app = document.getElementById('countries-app');
  if (!app || !R) return;
  var mode = app.getAttribute('data-page'); // 'list' | 'one'

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function add(parent) {
    for (var n = 1; n < arguments.length; n++) if (arguments[n]) parent.appendChild(arguments[n]);
    return parent;
  }
  function head(kicker, title, desc) {
    var inner = add(el('div', 'inner'), el('p', 'kicker', kicker), el('h1', 'title', title));
    if (desc) inner.appendChild(el('p', 'desc', desc));
    return add(el('div', 'sectionHead'), inner);
  }
  function shell(kicker, title, desc) {
    var body = el('div', 'inner body cty');
    var section = add(el('section', 'section'), head(kicker, title, desc), add(el('div', 'sectionBody'), body));
    app.textContent = '';
    app.appendChild(section);
    return body;
  }

  /** 자료가 없거나 꼴이 다를 때: 「자료 준비 중」(지어낸 수 0). */
  function preparing(why) {
    var body = shell('나라별', '자료 준비 중', '나라별 수는 Statory 곳간에서 내보낸 파일이 실린 뒤에 보입니다.');
    body.appendChild(el('p', 'empty', '지금은 보일 자료가 없습니다.' + (why ? ' (' + why + ')' : '')));
    body.appendChild(add(el('p', 'more'), linkTo('/', '대문으로')));
  }
  function linkTo(href, text, external) {
    var a = el('a', 'link', text);
    a.href = href;
    if (external) { a.target = '_blank'; a.rel = 'noopener noreferrer'; }
    return a;
  }
  function provenance(j) {
    var when = R.exportedAtKst(j.exported_at);
    return el('p', 'ctyProv', '자료: Statory 곳간 내보내기(' + j.contract + ' · ' + String(j.source || '') + ')' + (when ? ' · 내보낸 때 ' + when : '') +
      ' · 수마다 해와 출처를 함께 적습니다. 값이 없는 칸은 「' + R.NO_VALUE + '」입니다.');
  }

  // ── 나라 목록 ──
  function renderList(j) {
    var body = shell('나라별', '나라별 중독 지표', '나라 ' + j.countries.length + '곳 · 분야 다섯(' + j.fields.map(R.fieldName).join(' · ') + ') × 겹 넷(' + j.layers.map(R.layerName).join(' · ') + ')');
    body.appendChild(provenance(j));
    var label = el('label', 'ctySearch');
    var input = el('input');
    input.type = 'search';
    input.placeholder = '나라 이름 · 영어 이름 · ISO3';
    input.setAttribute('aria-label', '나라 찾기');
    add(label, el('span', null, '나라 찾기'), input);
    var count = el('p', 'ctyCount');
    count.setAttribute('aria-live', 'polite');
    var listBox = el('div', 'ctyGroups');
    add(body, label, count, listBox);

    function draw() {
      var q = input.value;
      listBox.textContent = '';
      var shown = 0;
      R.byContinent(j).forEach(function (g) {
        var rows = g.countries.filter(function (c) { return R.matches(c, q); });
        if (!rows.length) return;
        shown += rows.length;
        var ul = el('ul', 'ctyList');
        rows.forEach(function (c) {
          var a = el('a', 'ctyLink');
          a.href = '/country.html?c=' + encodeURIComponent(c.iso3);
          add(a, el('span', 'ctyName', R.countryName(c)), el('span', 'ctyEn', (c.name_ko && c.name_en ? c.name_en + ' · ' : '') + c.iso3));
          var chips = el('span', 'ctyChips');
          R.coverage(j, c).forEach(function (f) {
            var chip = el('span', f.count ? 'ctyChip' : 'ctyChip none', R.fieldName(f.field) + ' ' + (f.count || '없음'));
            chips.appendChild(chip);
          });
          add(ul, add(el('li'), add(a, chips)));
        });
        add(listBox, add(el('section', 'ctyGroup'), el('h2', 'ctyGroupTitle', g.continent + ' · ' + rows.length + '곳'), ul));
      });
      count.textContent = q.trim() ? '찾은 나라 ' + shown + '곳' : '나라 ' + shown + '곳 · 분야 이름 옆 수는 실린 지표 수';
      if (!shown) listBox.appendChild(el('p', 'empty', '찾는 나라가 없습니다.'));
    }
    input.addEventListener('input', draw);
    draw();
  }

  // ── 나라 한 곳 ──
  function indicatorRow(i) {
    var v = R.indicatorView(i);
    var li = el('li', 'ind');
    var top = el('div', 'indTop');
    var val = el('p', 'indValue' + (v.kind === 'none' ? ' none' : ''));
    add(val, el('span', 'indNum', v.value), v.unit ? el('span', 'indUnit', v.unit) : null);
    if (v.kind === 'text') val.appendChild(el('span', 'indTag', '글로 된 답'));
    add(top, el('h4', 'indName', v.name), val);
    // 수 옆에는 늘 해와 출처
    var meta = el('p', 'indMeta');
    add(meta, el('span', 'indYear', v.year + (v.year === R.NO_YEAR ? '' : '년')));
    if (v.source) {
      meta.appendChild(document.createTextNode(' · 출처 '));
      meta.appendChild(v.sourceUrl ? linkTo(v.sourceUrl, v.source, true) : el('span', null, v.source));
    } else {
      meta.appendChild(el('span', null, ' · 출처 표기 없음'));
    }
    add(li, top, meta);
    if (v.measures) add(li, add(el('p', 'indWhat'), el('span', 'indWhatLabel', '무엇을 잰 수인가'), el('span', null, v.measures)));
    if (v.population) add(li, add(el('p', 'indWhat'), el('span', 'indWhatLabel', '누구 · 어디'), el('span', null, v.population)));
    return li;
  }

  function renderOne(j, c) {
    var name = R.countryName(c);
    document.title = name + ' - 나라별 중독 지표 - 중독뉴스';
    var body = shell('나라별', name, (c.name_ko && c.name_en ? c.name_en + ' · ' : '') + c.iso3 + (c.continent ? ' · ' + c.continent : ''));
    add(body, add(el('p', 'more'), linkTo('/countries.html', '← 나라 목록')), provenance(j));
    var m = R.matrix(j, c);

    // 한눈 표: 분야 다섯 × 겹 넷
    var table = el('table', 'ctyMatrix');
    table.appendChild(el('caption', null, '분야 다섯 × 겹 넷 — 칸의 수는 실린 지표 수'));
    var hr = el('tr');
    hr.appendChild(el('th', null, '분야'));
    j.layers.forEach(function (l) { var th = el('th', null, R.layerName(l)); th.scope = 'col'; hr.appendChild(th); });
    add(table, add(el('thead'), hr));
    var tb = el('tbody');
    m.forEach(function (row) {
      var tr = el('tr');
      var th = el('th', null, R.fieldName(row.field));
      th.scope = 'row';
      tr.appendChild(th);
      row.cells.forEach(function (cell) {
        var td = el('td', cell.count ? null : 'none');
        if (cell.count) {
          var a = el('a', 'link', '지표 ' + cell.count + '개');
          a.href = '#cell-' + row.field + '-' + cell.layer;
          td.appendChild(a);
        } else {
          td.textContent = R.NO_VALUE;
        }
        tr.appendChild(td);
      });
      tb.appendChild(tr);
    });
    add(table, tb);
    add(body, add(el('div', 'ctyMatrixWrap'), table));

    // 분야마다 겹 넷
    m.forEach(function (row) {
      var sec = el('section', 'ctyField');
      sec.appendChild(el('h2', 'ctyFieldTitle', R.fieldName(row.field)));
      var notes = [];
      (c.policy_summary || []).forEach(function (p) {
        if (p.field === row.field && Number(p.items_total) > 0) notes.push('정책 항목 ' + p.items_total + '개 가운데 값이 있는 것 ' + p.items_with_value + '개');
      });
      var cards = c.card_counts && c.card_counts[row.field];
      var news = c.news_counts && c.news_counts[row.field];
      if (cards != null || news != null) notes.push('곳간에 모인 카드 ' + (cards == null ? '-' : cards) + '장 · 기사 ' + (news == null ? '-' : news) + '건');
      if (notes.length) sec.appendChild(el('p', 'ctyFieldNote', notes.join(' · ')));
      row.cells.forEach(function (cell) {
        var box = el('div', 'ctyCell');
        box.id = 'cell-' + row.field + '-' + cell.layer;
        box.appendChild(el('h3', 'ctyCellTitle', R.layerName(cell.layer)));
        if (!cell.count) {
          box.appendChild(el('p', 'indNone', R.NO_VALUE));
        } else {
          var ul = el('ul', 'indList');
          cell.indicators.forEach(function (i) { ul.appendChild(indicatorRow(i)); });
          box.appendChild(ul);
        }
        if (cell.notCarried > 0) box.appendChild(el('p', 'ctyCellNote', '이 칸에서 싣지 않은 지표 ' + cell.notCarried + '개(곳간 표기)'));
        sec.appendChild(box);
      });
      body.appendChild(sec);
    });
    add(body, add(el('p', 'more'), linkTo('/countries.html', '← 나라 목록')));
  }

  function notFound(code) {
    var body = shell('나라별', '찾는 나라가 없습니다', code ? '「' + code + '」 은(는) 자료에 없는 나라 표기입니다.' : '나라 표기(c=ISO3)가 없습니다.');
    body.appendChild(add(el('p', 'more'), linkTo('/countries.html', '나라 목록으로')));
  }

  fetch(DATA_URL).then(function (r) {
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return r.json();
  }).then(function (j) {
    var bad = R.checkExport(j);
    if (bad) return preparing(bad);
    if (mode === 'list') return renderList(j);
    var code = new URLSearchParams(location.search).get('c') || '';
    var c = R.findCountry(j, code);
    return c ? renderOne(j, c) : notFound(code);
  }).catch(function (e) {
    console.warn('나라별 자료 실패', e);
    preparing('자료를 읽지 못함');
  });
})();
