// NEWS-ADDICT-9 ■5 마 — 기사 한 편의 공유용 화면. 주소 = /article.html?id=번호 · 자료 = /articles/:id/page(읽기만).
// 제목 · 매체 · 날짜 · 요약 · 원문으로 가는 연결 · 같은 분야의 다른 기사. 본문 전체는 싣지 않는다.
(function () {
  'use strict';
  var K = window.NewsCard;
  var box = document.getElementById('artBox');
  var id = new URLSearchParams(window.location.search).get('id');

  function done(html) {
    box.innerHTML = html;
    K.dropBroken(box);
    box.setAttribute('data-ready', '1');
  }
  function gone() {
    document.title = '기사를 찾을 수 없습니다 - 중독뉴스';
    done('<h1 class="artTitle">기사를 찾을 수 없습니다</h1><p class="artNone">주소가 잘못되었거나 지금은 싣지 않는 기사입니다.</p><p class="more"><a class="link" href="/">중독뉴스 첫 화면으로 →</a></p>');
  }
  function wireCopy() {
    var b = document.getElementById('artCopy'), said = document.getElementById('artCopied');
    b.addEventListener('click', function () {
      var url = window.location.origin + '/article.html?id=' + encodeURIComponent(id);
      var ok = function () { said.textContent = '주소를 복사했습니다.'; };
      var no = function () { said.textContent = url; };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(url).then(ok, no); else no();
    });
  }

  if (!/^[1-9]\d{0,9}$/.test(id || '')) return gone();
  fetch(window.API_BASE + '/articles/' + id + '/page').then(function (r) {
    // 없는 기사면 서버가 그렇다고 답한다. 서버가 아직 이 주소를 모르는 때(Cannot GET)는 잠시 뒤 다시 열라고 알린다
    if (r.status === 404 || r.status === 400) return r.text().then(function (t) { if (/Cannot GET/.test(t)) throw new Error('HTTP 404'); return null; });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return r.json();
  }).then(function (r) {
    if (!r) return gone();
    var a = r.article;
    var title = K.cleanTitle(a.title, a.source);
    document.title = title + ' - 중독뉴스';
    var pic = K.photo(a, 'artImage');
    var video = a.sourceType === 'broadcast';
    done('<article class="art' + (pic ? ' hasPhoto' : '') + '">' +
      '<h1 class="artTitle">' + K.esc(title) + '</h1>' +
      '<p class="meta"><span>' + K.esc(a.source || '') + '</span><span>' + K.esc(K.ymd(a)) + '</span><span>' + K.esc(a.category || '') + '</span></p>' +
      (a.originalTitle && a.originalTitle !== a.title ? '<p class="artOriginal" lang="' + K.esc(a.lang || '') + '">' + K.esc(K.cleanTitle(a.originalTitle, a.source)) + '</p>' : '') +
      pic + (K.summaryOf(a) ? '<p class="artSummary">' + K.esc(K.summaryOf(a)) + '</p>' : '') +
      '<p class="artActs"><a class="artGo" href="' + K.href(a.sourceUrl) + '" target="_blank" rel="noopener noreferrer">' + (video ? '영상 보러 가기 ↗' : '원문 읽으러 가기 ↗') + '</a>' +
        '<button type="button" class="pastBtn" id="artCopy">주소 복사</button><span id="artCopied" role="status"></span></p></article>' +
      (r.others.length ? '<section class="artOthers"><h2 class="artSub">같은 분야의 다른 기사</h2><ul>' + r.others.map(function (o) {
        return '<li class="row"><a class="rowTitle" href="/article.html?id=' + K.esc(o.id) + '">' + K.esc(K.cleanTitle(o.title, o.source)) + '</a>' +
          '<p class="meta"><span>' + K.esc(o.source || '') + '</span><span>' + K.esc(K.ymd(o)) + '</span></p></li>';
      }).join('') + '</ul></section>' : ''));
    wireCopy();
  }).catch(function (e) {
    console.warn('기사 화면 실패', e);
    done('<p class="artNone">소식을 불러오지 못했습니다. 잠시 뒤 다시 열어 주세요.</p>');
  });
})();
