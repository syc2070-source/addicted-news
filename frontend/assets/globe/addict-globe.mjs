/**
 * addict-globe — 돌리는 지구본 (SOC-ADDICT-1 ■4 첫 판 · SOC-ADDICT-2 ■4 둘째 판 · SOC-ADDICT-3 ■3 셋째 판)
 *
 * 정본은 이 파일: addiction-society 저장소 frontend-next/src/globe/addict-globe.mjs
 * 다른 사이트는 이 파일을 통째로 베껴 쓴다. 고칠 일이 있으면 정본을 고치고 다시 베낀다.
 *
 * 틀(React · Next 등)과 다른 꾸러미에 기대지 않는다 — 브라우저의 canvas 2D 와 DOM 만 쓴다.
 * 나라 모양은 globe_shapes_v1 파일(tools/globe/build-shapes.mjs 가 Natural Earth 110m 에서 지음)을 받는다:
 *   { source, scale, version, countries: [ { iso3, name_en, name_ko, continent, rings: [[경도, 위도, …], …] } ] }
 * 110m 모양에 없는 작은 나라는 점으로 받는다(frontend-next/tools/build-globe-points.mts 가 지음):
 *   points: [ { iso3, name_en, name_ko, lon, lat } ]
 *
 * 쓰는 법:
 *   import { createGlobe } from './addict-globe.mjs';
 *   const globe = createGlobe(element, {
 *     shapes,                                  // 위 모양 파일을 읽은 것
 *     points,                                  // 작은 나라 점(없어도 된다)
 *     locale: 'ko',                            // 나라 이름 칸(ko → name_ko · 그 밖 → name_en)
 *     hrefFor: (iso3) => `/countries/${iso3}`, // 나라 페이지 주소(안내 칸의 링크 · 누르면 가는 곳)
 *     linkable: (iso3) => true,                // 나라 페이지가 있는 나라만 눌린다
 *     onPick: (iso3) => {},                    // 주면 주소로 가는 대신 이것을 부른다
 *     labels: { aria, noData, partial, partialNote, open }, // 화면 글(번역은 부르는 쪽이) · partialNote = 범위 글이 없을 때 안내 칸에 적는 풀이
 *     scopeText: (scope) => scope,             // 「일부만 잰 값」 옆에 적을 범위 글(빈 글이면 적지 않는다)
 *     scopeBrief: (scope) => '네바다주',        // 없어도 된다 — 올려 보기에서 「일부만 잰 값」 옆에 적을 짧은 범위 글
 *     center: [127.8, 36],                     // 처음 보는 곳 [경도, 위도] — 기본은 한국이 가운데
 *     maxWidth: 560,                           // 지구본의 가장 큰 너비(px)
 *   });
 *   globe.setData({ title, unit, note, valueLabel, values: { KOR: 12.3, USA: [8.1, 2022], GBR: [3, 2025, '범위 글'] } });
 *     valueLabel(없어도 된다): 이름 옆에 값을 적는 틀 — '지표 {v}개' 처럼 {v} 자리에 값이 들어간다. 없으면 「값 단위」.
 *     notes(없어도 된다): { USA: { label: '주마다 다르다', text: '풀이', year: 2016 } } — 값은 없고 까닭만 있는 나라.
 *       칠은 「값 없음」 무늬 그대로 두고, 올려 보기와 안내 칸에 「값 없음」 대신 label(해)과 text 를 적는다.
 *   globe.destroy();
 *
 * 값 칸: 수 · [수, 해] · [수, 해, 범위 글]. 범위 글이 있으면 그 값은 「일부만 잰 값」(주 하나 · 업종 하나 등)이다.
 *   일부만 잰 값은 다른 값과 같은 색으로 칠하지 않는다 — 점무늬로 따로 그리고, 색 묶음의 경계를 셀 때도 뺀다.
 * 색 묶음: 값을 차례대로 세워 같은 수의 나라씩 다섯 묶음으로 나눈다(큰 값 하나에 나머지가 한 색으로 눌리지 않는다).
 *   범례에 묶음마다 가장 작은 값과 가장 큰 값을 적는다.
 * 갈래 값: setData 에 categories: [ { value, label, color } ] 를 주면 값 칸의 수 자리에 갈래 글(value)이 온다 —
 *   갈래마다 그 색으로 칠하고 범례에 모두 적는다. 색만으로 가르지 않게 올려 보기와 안내 칸에 갈래 이름(label)이 글로 나온다.
 *
 * 누르기: 마우스 = 나라를 누르면 그 나라 페이지로 간다. 다만 그 값이 「일부만 잰 값」이면 먼저 지구본 아래 안내 칸에
 *   알리고(링크 포함), 같은 나라를 한 번 더 누르면 간다. 터치 = 올려 보기가 없으므로 늘 안내 칸을 먼저 보이고,
 *   같은 나라를 한 번 더 누르거나 안내 칸의 링크를 누르면 간다.
 * 돌리기: 마우스로 끌기 · 화살표 키 · 터치는 좌우로 밀기(위아래로 밀면 페이지가 넘어간다 — touch-action: pan-y).
 *
 * 이 판이 못 하는 것(그대로 적는다):
 *   - 뒤쪽 가리기는 가장자리에 붙이기로 한다(뒤로 넘어간 점을 지구 가장자리로 끌어다 붙임). 가장자리를 가로지르는
 *     긴 변은 진짜 경계와 조금 어긋난다. 참 자르기(대원 교점)는 하지 않았다.
 *   - 작은 나라의 점은 크기가 같다(넓이를 뜻하지 않는다). 점이 서로 가까운 곳(카리브해)은 가장 가까운 점이 눌린다.
 *   - 확대 · 축소, 관성 돌리기, 터치로 위아래 돌리기는 없다.
 *   - 국경은 Natural Earth 기본 판 그대로다(관점별 판을 고르지 않았다).
 */

const RAD = Math.PI / 180;

/** 값 다섯 단(옅음 → 짙음 · 한 빛깔) */
export const RAMP = ['#d6e4ef', '#a9c4dc', '#7aa1c4', '#4c7ba6', '#2a5078'];

export const COLORS = {
  ocean: '#eef2f4',
  rim: '#b9b2a1',
  land: '#e6e1d5',
  hatch: '#b9b2a1',
  border: '#ffffff',
  hover: '#c2703d',
  grid: '#dde3e7',
  // 일부만 잰 값 — 옅은 바탕에 짙은 점
  partialBase: '#e3ebf2',
  partialDot: '#2a5078',
};

/**
 * 정사영 — 보는 곳(lon0, lat0)에서 본 단위 구의 점. z > 0 이면 앞쪽.
 * @returns {[number, number, number]} [x(오른쪽 +), y(위 +), z(앞 +)]
 */
export function project(lon, lat, lon0, lat0) {
  const l = (lon - lon0) * RAD;
  const p = lat * RAD;
  const p0 = lat0 * RAD;
  const cp = Math.cos(p);
  return [
    cp * Math.sin(l),
    Math.cos(p0) * Math.sin(p) - Math.sin(p0) * cp * Math.cos(l),
    Math.sin(p0) * Math.sin(p) + Math.cos(p0) * cp * Math.cos(l),
  ];
}

/** 정사영의 거꾸로 — 원판 안의 (x, y) → [경도, 위도] · 원판 밖이면 null */
export function unproject(x, y, lon0, lat0) {
  const r2 = x * x + y * y;
  if (r2 > 1) return null;
  const z = Math.sqrt(1 - r2);
  const p0 = lat0 * RAD;
  const lat = Math.asin(Math.max(-1, Math.min(1, z * Math.sin(p0) + y * Math.cos(p0)))) / RAD;
  let lon = lon0 + Math.atan2(x, z * Math.cos(p0) - y * Math.sin(p0)) / RAD;
  lon = ((((lon + 180) % 360) + 360) % 360) - 180;
  return [lon, lat];
}

/** 점이 고리들 안에 있는가(홀짝 규칙 — 구멍 고리도 같은 목록에 둔다). 고리 = [경도, 위도, …] */
export function pointInRings(lon, lat, rings) {
  let inside = false;
  for (const r of rings) {
    for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
      const xi = r[i];
      const yi = r[i + 1];
      const xj = r[j];
      const yj = r[j + 1];
      if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
    }
  }
  return inside;
}

/** 나라마다 둘레 상자를 미리 센다 */
export function indexShapes(shapes) {
  return shapes.countries.map((c) => {
    let w = 180;
    let e = -180;
    let s = 90;
    let n = -90;
    for (const r of c.rings) {
      for (let i = 0; i < r.length; i += 2) {
        if (r[i] < w) w = r[i];
        if (r[i] > e) e = r[i];
        if (r[i + 1] < s) s = r[i + 1];
        if (r[i + 1] > n) n = r[i + 1];
      }
    }
    return { country: c, box: [w, s, e, n] };
  });
}

/** 경위도의 나라 — 없으면 null */
export function pickCountry(indexed, lon, lat) {
  for (const { country, box } of indexed) {
    if (lon < box[0] || lon > box[2] || lat < box[1] || lat > box[3]) continue;
    if (pointInRings(lon, lat, country.rings)) return country;
  }
  return null;
}

/**
 * 값 단 나누기 — 서로 다른 값이 k 개 이하면 값마다 한 단, 넘으면 분위(같은 수의 나라씩).
 * @param {number[]} values
 * @returns {{ bins: Array<[number, number]>, classOf: (v: number) => number }} bins[i] = 그 단의 [가장 작은 값, 가장 큰 값]
 */
export function makeScale(values, k = RAMP.length) {
  const sorted = values.filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
  const distinct = [...new Set(sorted)];
  let uppers;
  if (distinct.length <= k) {
    uppers = distinct;
  } else {
    uppers = [];
    for (let i = 1; i <= k; i++) {
      const u = sorted[Math.min(sorted.length - 1, Math.ceil((i * sorted.length) / k) - 1)];
      if (uppers[uppers.length - 1] !== u) uppers.push(u);
    }
  }
  const classOf = (v) => {
    for (let i = 0; i < uppers.length; i++) if (v <= uppers[i]) return i;
    return uppers.length - 1;
  };
  const bins = uppers.map(() => [Infinity, -Infinity]);
  for (const v of sorted) {
    const b = bins[classOf(v)];
    if (v < b[0]) b[0] = v;
    if (v > b[1]) b[1] = v;
  }
  return { bins, classOf };
}

/** 단 i 의 빛깔 — 단이 다섯보다 적으면 옅은 쪽과 짙은 쪽 끝을 고루 쓴다 */
export function rampColor(i, n) {
  if (n <= 1) return RAMP[RAMP.length - 2];
  return RAMP[Math.round((i * (RAMP.length - 1)) / (n - 1))];
}

const el = (tag, style, text) => {
  const node = document.createElement(tag);
  if (style) node.setAttribute('style', style);
  if (text !== undefined) node.textContent = text;
  return node;
};

/** 값 칸 읽기 — 수 · [수, 해] · [수, 해, 범위 글]. 수 자리에 글이 오면 갈래 값이다. */
export function readValue(v) {
  const ok = (x) => Number.isFinite(x) || (typeof x === 'string' && x !== '');
  if (Array.isArray(v)) {
    return ok(v[0]) ? { value: v[0], year: v[1] ?? null, scope: typeof v[2] === 'string' ? v[2] : null } : null;
  }
  return ok(v) ? { value: v, year: null, scope: null } : null;
}

/**
 * 누른 나라를 어떻게 할까 — 'go'(나라 페이지로) · 'show'(안내 칸 먼저).
 * 터치는 올려 보기가 없으니 처음에는 늘 안내 · 마우스는 「일부만 잰 값」일 때만 안내. 같은 나라를 다시 누르면 간다.
 */
export function pressAction({ touch, partial, sameAsSelected }) {
  if (sameAsSelected) return 'go';
  return touch || partial ? 'show' : 'go';
}

/**
 * 지구본을 container 안에 짓는다. 브라우저에서만 부른다.
 * @param {HTMLElement} container
 * @param {object} options 파일 머리의 「쓰는 법」
 */
export function createGlobe(container, options) {
  const opt = options ?? {};
  const labels = {
    aria: 'Globe',
    noData: 'No value',
    partial: 'Partial coverage',
    open: 'Open country page',
    ...(opt.labels ?? {}),
  };
  const indexed = indexShapes(opt.shapes);
  const points = Array.isArray(opt.points) ? opt.points : [];
  const nameOf = (c) => (opt.locale === 'ko' ? c.name_ko || c.name_en : c.name_en || c.iso3);
  const linkable = opt.linkable ?? (() => true);
  const format = opt.format ?? ((n) => n.toLocaleString(opt.locale));
  const scopeText = opt.scopeText ?? ((s) => s);
  const scopeBrief = opt.scopeBrief ?? (() => '');
  let lon0 = opt.center?.[0] ?? 127.8;
  let lat0 = opt.center?.[1] ?? 36;
  let data = null;
  let scale = null;
  /** 갈래 값 → { label, color } (갈래 벌일 때만) */
  let cats = null;
  /** 지금 벌에 「일부만 잰 값」이 하나라도 있는가(범례에 적는다) */
  let anyPartial = false;
  let hover = null;
  let selected = null;
  let frame = 0;
  let size = 0;

  const wrap = el('div', `position:relative;width:100%;max-width:${opt.maxWidth ?? 560}px;margin:0 auto;`);
  wrap.className = 'addict-globe-wrap';
  const canvas = el(
    'canvas',
    'display:block;width:100%;aspect-ratio:1/1;touch-action:pan-y;cursor:grab;border-radius:50%;',
  );
  canvas.tabIndex = 0;
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', labels.aria);
  const tip = el(
    'div',
    'position:absolute;pointer-events:none;display:none;padding:4px 8px;border-radius:6px;font-size:13px;line-height:1.4;' +
      'background:#28323a;color:#fff;width:max-content;max-width:240px;transform:translate(-50%,-125%);z-index:1;',
  );
  const info = el('div', 'margin-top:8px;font-size:14px;line-height:1.5;color:inherit;');
  info.className = 'addict-globe-info';
  info.setAttribute('aria-live', 'polite');
  const legend = el('div', 'margin-top:8px;font-size:13px;line-height:1.5;color:inherit;');
  legend.className = 'addict-globe-legend';
  wrap.append(canvas, tip);
  container.append(wrap, info, legend);
  const ctx = canvas.getContext('2d');

  // 값 없는 나라의 빗금
  const hatch = (() => {
    const p = document.createElement('canvas');
    p.width = 6;
    p.height = 6;
    const c = p.getContext('2d');
    c.strokeStyle = COLORS.hatch;
    c.lineWidth = 1;
    c.beginPath();
    c.moveTo(-1, 7);
    c.lineTo(7, -1);
    c.stroke();
    return ctx.createPattern(p, 'repeat');
  })();

  // 일부만 잰 값의 점무늬
  const dots = (() => {
    const p = document.createElement('canvas');
    p.width = 5;
    p.height = 5;
    const c = p.getContext('2d');
    c.fillStyle = COLORS.partialBase;
    c.fillRect(0, 0, 5, 5);
    c.fillStyle = COLORS.partialDot;
    c.beginPath();
    c.arc(2.5, 2.5, 1.1, 0, Math.PI * 2);
    c.fill();
    return ctx.createPattern(p, 'repeat');
  })();

  function resize() {
    const css = canvas.clientWidth || 320;
    const dpr = window.devicePixelRatio || 1;
    size = css;
    canvas.width = Math.round(css * dpr);
    canvas.height = Math.round(css * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    draw();
  }

  /** 나라 하나의 길을 지금 보는 곳에서 그린다 — 앞쪽 점이 하나도 없으면 false */
  function trace(country, R, cx, cy) {
    let any = false;
    ctx.beginPath();
    for (const r of country.rings) {
      let started = false;
      let front = false;
      const pts = [];
      for (let i = 0; i < r.length; i += 2) {
        let [x, y, z] = project(r[i], r[i + 1], lon0, lat0);
        if (z < 0) {
          // 뒤쪽 점은 가장자리로 끌어다 붙인다
          const d = Math.hypot(x, y) || 1;
          x /= d;
          y /= d;
        } else {
          front = true;
        }
        pts.push(cx + R * x, cy - R * y);
      }
      if (!front) continue;
      any = true;
      for (let i = 0; i < pts.length; i += 2) {
        if (started) ctx.lineTo(pts[i], pts[i + 1]);
        else {
          ctx.moveTo(pts[i], pts[i + 1]);
          started = true;
        }
      }
      ctx.closePath();
    }
    return any;
  }

  const valueOf = (c) => {
    const v = data ? readValue(data.values[c.iso3]) : null;
    return known(v) ? v : null;
  };
  /** 그 값의 칠 — 갈래 색 · 일부만 잰 값은 점무늬 · 수는 묶음의 빛깔 · 없으면 땅 빛깔 */
  const fillOf = (v) => {
    if (!v) return COLORS.land;
    if (cats) return cats.get(v.value)?.color ?? COLORS.land;
    if (v.scope) return dots ?? COLORS.partialBase;
    return scale && Number.isFinite(v.value) ? rampColor(scale.classOf(v.value), scale.bins.length) : COLORS.land;
  };
  /** 그 벌에서 값으로 치는가 — 갈래 벌에서는 아는 갈래만 */
  const known = (v) => !!v && (cats ? cats.has(v.value) : Number.isFinite(v.value));
  /** 작은 나라 점의 반지름(px) — 지구본이 작으면 조금 작게 */
  const dotR = () => (size < 400 ? 3 : 3.5);

  function draw() {
    frame = 0;
    const R = size / 2 - 2;
    const cx = size / 2;
    const cy = size / 2;
    ctx.clearRect(0, 0, size, size);
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, Math.PI * 2);
    ctx.fillStyle = COLORS.ocean;
    ctx.fill();
    ctx.save();
    ctx.clip();
    ctx.lineJoin = 'round';
    for (const { country } of indexed) {
      if (!trace(country, R, cx, cy)) continue;
      const v = valueOf(country);
      ctx.fillStyle = fillOf(v);
      ctx.fill('evenodd');
      if (data && !v && hatch) {
        ctx.fillStyle = hatch;
        ctx.fill('evenodd');
      }
      ctx.strokeStyle = COLORS.border;
      ctx.lineWidth = 0.6;
      ctx.stroke();
    }
    for (const mark of [selected, hover]) {
      if (mark && mark.rings && trace(mark, R, cx, cy)) {
        ctx.strokeStyle = COLORS.hover;
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    }
    // 작은 나라 — 점. 값이 있으면 그 단의 빛깔 · 값을 칠하는 중인데 값이 없으면 흰 점 · 칠하지 않을 때는 테두리 빛깔
    const r = dotR();
    for (const p of points) {
      const [x, y, z] = project(p.lon, p.lat, lon0, lat0);
      if (z <= 0.02) continue;
      const v = valueOf(p);
      const marked = p === hover || p === selected;
      ctx.beginPath();
      ctx.arc(cx + R * x, cy - R * y, marked ? r + 1.5 : r, 0, Math.PI * 2);
      ctx.fillStyle = data ? (v ? (v.scope && !cats ? COLORS.partialBase : fillOf(v)) : '#ffffff') : COLORS.rim;
      ctx.fill();
      if (data && v && v.scope && !cats) {
        // 일부만 잰 값의 점 — 옅은 바탕 가운데 짙은 점 하나
        ctx.save();
        ctx.beginPath();
        ctx.arc(cx + R * x, cy - R * y, 1.2, 0, Math.PI * 2);
        ctx.fillStyle = COLORS.partialDot;
        ctx.fill();
        ctx.restore();
        ctx.beginPath();
        ctx.arc(cx + R * x, cy - R * y, marked ? r + 1.5 : r, 0, Math.PI * 2);
      }
      ctx.strokeStyle = marked ? COLORS.hover : data && v && !(v.scope && !cats) ? '#ffffff' : '#8d8676';
      ctx.lineWidth = marked ? 2 : 1;
      ctx.stroke();
    }
    ctx.restore();
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, Math.PI * 2);
    ctx.strokeStyle = COLORS.rim;
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  const redraw = () => {
    if (!frame) frame = requestAnimationFrame(draw);
  };

  /**
   * 화면 점(canvas 안 css px)의 나라.
   * ① 점(작은 나라) 바로 위(점 둘레 3px 안)면 그 점 ② 나라 모양 안이면 그 나라 ③ 바다면 reach px 안의 가장 가까운 점
   * ④ 그래도 없으면 reach px 안의 가장 가까운 모양 꼭짓점. — 점이 이웃 나라의 누르기를 가로채지 않게 ②가 ③보다 먼저다.
   */
  function countryAt(px, py, reach = 8) {
    const R = size / 2 - 2;
    let best = null;
    let bestD = Infinity;
    for (const p of points) {
      const [vx, vy, vz] = project(p.lon, p.lat, lon0, lat0);
      if (vz <= 0.02) continue;
      const dx = size / 2 + R * vx - px;
      const dy = size / 2 - R * vy - py;
      const d = dx * dx + dy * dy;
      if (d < bestD) {
        bestD = d;
        best = p;
      }
    }
    if (best && bestD <= (dotR() + 3) ** 2) return best;
    const x = (px - size / 2) / R;
    const y = -(py - size / 2) / R;
    const ll = unproject(x, y, lon0, lat0);
    if (!ll) return null;
    const hit = pickCountry(indexed, ll[0], ll[1]);
    if (hit) return hit;
    if (best && bestD <= (dotR() + reach) ** 2) return best;
    best = null;
    // 모양이 있는 작은 나라 — reach px 안의 가장 가까운 꼭짓점
    bestD = reach * reach;
    for (const { country } of indexed) {
      for (const r of country.rings) {
        for (let i = 0; i < r.length; i += 2) {
          const [vx, vy, vz] = project(r[i], r[i + 1], lon0, lat0);
          if (vz < 0) continue;
          const dx = size / 2 + R * vx - px;
          const dy = size / 2 - R * vy - py;
          const d = dx * dx + dy * dy;
          if (d < bestD) {
            bestD = d;
            best = country;
          }
        }
      }
    }
    return best;
  }

  /** 값은 없고 까닭만 있는 나라의 글(setData 의 notes) — 없으면 null */
  const noteOf = (country) => (data && !valueOf(country) && data.notes?.[country.iso3]) || null;

  /** 「이름 · 값 단위 (해)」 또는 「이름 · 값 없음」 */
  function lineOf(country) {
    const v = valueOf(country);
    let text = nameOf(country);
    if (data) {
      // valueLabel 이 있으면 그 틀(「지표 {v}개」)로, 없으면 「값 단위」로
      const shown =
        v &&
        (cats
          ? cats.get(v.value).label
          : data.valueLabel
            ? data.valueLabel.replace('{v}', format(v.value))
            : `${format(v.value)}${data.unit ? ` ${data.unit}` : ''}`);
      const none = noteOf(country) ?? { label: labels.noData };
      const year = v ? v.year : none.year;
      text += ` · ${v ? shown : none.label}${year ? ` (${year})` : ''}`;
    }
    return text;
  }

  function showTip(country, px, py) {
    if (!country) {
      tip.style.display = 'none';
      return;
    }
    const v = valueOf(country);
    const brief = v?.scope ? scopeBrief(v.scope) : '';
    tip.textContent = lineOf(country) + (v?.scope ? ` · ${labels.partial}${brief ? ` · ${brief}` : ''}` : '');
    const why = noteOf(country)?.text;
    if (why) tip.append(el('div', 'margin-top:2px;opacity:.9;', why));
    tip.style.display = 'block';
    tip.style.left = `${Math.max(70, Math.min(size - 70, px))}px`;
    tip.style.top = `${py}px`;
  }

  /** 지구본 아래 안내 칸 — 고른 나라의 이름 · 값 · 「일부만 잰 값」 · 나라 페이지 링크 */
  function drawInfo() {
    info.replaceChildren();
    if (!selected) return;
    const v = valueOf(selected);
    info.append(el('strong', 'font-weight:600;', lineOf(selected)));
    const why = noteOf(selected)?.text;
    if (why) info.append(el('div', 'margin-top:2px;', why));
    if (v?.scope) {
      const extra = scopeText(v.scope);
      info.append(
        el(
          'div',
          `margin-top:2px;padding:4px 8px;border-left:3px solid ${COLORS.hover};background:rgba(194,112,61,.1);white-space:pre-line;`,
          extra ? `${labels.partial} · ${extra}` : (labels.partialNote ?? labels.partial),
        ),
      );
    }
    if (linkable(selected.iso3) && opt.hrefFor) {
      const a = el('a', 'display:inline-block;margin-top:4px;text-decoration:underline;', labels.open);
      a.href = opt.hrefFor(selected.iso3);
      const iso3 = selected.iso3;
      a.addEventListener('click', (e) => {
        if (!opt.onPick) return;
        e.preventDefault();
        opt.onPick(iso3);
      });
      const line = el('div');
      line.append(a);
      info.append(line);
    }
  }

  function go(iso3) {
    if (opt.onPick) opt.onPick(iso3);
    else if (opt.hrefFor) window.location.assign(opt.hrefFor(iso3));
  }

  let drag = null;
  const at = (e) => {
    const b = canvas.getBoundingClientRect();
    return [e.clientX - b.left, e.clientY - b.top];
  };
  const onDown = (e) => {
    const [x, y] = at(e);
    drag = { x, y, lon0, lat0, moved: false, touch: e.pointerType === 'touch' || e.pointerType === 'pen' };
    canvas.setPointerCapture?.(e.pointerId);
    canvas.style.cursor = 'grabbing';
  };
  const onMove = (e) => {
    const [x, y] = at(e);
    if (drag) {
      const dx = x - drag.x;
      const dy = y - drag.y;
      if (Math.abs(dx) + Math.abs(dy) > 6) drag.moved = true;
      if (!drag.moved) return;
      const k = 180 / (size - 4);
      lon0 = drag.lon0 - dx * k;
      // 터치는 좌우로만 돌린다(위아래는 페이지 넘기기에 내준다)
      if (!drag.touch) lat0 = Math.max(-85, Math.min(85, drag.lat0 + dy * k));
      hover = null;
      tip.style.display = 'none';
      redraw();
      return;
    }
    if (e.pointerType === 'touch') return;
    const c = countryAt(x, y);
    if (c !== hover) {
      hover = c;
      redraw();
    }
    canvas.style.cursor = c && linkable(c.iso3) ? 'pointer' : 'grab';
    showTip(c, x, y);
  };
  const onUp = (e) => {
    const was = drag;
    drag = null;
    canvas.style.cursor = 'grab';
    if (!was || was.moved) return;
    const [x, y] = at(e);
    const c = countryAt(x, y, was.touch ? 14 : 8);
    if (!c) {
      if (selected) {
        selected = null;
        drawInfo();
        redraw();
      }
      return;
    }
    const v = valueOf(c);
    const action = pressAction({ touch: was.touch, partial: !!v?.scope, sameAsSelected: selected === c });
    if (action === 'go' && linkable(c.iso3)) {
      go(c.iso3);
      return;
    }
    selected = c;
    tip.style.display = 'none';
    drawInfo();
    redraw();
  };
  const onLeave = () => {
    if (drag) return;
    hover = null;
    tip.style.display = 'none';
    redraw();
  };
  const onKey = (e) => {
    const step = 10;
    if (e.key === 'ArrowLeft') lon0 -= step;
    else if (e.key === 'ArrowRight') lon0 += step;
    else if (e.key === 'ArrowUp') lat0 = Math.min(85, lat0 + step);
    else if (e.key === 'ArrowDown') lat0 = Math.max(-85, lat0 - step);
    else return;
    e.preventDefault();
    redraw();
  };
  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', () => {
    drag = null;
  });
  canvas.addEventListener('pointerleave', onLeave);
  canvas.addEventListener('keydown', onKey);
  const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(resize) : null;
  ro?.observe(canvas);
  if (!ro) window.addEventListener('resize', resize);

  function drawLegend() {
    legend.replaceChildren();
    if (!data) return;
    const head = el('div', 'font-weight:500;', data.unit ? `${data.title} (${data.unit})` : data.title);
    legend.append(head);
    const row = el('div', 'display:flex;flex-wrap:wrap;gap:4px 14px;margin-top:6px;');
    const item = (bg, text) => {
      const it = el('span', 'display:inline-flex;align-items:center;gap:6px;');
      it.append(
        el(
          'span',
          `display:inline-block;width:14px;height:14px;border-radius:3px;border:1px solid ${COLORS.rim};background:${bg};`,
        ),
        el('span', '', text),
      );
      return it;
    };
    if (cats) {
      for (const c of cats.values()) row.append(item(c.color, c.label));
    } else if (scale) {
      scale.bins.forEach(([lo, hi], i) => {
        row.append(item(rampColor(i, scale.bins.length), lo === hi ? format(lo) : `${format(lo)} – ${format(hi)}`));
      });
    }
    if (anyPartial && !cats) {
      row.append(
        item(
          `radial-gradient(circle, ${COLORS.partialDot} 1.1px, ${COLORS.partialBase} 1.4px) 0 0 / 5px 5px`,
          labels.partial,
        ),
      );
    }
    row.append(
      item(`repeating-linear-gradient(135deg, ${COLORS.land} 0 3px, ${COLORS.hatch} 3px 4px)`, labels.noData),
    );
    legend.append(row);
    if (data.note) legend.append(el('div', 'margin-top:6px;opacity:.85;', data.note));
  }

  resize();
  drawLegend();

  return {
    /** 값으로 칠하기 — { title, unit, note, values: { ISO3: 수 | [수, 해] | [수, 해, 범위 글] }, categories?, notes? } · null 이면 칠 없음 */
    setData(next) {
      data = next && next.values ? next : null;
      cats =
        data && Array.isArray(data.categories) && data.categories.length
          ? new Map(data.categories.map((c) => [c.value, { label: c.label ?? c.value, color: c.color }]))
          : null;
      const read = data ? Object.values(data.values).map(readValue).filter(known) : [];
      anyPartial = read.some((v) => v.scope);
      // 묶음의 경계는 나라 전체를 잰 값으로만 센다(일부만 잰 값은 점무늬로 따로)
      const vals = cats ? [] : read.filter((v) => !v.scope).map((v) => v.value);
      scale = vals.length ? makeScale(vals) : null;
      // 올려 보기 글은 앞 벌의 값이다 — 벌이 바뀌면 지운다
      hover = null;
      tip.style.display = 'none';
      drawLegend();
      drawInfo();
      redraw();
    },
    /** 보는 곳 옮기기 */
    rotateTo(lon, lat) {
      lon0 = lon;
      lat0 = Math.max(-85, Math.min(85, lat));
      redraw();
    },
    /** 지금 보는 곳 */
    view() {
      return { lon: lon0, lat: lat0, size };
    },
    /** 경위도의 화면 자리(canvas 안 css px) — 뒤쪽이면 null */
    screenOf(lon, lat) {
      const [x, y, z] = project(lon, lat, lon0, lat0);
      const R = size / 2 - 2;
      return z > 0 ? [size / 2 + R * x, size / 2 - R * y] : null;
    },
    destroy() {
      if (frame) cancelAnimationFrame(frame);
      ro?.disconnect();
      if (!ro) window.removeEventListener('resize', resize);
      wrap.remove();
      info.remove();
      legend.remove();
    },
  };
}
