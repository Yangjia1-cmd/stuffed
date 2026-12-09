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

  const api = { findCookies };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.FoodCore = api;
})(typeof self !== "undefined" ? self : this);
