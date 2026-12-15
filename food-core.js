// Plate-scan helpers shared by food-worker.js (browser) and tests (Node).
// MediaPipe's food detector (COCO) has no "cookie" class, so Oreos are found here instead:
// they're the only near-black round things on a clear plate. We look for dark, round blobs.
(function (root) {
  // rgba: Uint8ClampedArray, w x h. Returns [{ label: "oreo", score, bbox: [x, y, w, h] }] in input pixels.
  function findCookies(rgba, w, h) {
    // work on a small copy (longest side ~240 px): fast, and smooths the cookie's embossing
    const k = Math.min(1, 240 / Math.max(w, h));
    const sw = Math.max(1, Math.round(w * k)), sh = Math.max(1, Math.round(h * k));
    const lum = new Float32Array(sw * sh);
    for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) {
      // average the block of source pixels this small pixel covers
      const x0 = Math.floor(x / k), x1 = Math.max(x0 + 1, Math.floor((x + 1) / k));
      const y0 = Math.floor(y / k), y1 = Math.max(y0 + 1, Math.floor((y + 1) / k));
      let s = 0, n = 0;
      for (let yy = y0; yy < Math.min(h, y1); yy += 2) for (let xx = x0; xx < Math.min(w, x1); xx += 2) {
        const i = (yy * w + xx) * 4;
        s += 0.299 * rgba[i] + 0.587 * rgba[i + 1] + 0.114 * rgba[i + 2]; n++;
      }
      lum[y * sw + x] = n ? s / n : 255;
    }
    // "dark" = much darker than the scene (table, plate) around it
    const sorted = Float32Array.from(lum).sort();
    const median = sorted[sorted.length >> 1];
    const cut = Math.min(75, median * 0.5);
    const N = sw * sh;
    let mask = new Uint8Array(N);
    for (let i = 0; i < N; i++) mask[i] = lum[i] < cut ? 1 : 0;
    // close small gaps (light lines in the embossed pattern): dilate then erode once
    const morph = (src, grow) => {
      const out = new Uint8Array(N);
      for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) {
        let v = grow ? 0 : 1;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const yy = y + dy, xx = x + dx;
          const m = yy < 0 || yy >= sh || xx < 0 || xx >= sw ? 0 : src[yy * sw + xx];
          if (grow ? m : !m) { v = grow ? 1 : 0; }
        }
        out[y * sw + x] = v;
      }
      return out;
    };
    mask = morph(morph(mask, true), false);

    // connected dark blobs
    const seen = new Uint8Array(N), stack = [];
    const blobs = [];
    for (let s = 0; s < N; s++) {
      if (!mask[s] || seen[s]) continue;
      let area = 0, minX = sw, minY = sh, maxX = 0, maxY = 0, edge = false;
      stack.push(s); seen[s] = 1;
      while (stack.length) {
        const i = stack.pop(), x = i % sw, y = (i / sw) | 0;
        area++;
        if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y;
        if (x === 0 || y === 0 || x === sw - 1 || y === sh - 1) edge = true;
        for (const j of [i - 1, i + 1, i - sw, i + sw]) {
          if (j < 0 || j >= N || seen[j] || !mask[j]) continue;
          if ((j === i - 1 && x === 0) || (j === i + 1 && x === sw - 1)) continue;
          seen[j] = 1; stack.push(j);
        }
      }
      const bw = maxX - minX + 1, bh = maxY - minY + 1;
      const aspect = bw / bh, fill = area / (bw * bh);
      // a cookie: not cut off by the frame, a sensible size, roughly round and solid
      if (edge || area < N * 0.0015 || area > N * 0.25) continue;
      if (aspect < 0.3 || aspect > 3.4 || fill < 0.45) continue;   // wide = cookies touching in a row
      blobs.push({ area, bw, bh, aspect, fill, x: minX, y: minY });
    }
    if (!blobs.length) return [];
    // touching cookies merge into one blob: count them by area against a single round cookie
    const singles = blobs.filter((b) => b.aspect > 0.75 && b.aspect < 1.33 && b.fill > 0.68);
    // one cookie's area: from the round single cookies if there are any, otherwise from the
    // blob's short side (a row of touching cookies is one cookie tall)
    const unit = singles.length ? singles.map((b) => b.area).sort((a, b) => a - b)[singles.length >> 1] : 0;
    const out = [];
    for (const b of blobs) {
      const single = singles.includes(b);
      const one = unit || 0.785 * Math.min(b.bw, b.bh) ** 2;
      const count = single ? 1 : Math.max(1, Math.round(b.area / one));
      const score = single ? Math.min(0.95, 0.5 + b.fill * 0.5) : 0.6;
      for (let c = 0; c < count; c++) {
        out.push({ label: "oreo", score, bbox: [b.x / k, b.y / k, b.bw / k, b.bh / k], group: count > 1 ? count : undefined });
      }
    }
    return out;
  }

  /* ---------- blueberries, cheese, dried orange and bread on a white plate ----------
     MediaPipe doesn't know these either. First find the plate (the biggest white area), then look
     only inside it: dark and small = blueberry, dark and bigger = Oreo (findCookies),
     strong orange/yellow = cheese (or dried orange if part of it is reddish), pale yellow/brown =
     bread (or white cheese if it's smooth and bright). Grey shadows are ignored. */
  function findPlateFoods(rgba, w, h) {
    const cookies = findCookies(rgba, w, h);
    const k = Math.min(1, 320 / Math.max(w, h));
    const sw = Math.max(1, Math.round(w * k)), sh = Math.max(1, Math.round(h * k)), N = sw * sh;
    const R = new Float32Array(N), G = new Float32Array(N), B = new Float32Array(N), lum = new Float32Array(N);
    for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) {
      const x0 = Math.floor(x / k), x1 = Math.min(w, Math.max(x0 + 1, Math.floor((x + 1) / k)));
      const y0 = Math.floor(y / k), y1 = Math.min(h, Math.max(y0 + 1, Math.floor((y + 1) / k)));
      let r = 0, g = 0, b = 0, n = 0;
      for (let yy = y0; yy < y1; yy++) for (let xx = x0; xx < x1; xx++) {
        const i = (yy * w + xx) * 4; r += rgba[i]; g += rgba[i + 1]; b += rgba[i + 2]; n++;
      }
      const i = y * sw + x; n = n || 1;
      R[i] = r / n; G[i] = g / n; B[i] = b / n; lum[i] = (0.299 * r + 0.587 * g + 0.114 * b) / n;
    }
    // white balance: the brightest fifth of the picture is the plate, so make that neutral
    const cut = Float32Array.from(lum).sort()[Math.floor(N * 0.8)];
    let wr = 0, wg = 0, wb = 0, wn = 0;
    for (let i = 0; i < N; i++) if (lum[i] >= cut) { wr += R[i]; wg += G[i]; wb += B[i]; wn++; }
    const white = (0.299 * wr + 0.587 * wg + 0.114 * wb) / wn;
    if (white < 60) return cookies;   // too dark to tell colours apart
    const sat = new Float32Array(N), hue = new Float32Array(N), L = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const r = R[i] * wn / wr, g = G[i] * wn / wg, b = B[i] * wn / wb;
      const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
      sat[i] = max > 0 ? d / max : 0; L[i] = lum[i] / white;
      hue[i] = d === 0 ? 0 : max === r ? 60 * ((g - b) / d) : max === g ? 60 * (2 + (b - r) / d) : 60 * (4 + (r - g) / d);
    }
    const blobsOf = (test) => {
      const seen = new Uint8Array(N), stack = [], out = [];
      for (let s = 0; s < N; s++) {
        if (seen[s] || !test(s)) continue;
        const px = []; let minX = sw, minY = sh, maxX = 0, maxY = 0;
        stack.push(s); seen[s] = 1;
        while (stack.length) {
          const i = stack.pop(), x = i % sw, y = (i / sw) | 0;
          px.push(i);
          if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y;
          const go = (j) => { if (!seen[j] && test(j)) { seen[j] = 1; stack.push(j); } };
          if (x > 0) go(i - 1); if (x < sw - 1) go(i + 1); if (y > 0) go(i - sw); if (y < sh - 1) go(i + sw);
        }
        out.push({ px, area: px.length, x: minX, y: minY, bw: maxX - minX + 1, bh: maxY - minY + 1 });
      }
      return out;
    };
    const plate = blobsOf((i) => sat[i] < 0.12 && L[i] > 0.65).sort((a, b) => b.area - a.area)[0];
    if (!plate || plate.area < N * 0.12) return cookies;
    // the plate's outline (convex hull), so food and shadows sitting on it count as inside
    const pts = [], lo = new Map(), hi = new Map();
    for (const i of plate.px) { const x = i % sw, y = (i / sw) | 0; if (!lo.has(y) || x < lo.get(y)) lo.set(y, x); if (!hi.has(y) || x > hi.get(y)) hi.set(y, x); }
    for (const [y, x] of lo) { pts.push([x, y]); pts.push([hi.get(y), y]); }
    pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
    const half = (list) => { const s = []; for (const p of list) { while (s.length > 1 && cross(s[s.length - 2], s[s.length - 1], p) <= 0) s.pop(); s.push(p); } s.pop(); return s; };
    const hull = [...half(pts), ...half(pts.slice().reverse())];
    const inPlate = (x, y) => hull.every((a, n) => cross(a, hull[(n + 1) % hull.length], [x, y]) >= 0);
    const inside = new Uint8Array(N);
    for (let i = 0; i < N; i++) inside[i] = inPlate(i % sw, (i / sw) | 0) ? 1 : 0;

    const size = Math.max(plate.bw, plate.bh);   // plate width: the ruler for everything on it
    const find = (label, test, minD, maxD, minFill) => {
      const ok = new Uint8Array(N);
      for (let i = 0; i < N; i++) ok[i] = inside[i] && test(i) ? 1 : 0;
      // drop thin lines (the engraved drawings): a pixel needs most of its neighbours
      const solid = new Uint8Array(N);
      for (let y = 1; y < sh - 1; y++) for (let x = 1; x < sw - 1; x++) {
        let n = 0;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) n += ok[(y + dy) * sw + x + dx];
        solid[y * sw + x] = n >= 6 ? 1 : 0;
      }
      return blobsOf((i) => solid[i] === 1).filter((b) => {
        const d = Math.sqrt(b.area / 0.785) / size, aspect = b.bw / b.bh;
        return d >= minD && d <= maxD && aspect > 0.3 && aspect < 3.4 && b.area / (b.bw * b.bh) >= minFill;
      }).map((b) => ({ label: typeof label === "function" ? label(b, solid) : label, score: 0.8, bbox: [b.x / k, b.y / k, b.bw / k, b.bh / k] }));
    };
    const median = (list) => list.sort((a, b) => a - b)[list.length >> 1];
    // measured on real plates: 42% of a dried orange is reddish, 2% of yellow cheese
    const orangeOrCheese = (b) => (b.px.filter((i) => hue[i] < 31).length / b.area > 0.18 ? "dried orange" : "cheese");
    // white cheese is smoother, yellower and brighter than bread: two out of three decide
    const whiteOrBread = (b, solid) => {
      let rough = 0, n = 0;
      for (const i of b.px) {
        const near = [i - 1, i + 1, i - sw, i + sw];
        if (near.every((j) => solid[j])) { rough += Math.abs(L[i] - near.reduce((s, j) => s + L[j], 0) / 4); n++; }
      }
      const votes = (n > 0 && rough / n < 0.016) + (median(b.px.map((i) => hue[i])) > 45) + (median(b.px.map((i) => L[i])) > 0.75);
      return votes >= 2 ? "white cheese" : "bread";
    };
    const warm = (i) => hue[i] > 12 && hue[i] < 62;
    return [
      ...find("blueberry", (i) => L[i] < 0.36 && sat[i] < 0.6, 0.035, 0.13, 0.6),
      ...find(orangeOrCheese, (i) => warm(i) && sat[i] >= 0.58 && L[i] > 0.3, 0.05, 0.45, 0.45),
      ...find(whiteOrBread, (i) => warm(i) && sat[i] >= 0.2 && sat[i] < 0.58 && L[i] > 0.4, 0.06, 0.7, 0.5),
      // Oreos: on the plate, and too big to be a blueberry
      ...cookies.filter((c) => {
        const [x, y, bw, bh] = c.bbox;
        return inPlate((x + bw / 2) * k, (y + bh / 2) * k) && Math.min(bw, bh) * k / size > 0.13;
      }),
    ];
  }

  const api = { findCookies, findPlateFoods };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.FoodCore = api;
})(typeof self !== "undefined" ? self : this);
