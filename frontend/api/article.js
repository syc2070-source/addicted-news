// NEWS-ADDICT-10 ■4 — /article.html?id=번호 를 기사마다 다른 미리보기 글(제목 · 요약 앞부분 · 대표 사진)로 낸다. Vercel 서버 기능 하나(vercel.json 의 rewrites).
// 화면의 몸은 article_page.html 그대로이고(기사 내용은 브라우저가 그린다), 여기서는 머리의 <!--meta--> 칸만 채운다. 본문 전체는 싣지 않는다.
// 없는 기사 = 404. 서버가 제때 답하지 않으면 일반 머리로 화면은 낸다(그 답은 기억하지 않는다).
'use strict';
var fs = require('fs');
var path = require('path');
var K = require('../assets/home/news_card.js');

var API = 'https://addicted-news-backend.onrender.com';
var SITE = 'https://www.addictionnews.net';
var WAIT_MS = 6000;
var AGAIN_MS = 400;
var SUMMARY_MAX = 160;
var page = null;

function template() {
  if (!page) page = fs.readFileSync(path.join(__dirname, '..', 'article_page.html'), 'utf8');
  return page;
}
function short(s) {
  var t = String(s || '').replace(/\s+/g, ' ').trim();
  return t.length > SUMMARY_MAX ? t.slice(0, SUMMARY_MAX - 1).trimEnd() + '…' : t;
}
/** 기사 → 머리에 넣을 줄 */
function metaOf(a) {
  var title = K.cleanTitle(a.title, a.source);
  var about = short(K.summaryOf(a)) || [a.source, K.ymd(a)].filter(Boolean).join(' · ');
  var image = K.photo(a, 'x') ? String(a.imageUrl) : '';
  var tag = function (key, name, value) { return '<meta ' + key + '="' + name + '" content="' + K.esc(value) + '">'; };
  return [
    '<title>' + K.esc(title) + ' - 중독뉴스</title>',
    tag('name', 'description', about),
    tag('property', 'og:type', 'article'),
    tag('property', 'og:site_name', '중독뉴스'),
    tag('property', 'og:title', title),
    tag('property', 'og:description', about),
    tag('property', 'og:url', SITE + '/article.html?id=' + a.id),
    tag('name', 'twitter:card', image ? 'summary_large_image' : 'summary'),
  ].concat(image ? [tag('property', 'og:image', image)] : []).join('\n  ');
}
function fill(html, meta) {
  return html.replace(/<!--meta-->[\s\S]*?<!--\/meta-->/, function () { return meta; });
}
/** 기사 | null(없음). 서버가 답하지 않으면 던진다. */
function load(id) {
  return fetch(API + '/articles/' + id + '/page', { signal: AbortSignal.timeout(WAIT_MS) }).then(function (r) {
    if (r.ok) return r.json().then(function (j) { return j.article; });
    if (r.status !== 404 && r.status !== 400) throw new Error('HTTP ' + r.status);
    return r.text().then(function (t) { if (/Cannot GET/.test(t)) throw new Error('HTTP 404'); return null; });
  });
}
/** 잠깐 막힌 것일 수 있어 한 번 더 묻는다 */
function loadTwice(id) {
  return load(id).catch(function () {
    return new Promise(function (go) { setTimeout(go, AGAIN_MS); }).then(function () { return load(id); });
  });
}

module.exports = async function (req, res) {
  var id = new URL(req.url, SITE).searchParams.get('id') || '';
  var html = template(), status = 200, cache = 'no-store';
  try {
    var a = /^[1-9]\d{0,9}$/.test(id) ? await loadTwice(id) : null;
    status = a ? 200 : 404;
    cache = a ? 'public, max-age=0, s-maxage=600, stale-while-revalidate=3600' : 'public, max-age=0, s-maxage=60';
    if (a) html = fill(html, metaOf(a));
  } catch (e) {
    console.warn('기사 미리보기 실패', id, e && e.message);
  }
  res.statusCode = status;
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', cache);
  res.end(html);
};
module.exports.metaOf = metaOf;
module.exports.fill = fill;
