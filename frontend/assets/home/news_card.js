// NEWS-ADDICT-9 — 대문 · 지난 주요 뉴스 · 기사별 화면이 함께 쓰는 작은 것들(글 지키기 · 제목 다듬기 · 사진 칸).
// 사진이 없거나 못 불러오면 사진 칸을 두지 않는다(채움 그림 없음).
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.NewsCard = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function href(u) {
    var s = String(u || '');
    return /^https?:\/\//i.test(s) ? esc(s) : '#';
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
    return String((a && a.publishedAt) || '').slice(0, 10);
  }
  function summaryOf(a) {
    return String(a.summary || a.teaser || '').trim();
  }
  /** 사진 칸(없으면 빈 글). cls = 칸의 이름 */
  // 매체 로고 · 공유용 기본 그림은 그 기사의 사진이 아니다 → 사진이 없는 기사로 본다(main.js photoBox 와 같은 규칙)
  var STOCK = /(?:^|[\/_.-])(?:og[_-]?(?:image|img|assembly)|(?:go|sns|kakao|fb)[_-]?share|share[_-]?(?:img|image)|opengraph|no[_-]?(?:image|img|photo)|(?:site|main|top|news)?[_-]?logo|default[_-]?(?:img|image|thumb)|thumb[_-]?default)[^\/]*$|_Twitter_\d+x\d+|NEWSFLASH/i;
  function photo(a, cls) {
    var src = String(a.imageUrl || '');
    return /^https?:\/\//i.test(src) && !STOCK.test(src.split('?')[0])
      ? '<div class="photo ' + cls + '"><img src="' + esc(a.imageUrl) + '" alt="" loading="lazy" referrerpolicy="no-referrer"></div>' : '';
  }
  /** 요약 줄(없으면 빈 글). lines = 보일 줄 수 */
  function summary(a, lines) {
    var s = summaryOf(a);
    return s ? '<p class="sum sum' + lines + '">' + esc(s) + '</p>' : '';
  }
  /** 못 불러온 사진은 칸째 없앤다 → 사진이 없는 기사와 같은 모양(hasPhoto 를 뗀다) */
  function dropBroken(root) {
    var drop = function (im) {
      var box = im.closest ? im.closest('.photo') : im.parentNode;
      if (!box || !box.parentNode) return;
      box.parentNode.classList.remove('hasPhoto');
      box.parentNode.removeChild(box);
    };
    root.querySelectorAll('.photo img').forEach(function (im) {
      if (im.complete && im.getAttribute('src') && !im.naturalWidth && im.loading !== 'lazy') return drop(im);
      im.addEventListener('error', function () { drop(im); });
      // 한두 점짜리 그림(자리만 차지하는 것)도 사진으로 보지 않는다
      im.addEventListener('load', function () { if (im.naturalWidth < 40 || im.naturalHeight < 40) drop(im); });
    });
  }

  return { esc: esc, href: href, cleanTitle: cleanTitle, ymd: ymd, summaryOf: summaryOf, photo: photo, summary: summary, dropBroken: dropBroken };
});
