/**
 * addict-globe — 돌리는 지구본 (SOC-ADDICT-1 ■4 · 첫 판)
 *
 * 정본은 이 파일: addiction-society 저장소 frontend-next/src/globe/addict-globe.mjs
 * 다른 사이트는 이 파일을 통째로 베껴 쓴다. 고칠 일이 있으면 정본을 고치고 다시 베낀다.
 *
 * 틀(React · Next 등)과 다른 꾸러미에 기대지 않는다 — 브라우저의 canvas 2D 와 DOM 만 쓴다.
 * 나라 모양은 globe_shapes_v1 파일(tools/globe/build-shapes.mjs 가 Natural Earth 110m 에서 지음)을 받는다:
 *   { source, scale, version, countries: [ { iso3, name_en, name_ko, continent, rings: [[경도, 위도, …], …] } ] }
 *
 * 쓰는 법:
 *   import { createGlobe } from './addict-globe.mjs';
 *   const globe = createGlobe(element, {
 *     shapes,                                  // 위 파일을 읽은 것
 *     locale: 'ko',                            // 나라 이름 칸(ko → name_ko · 그 밖 → name_en)
 *     hrefFor: (iso3) => `/countries/${iso3}`, // 나라를 누르면 가는 주소
 *     linkable: (iso3) => true,                // 나라 쪽이 있는 나라만 눌린다
 *     onPick: (iso3) => {},                    // 주면 주소로 가는 대신 이것을 부른다
 *     labels: { aria, noData, source },        // 화면 글(번역은 부르는 쪽이)
 *     center: [127, 30],                       // 처음 보는 곳 [경도, 위도]
 *   });
 *   globe.setData({ title, unit, note, values: { KOR: 12.3, USA: [8.1, 2022] } });  // 값으로 칠하기 · null 이면 칠 없음
 *   globe.destroy();
 *
 * 이 판이 하는 것: 정사영(둥근 지구) · 끌어서 돌리기 · 화살표 글쇠로 돌리기 · 나라 위에 올리면 이름과 값 ·
 *   나라 누르면 그 나라 쪽으로 · 값을 다섯 단으로 칠하기 · 값 없는 나라는 빗금 · 범례.
 * 이 판이 못 하는 것(그대로 적는다):
 *   - 뒤쪽 가리기는 가장자리에 붙이기로 한다(뒤로 넘어간 점을 지구 가장자리로 끌어다 붙임). 가장자리를 가로지르는
 *     긴 변은 진짜 경계와 조금 어긋난다. 참 자르기(대원 교점)는 하지 않았다.
 *   - 110m 모양에는 작은 섬나라가 없다(싱가포르 · 몰타 · 몰디브 등). 그런 나라는 그려지지 않고 눌리지 않는다.
 *     모양이 있는 작은 나라는 가까운 꼭짓점(8px 안)으로 눌리게 했다.
 *   - 확대 · 축소, 관성 돌리기, 터치로 위아래 돌리기(쪽 넘김과 겹쳐 가로 끌기만 받는다)는 없다.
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

/** 값 칸 읽기 — 수 또는 [수, 해] */
export function readValue(v) {
  if (Array.isArray(v)) return Number.isFinite(v[0]) ? { value: v[0], year: v[1] ?? null } : null;
  return Number.isFinite(v) ? { value: v, year: null } : null;
}

const el = (tag, style, text) => {
  const node = document.createElement(tag);
  if (style) node.setAttribute('style', style);
  if (text !== undefined) node.textContent = text;
  return node;
};

/**
 * 지구본을 container 안에 짓는다. 브라우저에서만 부른다.
 * @param {HTMLElement} container
 * @param {object} options 파일 머리의 「쓰는 법」
 */
export function createGlobe(container, options) {
  const opt = options ?? {};
  const labels = { aria: 'Globe', noData: 'No value', source: '', ...(opt.labels ?? {}) };
  const indexed = indexShapes(opt.shapes);
  const nameOf = (c) => (opt.locale === 'ko' ? c.name_ko || c.name_en : c.name_en || c.iso3);
  const linkable = opt.linkable ?? (() => true);
  const format = opt.format ?? ((n) => n.toLocaleString(opt.locale));
  let lon0 = opt.center?.[0] ?? 127;
  let lat0 = opt.center?.[1] ?? 30;
  let data = null;
  let scale = null;
  let hover = null;
  let frame = 0;
  let size = 0;

  const wrap = el('div', 'position:relative;width:100%;max-width:560px;margin:0 auto;');
  const canvas = el('canvas', 'display:block;width:100%;aspect-ratio:1/1;touch-action:pan-y;cursor:grab;border-radius:50%;');
  canvas.tabIndex = 0;
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', labels.aria);
  const tip = el(
    'div',
    'position:absolute;pointer-events:none;display:none;padding:4px 8px;border-radius:6px;font-size:13px;line-height:1.4;' +
      'background:#28323a;color:#fff;white-space:nowrap;transform:translate(-50%,-140%);z-index:1;',
  );
  const legend = el('div', 'margin-top:12px;font-size:13px;line-height:1.5;color:inherit;');
  wrap.append(canvas, tip);
  container.append(wrap, legend);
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
      const v = data ? readValue(data.values[country.iso3]) : null;
      ctx.fillStyle = v && scale ? rampColor(scale.classOf(v.value), scale.bins.length) : COLORS.land;
      ctx.fill('evenodd');
      if (data && !v && hatch) {
        ctx.fillStyle = hatch;
        ctx.fill('evenodd');
      }
      ctx.strokeStyle = COLORS.border;
      ctx.lineWidth = 0.6;
      ctx.stroke();
    }
    if (hover && trace(hover, R, cx, cy)) {
      ctx.strokeStyle = COLORS.hover;
      ctx.lineWidth = 2;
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

  /** 화면 점(canvas 안 css px)의 나라 */
  function countryAt(px, py) {
    const R = size / 2 - 2;
    const x = (px - size / 2) / R;
    const y = -(py - size / 2) / R;
    const ll = unproject(x, y, lon0, lat0);
    if (!ll) return null;
    const hit = pickCountry(indexed, ll[0], ll[1]);
    if (hit) return hit;
    // 작은 나라 — 8px 안의 가장 가까운 꼭짓점
    let best = null;
    let bestD = 8 * 8;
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

  function showTip(country, px, py) {
    if (!country) {
      tip.style.display = 'none';
      return;
    }
    const v = data ? readValue(data.values[country.iso3]) : null;
    let text = nameOf(country);
    if (data) {
      text += v
        ? ` · ${format(v.value)}${data.unit ? ` ${data.unit}` : ''}${v.year ? ` (${v.year})` : ''}`
        : ` · ${labels.noData}`;
    }
    tip.textContent = text;
    tip.style.display = 'block';
    tip.style.left = `${px}px`;
    tip.style.top = `${py}px`;
  }

  let drag = null;
  const at = (e) => {
    const b = canvas.getBoundingClientRect();
    return [e.clientX - b.left, e.clientY - b.top];
  };
  const onDown = (e) => {
    const [x, y] = at(e);
    drag = { x, y, lon0, lat0, moved: false };
    canvas.setPointerCapture?.(e.pointerId);
    canvas.style.cursor = 'grabbing';
  };
  const onMove = (e) => {
    const [x, y] = at(e);
    if (drag) {
      const dx = x - drag.x;
      const dy = y - drag.y;
      if (Math.abs(dx) + Math.abs(dy) > 4) drag.moved = true;
      if (!drag.moved) return;
      const k = 180 / (size - 4);
      lon0 = drag.lon0 - dx * k;
      lat0 = Math.max(-85, Math.min(85, drag.lat0 + dy * k));
      hover = null;
      tip.style.display = 'none';
      redraw();
      return;
    }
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
    const c = countryAt(x, y);
    if (!c || !linkable(c.iso3)) return;
    if (opt.onPick) opt.onPick(c.iso3);
    else if (opt.hrefFor) window.location.assign(opt.hrefFor(c.iso3));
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
    if (data) {
      const head = el('div', 'font-weight:500;', data.unit ? `${data.title} (${data.unit})` : data.title);
      legend.append(head);
      const row = el('div', 'display:flex;flex-wrap:wrap;gap:4px 14px;margin-top:6px;');
      const item = (bg, text) => {
        const it = el('span', 'display:inline-flex;align-items:center;gap:6px;');
        it.append(
          el('span', `display:inline-block;width:14px;height:14px;border-radius:3px;border:1px solid ${COLORS.rim};background:${bg};`),
          el('span', '', text),
        );
        return it;
      };
      if (scale) {
        scale.bins.forEach(([lo, hi], i) => {
          row.append(item(rampColor(i, scale.bins.length), lo === hi ? format(lo) : `${format(lo)} – ${format(hi)}`));
        });
      }
      row.append(
        item(
          `repeating-linear-gradient(135deg, ${COLORS.land} 0 3px, ${COLORS.hatch} 3px 4px)`,
          labels.noData,
        ),
      );
      legend.append(row);
      if (data.note) legend.append(el('div', 'margin-top:6px;opacity:.85;', data.note));
    }
    if (labels.source) legend.append(el('div', 'margin-top:6px;opacity:.85;', labels.source));
  }

  resize();
  drawLegend();

  return {
    /** 값으로 칠하기 — { title, unit, note, values: { ISO3: 수 | [수, 해] } } · null 이면 칠 없음 */
    setData(next) {
      data = next && next.values ? next : null;
      const vals = data
        ? Object.values(data.values)
            .map(readValue)
            .filter(Boolean)
            .map((v) => v.value)
        : [];
      scale = vals.length ? makeScale(vals) : null;
      drawLegend();
      redraw();
    },
    /** 보는 곳 옮기기 */
    rotateTo(lon, lat) {
      lon0 = lon;
      lat0 = Math.max(-85, Math.min(85, lat));
      redraw();
    },
    destroy() {
      if (frame) cancelAnimationFrame(frame);
      ro?.disconnect();
      if (!ro) window.removeEventListener('resize', resize);
      wrap.remove();
      legend.remove();
    },
  };
}
