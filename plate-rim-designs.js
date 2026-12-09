/* FOOD FIGHT plate rim designs.
   Each plate gets a pattern that travels all the way around the rim, broken only by
   the QR tile at 6 o'clock. Needs qrcode-generator (window.qrcode) loaded first.
   Use:  PlateRim.build(url, plateId)  -> SVG string (1000 x 1000 units = the whole plate)
         PlateRim.qrInfo(url)         -> { modules }                                       */
(function () {
  const C = 500, R_OUT = 490, R_IN = 322;
  const BADGE = 152, BADGE_R = 405, QR_SIZE = 116;
  const GAP = 17;                                // degrees either side of 6 o'clock kept for the QR tile
  const A0 = 180 + GAP, A1 = 540 - GAP, SPAN = A1 - A0;
  const RM = 406;                                // middle of the rim band

  /* ---------- colour helpers ---------- */
  const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  function lum(h) {
    const v = hex(h).map((c) => c / 255).map((c) => c <= .03928 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4);
    return .2126 * v[0] + .7152 * v[1] + .0722 * v[2];
  }
  const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + .05) / (y + .05); };
  const mix = (a, b, t) => { const [x, y] = [hex(a), hex(b)]; return "#" + x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, "0")).join(""); };
  // pattern ink: the plate's rim colour, darkened (light plates) or lightened (dark plates) until it reads clearly
  function inkFor(p) {
    const toward = lum(p.body) > .3 ? "#000000" : "#ffffff";
    for (let t = 0; t <= 1; t += .05) { const c = mix(p.rim, toward, t); if (contrast(c, p.body) >= 4.5) return c; }
    return toward;
  }

  /* ---------- geometry helpers ---------- */
  const f = (n) => +n.toFixed(2);
  const pt = (r, deg) => { const a = deg * Math.PI / 180; return [C + r * Math.sin(a), C - r * Math.cos(a)]; };
  const polar = (list) => list.map(([r, d], i) => (i ? "L" : "M") + pt(r, d).map(f).join(",")).join("");
  // a line whose radius is a function of angle, drawn from a0 to a1
  function curve(rOf, a0 = A0, a1 = A1, step = .4) {
    const list = [];
    for (let d = a0; d < a1; d += step) list.push([rOf(d), d]);
    list.push([rOf(a1), a1]);
    return polar(list);
  }
  // split the rim into n equal units of about `deg` degrees each
  function units(deg) { const n = Math.max(1, Math.round(SPAN / deg)); return { n, step: SPAN / n, at: (i, u) => A0 + (i + u) * (SPAN / n) }; }
  const uOf = (d, step) => (d - A0) / step;     // position in unit widths, for continuous waves
  // put a small drawing at (r, deg), its "up" pointing away from the centre
  const place = (deg, r, inner, extraRot = 0, s = 1) => {
    const [x, y] = pt(r, deg);
    return `<g transform="translate(${f(x)} ${f(y)}) rotate(${f(deg + extraRot)})${s !== 1 ? ` scale(${s})` : ""}">${inner}</g>`;
  };
  // lines drawn in a unit box (u along the rim 0..1, v outward 0..1), repeated in every unit
  function unitLines(rep, lines, r0, h) {
    let d = "";
    for (let i = 0; i < rep.n; i++) for (const line of lines) {
      const list = [];
      line.forEach(([u, v], k) => {
        if (k === 0) return list.push([r0 + v * h, rep.at(i, u)]);
        const [pu, pv] = line[k - 1], steps = Math.max(1, Math.ceil(Math.abs(u - pu) * rep.step / .5));
        for (let s = 1; s <= steps; s++) list.push([r0 + (pv + (v - pv) * s / steps) * h, rep.at(i, pu + (u - pu) * s / steps)]);
      });
      d += polar(list);
    }
    return d;
  }
  function rng(seed) { return () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646; }

  /* ---------- the patterns ---------- */
  // a four-point star of radius s
  const star = (s) => `M0,${-s} Q${f(s * .18)},${f(-s * .18)} ${s},0 Q${f(s * .18)},${f(s * .18)} 0,${s} Q${f(-s * .18)},${f(s * .18)} ${-s},0 Q${f(-s * .18)},${f(-s * .18)} 0,${-s}Z`;

  const PATTERNS = {
    // a table line with seats around it; every third seat is left open
    seats(ink) {
      const rep = units(8.4);
      let s = `<path d="${curve(() => RM)}" fill="none" stroke="${ink}" stroke-width="2.5"/>
               <path d="${curve(() => 466)}" fill="none" stroke="${ink}" stroke-width="1.5" stroke-dasharray="2 9" stroke-linecap="round"/>
               <path d="${curve(() => 348)}" fill="none" stroke="${ink}" stroke-width="1.5" stroke-dasharray="2 9" stroke-linecap="round"/>`;
      for (let i = 0; i < rep.n; i++) {
        const d = rep.at(i, .5), out = i % 2 === 0, r = out ? 438 : 374, open = i % 3 === 2;
        s += `<path d="${polar([[RM, d], [out ? r - 13 : r + 13, d]])}" stroke="${ink}" stroke-width="2.5"/>`;
        s += open ? `<circle cx="${f(pt(r, d)[0])}" cy="${f(pt(r, d)[1])}" r="10" fill="none" stroke="${ink}" stroke-width="3"/>`
                  : `<circle cx="${f(pt(r, d)[0])}" cy="${f(pt(r, d)[1])}" r="11" fill="${ink}"/>`;
      }
      return s;
    },
    // two waves braided together, a traveller's road over water
    waves(ink) {
      const rep = units(15);
      const w = (ph) => (d) => RM + 32 * Math.sin(2 * Math.PI * uOf(d, rep.step) + ph);
      const sc = units(4.5);
      let s = `<g fill="none" stroke="${ink}" stroke-width="4" stroke-linecap="round">
                 <path d="${curve(w(0))}"/><path d="${curve(w(Math.PI))}"/></g>
               <path d="${curve((d) => 462 - 9 * Math.abs(Math.sin(Math.PI * uOf(d, sc.step))))}" fill="none" stroke="${ink}" stroke-width="2.5"/>`;
      for (let i = 0; i < rep.n; i++) for (const u of [.25, .75]) { const [x, y] = pt(RM, rep.at(i, u)); s += `<circle cx="${f(x)}" cy="${f(y)}" r="6" fill="${ink}"/>`; }
      for (let i = 0; i < sc.n; i++) { const [x, y] = pt(350, sc.at(i, .5)); s += `<circle cx="${f(x)}" cy="${f(y)}" r="3" fill="${ink}"/>`; }
      return s;
    },
    // a ring of kiln flames with embers above
    flames(ink, band) {
      const rep = units(12.5);
      const flame = `<path d="M0,-44 C10,-30 24,-16 22,4 C21,20 10,30 0,30 C-10,30 -21,20 -22,4 C-23,-10 -12,-14 -8,-28 C-3,-18 2,-16 0,-44Z" fill="${ink}"/>
                     <path d="M0,-6 C6,2 10,8 9,16 C8,22 4,25 0,25 C-4,25 -8,22 -9,16 C-10,8 -4,6 0,-6Z" fill="${band}"/>`;
      let s = `<path d="${curve(() => 358)}" fill="none" stroke="${ink}" stroke-width="4"/>
               <path d="${curve(() => 347)}" fill="none" stroke="${ink}" stroke-width="1.5"/>`;
      for (let i = 0; i < rep.n; i++) {
        s += place(rep.at(i, .5), 398, flame);
        const [x, y] = pt(458, rep.at(i, 0));
        if (i) s += `<circle cx="${f(x)}" cy="${f(y)}" r="4.5" fill="${ink}"/>`;
        const [x2, y2] = pt(465, rep.at(i, .5)); s += `<circle cx="${f(x2)}" cy="${f(y2)}" r="2.5" fill="${ink}"/>`;
      }
      return s;
    },
    // interlocking chain links: a vow that holds all the way round
    chain(ink, band) {
      const rep = units(5.6), L = rep.step * Math.PI / 180 * RM;
      const flat = `<rect x="${f(-L * .78)}" y="-17" width="${f(L * 1.56)}" height="34" rx="17" fill="none" stroke="${ink}" stroke-width="7"/>`;
      const side = `<rect x="${f(-L * .78)}" y="-5" width="${f(L * 1.56)}" height="10" rx="5" fill="${ink}" stroke="${band}" stroke-width="3"/>`;
      let s = "";
      for (let i = 0; i < rep.n; i++) if (i % 2 === 0) s += place(rep.at(i, .5), RM, flat);
      for (let i = 0; i < rep.n; i++) if (i % 2 === 1) s += place(rep.at(i, .5), RM, side);
      const rv = units(11.2);
      for (let i = 0; i <= rv.n; i++) for (const r of [458, 354]) { const [x, y] = pt(r, rv.at(i, 0)); s += `<circle cx="${f(x)}" cy="${f(y)}" r="5" fill="none" stroke="${ink}" stroke-width="2.5"/>`; }
      return s;
    },
    // a key (meander) border: thresholds that step in and out
    meander(ink) {
      const rep = units(8.6);
      const hook = [[.1, 0], [.1, 1], [.9, 1], [.9, .25], [.38, .25], [.38, .62], [.64, .62]];
      return `<g fill="none" stroke="${ink}" stroke-width="5" stroke-linejoin="miter" stroke-linecap="square">
                <path d="${unitLines(rep, [hook], 370, 70)}"/>
                <path d="${curve(() => 370)}"/></g>
              <g fill="none" stroke="${ink}" stroke-width="2"><path d="${curve(() => 456)}"/><path d="${curve(() => 350)}"/></g>`;
    },
    // a warm ribbon with hearts tucked on either side
    hearts(ink) {
      const rep = units(11.5);
      const heart = `<path d="M0,13 C-19,0 -17,-15 -8,-15 C-3,-15 0,-12 0,-8 C0,-12 3,-15 8,-15 C17,-15 19,0 0,13Z" fill="${ink}"/>`;
      let s = `<path d="${curve((d) => RM + 16 * Math.sin(2 * Math.PI * uOf(d, rep.step)))}" fill="none" stroke="${ink}" stroke-width="3"/>
               <path d="${curve((d) => RM - 16 * Math.sin(2 * Math.PI * uOf(d, rep.step)))}" fill="none" stroke="${ink}" stroke-width="1.5" stroke-dasharray="1 7" stroke-linecap="round"/>`;
      for (let i = 0; i < rep.n; i++) {
        s += place(rep.at(i, .25), 446, heart, 180);
        s += place(rep.at(i, .75), 366, heart);
      }
      return s;
    },
    // a growing vine with leaves and berries
    vine(ink) {
      const rep = units(13);
      const vr = (d) => RM + 24 * Math.sin(2 * Math.PI * uOf(d, rep.step));
      const leaf = `<path d="M0,0 C13,-12 13,-34 0,-46 C-13,-34 -13,-12 0,0Z" fill="${ink}"/>`;
      const dot = (r, d, rad) => { const [x, y] = pt(r, d); return `<circle cx="${f(x)}" cy="${f(y)}" r="${rad}" fill="${ink}"/>`; };
      let s = `<path d="${curve(vr)}" fill="none" stroke="${ink}" stroke-width="4" stroke-linecap="round"/>`;
      for (let i = 0; i < rep.n; i++) {
        const a = rep.at(i, .42), b = rep.at(i, .92);
        s += place(a, vr(a), leaf, 50);           // leaf rising out of the vine toward the edge
        s += place(b, vr(b), leaf, 180 + 50, .85); // smaller leaf hanging toward the food
        const c = rep.at(i, .2);                  // berries tucked under each crest
        s += dot(452, c - .9, 5) + dot(452, c + .9, 5) + dot(462, c, 5);
      }
      return s;
    },
    // a cracked line that keeps going, with shards breaking off
    cracks(ink) {
      const rand = rng(7);
      let s = "", seg = [], d = A0, up = true, sinceGap = 0;
      while (d < A1) {
        seg.push([(up ? 424 : 388) + (rand() - .5) * 14, Math.min(d, A1)]);
        up = !up; d += 2.2 + rand() * 2.2; sinceGap++;
        if (sinceGap > 10 && rand() < .18 && d < A1 - 8) { s += polar(seg); seg = []; d += 2.5; sinceGap = 0; }
      }
      s += polar(seg);
      let out = `<path d="${s}" fill="none" stroke="${ink}" stroke-width="3.5" stroke-linejoin="miter"/>
        <path d="${curve(() => 444)}" fill="none" stroke="${ink}" stroke-width="1.5" stroke-dasharray="14 5 3 5"/>
        <path d="${curve(() => 368)}" fill="none" stroke="${ink}" stroke-width="1.5" stroke-dasharray="14 5 3 5"/>`;
      // shards and edge chips
      for (let a = A0 + 6; a < A1 - 4; a += 9 + rand() * 8) {
        const r = rand() < .5 ? 460 : 350, sz = 5 + rand() * 5;
        out += place(a, r, `<path d="M0,${f(-sz)} L${f(sz * .9)},${f(sz * .6)} L${f(-sz * .7)},${f(sz * .8)}Z" fill="${ink}"/>`, rand() * 360);
      }
      for (let a = A0 + 12; a < A1 - 8; a += 26 + rand() * 20) {
        out += `<path d="${polar([[486, a], [474, a + 1.2], [466, a - .6], [458, a + .8]])}" fill="none" stroke="${ink}" stroke-width="2"/>`;
      }
      return out;
    },
  };

  /* Plates: colours match plate3d.js */
  const PLATES = [
    { id: "porcelain",  name: "The Open Seat",           body: "#f6f5f1", rim: "#d9d6cf", pattern: "seats",   motif: "Seats around a table, one always open" },
    { id: "willow",     name: "The Wanderer's Offering", body: "#2f62b8", rim: "#ffffff", pattern: "waves",   motif: "Braided waves, a traveller's road" },
    { id: "butcher",    name: "The Kilnward",            body: "#8a3a24", rim: "#e0a24a", pattern: "flames",  motif: "Kiln flames and embers" },
    { id: "terracotta", name: "The Iron Vow",            body: "#c9cdd3", rim: "#a9afb8", pattern: "chain",   motif: "An unbroken chain" },
    { id: "golden",     name: "The Divided Threshold",   body: "#efe6d2", rim: "#b08a3e", pattern: "meander", motif: "A key border of thresholds" },
    { id: "midnight",   name: "The Hearthwell",          body: "#f6e4cb", rim: "#d8742a", pattern: "hearts",  motif: "A warm ribbon of hearts" },
    { id: "harvest",    name: "The First Harvest",       body: "#f4f1e2", rim: "#6a9e3f", pattern: "vine",    motif: "A vine with leaves and berries" },
    { id: "unfinished", name: "The Unfinished Feast",    body: "#e4ddd0", rim: "#5b4a3a", pattern: "cracks",  motif: "A crack that keeps going" },
  ];

  function makeQR(url, level = "Q") { const qr = qrcode(0, level); qr.addData(url || " "); qr.make(); return qr; }
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  // move colour c toward black (light bg) or white (dark bg) until it reaches the target contrast against bg
  function toContrast(c, bg, target) {
    const toward = lum(bg) > .3 ? "#000000" : "#ffffff";
    for (let t = 0; t <= 1; t += .04) { const x = mix(c, toward, t); if (contrast(x, bg) >= target) return x; }
    return toward;
  }
  const light = (p) => lum(p.body) > .35;
  const qrPath = (qr, m) => {
    let d = ""; const n = qr.getModuleCount();
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) d += `M${f(c * m)},${f(r * m)}h${f(m)}v${f(m)}h${f(-m)}z`;
    return d;
  };
  function hashStr(s) { let h = 7; for (const ch of s) h = (h * 31 + ch.charCodeAt(0)) % 2147483647; return h || 1; }
  const guide = () => `<circle cx="${C}" cy="${C}" r="${R_IN - 14}" fill="none" stroke="#9a948a" stroke-width="2" stroke-dasharray="8 8"/>
  <text x="${C}" y="${C + 8}" text-anchor="middle" font-family="sans-serif" font-size="22" fill="#9a948a">food area (left blank)</text>`;

  /* ---------- option 3: patterned rim with one QR tile ---------- */
  function buildPattern(url, p, guides) {
    const ink = inkFor(p), band = mix(p.body, p.rim, .12);
    const qr = makeQR(url), m = QR_SIZE / qr.getModuleCount();
    const [bx, by] = pt(BADGE_R, 180), off = (BADGE - QR_SIZE) / 2;
    return `<circle cx="${C}" cy="${C}" r="${R_OUT}" fill="${band}"/>
  <circle cx="${C}" cy="${C}" r="${R_IN}" fill="${p.body}"/>
  <g fill="none" stroke="${ink}"><circle cx="${C}" cy="${C}" r="${R_OUT - 4}" stroke-width="3"/><circle cx="${C}" cy="${C}" r="${R_IN}" stroke-width="2.5"/></g>
  <g data-hm="deco">${PATTERNS[p.pattern](ink, band)}</g>
  <g transform="translate(${f(bx - BADGE / 2)} ${f(by - BADGE / 2)})">
    <rect width="${BADGE}" height="${BADGE}" rx="14" fill="#ffffff" stroke="${ink}" stroke-width="3"/>
    <path transform="translate(${off} ${off})" fill="#111111" d="${qrPath(qr, m)}"/>
  </g>${guides ? guide() : ""}`;
  }

  /* ---------- option 1: QR tiles all the way round the rim ---------- */
  const TILE = 130, TILE_R = 414, TILE_N = 17, TILE_QUIET = 3;   // 17 tiles meet corner to corner on the inside edge
  function buildTiles(url, p, guides) {
    const qr = makeQR(url), n = qr.getModuleCount(), m = TILE / (n + 2 * TILE_QUIET);
    const tileBg = light(p) ? mix(p.body, "#ffffff", .6) : mix(p.rim, "#ffffff", .85);
    const qink = toContrast(p.rim, tileBg, 6);
    const band = light(p) ? mix(p.body, p.rim, .3) : p.body;
    const deco = toContrast(p.rim, band, 2.2);
    const h = TILE / 2;
    const tile = `<rect x="${-h}" y="${-h}" width="${TILE}" height="${TILE}" rx="5" fill="${tileBg}"/>
      <path transform="translate(${f(-h + TILE_QUIET * m)} ${f(-h + TILE_QUIET * m)})" fill="${qink}" d="${qrPath(qr, m)}"/>`;
    let tiles = "", gems = "";
    for (let k = 0; k < TILE_N; k++) {
      const deg = 180 + k * 360 / TILE_N;
      tiles += place(deg, TILE_R, tile);
      gems += place(deg + 180 / TILE_N, 468, `<path d="${star(11)}" fill="${deco}"/>`);
    }
    return `<circle cx="${C}" cy="${C}" r="${R_OUT}" fill="${band}"/>
  <circle cx="${C}" cy="${C}" r="${R_IN}" fill="${p.body}"/>
  <g fill="none" stroke="${deco}"><circle cx="${C}" cy="${C}" r="${R_OUT - 3}" stroke-width="3"/><circle cx="${C}" cy="${C}" r="${R_IN}" stroke-width="2.5"/></g>
  <g>${tiles}</g><g data-hm="deco">${gems}</g>${guides ? guide() : ""}`;
  }

  /* ---------- option 4: QR tiles side by side, clipped to the rim ---------- */
  // The grid is lined up so whole tiles sit at 3, 6 and 9 o'clock; the rest are cut by the rim edges.
  let gridSeq = 0;   // unique ids, so several plates can share one page
  function buildGrid(url, p, guides) {
    const id = `qrgrid-${p.id}-${++gridSeq}`;
    const qr = makeQR(url), n = qr.getModuleCount(), m = TILE / (n + 2 * TILE_QUIET);
    const tileBg = light(p) ? mix(p.body, "#ffffff", .6) : mix(p.rim, "#ffffff", .85);
    const qink = toContrast(p.rim, tileBg, 6);
    const edge = toContrast(p.rim, light(p) ? p.body : tileBg, 3);
    const gap = 2;                                   // hairline of rim colour between tiles
    const x0 = (C - TILE / 2) % TILE - TILE, y0 = (BADGE_R + C - TILE / 2) % TILE - TILE;
    let uses = "";
    for (let y = y0; y < 1000; y += TILE) for (let x = x0; x < 1000; x += TILE) {
      // skip tiles that never touch the rim band
      const cx = Math.max(x, Math.min(C, x + TILE)), cy = Math.max(y, Math.min(C, y + TILE));
      const far = Math.max(...[[x, y], [x + TILE, y], [x, y + TILE], [x + TILE, y + TILE]].map(([a, b]) => Math.hypot(a - C, b - C)));
      if (Math.hypot(cx - C, cy - C) > R_OUT || far < R_IN) continue;
      uses += `<use href="#${id}-t" x="${f(x)}" y="${f(y)}"/>`;
    }
    const ring = (r) => `M${C - r},${C}a${r},${r} 0 1 0 ${2 * r},0a${r},${r} 0 1 0 ${-2 * r},0Z`;
    return `<defs>
    <clipPath id="${id}-clip"><path clip-rule="evenodd" d="${ring(R_OUT)}${ring(R_IN)}"/></clipPath>
    <g id="${id}-t"><rect x="${gap / 2}" y="${gap / 2}" width="${TILE - gap}" height="${TILE - gap}" fill="${tileBg}"/>
      <path transform="translate(${f(TILE_QUIET * m)} ${f(TILE_QUIET * m)})" fill="${qink}" d="${qrPath(qr, m)}"/></g>
  </defs>
  <circle cx="${C}" cy="${C}" r="${R_OUT}" fill="${edge}"/>
  <circle cx="${C}" cy="${C}" r="${R_IN}" fill="${p.body}"/>
  <g clip-path="url(#${id}-clip)">${uses}</g>
  <g fill="none" stroke="${edge}"><circle cx="${C}" cy="${C}" r="${R_OUT - 2}" stroke-width="4"/><circle cx="${C}" cy="${C}" r="${R_IN}" stroke-width="4"/></g>${guides ? guide() : ""}`;
  }

  /* ---------- option 2: one big QR covering the whole plate, drawn as worms ---------- */
  const FULL = 640, FULL_QUIET = 3, WORM_W = .9;
  function buildFull(url, p) {
    const qr = makeQR(url, "H"), n = qr.getModuleCount(), m = FULL / n, x0 = C - FULL / 2;
    const bg = light(p) ? p.body : mix(p.body, "#ffffff", .82);
    const worm = toContrast(p.rim, bg, 5);
    const cap = light(p) ? toContrast(mix(p.rim, "#16163a", .6), bg, 8) : toContrast(p.body, bg, 6);
    const rib = mix(worm, "#000000", .3);
    const rand = rng(hashStr(p.id + url));
    const K = Math.ceil((R_OUT - FULL / 2) / m) + 2;
    const finder = (r, c) => (r < 7 && c < 7) || (r < 7 && c >= n - 7) || (r >= n - 7 && c < 7);
    const key = (r, c) => (r + 200) * 1000 + (c + 200);
    const dark = new Set(), cells = [];
    for (let r = -K; r < n + K; r++) for (let c = -K; c < n + K; c++) {
      const inQR = r >= 0 && r < n && c >= 0 && c < n;
      let on;
      if (inQR) on = !finder(r, c) && qr.isDark(r, c);
      else {
        if (r >= -FULL_QUIET && r < n + FULL_QUIET && c >= -FULL_QUIET && c < n + FULL_QUIET) continue;   // quiet zone
        const cx = x0 + (c + .5) * m - C, cy = x0 + (r + .5) * m - C;
        on = Math.hypot(cx, cy) < R_OUT - m * .75 && rand() < .5;
      }
      if (on) { dark.add(key(r, c)); cells.push([r, c]); }
    }
    // join neighbouring dark modules into wiggly worms
    for (let i = cells.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [cells[i], cells[j]] = [cells[j], cells[i]]; }
    const seen = new Set(), worms = [];
    const DIRS = [[0, 1], [1, 0], [0, -1], [-1, 0]];
    const grow = (chain, atEnd, len) => {
      let dir = null;
      while (chain.length < len) {
        const [r, c] = atEnd ? chain[chain.length - 1] : chain[0];
        const opts = DIRS.filter(([dr, dc]) => dark.has(key(r + dr, c + dc)) && !seen.has(key(r + dr, c + dc)));
        if (!opts.length) break;
        const straight = dir && opts.find((o) => o[0] === dir[0] && o[1] === dir[1]);
        dir = straight && rand() < .5 ? straight : opts[Math.floor(rand() * opts.length)];
        const nx = [r + dir[0], c + dir[1]]; seen.add(key(nx[0], nx[1]));
        if (atEnd) chain.push(nx); else chain.unshift(nx);
      }
    };
    for (const cell of cells) {
      if (seen.has(key(cell[0], cell[1]))) continue;
      seen.add(key(cell[0], cell[1]));
      const chain = [cell], len = 5 + Math.floor(rand() * 10);
      grow(chain, true, len); grow(chain, false, len);
      worms.push(chain);
    }
    const ctr = ([r, c]) => [x0 + (c + .5) * m, x0 + (r + .5) * m];
    let body = "", caps = "";
    for (const w of worms) {
      const P = w.map(ctr);
      if (P.length === 1) {   // a lone module becomes a tiny worm
        const a = rand() * Math.PI, dx = Math.cos(a) * m * .16, dy = Math.sin(a) * m * .16;
        P.splice(0, 1, [P[0][0] - dx, P[0][1] - dy], [P[0][0] + dx, P[0][1] + dy]);
      }
      // wiggle: between each pair of module centres the worm sways to one side, alternating,
      // so it still passes through every centre (what a scanner reads) but never runs straight
      const W = [P[0]];
      let side = rand() < .5 ? 1 : -1;
      for (let i = 1; i < P.length; i++) {
        const a = P[i - 1], b = P[i], dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1;
        const sway = m * (.07 + rand() * .07) * side; if (rand() < .6) side = -side;
        W.push([(a[0] + b[0]) / 2 - dy / L * sway, (a[1] + b[1]) / 2 + dx / L * sway], b);
      }
      // smooth curve through the points
      let d = `M${f(W[0][0])},${f(W[0][1])}`;
      for (let i = 1; i < W.length - 1; i++) {
        const q = [(W[i][0] + W[i + 1][0]) / 2, (W[i][1] + W[i + 1][1]) / 2];
        d += `Q${f(W[i][0])},${f(W[i][1])} ${f(i === W.length - 2 ? W[i + 1][0] : q[0])},${f(i === W.length - 2 ? W[i + 1][1] : q[1])}`;
      }
      if (W.length === 2) d += `L${f(W[1][0])},${f(W[1][1])}`;
      body += `<path d="${d}"/>`;
      for (const [a, b] of [[P[0], P[1]], [P[P.length - 1], P[P.length - 2]]]) {
        const len = Math.hypot(a[0] - b[0], a[1] - b[1]) || 1, ux = (a[0] - b[0]) / len, uy = (a[1] - b[1]) / len;
        caps += `<circle cx="${f(a[0] + ux * m * .2)}" cy="${f(a[1] + uy * m * .2)}" r="${f(m * .3)}"/>`;
      }
    }
    // finder patterns: a worm ring around a dark blob
    let finders = "";
    for (const [r0, c0] of [[0, 0], [0, n - 7], [n - 7, 0]]) {
      const x = x0 + c0 * m, y = x0 + r0 * m;
      const ring = `<rect x="${f(x + m * .5)}" y="${f(y + m * .5)}" width="${f(m * 6)}" height="${f(m * 6)}" rx="${f(m * 1.6)}"`;
      finders += `${ring} fill="none" stroke="${worm}" stroke-width="${f(m * .9)}"/>
        ${ring} fill="none" stroke="${rib}" stroke-width="${f(m * .9)}" stroke-dasharray="${f(m * .09)} ${f(m * .15)}" opacity=".35"/>
        <rect x="${f(x + m * 2.05)}" y="${f(y + m * 2.05)}" width="${f(m * 2.9)}" height="${f(m * 2.9)}" rx="${f(m * .9)}" fill="${cap}"/>`;
    }
    const sw = f(m * WORM_W);
    return `<circle cx="${C}" cy="${C}" r="${R_OUT}" fill="${bg}"/>
  <g fill="none" stroke-linecap="round" stroke-linejoin="round">
    <g stroke="${worm}" stroke-width="${sw}">${body}</g>
    <g stroke="${rib}" stroke-width="${sw}" stroke-linecap="butt" stroke-dasharray="${f(m * .09)} ${f(m * .15)}" opacity=".35">${body}</g>
  </g>
  <g fill="${cap}">${caps}</g>
  ${finders}
  <circle cx="${C}" cy="${C}" r="${R_OUT - 2}" fill="none" stroke="${worm}" stroke-width="3"/>`;
  }

  /* ---------- option 5: one big QR hidden in an orchard of branches, leaves and apples ---------- */
  // Every dark QR module is covered by a branch, a leaf or an apple; light modules stay clear.
  // The three finder squares are frames of branch around a big apple. Outside the code, more
  // orchard fills the plate.
  const ORCHARD = { branch: "#5a2a22", leaf: "#2a6e35", leaf2: "#347f3e", vein: "#1d4f26", apple: "#bf2c26", stem: "#4a2a1c" };
  // centres of a QR code's alignment squares (versions 2 to 10)
  function alignmentCentres(n) {
    const v = (n - 17) / 4;
    const T = [[], [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]];
    const pos = T[v] || [];
    const out = [];
    for (const r of pos) for (const c of pos) out.push([r, c]);
    return out;
  }
  function buildOrchard(url, p) {
    const qr = makeQR(url, "H"), n = qr.getModuleCount(), m = FULL / n, x0 = C - FULL / 2;
    const bg = light(p) ? mix(p.body, "#fffdf6", .4) : mix(p.body, "#ffffff", .86);
    const rim = toContrast(p.rim, bg, 2.5);
    const rand = rng(hashStr("orchard" + p.id + url));
    const Q = FULL_QUIET, K = Math.ceil((R_OUT - FULL / 2) / m) + 2;
    const isFinder = (r, c) => (r < 7 && c < 7) || (r < 7 && c >= n - 7) || (r >= n - 7 && c < 7);
    const aligns = alignmentCentres(n).filter(([r, c]) => !isFinder(r, c));
    const finder = (r, c) => isFinder(r, c) || aligns.some(([ar, ac]) => Math.abs(r - ar) <= 2 && Math.abs(c - ac) <= 2);
    const key = (r, c) => (r + 200) * 1000 + (c + 200);
    const dark = new Set(), cells = [];
    for (let r = -K; r < n + K; r++) for (let c = -K; c < n + K; c++) {
      let on;
      if (r >= 0 && r < n && c >= 0 && c < n) on = !finder(r, c) && qr.isDark(r, c);
      else {
        if (r >= -Q && r < n + Q && c >= -Q && c < n + Q) continue;   // quiet zone stays clear
        on = Math.hypot(x0 + (c + .5) * m - C, x0 + (r + .5) * m - C) < R_OUT - m * .8 && rand() < .32;
      }
      if (on) { dark.add(key(r, c)); cells.push([r, c]); }
    }
    for (let i = cells.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [cells[i], cells[j]] = [cells[j], cells[i]]; }
    // group neighbouring modules into branches
    const seen = new Set(), chains = [], DIRS = [[0, 1], [1, 0], [0, -1], [-1, 0]];
    const grow = (chain, atEnd, len) => {
      let dir = null;
      while (chain.length < len) {
        const [r, c] = atEnd ? chain[chain.length - 1] : chain[0];
        const opts = DIRS.filter(([dr, dc]) => dark.has(key(r + dr, c + dc)) && !seen.has(key(r + dr, c + dc)));
        if (!opts.length) break;
        const straight = dir && opts.find((o) => o[0] === dir[0] && o[1] === dir[1]);
        dir = straight && rand() < .6 ? straight : opts[Math.floor(rand() * opts.length)];
        const nx = [r + dir[0], c + dir[1]]; seen.add(key(nx[0], nx[1]));
        if (atEnd) chain.push(nx); else chain.unshift(nx);
      }
    };
    for (const cell of cells) {
      if (seen.has(key(cell[0], cell[1]))) continue;
      seen.add(key(cell[0], cell[1]));
      const chain = [cell], len = rand() < .2 ? 1 : 4 + Math.floor(rand() * 12);
      grow(chain, true, len); grow(chain, false, len);
      chains.push(chain);
    }
    const ctr = ([r, c]) => [x0 + (c + .5) * m, x0 + (r + .5) * m];

    const leaf = (x, y, rot, s = 1) => {
      const L = m * 1.15 * s, W = m * .72 * s, col = rand() < .5 ? ORCHARD.leaf : ORCHARD.leaf2;
      return `<g transform="translate(${f(x)} ${f(y)}) rotate(${f(rot)})"><path d="M${f(-L / 2)},0Q0,${f(-W)} ${f(L / 2)},0Q0,${f(W)} ${f(-L / 2)},0Z" fill="${col}"/><path d="M${f(-L * .4)},0L${f(L * .4)},0" stroke="${ORCHARD.vein}" stroke-width="${f(m * .07)}"/></g>`;
    };
    const apple = (x, y, r) => `<g><circle cx="${f(x)}" cy="${f(y)}" r="${f(r)}" fill="${ORCHARD.apple}"/>
      <circle cx="${f(x - r * .35)}" cy="${f(y - r * .35)}" r="${f(r * .22)}" fill="#ffffff" opacity=".35"/>
      <path d="M${f(x)},${f(y - r * .8)}q${f(r * .1)},${f(-r * .45)} ${f(r * .35)},${f(-r * .55)}" stroke="${ORCHARD.stem}" stroke-width="${f(m * .1)}" fill="none" stroke-linecap="round"/></g>`;

    let branches = "", deco = "";
    for (const ch of chains) {
      const P = ch.map(ctr);
      if (P.length === 1) {                                          // a lone module: apple or leaf
        deco += rand() < .6 ? apple(P[0][0], P[0][1], m * .47) : leaf(P[0][0], P[0][1], rand() * 180);
        continue;
      }
      let d = `M${f(P[0][0])},${f(P[0][1])}`;                        // a branch through every centre
      for (let i = 1; i < P.length; i++) {
        const a = P[i - 1], b = P[i], dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1, sway = m * (rand() - .5) * .22;
        d += `Q${f((a[0] + b[0]) / 2 - dy / L * sway)},${f((a[1] + b[1]) / 2 + dx / L * sway)} ${f(b[0])},${f(b[1])}`;
      }
      const w = m * (P.length > 8 ? .92 : P.length > 4 ? .84 : .76);
      branches += `<path d="${d}" stroke-width="${f(w)}"/>`;
      // leaves sprout along the branch, apples hang from some ends
      for (let i = 0; i < P.length; i++) {
        const [a, b] = [P[Math.max(0, i - 1)], P[Math.min(P.length - 1, i + 1)]];
        const ang = Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI;
        const end = i === 0 || i === P.length - 1;
        if (end && rand() < .4) deco += apple(P[i][0], P[i][1], m * .48);
        else if (rand() < .15) deco += leaf(P[i][0] + Math.cos((ang + 90) * Math.PI / 180) * m * .25, P[i][1] + Math.sin((ang + 90) * Math.PI / 180) * m * .25, ang + (rand() < .5 ? 40 : -40), .85);
      }
    }
    // finder squares: a frame of branch around a big apple
    let finders = "";
    for (const [ar, ac] of aligns) {   // the small alignment square(s), same idea at 5 x 5
      const x = x0 + (ac - 2) * m, y = x0 + (ar - 2) * m;
      finders += `<rect x="${f(x + m * .5)}" y="${f(y + m * .5)}" width="${f(m * 4)}" height="${f(m * 4)}" rx="${f(m * .45)}" fill="none" stroke="${ORCHARD.branch}" stroke-width="${f(m * .9)}"/>
        <circle cx="${f(x + m * 2.5)}" cy="${f(y + m * 2.5)}" r="${f(m * .55)}" fill="${ORCHARD.apple}"/>`;
    }
    for (const [r0, c0] of [[0, 0], [0, n - 7], [n - 7, 0]]) {
      const x = x0 + c0 * m, y = x0 + r0 * m;
      finders += `<rect x="${f(x + m * .5)}" y="${f(y + m * .5)}" width="${f(m * 6)}" height="${f(m * 6)}" rx="${f(m * .5)}" fill="none" stroke="${ORCHARD.branch}" stroke-width="${f(m * .95)}"/>
        ${leaf(x + m * .5, y + m * 3.5, 90, .8)}${leaf(x + m * 3.5, y + m * 6.5, 0, .8)}
        <rect x="${f(x + m * 2.02)}" y="${f(y + m * 2.02)}" width="${f(m * 2.96)}" height="${f(m * 2.96)}" rx="${f(m * .9)}" fill="${ORCHARD.apple}"/>
        <path d="M${f(x + m * 3.5)},${f(y + m * 2.9)}q${f(m * .05)},${f(-m * .45)} ${f(m * .35)},${f(-m * .6)}" stroke="${ORCHARD.stem}" stroke-width="${f(m * .16)}" fill="none" stroke-linecap="round"/>`;
    }
    return `<circle cx="${C}" cy="${C}" r="${R_OUT}" fill="${bg}"/>
  <g fill="none" stroke="${ORCHARD.branch}" stroke-linecap="round" stroke-linejoin="round">${branches}</g>
  <g>${deco}</g>
  ${finders}
  <circle cx="${C}" cy="${C}" r="${R_OUT - 3}" fill="none" stroke="${rim}" stroke-width="6"/>`;
  }

  /* ---------- option 6: one big QR woven like a cane / rattan lattice ---------- */
  // Dark QR modules are joined by brown strips running across, down and on both diagonals,
  // so the light modules are left as the open "holes" of the weave. Outside the code a
  // regular cane weave (a hole on every other module) fills the plate.
  const CANE = { body: "#7a4a24", grain: "#835129", grain2: "#71431f" };   // grain stays within a few shades of the body so scanners still read it as solid
  function buildCane(url, p) {
    const qr = makeQR(url, "H"), n = qr.getModuleCount(), m = FULL / n, x0 = C - FULL / 2;
    const bg = light(p) ? mix(p.body, "#fffaf0", .5) : mix(p.body, "#ffffff", .86);
    const rimCol = toContrast(p.rim, bg, 2.5);
    const Q = FULL_QUIET, K = Math.ceil((R_OUT - FULL / 2) / m) + 2;
    const isFinder = (r, c) => (r < 7 && c < 7) || (r < 7 && c >= n - 7) || (r >= n - 7 && c < 7);
    const aligns = alignmentCentres(n).filter(([r, c]) => !isFinder(r, c));
    const special = (r, c) => isFinder(r, c) || aligns.some(([ar, ac]) => Math.abs(r - ar) <= 2 && Math.abs(c - ac) <= 2);
    const key = (r, c) => (r + 200) * 1000 + (c + 200);
    const dark = new Set();
    for (let r = -K; r < n + K; r++) for (let c = -K; c < n + K; c++) {
      let on;
      if (r >= 0 && r < n && c >= 0 && c < n) on = !special(r, c) && qr.isDark(r, c);
      else {
        if (r >= -Q && r < n + Q && c >= -Q && c < n + Q) continue;          // quiet zone stays clear
        on = Math.hypot(x0 + (c + .5) * m - C, x0 + (r + .5) * m - C) < R_OUT - m * .9 && !(r % 2 === 0 && c % 2 === 0);
      }
      if (on) dark.add(key(r, c));
    }
    const isD = (r, c) => dark.has(key(r, c));
    const ctr = (r, c) => [x0 + (c + .5) * m, x0 + (r + .5) * m];

    // collect straight runs of dark modules in the four directions
    const DIRS = { h: [0, 1], v: [1, 0], d1: [1, 1], d2: [1, -1] };
    const runs = { h: [], v: [], d1: [], d2: [] }, inRun = { h: new Set(), v: new Set(), d1: new Set(), d2: new Set() };
    for (const [name, [dr, dc]] of Object.entries(DIRS)) {
      for (let r = -K; r < n + K; r++) for (let c = -K; c < n + K; c++) {
        if (!isD(r, c) || isD(r - dr, c - dc)) continue;                       // start of a run only
        let len = 1; while (isD(r + dr * len, c + dc * len)) len++;
        if (len < 2) continue;
        runs[name].push([r, c, len]);
        for (let i = 0; i < len; i++) inRun[name].add(key(r + dr * i, c + dc * i));
      }
    }
    const W = { h: m * .56, v: m * .56, d1: m * .4, d2: m * .4 };
    const EXT = { h: m * .32, v: m * .32, d1: m * .12, d2: m * .12 };
    const seg = (name, [r, c, len]) => {
      const [dr, dc] = DIRS[name], [ax, ay] = ctr(r, c), [bx, by] = ctr(r + dr * (len - 1), c + dc * (len - 1));
      const L = Math.hypot(bx - ax, by - ay), ux = (bx - ax) / L, uy = (by - ay) / L, e = EXT[name];
      return `M${f(ax - ux * e)},${f(ay - uy * e)}L${f(bx + ux * e)},${f(by + uy * e)}`;
    };
    // a strip: dark edge, brown body, a broken line of grain down the middle
    // a strip: a thin gap of background round it (so strips read as passing over each other),
    // the brown body, and faint grain to either side of the centre line
    // `side` is the unit vector across the strip, used to set the grain beside the centre line
    const strip = (d, w, side = [0, 1]) => !d ? "" : `<path d="${d}" stroke="${bg}" stroke-width="${f(w + m * .14)}"/>
      <path d="${d}" stroke="${CANE.body}" stroke-width="${f(w)}"/>
      <path d="${d}" stroke="${CANE.grain}" stroke-width="${f(w * .12)}" stroke-dasharray="${f(m * .7)} ${f(m * .22)} ${f(m * .2)} ${f(m * .22)}" transform="translate(${f(side[0] * w * .22)} ${f(side[1] * w * .22)})"/>
      <path d="${d}" stroke="${CANE.grain2}" stroke-width="${f(w * .1)}" stroke-dasharray="${f(m * .3)} ${f(m * .25)} ${f(m * .9)} ${f(m * .2)}" transform="translate(${f(-side[0] * w * .24)} ${f(-side[1] * w * .24)})"/>`;
    let out = "";
    const SIDE = { h: [0, 1], v: [1, 0], d1: [.707, -.707], d2: [.707, .707] };
    for (const name of ["d1", "d2", "v", "h"]) out += strip(runs[name].map((r) => seg(name, r)).join(""), W[name], SIDE[name]);

    // over-under: at alternate crossings, lift a short piece of the strip that was drawn underneath
    let liftV = "", liftD = "";
    for (const k of inRun.h) {
      const r = Math.floor(k / 1000) - 200, c = (k % 1000) - 200, [x, y] = ctr(r, c);
      if (inRun.v.has(k) && (r + c) % 2 === 0) liftV += `M${f(x)},${f(y - m * .46)}L${f(x)},${f(y + m * .46)}`;
      for (const name of ["d1", "d2"]) if (inRun[name].has(k) && (r + c) % 2 !== 0) {
        const [dr, dc] = DIRS[name], u = .3; liftD += `M${f(x - dc * m * u)},${f(y - dr * m * u)}L${f(x + dc * m * u)},${f(y + dr * m * u)}`;
      }
    }
    out += strip(liftV, W.v, SIDE.v) + strip(liftD, W.d1, SIDE.d1);

    // lone modules with no neighbours: a small knot of two crossed strips
    let knots = "";
    for (const k of dark) {
      if (inRun.h.has(k) || inRun.v.has(k) || inRun.d1.has(k) || inRun.d2.has(k)) continue;
      const r = Math.floor(k / 1000) - 200, c = (k % 1000) - 200, [x, y] = ctr(r, c), a = m * .42;
      knots += `M${f(x - a)},${f(y)}L${f(x + a)},${f(y)}M${f(x)},${f(y - a)}L${f(x)},${f(y + a)}`;
    }
    out += strip(knots, m * .5);

    // finder and alignment squares: woven frames around a woven block
    let marks = "";
    // exact solid shapes (scanners measure these), with woven texture drawn inside them
    const tex = (x, y, w, h, dir) => {   // grain lines and strip seams along `dir`, kept inside the box
      let d = "", seams = "";
      if (dir === "h") for (let t = y + m * .5; t < y + h; t += m) { d += `M${f(x + m * .1)},${f(t)}L${f(x + w - m * .1)},${f(t)}`; }
      else for (let t = x + m * .5; t < x + w; t += m) { d += `M${f(t)},${f(y + m * .1)}L${f(t)},${f(y + h - m * .1)}`; }
      if (dir === "h") for (let t = y + m; t < y + h - 1; t += m) seams += `M${f(x)},${f(t)}L${f(x + w)},${f(t)}`;
      else for (let t = x + m; t < x + w - 1; t += m) seams += `M${f(t)},${f(y)}L${f(t)},${f(y + h)}`;
      return `<path d="${d}" stroke="${CANE.grain}" stroke-width="${f(m * .14)}" stroke-dasharray="${f(m * .7)} ${f(m * .22)} ${f(m * .2)} ${f(m * .22)}"/>` +
             (seams ? `<path d="${seams}" stroke="${CANE.grain2}" stroke-width="${f(m * .08)}"/>` : "");
    };
    const frame = (x, y, size) => {   // a square ring one module thick
      const S = size * m;
      return `<path fill-rule="evenodd" fill="${CANE.body}" d="M${f(x)},${f(y)}h${f(S)}v${f(S)}h${f(-S)}ZM${f(x + m)},${f(y + m)}v${f(S - 2 * m)}h${f(S - 2 * m)}v${f(-(S - 2 * m))}Z"/>` +
        tex(x, y, S, m, "h") + tex(x, y + S - m, S, m, "h") + tex(x, y + m, m, S - 2 * m, "v") + tex(x + S - m, y + m, m, S - 2 * m, "v") +
        // the top and bottom strips pass over the side strips at the corners: draw the seams
        `<path d="M${f(x + m)},${f(y)}v${f(m)}M${f(x + S - m)},${f(y)}v${f(m)}M${f(x + m)},${f(y + S - m)}v${f(m)}M${f(x + S - m)},${f(y + S - m)}v${f(m)}" stroke="${CANE.grain2}" stroke-width="${f(m * .1)}"/>`;
    };
    const block = (x, y, size) => {   // a solid woven square
      const S = size * m;
      return `<rect x="${f(x)}" y="${f(y)}" width="${f(S)}" height="${f(S)}" fill="${CANE.body}"/>` + tex(x, y, S, S, "h") +
        (size > 1 ? `<path d="M${f(x + m * .15)},${f(y + m * .15)}L${f(x + S - m * .15)},${f(y + S - m * .15)}M${f(x + S - m * .15)},${f(y + m * .15)}L${f(x + m * .15)},${f(y + S - m * .15)}" stroke="${CANE.grain}" stroke-width="${f(m * .4)}"/>` : "");
    };
    for (const [r0, c0] of [[0, 0], [0, n - 7], [n - 7, 0]]) {
      const x = x0 + c0 * m, y = x0 + r0 * m;
      marks += frame(x, y, 7) + block(x + 2 * m, y + 2 * m, 3);
    }
    for (const [ar, ac] of aligns) {
      const x = x0 + (ac - 2) * m, y = x0 + (ar - 2) * m;
      marks += frame(x, y, 5) + block(x + 2 * m, y + 2 * m, 1);
    }
    return `<circle cx="${C}" cy="${C}" r="${R_OUT}" fill="${bg}"/>
  <g fill="none" stroke-linecap="butt">${out}${marks}</g>
  <circle cx="${C}" cy="${C}" r="${R_OUT - 4}" fill="none" stroke="${rimCol}" stroke-width="8"/>`;
  }

  /* ---------- option 7: a scalloped paper-cut plate with the QR turned on its point ---------- */
  // The plate itself is scalloped (16 lobes, each cut with a fan of petals), with rings inside
  // and four petal fans on the diagonals. The QR sits turned 45 degrees so its three finder
  // squares point up, left and right like diamond medallions. Modules are round dots joined
  // by short bars, like cut paper. A flower medallion covers the very centre (the code's error
  // correction fills in what it hides).
  const PC = { lobes: 16, lobeR: 62, lobeAt: 430, disc: 440, qr: 440 };
  function buildPapercut(url, p) {
    const bg = light(p) ? mix(p.body, "#ffffff", .55) : mix(p.body, "#ffffff", .88);
    const ink = toContrast(p.rim, bg, 5.5);
    const qr = makeQR(url, "H"), n = qr.getModuleCount(), S = PC.qr, m = S / n, x0 = C - S / 2;
    const step = 360 / PC.lobes;
    const petal = (L, w) => `M0,0Q${f(w)},${f(-L / 2)} 0,${f(-L)}Q${f(-w)},${f(-L / 2)} 0,0Z`;

    // 1. the scalloped paper: a disc plus a ring of lobes
    let paper = `<circle cx="${C}" cy="${C}" r="${PC.disc}"/>`;
    for (let k = 0; k < PC.lobes; k++) { const [x, y] = pt(PC.lobeAt, k * step); paper += `<circle cx="${f(x)}" cy="${f(y)}" r="${PC.lobeR}"/>`; }

    // 2. cut-outs in the scalloped band: a fan of petals in every lobe, a dot in every notch
    let cuts = "";
    for (let k = 0; k < PC.lobes; k++) {
      const a = k * step;
      for (const da of [-24, -12, 0, 12, 24]) cuts += place(a + da * .12, 410, `<path d="${petal(da === 0 ? 68 : 60 - Math.abs(da) * .4, 7.5)}" transform="rotate(${da})"/>`);
      const [nx, ny] = pt(482, a); cuts += `<path d="M${f(nx)},${f(ny)}l-5,9h10Z" transform="rotate(${f(a)} ${f(nx)} ${f(ny)})"/>`;
    }

    // 3. rings: white cut line, paper ring, white cut line, then the open field
    const rings = `<circle cx="${C}" cy="${C}" r="400" fill="none" stroke="${bg}" stroke-width="8"/>
      <circle cx="${C}" cy="${C}" r="376" fill="none" stroke="${bg}" stroke-width="6"/>
      <circle cx="${C}" cy="${C}" r="365" fill="${bg}"/>
      <circle cx="${C}" cy="${C}" r="358" fill="none" stroke="${ink}" stroke-width="5"/>`;

    // 4. crescent petal fans on the four diagonals, between the code and the rim
    const R = 352, spread = 26, inner = 296;   // crescent: outer arc on the ring, inner edge bulging in to `inner`
    let fans = "";
    for (const diag of [45, 135, 225, 315]) {
      const [ax, ay] = pt(R, diag - spread), [bx, by] = pt(R, diag + spread), [qx, qy] = pt(2 * inner - R * Math.cos(spread * Math.PI / 180), diag);
      fans += `<path d="M${f(ax)},${f(ay)}A${R},${R} 0 0 1 ${f(bx)},${f(by)}Q${f(qx)},${f(qy)} ${f(ax)},${f(ay)}Z" fill="${ink}"/>`;
      // white slits radiating from a half-flower at the inner edge
      const [px, py] = pt(inner + 4, diag);
      let slits = "";
      for (let i = -5; i <= 5; i++) slits += `<path d="${petal(44 - Math.abs(i) * 2.2, 3.6)}" transform="rotate(${i * 13})"/>`;
      fans += `<g transform="translate(${f(px)} ${f(py)}) rotate(${diag})" fill="${bg}">${slits}
        <path d="M-18,2A18,18 0 0 1 18,2Z" fill="${ink}"/><path d="M-11,2A11,11 0 0 1 11,2Z"/><circle cx="0" cy="-3" r="3.5" fill="${ink}"/></g>`;
    }

    // 5. the code: round dots joined by short bars, turned 45 degrees
    const isFinder = (r, c) => (r < 7 && c < 7) || (r < 7 && c >= n - 7) || (r >= n - 7 && c < 7);
    const dk = (r, c) => r >= 0 && c >= 0 && r < n && c < n && !isFinder(r, c) && qr.isDark(r, c);
    let dots = "", bars = "";
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
      if (!dk(r, c)) continue;
      const x = x0 + (c + .5) * m, y = x0 + (r + .5) * m;
      const dr = m * .55;   // neighbouring dots just touch, like beads: smaller dots leave too much light for scanners
      dots += `M${f(x + dr)},${f(y)}a${f(dr)},${f(dr)} 0 1 0 ${f(-dr * 2)},0a${f(dr)},${f(dr)} 0 1 0 ${f(dr * 2)},0Z`;
      if (dk(r, c + 1)) bars += `M${f(x)},${f(y - m * .17)}h${f(m)}v${f(m * .34)}h${f(-m)}Z`;
      if (dk(r + 1, c)) bars += `M${f(x - m * .17)},${f(y)}v${f(m)}h${f(m * .34)}v${f(-m)}Z`;
    }
    let finders = "";
    for (const [r0, c0] of [[0, 0], [0, n - 7], [n - 7, 0]]) {
      const x = x0 + c0 * m, y = x0 + r0 * m, s7 = 7 * m;
      finders += `<path fill-rule="evenodd" d="M${f(x)},${f(y)}h${f(s7)}v${f(s7)}h${f(-s7)}ZM${f(x + m)},${f(y + m)}v${f(5 * m)}h${f(5 * m)}v${f(-5 * m)}Z"/>
        <rect x="${f(x + 2 * m)}" y="${f(y + 2 * m)}" width="${f(3 * m)}" height="${f(3 * m)}" rx="${f(m * .3)}"/>`;
    }
    // centre medallion: a scalloped flower over the middle of the code
    const cx = C, cy = C, mr = m * 3.1;
    let med = `<circle cx="${cx}" cy="${cy}" r="${f(mr)}" fill="${bg}"/>`;
    for (let k = 0; k < 12; k++) { const a = k * 30 * Math.PI / 180; med += `<circle cx="${f(cx + Math.cos(a) * mr)}" cy="${f(cy + Math.sin(a) * mr)}" r="${f(m * .85)}" fill="${bg}"/>`; }
    med += `<circle cx="${cx}" cy="${cy}" r="${f(mr * .98)}" fill="none" stroke="${ink}" stroke-width="${f(m * .32)}"/>`;
    for (let k = 0; k < 8; k++) med += `<path d="${petal(mr * .78, m * .55)}" transform="translate(${cx} ${cy}) rotate(${k * 45})" fill="${ink}"/>`;
    med += `<circle cx="${cx}" cy="${cy}" r="${f(m * .7)}" fill="${bg}"/><circle cx="${cx}" cy="${cy}" r="${f(m * .4)}" fill="${ink}"/>`;

    return `<g fill="${ink}">${paper}</g>
  <g fill="${bg}">${cuts}</g>
  ${rings}
  ${fans}
  <g transform="rotate(45 ${C} ${C})" fill="${ink}">
    <path d="${bars}"/><path d="${dots}"/>${finders}
    <g transform="rotate(-45 ${C} ${C})">${med}</g>
  </g>`;
  }

  /* ======== options 8-10: dinner-table rules, with the QR camouflaged in the pattern ======== */

  // A QR laid out on a module grid that carries on past the code, so a pattern can run across
  // the whole plate. Returns the code's modules, random "filler" modules outside it, and the
  // quiet-zone cells (which must stay light).
  function artGrid(url, S, { density = .42, quiet = 2, radius = 445, seed = "" } = {}) {
    const qr = makeQR(url, "H"), n = qr.getModuleCount(), m = S / n, x0 = C - S / 2;
    const isFinder = (r, c) => (r < 7 && c < 7) || (r < 7 && c >= n - 7) || (r >= n - 7 && c < 7);
    const aligns = alignmentCentres(n).filter(([r, c]) => !isFinder(r, c));
    const special = (r, c) => isFinder(r, c) || aligns.some(([ar, ac]) => Math.abs(r - ar) <= 2 && Math.abs(c - ac) <= 2);
    const rand = rng(hashStr(seed + url));
    const K = Math.ceil((radius - S / 2) / m) + 2;
    const key = (r, c) => (r + 200) * 1000 + (c + 200);
    const ctr = (r, c) => [x0 + (c + .5) * m, x0 + (r + .5) * m];
    const inside = (r, c) => { const [x, y] = ctr(r, c); return Math.hypot(x - C, y - C) < radius - m * .7; };
    const inQR = (r, c) => r >= 0 && c >= 0 && r < n && c < n;
    const inQuiet = (r, c) => !inQR(r, c) && r >= -quiet && c >= -quiet && r < n + quiet && c < n + quiet;
    const dark = new Set(), filler = new Set(), quietCells = [], lightCells = [];
    for (let r = -K; r < n + K; r++) for (let c = -K; c < n + K; c++) {
      if (inQR(r, c)) {
        if (special(r, c)) continue;
        if (qr.isDark(r, c)) dark.add(key(r, c)); else lightCells.push([r, c]);
      } else if (inQuiet(r, c)) { if (inside(r, c)) quietCells.push([r, c]); }
      else if (inside(r, c)) {
        const d = typeof density === "function" ? density(r, c) : density;
        if (rand() < d) { dark.add(key(r, c)); filler.add(key(r, c)); } else lightCells.push([r, c]);
      }
    }
    return { qr, n, m, x0, rand, key, ctr, dark, filler, quietCells, lightCells, aligns, inQR, inQuiet, inside, K,
      finders: [[0, 0], [0, n - 7], [n - 7, 0]], unkey: (k) => [Math.floor(k / 1000) - 200, (k % 1000) - 200] };
  }
  // join neighbouring dark modules into chains (for strands, strokes, noodles)
  function chainCells(G, { minLen = 3, maxLen = 12, straight = .5, single = .2 } = {}) {
    const cells = [...G.dark].map(G.unkey), rand = G.rand;
    for (let i = cells.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [cells[i], cells[j]] = [cells[j], cells[i]]; }
    const seen = new Set(), chains = [], DIRS = [[0, 1], [1, 0], [0, -1], [-1, 0]];
    const grow = (chain, atEnd, len) => {
      let dir = null;
      while (chain.length < len) {
        const [r, c] = atEnd ? chain[chain.length - 1] : chain[0];
        const opts = DIRS.filter(([dr, dc]) => G.dark.has(G.key(r + dr, c + dc)) && !seen.has(G.key(r + dr, c + dc)));
        if (!opts.length) break;
        const st = dir && opts.find((o) => o[0] === dir[0] && o[1] === dir[1]);
        dir = st && rand() < straight ? st : opts[Math.floor(rand() * opts.length)];
        const nx = [r + dir[0], c + dir[1]]; seen.add(G.key(nx[0], nx[1]));
        if (atEnd) chain.push(nx); else chain.unshift(nx);
      }
    };
    for (const cell of cells) {
      if (seen.has(G.key(cell[0], cell[1]))) continue;
      seen.add(G.key(cell[0], cell[1]));
      const chain = [cell], len = rand() < single ? 1 : minLen + Math.floor(rand() * (maxLen - minLen + 1));
      grow(chain, true, len); grow(chain, false, len);
      chains.push(chain);
    }
    return chains;
  }
  const smoothPath = (P, sway = 0, rand = Math.random, m = 1) => {
    let d = `M${f(P[0][0])},${f(P[0][1])}`;
    for (let i = 1; i < P.length; i++) {
      const a = P[i - 1], b = P[i], dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1, s = m * (rand() - .5) * sway;
      d += `Q${f((a[0] + b[0]) / 2 - dy / L * s)},${f((a[1] + b[1]) / 2 + dx / L * s)} ${f(b[0])},${f(b[1])}`;
    }
    return d;
  };
  const ringPath = (x, y, S, rx, hole, hrx) => `M${f(x + rx)},${f(y)}h${f(S - 2 * rx)}a${f(rx)},${f(rx)} 0 0 1 ${f(rx)},${f(rx)}v${f(S - 2 * rx)}a${f(rx)},${f(rx)} 0 0 1 ${f(-rx)},${f(rx)}h${f(-(S - 2 * rx))}a${f(rx)},${f(rx)} 0 0 1 ${f(-rx)},${f(-rx)}v${f(-(S - 2 * rx))}a${f(rx)},${f(rx)} 0 0 1 ${f(rx)},${f(-rx)}Z` +
    (hole ? `M${f(x + hole + hrx)},${f(y + hole)}a${f(hrx)},${f(hrx)} 0 0 0 ${f(-hrx)},${f(hrx)}v${f(S - 2 * hole - 2 * hrx)}a${f(hrx)},${f(hrx)} 0 0 0 ${f(hrx)},${f(hrx)}h${f(S - 2 * hole - 2 * hrx)}a${f(hrx)},${f(hrx)} 0 0 0 ${f(hrx)},${f(-hrx)}v${f(-(S - 2 * hole - 2 * hrx))}a${f(hrx)},${f(hrx)} 0 0 0 ${f(-hrx)},${f(-hrx)}Z` : "");
  // polite lettering round the rim
  let rimTextSeq = 0;
  function rimText(text, r, size, fill, { italic = false, spacing = 2, start = 0 } = {}) {
    const id = `rimtext-${++rimTextSeq}`;
    return `<defs><path id="${id}" d="M${C},${C - r}A${r},${r} 0 1 1 ${C - .01},${C - r}"/></defs>
      <text font-family="Georgia, 'Times New Roman', serif" font-size="${size}" ${italic ? 'font-style="italic"' : ""} letter-spacing="${spacing}" fill="${fill}"><textPath href="#${id}" startOffset="${start}%">${esc(text)}</textPath></text>`;
  }

  /* ---------- option 8: "Don't play with your food" — the QR is the mess ---------- */
  const FOOD = { sauce: "#9c2c1a", sauce2: "#8a2516", pea: "#3e6a2a", crumb: "#6b4322", carrot: "#a9481a", crust: "#6b3b19", bread: "#f8ecd3", jam: "#8b1c22", chip: "#3a2212" };
  function buildFood(url, p) {
    const bg = light(p) ? mix(p.body, "#ffffff", .5) : mix(p.body, "#ffffff", .86);
    const ink = toContrast(p.rim, bg, 4.5);
    const G = artGrid(url, 560, { density: .3, quiet: 2, radius: 440, seed: "food" + p.id });
    const { m, rand } = G;
    const chains = chainCells(G, { minLen: 3, maxLen: 13, straight: .45, single: .35 });
    let noodles = "", bits = "";
    const crumb = (x, y, r, col) => {
      let d = ""; const k = 7, rot = rand() * 6.3;
      for (let i = 0; i < k; i++) { const a = rot + i / k * 6.283, rr = r * (.78 + rand() * .32); d += `${i ? "L" : "M"}${f(x + Math.cos(a) * rr)},${f(y + Math.sin(a) * rr)}`; }
      return `<path d="${d}Z" fill="${col}"/>`;
    };
    for (const ch of chains) {
      const P = ch.map(([r, c]) => G.ctr(r, c));
      if (P.length === 1) {                                     // a single bit of food
        const [x, y] = P[0], t = rand();
        if (t < .45) bits += `<circle cx="${f(x)}" cy="${f(y)}" r="${f(m * .47)}" fill="${FOOD.pea}"/>`;
        else if (t < .8) bits += crumb(x, y, m * .52, FOOD.crumb);
        else bits += `<rect x="${f(x - m * .42)}" y="${f(y - m * .42)}" width="${f(m * .84)}" height="${f(m * .84)}" rx="${f(m * .15)}" fill="${FOOD.carrot}" transform="rotate(${f(rand() * 40 - 20)} ${f(x)} ${f(y)})"/>`;
        continue;
      }
      noodles += smoothPath(P, .3, rand, m);                   // spaghetti in sauce
      for (const [x, y] of P) if (rand() < .18) bits += `<circle cx="${f(x + (rand() - .5) * m * .2)}" cy="${f(y + (rand() - .5) * m * .2)}" r="${f(m * .5)}" fill="${FOOD.sauce2}"/>`;
    }
    // the quiet zone keeps only faint grease spots and tiny crumbs (too pale for a scanner to notice)
    let faint = "";
    for (const [r, c] of G.quietCells) if (rand() < .35) { const [x, y] = G.ctr(r, c); faint += crumb(x + (rand() - .5) * m * .6, y + (rand() - .5) * m * .6, m * (.15 + rand() * .2), mix(bg, FOOD.crumb, .16)); }
    for (const [r, c] of G.lightCells) if (rand() < .08) { const [x, y] = G.ctr(r, c); faint += `<circle cx="${f(x)}" cy="${f(y)}" r="${f(m * .45)}" fill="${mix(bg, FOOD.sauce, .1)}"/>`; }
    // finder squares are slices of toast with jam; the alignment square is a cookie
    let marks = "";
    for (const [r0, c0] of G.finders) {
      const x = G.x0 + c0 * m, y = G.x0 + r0 * m;
      marks += `<path fill-rule="evenodd" fill="${FOOD.crust}" d="${ringPath(x, y, 7 * m, m * 1.3, m, m * .5)}"/>
        <path fill="${FOOD.bread}" d="${ringPath(x + m, y + m, 5 * m, m * .5)}"/>
        <rect x="${f(x + 2 * m)}" y="${f(y + 2 * m)}" width="${f(3 * m)}" height="${f(3 * m)}" rx="${f(m * .9)}" fill="${FOOD.jam}"/>`;
    }
    for (const [ar, ac] of G.aligns) {
      const x = G.x0 + (ac - 2) * m, y = G.x0 + (ar - 2) * m;
      marks += `<path fill-rule="evenodd" fill="${FOOD.crust}" d="${ringPath(x, y, 5 * m, m * 1.6, m, m * .5)}"/>
        <circle cx="${f(x + 2.5 * m)}" cy="${f(y + 2.5 * m)}" r="${f(m * .55)}" fill="${FOOD.chip}"/>`;
    }
    // a coloured rim with the polite script reversed out of it (light-on-dark lettering stays out of the scanner's way)
    return `<circle cx="${C}" cy="${C}" r="${R_OUT}" fill="${ink}"/>
  <circle cx="${C}" cy="${C}" r="446" fill="${bg}"/>
  ${rimText("please don't play with your food  ·  ".repeat(4), 462, 25, bg, { italic: true, spacing: 1.5 })}
  ${faint}
  <path d="${noodles}" fill="none" stroke="${FOOD.sauce}" stroke-width="${f(m * .82)}" stroke-linecap="round" stroke-linejoin="round"/>
  ${bits}${marks}`;
  }

  /* ---------- option 9: "No phones at the table" — a cross-stitch sampler ---------- */
  const PIXFONT = {
    N: ["10001", "11001", "10101", "10011", "10001", "10001", "10001"], O: ["01110", "10001", "10001", "10001", "10001", "10001", "01110"],
    P: ["11110", "10001", "10001", "11110", "10000", "10000", "10000"], H: ["10001", "10001", "10001", "11111", "10001", "10001", "10001"],
    E: ["11111", "10000", "10000", "11110", "10000", "10000", "11111"], S: ["01111", "10000", "10000", "01110", "00001", "00001", "11110"],
    A: ["01110", "10001", "10001", "11111", "10001", "10001", "10001"], T: ["11111", "00100", "00100", "00100", "00100", "00100", "00100"],
    B: ["11110", "10001", "10001", "11110", "10001", "10001", "11110"], L: ["10000", "10000", "10000", "10000", "10000", "10000", "11111"],
    " ": ["000", "000", "000", "000", "000", "000", "000"],
  };
  const HEART = ["0110110", "1111111", "1111111", "0111110", "0011100", "0001000"];
  const BLOOM = ["00100", "01110", "11011", "01110", "00100"];
  function buildSampler(url, p) {
    const bg = light(p) ? mix(p.body, "#f6f1e4", .6) : mix(p.body, "#ffffff", .86);
    const thread = toContrast(p.rim, bg, 6.5);
    const accent = toContrast(mix(p.rim, "#b0303a", .5), bg, 4.5);
    const S = 420, qr = makeQR(url, "H"), n = qr.getModuleCount(), m = S / n, x0 = C - S / 2;
    const isFinder = (r, c) => (r < 7 && c < 7) || (r < 7 && c >= n - 7) || (r >= n - 7 && c < 7);
    const aligns = alignmentCentres(n).filter(([r, c]) => !isFinder(r, c));
    const special = (r, c) => isFinder(r, c) || aligns.some(([ar, ac]) => Math.abs(r - ar) <= 2 && Math.abs(c - ac) <= 2);
    const X = (x, y, s, w) => { const a = s * .44; return `M${f(x - a)},${f(y - a)}L${f(x + a)},${f(y + a)}M${f(x + a)},${f(y - a)}L${f(x - a)},${f(y + a)}`; };
    // the code, stitched
    let qx = "";
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (!special(r, c) && qr.isDark(r, c)) qx += X(x0 + (c + .5) * m, y0q(r), m);
    function y0q(r) { return x0 + (r + .5) * m; }
    // finder and alignment squares in satin stitch: solid, with faint stitch lines
    let satin = "", satinLines = "";
    const satinBox = (x, y, w, h) => { for (let t = x + m * .25; t < x + w; t += m * .5) satinLines += `M${f(t)},${f(y + m * .1)}L${f(t)},${f(y + h - m * .1)}`; };
    for (const [r0, c0] of [[0, 0], [0, n - 7], [n - 7, 0]]) {
      const x = x0 + c0 * m, y = x0 + r0 * m;
      satin += `<path fill-rule="evenodd" d="M${f(x)},${f(y)}h${f(7 * m)}v${f(7 * m)}h${f(-7 * m)}ZM${f(x + m)},${f(y + m)}v${f(5 * m)}h${f(5 * m)}v${f(-5 * m)}Z"/><rect x="${f(x + 2 * m)}" y="${f(y + 2 * m)}" width="${f(3 * m)}" height="${f(3 * m)}"/>`;
      satinBox(x, y, 7 * m, m); satinBox(x, y + 6 * m, 7 * m, m); satinBox(x, y + m, m, 5 * m); satinBox(x + 6 * m, y + m, m, 5 * m); satinBox(x + 2 * m, y + 2 * m, 3 * m, 3 * m);
    }
    for (const [ar, ac] of aligns) {
      const x = x0 + (ac - 2) * m, y = x0 + (ar - 2) * m;
      satin += `<path fill-rule="evenodd" d="M${f(x)},${f(y)}h${f(5 * m)}v${f(5 * m)}h${f(-5 * m)}ZM${f(x + m)},${f(y + m)}v${f(3 * m)}h${f(3 * m)}v${f(-3 * m)}Z"/><rect x="${f(x + 2 * m)}" y="${f(y + 2 * m)}" width="${f(m)}" height="${f(m)}"/>`;
      satinBox(x, y, 5 * m, m); satinBox(x, y + 4 * m, 5 * m, m); satinBox(x, y + m, m, 3 * m); satinBox(x + 4 * m, y + m, m, 3 * m);
    }
    // lettering and motifs on their own (finer) stitch grid
    const st = 8;
    const stitchBitmap = (rows, cx, cy, s) => {
      let d = ""; const h = rows.length, w = rows[0].length;
      rows.forEach((row, i) => [...row].forEach((b, j) => { if (b === "1") d += X(cx + (j - w / 2 + .5) * s, cy + (i - h / 2 + .5) * s, s); }));
      return d;
    };
    const word = (text, cx, cy, s) => {
      const glyphs = [...text].map((ch) => PIXFONT[ch]);
      const width = glyphs.reduce((a, g) => a + g[0].length + 1, -1);
      let d = "", col = -width / 2;
      for (const g of glyphs) { d += stitchBitmap(g, cx + (col + g[0].length / 2) * s, cy, s); col += g[0].length + 1; }
      return d;
    };
    const quietGap = m * 2.5;
    const textTop = word("NO PHONES", C, C - S / 2 - quietGap - 4.5 * st, st);
    const textBot = word("AT THE TABLE", C, C + S / 2 + quietGap + 4.5 * st, st);
    const motifs = stitchBitmap(HEART, C - S / 2 - quietGap - 58, C, 9) + stitchBitmap(HEART, C + S / 2 + quietGap + 58, C, 9) +
      [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([sx, sy]) => stitchBitmap(BLOOM, C + sx * 300, C + sy * 300, 9)).join("");
    // a stitched circular border, on the same fine grid so it looks hand-counted
    let border = "", dots = "";
    const g = 9;
    for (let i = -56; i <= 56; i++) for (let j = -56; j <= 56; j++) {
      const x = C + i * g, y = C + j * g, d = Math.hypot(x - C, y - C);
      if (d > 440 && d < 458) border += X(x, y, g);
      else if (d > 422 && d < 431 && (i + j) % 4 === 0) dots += X(x, y, g);
    }
    // faint aida-cloth weave across the plate (pale enough to read as background)
    let weave = "";
    for (let t = C - 480; t <= C + 480; t += st) weave += `M${t},${C - 490}V${C + 490}M${C - 490},${t}H${C + 490}`;
    const clipId = `sampler-${p.id}-${++rimTextSeq}`;
    return `<defs><clipPath id="${clipId}"><circle cx="${C}" cy="${C}" r="${R_OUT}"/></clipPath></defs>
  <circle cx="${C}" cy="${C}" r="${R_OUT}" fill="${bg}"/>
  <path d="${weave}" clip-path="url(#${clipId})" stroke="${mix(bg, "#000000", .05)}" stroke-width=".8" fill="none"/>
  <circle cx="${C}" cy="${C}" r="${R_OUT - 3}" fill="none" stroke="${mix(bg, thread, .5)}" stroke-width="3"/>
  <g fill="none" stroke-linecap="round">
    <path d="${border}" stroke="${thread}" stroke-width="${f(g * .3)}"/>
    <path d="${dots}" stroke="${accent}" stroke-width="${f(g * .3)}"/>
    <path d="${textTop}${textBot}" stroke="${thread}" stroke-width="${f(st * .32)}"/>
    <path d="${motifs}" stroke="${accent}" stroke-width="${f(9 * .3)}"/>
    <path d="${qx}" stroke="${thread}" stroke-width="${f(m * .36)}"/>
  </g>
  <g fill="${thread}">${satin}</g>
  <path d="${satinLines}" stroke="${mix(thread, "#ffffff", .1)}" stroke-width="${f(m * .08)}" fill="none"/>`;
  }

  /* ---------- option 10: "Clean your plate" — a mosaic you only see once the plate is empty ---------- */
  function buildMosaic(url, p) {
    const grout = light(p) ? mix(p.body, "#d9d4ca", .5) : mix(p.body, "#ffffff", .7);
    const dark0 = toContrast(p.rim, "#f4f2ee", 6.5);
    const darks = [dark0, mix(dark0, "#000000", .15), toContrast(mix(p.rim, "#3a3a6a", .25), "#f4f2ee", 6.5)];
    const lights = [mix(p.rim, "#ffffff", .9), mix(p.rim, "#ffffff", .82), "#fbfaf6", mix(p.rim, "#ffffff", .86)];
    // filler gets sparser near the code, so the code's edge fades into the pattern instead of showing as a frame
    let Gref = null;
    const density = (r, c) => {
      const n = Gref.n, dr = Math.max(-r, r - (n - 1), 0), dc = Math.max(-c, c - (n - 1), 0), d = Math.max(dr, dc);
      return d <= 3 ? .18 : d <= 5 ? .3 : .45;
    };
    const qr0 = makeQR(url, "H"); Gref = { n: qr0.getModuleCount() };
    const G = artGrid(url, 600, { density, quiet: 2, radius: 446, seed: "mosaic" + p.id });
    const { m, rand, n } = G;
    let tiles = "";
    const tile = (r, c, col) => {
      const [x, y] = G.ctr(r, c), s = m * (.86 + rand() * .06), rot = (rand() - .5) * 7;
      tiles += `<rect x="${f(x - s / 2)}" y="${f(y - s / 2)}" width="${f(s)}" height="${f(s)}" rx="${f(m * .12)}" fill="${col}" transform="rotate(${f(rot)} ${f(x)} ${f(y)})"/>`;
    };
    const pick = (arr) => arr[Math.floor(rand() * arr.length)];
    // the finder and alignment squares are laid as single large pieces (scanners need them solid)
    const big = [...G.finders.map(([r0, c0]) => [r0, c0, 7]), ...G.aligns.map(([ar, ac]) => [ar - 2, ac - 2, 5])];
    const inBig = (r, c) => big.some(([r0, c0, s]) => r >= r0 && c >= c0 && r < r0 + s && c < c0 + s);
    let pieces = "";
    for (const [r0, c0, s] of big) {
      const x = G.x0 + c0 * m, y = G.x0 + r0 * m, g = m * .07, col = darks[0];
      pieces += `<path fill-rule="evenodd" fill="${col}" d="${ringPath(x + g, y + g, s * m - 2 * g, m * .2, m - 2 * g, m * .12)}"/>
        <rect x="${f(x + m + g)}" y="${f(y + m + g)}" width="${f((s - 2) * m - 2 * g)}" height="${f((s - 2) * m - 2 * g)}" rx="${f(m * .12)}" fill="${pick(lights)}"/>
        <rect x="${f(x + 2 * m + g)}" y="${f(y + 2 * m + g)}" width="${f((s - 4) * m - 2 * g)}" height="${f((s - 4) * m - 2 * g)}" rx="${f(m * .15)}" fill="${darks[1]}"/>`;
    }
    for (let r = -G.K; r < n + G.K; r++) for (let c = -G.K; c < n + G.K; c++) {
      if (!G.inside(r, c) || inBig(r, c)) continue;
      const isDark = G.inQR(r, c) ? G.qr.isDark(r, c) : G.dark.has(G.key(r, c));
      tile(r, c, isDark ? pick(darks) : pick(lights));
    }
    tiles += pieces;
    return `<circle cx="${C}" cy="${C}" r="${R_OUT}" fill="${dark0}"/>
  <circle cx="${C}" cy="${C}" r="447" fill="${grout}"/>
  ${tiles}
  ${rimText("CLEAN YOUR PLATE  •  ".repeat(7), 461, 22, lights[2], { spacing: 4 })}`;
  }

  /* ---------- option 11: hand-painted brushwork, the QR painted in the same strokes ---------- */
  // Imitates hand-painted ceramic: every mark is a brushstroke that swells and tapers with a
  // slightly ragged edge; pale washes pool underneath; the glaze has iron speckles; the rim
  // line wobbles. The code's modules are painted with the same strokes as the background,
  // which runs across the whole plate, so the code sits inside the pattern.
  const BRUSH_QR = 400;   // the code is a smaller part of a larger painted field
  function buildBrush(url, p) {
    const bg = light(p) ? mix(p.body, "#fbf8f1", .5) : mix(p.body, "#ffffff", .86);
    const ink = toContrast(p.rim, bg, 6.5), ink2 = toContrast(mix(p.rim, "#1c2540", .3), bg, 7.5);
    // the same density of marks everywhere, so the code is not a denser block or ringed by a halo
    const G = artGrid(url, BRUSH_QR, { density: .44, quiet: 2, radius: 438, seed: "brush" + p.id });
    const { m, rand } = G;
    const jit = (a) => (rand() - .5) * 2 * a;
    // decoy "windows": painted squares like the code's three corner squares, scattered through the
    // background. Each has openings in the middle of its sides, so to a scanner it is plainly not a
    // finder pattern, but to the eye the real corner squares are lost among them.
    const decoys = [];
    const free = (r, c, s) => {
      for (let i = r - 1; i <= r + s; i++) for (let j = c - 1; j <= c + s; j++) {
        if (G.inQR(i, j) || G.inQuiet(i, j) || !G.inside(i, j)) return false;
        if (decoys.some(([dr, dc, ds]) => i >= dr - 1 && j >= dc - 1 && i <= dr + ds && j <= dc + ds)) return false;
      }
      return true;
    };
    for (let tries = 0; tries < 900 && decoys.length < 14; tries++) {
      const s = rand() < .6 ? 7 : 5, r = -G.K + Math.floor(rand() * (G.n + 2 * G.K)), c = -G.K + Math.floor(rand() * (G.n + 2 * G.K));
      if (free(r, c, s)) decoys.push([r, c, s]);
    }
    for (const [r0, c0, s] of decoys) for (let i = r0 - 1; i <= r0 + s; i++) for (let j = c0 - 1; j <= c0 + s; j++) G.dark.delete(G.key(i, j));

    // a brushstroke along points P (module centres): a filled outline whose width swells and
    // tapers, overshooting the end centres so the taper happens outside the modules
    const stroke = (P, w) => {
      const pts = [];
      const ext = (a, b, k) => [a[0] + (a[0] - b[0]) / (Math.hypot(a[0] - b[0], a[1] - b[1]) || 1) * k, a[1] + (a[1] - b[1]) / (Math.hypot(a[0] - b[0], a[1] - b[1]) || 1) * k];
      const Q = [ext(P[0], P[1], m * .42), ...P, ext(P[P.length - 1], P[P.length - 2], m * .38)];
      // Catmull-Rom through Q, sampled
      for (let i = 0; i < Q.length - 1; i++) {
        const p0 = Q[Math.max(0, i - 1)], p1 = Q[i], p2 = Q[i + 1], p3 = Q[Math.min(Q.length - 1, i + 2)];
        for (let s = 0; s < 6; s++) {
          const t = s / 6, t2 = t * t, t3 = t2 * t;
          pts.push([0, 1].map((k) => .5 * (2 * p1[k] + (-p0[k] + p2[k]) * t + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t2 + (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * t3)));
        }
      }
      pts.push(Q[Q.length - 1]);
      const N = pts.length, left = [], right = [];
      for (let i = 0; i < N; i++) {
        const a = pts[Math.max(0, i - 1)], b = pts[Math.min(N - 1, i + 1)], dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1;
        const t = i / (N - 1);
        // pressure: lands firmly, lifts off thinner; never below full coverage between the overshoots
        const press = t < .12 ? .55 + t / .12 * .45 : t > .86 ? 1 - (t - .86) / .14 * .7 : 1 + .08 * Math.sin(t * 9 + rand());
        const hw = w / 2 * press;
        left.push([pts[i][0] - dy / L * (hw + jit(m * .04)), pts[i][1] + dx / L * (hw + jit(m * .04))]);
        right.push([pts[i][0] + dy / L * (hw + jit(m * .04)), pts[i][1] - dx / L * (hw + jit(m * .04))]);
      }
      const all = [...left, ...right.reverse()];
      return all.map(([x, y], i) => `${i ? "L" : "M"}${f(x)},${f(y)}`).join("") + "Z";
    };
    // a single dab of the brush: a squashed, ragged blob with a tiny drag mark
    const dab = (x, y, r) => {
      const k = 11, rot = rand() * Math.PI, sq = .82 + rand() * .2;
      let d = "";
      for (let i = 0; i < k; i++) {
        const a = i / k * 2 * Math.PI, rr = r * (.94 + rand() * .16), ex = Math.cos(a) * rr * (1.12), ey = Math.sin(a) * rr * sq;
        d += `${i ? "L" : "M"}${f(x + ex * Math.cos(rot) - ey * Math.sin(rot))},${f(y + ex * Math.sin(rot) + ey * Math.cos(rot))}`;
      }
      return d + "Z";
    };

    // 1. pale washes pooling under the painting (light enough to read as background)
    let washes = "";
    for (let i = 0; i < 26; i++) {
      const a = rand() * 6.283, rr = Math.sqrt(rand()) * 400, x = C + Math.cos(a) * rr, y = C + Math.sin(a) * rr;
      washes += `<path d="${dab(x, y, 30 + rand() * 80)}" fill="${mix(bg, p.rim, .05 + rand() * .07)}"/>`;
    }
    // 2. the painted marks: code modules and background marks alike
    const chains = chainCells(G, { minLen: 2, maxLen: 6, straight: .65, single: .4 });
    let dark1 = "", dark2 = "";
    for (const ch of chains) {
      const P = ch.map(([r, c]) => G.ctr(r, c));
      const d = P.length === 1 ? dab(P[0][0], P[0][1], m * .5) : stroke(P, m * .86);
      if (rand() < .7) dark1 += d; else dark2 += d;
    }
    // 3. ghost marks: the same strokes, very pale, in the quiet zone and between marks
    let ghosts = "";
    for (const [r, c] of [...G.quietCells, ...G.lightCells]) if (rand() < .22) {
      const [x, y] = G.ctr(r, c);
      ghosts += rand() < .6 ? dab(x + jit(m * .15), y + jit(m * .15), m * (.3 + rand() * .2)) : stroke([[x - m * .3, y + jit(m * .2)], [x + m * .3, y + jit(m * .2)]], m * .35);
    }
    // 4. finder and alignment squares: four overlapping painted bars and a painted block
    let marks = "";
    const bar = (x, y, w, h) => {   // a painted rectangle whose edges wobble inward only
      const e = m * .07, pts = [];
      const steps = Math.max(3, Math.round(Math.max(w, h) / (m * .5)));
      for (let i = 0; i <= steps; i++) pts.push([x + w * i / steps, y + rand() * e]);
      for (let i = 0; i <= steps; i++) pts.push([x + w - rand() * e, y + h * i / steps]);
      for (let i = steps; i >= 0; i--) pts.push([x + w * i / steps, y + h - rand() * e]);
      for (let i = steps; i >= 0; i--) pts.push([x + rand() * e, y + h * i / steps]);
      return pts.map(([a, b], i) => `${i ? "L" : "M"}${f(a)},${f(b)}`).join("") + "Z";
    };
    const square = (x, y, s) => bar(x, y, s * m, m) + bar(x, y + (s - 1) * m, s * m, m) + bar(x, y, m, s * m) + bar(x + (s - 1) * m, y, m, s * m);
    for (const [r0, c0] of G.finders) { const x = G.x0 + c0 * m, y = G.x0 + r0 * m; marks += square(x, y, 7) + bar(x + 2 * m, y + 2 * m, 3 * m, 3 * m); }
    for (const [ar, ac] of G.aligns) { const x = G.x0 + (ac - 2) * m, y = G.x0 + (ar - 2) * m; marks += square(x, y, 5) + bar(x + 2 * m, y + 2 * m, m, m); }
    let decoyMarks = "";
    for (const [r0, c0, s] of decoys) {
      const x = G.x0 + c0 * m, y = G.x0 + r0 * m, h = (s - 1) / 2;   // h = the middle cell, left open on every side
      decoyMarks += bar(x, y, h * m, m) + bar(x + (h + 1) * m, y, h * m, m) + bar(x, y + (s - 1) * m, h * m, m) + bar(x + (h + 1) * m, y + (s - 1) * m, h * m, m) +
        bar(x, y + m, m, (h - 1) * m) + bar(x, y + (h + 1) * m, m, (h - 1) * m) + bar(x + (s - 1) * m, y + m, m, (h - 1) * m) + bar(x + (s - 1) * m, y + (h + 1) * m, m, (h - 1) * m) +
        (s === 7 ? bar(x + 2 * m, y + 2 * m, 3 * m, 3 * m) : bar(x + 2 * m, y + 2 * m, m, m));
    }
    // a few long free sweeps of the brush through the background (never into the code's clear border)
    const clear = (x, y) => { const lim = G.x0 - 2.6 * m, hi = G.x0 + (G.n + 2.6) * m; return !(x > lim && x < hi && y > lim && y < hi) && Math.hypot(x - C, y - C) < 430; };
    let sweeps = "";
    for (let tries = 0, made = 0; tries < 200 && made < 7; tries++) {
      const a = rand() * 6.283, rr = 360 + rand() * 60, x = C + Math.cos(a) * rr, y = C + Math.sin(a) * rr;
      const dir = a + Math.PI / 2 + jit(.5), len = 70 + rand() * 70, bend = jit(30);
      const P = [0, .33, .66, 1].map((t) => [x + Math.cos(dir) * len * t - Math.sin(dir) * bend * Math.sin(t * Math.PI), y + Math.sin(dir) * len * t + Math.cos(dir) * bend * Math.sin(t * Math.PI)]);
      if (!P.every(([px, py]) => clear(px, py))) continue;
      sweeps += stroke(P, m * (.5 + rand() * .3)); made++;
    }
    // 5. a hand-painted rim: two wobbly bands
    const band = (r0, w0) => {
      let a = "", b = "", ph = rand() * 6, ph2 = rand() * 6;
      const pts = 180;
      for (let i = 0; i <= pts; i++) {
        const t = i / pts * 2 * Math.PI, wob = 2.5 * Math.sin(t * 3 + ph) + 1.5 * Math.sin(t * 7 + ph2);
        const wd = w0 * (.75 + .35 * (.5 + .5 * Math.sin(t * 2 + ph2)));
        const [x1, y1] = [C + Math.cos(t) * (r0 + wob - wd / 2), C + Math.sin(t) * (r0 + wob - wd / 2)];
        const [x2, y2] = [C + Math.cos(t) * (r0 + wob + wd / 2), C + Math.sin(t) * (r0 + wob + wd / 2)];
        a += `${i ? "L" : "M"}${f(x1)},${f(y1)}`; b = `L${f(x2)},${f(y2)}` + b;
      }
      return a + b.replace(/^L/, "L") + "Z";
    };
    // 6. iron speckles in the glaze
    // (kept under the paint, and off the code and its clear border: specks there confuse scanners)
    let speck = "";
    const lo = G.x0 - 2 * m, hi = G.x0 + (G.n + 2) * m;
    for (let i = 0; i < 420; i++) {
      const a = rand() * 6.283, rr = Math.sqrt(rand()) * 486, x = C + Math.cos(a) * rr, y = C + Math.sin(a) * rr;
      if (x > lo && x < hi && y > lo && y < hi) continue;
      speck += `<circle cx="${f(x)}" cy="${f(y)}" r="${f(.5 + rand() * 1.5)}"/>`;
    }
    return `<circle cx="${C}" cy="${C}" r="${R_OUT}" fill="${bg}"/>
  <g>${washes}</g>
  <path d="${ghosts}" fill="${mix(bg, p.rim, .16)}"/>
  <g fill="${mix(bg, "#5a4636", .28)}">${speck}</g>
  <g fill="${ink}"><path d="${band(468, 13)}"/><path d="${band(449, 4)}" fill="${ink2}"/></g>
  <path d="${dark1}" fill="${ink}"/>
  <path d="${dark2}" fill="${ink2}"/>
  <path d="${marks}${decoyMarks}" fill="${ink}"/>
  <path d="${sweeps}" fill="${ink2}"/>
  <circle cx="${C}" cy="${C}" r="${R_OUT - 1}" fill="none" stroke="${mix(bg, "#000000", .12)}" stroke-width="2"/>`;
  }

  /* ---------- option 12: a watercolour garden, the QR painted in leaves ---------- */
  // Small watercolour leaves and berries in two or three pigments cover the plate, each with the
  // darker "wet edge" watercolour leaves as it dries. Single leaves swirl round the plate as if
  // painted in one gesture; joined modules become longer painted sprigs. Pale blooms of wash with
  // crinkled edges pool behind. The code is painted in the same leaves; its three corner squares
  // hide among decoy painted squares (each with openings, so scanners ignore them).
  const GARDEN_QR = 420;
  function buildGarden(url, p) {
    const bg = light(p) ? mix(p.body, "#fdfbf6", .55) : mix(p.body, "#ffffff", .88);
    const pig = [toContrast(p.rim, bg, 6), toContrast(mix(p.rim, "#2e6b3a", .6), bg, 6), toContrast(mix(p.rim, "#8a3050", .55), bg, 6)];
    const wet = (c) => mix(c, "#000000", .28);   // the darker edge a drying wash leaves behind
    const G = artGrid(url, GARDEN_QR, { density: .46, quiet: 2, radius: 440, seed: "garden" + p.id });
    const { m, rand } = G;
    const jit = (a) => (rand() - .5) * 2 * a;
    const pick = () => { const t = rand(); return t < .55 ? 0 : t < .85 ? 1 : 2; };

    // decoy painted squares (same idea as plate 11)
    const decoys = [];
    const free = (r, c, s) => {
      for (let i = r - 1; i <= r + s; i++) for (let j = c - 1; j <= c + s; j++) {
        if (G.inQR(i, j) || G.inQuiet(i, j) || !G.inside(i, j)) return false;
        if (decoys.some(([dr, dc, ds]) => i >= dr - 1 && j >= dc - 1 && i <= dr + ds && j <= dc + ds)) return false;
      }
      return true;
    };
    for (let tries = 0; tries < 900 && decoys.length < 12; tries++) {
      const s = rand() < .6 ? 7 : 5, r = -G.K + Math.floor(rand() * (G.n + 2 * G.K)), c = -G.K + Math.floor(rand() * (G.n + 2 * G.K));
      if (free(r, c, s)) decoys.push([r, c, s]);
    }
    for (const [r0, c0, s] of decoys) for (let i = r0 - 1; i <= r0 + s; i++) for (let j = c0 - 1; j <= c0 + s; j++) G.dark.delete(G.key(i, j));

    // shapes
    const leaf = (x, y, L, W, deg) => {   // a pointed leaf (vesica) centred on x, y
      const a = deg * Math.PI / 180, ca = Math.cos(a), sa = Math.sin(a), bend = jit(W * .35);
      const P = (u, v) => `${f(x + u * ca - v * sa)},${f(y + u * sa + v * ca)}`;
      return `M${P(-L / 2, 0)}Q${P(0, -W + bend)} ${P(L / 2, 0)}Q${P(0, W + bend)} ${P(-L / 2, 0)}Z`;
    };
    const flow = (x, y) => Math.atan2(y - C, x - C) * 180 / Math.PI + 90 + jit(28);   // leaves swirl round the plate
    const sprig = (P, w) => {   // a tapered painted sprig through module centres (as plate 11's brushstroke)
      const ext = (a, b, k) => { const L = Math.hypot(a[0] - b[0], a[1] - b[1]) || 1; return [a[0] + (a[0] - b[0]) / L * k, a[1] + (a[1] - b[1]) / L * k]; };
      const Q = [ext(P[0], P[1], m * .45), ...P, ext(P[P.length - 1], P[P.length - 2], m * .45)], pts = [];
      for (let i = 0; i < Q.length - 1; i++) {
        const p0 = Q[Math.max(0, i - 1)], p1 = Q[i], p2 = Q[i + 1], p3 = Q[Math.min(Q.length - 1, i + 2)];
        for (let s = 0; s < 6; s++) { const t = s / 6, t2 = t * t, t3 = t2 * t; pts.push([0, 1].map((k) => .5 * (2 * p1[k] + (-p0[k] + p2[k]) * t + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t2 + (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * t3))); }
      }
      pts.push(Q[Q.length - 1]);
      const N = pts.length, L = [], R = [];
      for (let i = 0; i < N; i++) {
        const a = pts[Math.max(0, i - 1)], b = pts[Math.min(N - 1, i + 1)], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, t = i / (N - 1);
        const hw = w / 2 * (t < .1 ? .25 + t / .1 * .75 : t > .9 ? .25 + (1 - t) / .1 * .75 : 1 + .06 * Math.sin(t * 11));   // pointed at both ends, like a long leaf
        L.push([pts[i][0] - dy / l * (hw + jit(m * .03)), pts[i][1] + dx / l * (hw + jit(m * .03))]);
        R.push([pts[i][0] + dy / l * (hw + jit(m * .03)), pts[i][1] - dx / l * (hw + jit(m * .03))]);
      }
      return [...L, ...R.reverse()].map(([x, y], i) => `${i ? "L" : "M"}${f(x)},${f(y)}`).join("") + "Z";
    };
    const bar = (x, y, w, h) => {   // a painted rectangle whose edges wobble inward only
      const e = m * .07, pts = [], steps = Math.max(3, Math.round(Math.max(w, h) / (m * .5)));
      for (let i = 0; i <= steps; i++) pts.push([x + w * i / steps, y + rand() * e]);
      for (let i = 0; i <= steps; i++) pts.push([x + w - rand() * e, y + h * i / steps]);
      for (let i = steps; i >= 0; i--) pts.push([x + w * i / steps, y + h - rand() * e]);
      for (let i = steps; i >= 0; i--) pts.push([x + rand() * e, y + h * i / steps]);
      return pts.map(([a, b], i) => `${i ? "L" : "M"}${f(a)},${f(b)}`).join("") + "Z";
    };
    const square = (x, y, s) => bar(x, y, s * m, m) + bar(x, y + (s - 1) * m, s * m, m) + bar(x, y, m, s * m) + bar(x + (s - 1) * m, y, m, s * m);

    // 1. pale blooms of wash with crinkled, slightly darker edges
    let washes = "";
    for (let i = 0; i < 22; i++) {
      const R0 = 35 + rand() * 85, a = rand() * 6.283, rr = Math.sqrt(rand()) * (440 - R0 * 1.15), x = C + Math.cos(a) * rr, y = C + Math.sin(a) * rr, k = 16;   // blooms stay inside the plate
      let d = "";
      for (let j = 0; j < k; j++) { const t = j / k * 6.283, r1 = R0 * (.82 + rand() * .3); d += `${j ? "L" : "M"}${f(x + Math.cos(t) * r1)},${f(y + Math.sin(t) * r1)}`; }
      const col = mix(bg, pig[pick()], .05 + rand() * .06);
      washes += `<path d="${d}Z" fill="${col}" stroke="${mix(col, pig[0], .08)}" stroke-width="1.6" stroke-linejoin="round"/>`;
    }
    // 2. the painted leaves: code modules and background alike
    const chains = chainCells(G, { minLen: 2, maxLen: 5, straight: .7, single: .55 });
    const layers = [[], [], []];
    for (const ch of chains) {
      const P = ch.map(([r, c]) => G.ctr(r, c)), k = pick();
      if (P.length === 1) {
        const [x, y] = P[0];
        layers[k].push(rand() < .18 ? `M${f(x + m * .46)},${f(y)}a${f(m * .46)},${f(m * .46)} 0 1 0 ${f(-m * .92)},0a${f(m * .46)},${f(m * .46)} 0 1 0 ${f(m * .92)},0Z`   // a berry
                                    : leaf(x, y, m * 1.25, m * .95, flow(x, y)));
      } else layers[k].push(sprig(P, m * .84));
    }
    // 3. pale ghost leaves in the code's clear border and between marks
    let ghosts = "";
    for (const [r, c] of [...G.quietCells, ...G.lightCells]) if (rand() < .25) { const [x, y] = G.ctr(r, c); ghosts += leaf(x + jit(m * .2), y + jit(m * .2), m * (.6 + rand() * .4), m * .38, flow(x, y)); }
    // 4. corner squares, alignment square and decoys
    // real and decoy squares share the same two pigments at random, so colour gives nothing away
    const sq = ["", ""], which = () => (rand() < .5 ? 0 : 1);
    for (const [r0, c0] of G.finders) { const x = G.x0 + c0 * m, y = G.x0 + r0 * m; sq[which()] += square(x, y, 7) + bar(x + 2 * m, y + 2 * m, 3 * m, 3 * m); }
    for (const [ar, ac] of G.aligns) { const x = G.x0 + (ac - 2) * m, y = G.x0 + (ar - 2) * m; sq[which()] += square(x, y, 5) + bar(x + 2 * m, y + 2 * m, m, m); }
    for (const [r0, c0, s] of decoys) {
      let decoyMarks = "";
      const x = G.x0 + c0 * m, y = G.x0 + r0 * m, h = (s - 1) / 2;
      decoyMarks += bar(x, y, h * m, m) + bar(x + (h + 1) * m, y, h * m, m) + bar(x, y + (s - 1) * m, h * m, m) + bar(x + (h + 1) * m, y + (s - 1) * m, h * m, m) +
        bar(x, y + m, m, (h - 1) * m) + bar(x, y + (h + 1) * m, m, (h - 1) * m) + bar(x + (s - 1) * m, y + m, m, (h - 1) * m) + bar(x + (s - 1) * m, y + (h + 1) * m, m, (h - 1) * m) +
        (s === 7 ? bar(x + 2 * m, y + 2 * m, 3 * m, 3 * m) : bar(x + 2 * m, y + 2 * m, m, m));
      sq[which()] += decoyMarks;
    }
    // 5. rim: a pale painted band and a fine wobbling line
    const ring = (r0, w0, seed) => {
      let a = "", b = "";
      for (let i = 0; i <= 180; i++) {
        const t = i / 180 * 6.283, wob = 2.2 * Math.sin(t * 3 + seed) + 1.4 * Math.sin(t * 8 + seed * 2), wd = w0 * (.7 + .5 * (.5 + .5 * Math.sin(t * 2 + seed)));
        a += `${i ? "L" : "M"}${f(C + Math.cos(t) * (r0 + wob - wd / 2))},${f(C + Math.sin(t) * (r0 + wob - wd / 2))}`;
        b = `L${f(C + Math.cos(t) * (r0 + wob + wd / 2))},${f(C + Math.sin(t) * (r0 + wob + wd / 2))}` + b;
      }
      return a + b + "Z";
    };
    const s0 = rand() * 6;
    const paint = (d, c) => d ? `<path d="${d}" fill="${c}" stroke="${wet(c)}" stroke-width="${f(m * .045)}" stroke-linejoin="round"/>` : "";
    return `<circle cx="${C}" cy="${C}" r="${R_OUT}" fill="${bg}"/>
  <g>${washes}</g>
  <path d="${ring(466, 30, s0)}" fill="${mix(bg, pig[1], .14)}"/>
  <path d="${ring(452, 3.5, s0 + 1)}" fill="${pig[0]}"/>
  <path d="${ring(479, 2.5, s0 + 2)}" fill="${pig[1]}"/>
  <path d="${ghosts}" fill="${mix(bg, pig[1], .16)}"/>
  ${paint(layers[1].join(""), pig[1])}${paint(layers[2].join(""), pig[2])}${paint(layers[0].join(""), pig[0])}
  ${paint(sq[1], pig[1])}${paint(sq[0], pig[0])}
  <circle cx="${C}" cy="${C}" r="${R_OUT - 1}" fill="none" stroke="${mix(bg, "#000000", .12)}" stroke-width="2"/>`;
  }

  /* ---------- option 13: a hand-painted rim with QR codes tiled round it ---------- */
  // The painting stays on the rim; the middle is plain glaze for food. Twelve QR tiles go round
  // the rim, each painted as a little cartouche: a pale wash panel, a wobbly brushed frame, the
  // code laid in round, slightly uneven dots of paint. Between the tiles sit painted sprigs of
  // leaves and berries; wobbly painted bands edge the rim.
  const RP = { n: 12, tile: 120, at: 405, quiet: 2 };
  function buildRimPaint(url, p) {
    const bg = light(p) ? mix(p.body, "#fdfbf6", .5) : mix(p.body, "#ffffff", .88);
    const wash = mix(bg, p.rim, .1);
    const ink = toContrast(p.rim, wash, 6.5);
    const pig = [toContrast(mix(p.rim, "#2e6b3a", .6), bg, 4.5), toContrast(mix(p.rim, "#8a3050", .55), bg, 4.5)];
    const wet = (c) => mix(c, "#000000", .28);
    const rand = rng(hashStr("rimpaint" + p.id + url)), jit = (a) => (rand() - .5) * 2 * a;
    const qr = makeQR(url), n = qr.getModuleCount(), T = RP.tile, m = T / (n + 2 * RP.quiet), h = T / 2;
    const step = 360 / RP.n;

    // one painted tile (the same code in every tile; each tile's dots are painted afresh)
    const wobblySquare = (s, amp) => {   // a square of side s centred on 0,0 with hand-drawn edges
      const pts = [], k = 10;
      for (let i = 0; i < k; i++) pts.push([-s / 2 + s * i / k, -s / 2 + jit(amp)]);
      for (let i = 0; i < k; i++) pts.push([s / 2 + jit(amp), -s / 2 + s * i / k]);
      for (let i = 0; i < k; i++) pts.push([s / 2 - s * i / k, s / 2 + jit(amp)]);
      for (let i = 0; i < k; i++) pts.push([-s / 2 + jit(amp), s / 2 - s * i / k]);
      return pts.map(([x, y], i) => `${i ? "L" : "M"}${f(x)},${f(y)}`).join("") + "Z";
    };
    const isFinder = (r, c) => (r < 7 && c < 7) || (r < 7 && c >= n - 7) || (r >= n - 7 && c < 7);
    const tile = () => {
      const o = -h + RP.quiet * m;
      let dots = "";
      for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
        if (!qr.isDark(r, c) || isFinder(r, c)) continue;
        const x = o + (c + .5) * m, y = o + (r + .5) * m, rr = m * (.56 + jit(.04));
        dots += `M${f(x + rr)},${f(y)}a${f(rr)},${f(rr)} 0 1 0 ${f(-2 * rr)},0a${f(rr)},${f(rr)} 0 1 0 ${f(2 * rr)},0Z`;
      }
      let fin = "";
      for (const [r0, c0] of [[0, 0], [0, n - 7], [n - 7, 0]]) {
        const x = o + c0 * m, y = o + r0 * m;
        fin += `M${f(x)},${f(y)}h${f(7 * m)}v${f(7 * m)}h${f(-7 * m)}ZM${f(x + m)},${f(y + m)}v${f(5 * m)}h${f(5 * m)}v${f(-5 * m)}ZM${f(x + 2 * m)},${f(y + 2 * m)}h${f(3 * m)}v${f(3 * m)}h${f(-3 * m)}Z`;
      }
      return `<path d="${wobblySquare(T, 1.6)}" fill="${wash}"/>
        <path d="${wobblySquare(T + 7, 1.4)}" fill="none" stroke="${ink}" stroke-width="${f(1.8 + rand() * 1.2)}" stroke-linejoin="round"/>
        <path d="${dots}" fill="${ink}"/><path fill-rule="evenodd" d="${fin}" fill="${ink}"/>`;
    };
    let tiles = "";
    for (let k = 0; k < RP.n; k++) tiles += place(180 + k * step, RP.at, tile(), jit(1.5));

    // painted sprigs between the tiles: a curved stem, leaves and a few berries
    const leaf = (x, y, L, W, deg) => {
      const a = deg * Math.PI / 180, ca = Math.cos(a), sa = Math.sin(a), b = jit(W * .3);
      const P = (u, v) => `${f(x + u * ca - v * sa)},${f(y + u * sa + v * ca)}`;
      return `M${P(0, 0)}Q${P(L / 2, -W + b)} ${P(L, 0)}Q${P(L / 2, W + b)} ${P(0, 0)}Z`;
    };
    let stems = "", leaves = ["", ""], berries = "";
    for (let k = 0; k < RP.n; k++) {
      const deg = 180 + (k + .5) * step;
      // stem runs along the rim, bending outward then in
      const s0 = pt(355, deg - 7 + jit(1)), s1 = pt(470 + jit(6), deg + jit(2)), s2 = pt(392, deg + 7 + jit(1));
      stems += `M${f(s0[0])},${f(s0[1])}Q${f(s1[0])},${f(s1[1])} ${f(s2[0])},${f(s2[1])}`;
      for (let i = 0; i < 7; i++) {
        const t = .1 + i * .13, u = 1 - t;
        const x = u * u * s0[0] + 2 * u * t * s1[0] + t * t * s2[0], y = u * u * s0[1] + 2 * u * t * s1[1] + t * t * s2[1];
        const tx = 2 * u * (s1[0] - s0[0]) + 2 * t * (s2[0] - s1[0]), ty = 2 * u * (s1[1] - s0[1]) + 2 * t * (s2[1] - s1[1]);
        const dir = Math.atan2(ty, tx) * 180 / Math.PI + (i % 2 ? 50 : -50) + jit(12);
        leaves[i % 2] += leaf(x, y, 25 + rand() * 10, 8 + rand() * 2.5, dir);
      }
      const [bx, by] = pt(438, deg + jit(2));
      for (let j = 0; j < 4; j++) { const r = 4.6 + rand() * 1.6; berries += `M${f(bx + jit(8) + r)},${f(by + jit(8))}a${f(r)},${f(r)} 0 1 0 ${f(-2 * r)},0a${f(r)},${f(r)} 0 1 0 ${f(2 * r)},0Z`; }
    }
    // painted bands at the inner and outer edges of the rim
    const ring = (r0, w0, seed) => {
      let a = "", b = "";
      for (let i = 0; i <= 180; i++) {
        const t = i / 180 * 6.283, wob = 1.8 * Math.sin(t * 3 + seed) + 1.2 * Math.sin(t * 8 + seed * 2), wd = w0 * (.65 + .55 * (.5 + .5 * Math.sin(t * 2 + seed)));
        a += `${i ? "L" : "M"}${f(C + Math.cos(t) * (r0 + wob - wd / 2))},${f(C + Math.sin(t) * (r0 + wob - wd / 2))}`;
        b = `L${f(C + Math.cos(t) * (r0 + wob + wd / 2))},${f(C + Math.sin(t) * (r0 + wob + wd / 2))}` + b;
      }
      return a + b + "Z";
    };
    const s0 = rand() * 6;
    const paint = (d, c) => d ? `<path d="${d}" fill="${c}" stroke="${wet(c)}" stroke-width="1.1" stroke-linejoin="round"/>` : "";
    return `<circle cx="${C}" cy="${C}" r="${R_OUT}" fill="${bg}"/>
  <path d="${ring(406, 150, s0)}" fill="${mix(bg, p.rim, .05)}"/>
  <g data-hm="deco">
    <path d="${ring(332, 4, s0 + 1)}" fill="${ink}"/><path d="${ring(340, 1.6, s0 + 2)}" fill="${ink}"/>
    <path d="${ring(481, 6, s0 + 3)}" fill="${ink}"/>
    <path d="${stems}" fill="none" stroke="${pig[0]}" stroke-width="2.4" stroke-linecap="round"/>
    ${paint(leaves[0], pig[0])}${paint(leaves[1], mix(pig[0], pig[1], .25))}${paint(berries, pig[1])}
  </g>
  <g>${tiles}</g>`;
  }

  /* ---------- option 14: a folk "one-stroke" painted rim with QR medallions ---------- */
  // Folk one-stroke painting: every petal and leaf is a single comma-shaped stroke (pressed down,
  // then pulled into a tail). Eight round medallions sit on the rim, each holding a QR code inside
  // a painted ring; between them are tulips of comma strokes with leaves and dotted scrolls,
  // and dotted borders run along both edges. The middle stays plain for food.
  const FK = { n: 8, at: 405, tile: 112, quiet: 2 };
  function buildFolk(url, p) {
    const bg = light(p) ? mix(p.body, "#fdfaf3", .5) : mix(p.body, "#ffffff", .88);
    const band = mix(bg, p.rim, .07);
    const wash = mix(bg, "#ffffff", .5);
    const ink = toContrast(p.rim, wash, 6.5);
    const red = toContrast(mix(p.rim, "#b5442a", .65), bg, 3.6);
    const green = toContrast(mix(p.rim, "#3e7a3a", .65), bg, 3.6);
    const ochre = toContrast(mix(p.rim, "#d6a032", .7), bg, 1.9);
    const rand = rng(hashStr("folk" + p.id + url)), jit = (a) => (rand() - .5) * 2 * a;
    const qr = makeQR(url), n = qr.getModuleCount(), T = FK.tile, m = T / (n + 2 * FK.quiet), h = T / 2;
    const step = 360 / FK.n;

    // a one-stroke comma: a round press at the start, pulled into a curving, thinning tail.
    // Local coords: starts at 0,0 and heads along +x; `curl` bends the tail sideways.
    const comma = (len, w, curl) => {
      const N = 14, L = [], R = [];
      for (let i = 0; i <= N; i++) {
        const t = i / N, x = len * t, y = curl * t * t, dx = len, dy = 2 * curl * t, l = Math.hypot(dx, dy);
        const hw = w * Math.pow(1 - t, .85) + .4;
        L.push([x - dy / l * hw, y + dx / l * hw]); R.push([x + dy / l * hw, y - dx / l * hw]);
      }
      const body = [...L, ...R.reverse()].map(([x, y], i) => `${i ? "L" : "M"}${f(x)},${f(y)}`).join("") + "Z";
      return body + `M${f(w * 1.05)},0a${f(w * 1.05)},${f(w * 1.05)} 0 1 0 ${f(-w * 2.1)},0a${f(w * 1.05)},${f(w * 1.05)} 0 1 0 ${f(w * 2.1)},0Z`;
    };
    const at = (x, y, deg, d, sc = 1) => `<g transform="translate(${f(x)} ${f(y)}) rotate(${f(deg)}) scale(${sc})"><path d="${d}"/></g>`;
    const dot = (x, y, r) => `M${f(x + r)},${f(y)}a${f(r)},${f(r)} 0 1 0 ${f(-2 * r)},0a${f(r)},${f(r)} 0 1 0 ${f(2 * r)},0Z`;

    // a QR medallion: pale wash disc, painted ring, code in brushed squares (fresh each time)
    const isFinder = (r, c) => (r < 7 && c < 7) || (r < 7 && c >= n - 7) || (r >= n - 7 && c < 7);
    const ringPathLocal = (r0, w0) => {
      let a = "", b = "";
      for (let i = 0; i <= 72; i++) {
        const t = i / 72 * 6.283, wob = jit(.7), wd = w0 * (.75 + .5 * (.5 + .5 * Math.sin(t * 2 + 1)));
        a += `${i ? "L" : "M"}${f(Math.cos(t) * (r0 + wob - wd / 2))},${f(Math.sin(t) * (r0 + wob - wd / 2))}`;
        b = `L${f(Math.cos(t) * (r0 + wob + wd / 2))},${f(Math.sin(t) * (r0 + wob + wd / 2))}` + b;
      }
      return a + b + "Z";
    };
    const medallion = () => {
      const o = -h + FK.quiet * m;
      let mods = "";
      for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
        if (!qr.isDark(r, c) || isFinder(r, c)) continue;
        const x = o + (c + .5) * m, y = o + (r + .5) * m, s = m * (1.02 + jit(.04)), a = jit(9) * Math.PI / 180;
        const P = (u, v) => `${f(x + u * Math.cos(a) - v * Math.sin(a))},${f(y + u * Math.sin(a) + v * Math.cos(a))}`;
        mods += `M${P(-s / 2, -s / 2)}L${P(s / 2, -s / 2)}L${P(s / 2, s / 2)}L${P(-s / 2, s / 2)}Z`;
      }
      let fin = "";
      for (const [r0, c0] of [[0, 0], [0, n - 7], [n - 7, 0]]) {
        const x = o + c0 * m, y = o + r0 * m;
        fin += `M${f(x)},${f(y)}h${f(7 * m)}v${f(7 * m)}h${f(-7 * m)}ZM${f(x + m)},${f(y + m)}v${f(5 * m)}h${f(5 * m)}v${f(-5 * m)}ZM${f(x + 2 * m)},${f(y + 2 * m)}h${f(3 * m)}v${f(3 * m)}h${f(-3 * m)}Z`;
      }
      let rim = "";   // little painted dots round the outside of the ring
      for (let k = 0; k < 24; k++) { const t = k / 24 * 6.283; rim += dot(Math.cos(t) * 87.5, Math.sin(t) * 87.5, 1.6 + rand() * .5); }
      return `<circle r="80" fill="${wash}"/>
        <path d="${ringPathLocal(82, 4.2)}" fill="${ink}"/>
        <path d="${mods}" fill="${ink}"/><path fill-rule="evenodd" d="${fin}" fill="${ink}"/>
        <path d="${rim}" fill="${red}"/>`;
    };
    let medallions = "";
    for (let k = 0; k < FK.n; k++) medallions += place(180 + k * step, FK.at, medallion(), jit(2));

    // folk tulips between the medallions, drawn in the tulip's own frame (up = toward the plate edge)
    let reds = "", greens = "", ochres = "", inks = "";
    for (let k = 0; k < FK.n; k++) {
      const deg = 180 + (k + .5) * step, [cx, cy] = pt(FK.at + 8, deg);   // nudged outward so leaves stay on the rim
      const SC = 1.32;   // motif scale
      const g = (u, v) => { const a = deg * Math.PI / 180; u *= SC; v *= SC; return [cx + u * Math.cos(a) - v * Math.sin(a), cy + u * Math.sin(a) + v * Math.cos(a)]; };   // u across the rim, v inward (v < 0 is toward the plate edge)
      const put = (u, v, rot, d) => { const [x, y] = g(u, v); return at(x, y, deg + rot, d, SC); };
      // tulip head: a centre petal and two curling side petals, pulled up from the base
      reds += put(0, 10, -90, comma(48 + jit(3), 7.5, jit(2)));
      reds += put(-4, 8, -90 - 24, comma(40, 6.5, -9));
      reds += put(4, 8, -90 + 24, comma(40, 6.5, 9));
      ochres += put(0, -6, 0, dot(0, 0, 4.5));
      // two small buds either side of the tulip
      for (const side of [-1, 1]) { reds += put(side * 16, 24, -90 + side * 55, comma(18, 4, side * 3)); greens += put(side * 10, 30, -90 + side * 35, comma(16, 2, 0)); }
      // stem and leaves
      greens += put(0, 46, -90, comma(36, 2.6, jit(3)));
      greens += put(-2, 38, 180 - 28, comma(40, 6, -10));
      greens += put(2, 38, -28, comma(40, 6, 10));
      // dotted scrolls either side, curling along the rim
      for (const side of [-1, 1]) {
        inks += put(side * 30, 18, side > 0 ? -20 : 200, comma(30, 3.6, side * 12));
        for (let i = 0; i < 4; i++) { const [x, y] = g(side * (40 + i * 5), 8 - i * 6); inks += `<path d="${dot(x, y, (2.4 - i * .3) * SC)}"/>`; }
      }
    }
    // borders: painted lines with a row of dots
    const ring = (r0, w0, seed) => {
      let a = "", b = "";
      for (let i = 0; i <= 180; i++) {
        const t = i / 180 * 6.283, wob = 1.6 * Math.sin(t * 3 + seed) + 1 * Math.sin(t * 8 + seed * 2), wd = w0 * (.7 + .5 * (.5 + .5 * Math.sin(t * 2 + seed)));
        a += `${i ? "L" : "M"}${f(C + Math.cos(t) * (r0 + wob - wd / 2))},${f(C + Math.sin(t) * (r0 + wob - wd / 2))}`;
        b = `L${f(C + Math.cos(t) * (r0 + wob + wd / 2))},${f(C + Math.sin(t) * (r0 + wob + wd / 2))}` + b;
      }
      return a + b + "Z";
    };
    let borderDots = "";
    for (let k = 0; k < 120; k++) { const t = k / 120 * 360, [x, y] = pt(330, t); borderDots += dot(x, y, 2 + rand() * .6); }
    const s0 = rand() * 6;
    return `<circle cx="${C}" cy="${C}" r="${R_OUT}" fill="${bg}"/>
  <path d="${ring(406, 168, s0)}" fill="${band}"/>
  <g data-hm="deco">
    <path d="${ring(321, 3.6, s0 + 1)}" fill="${ink}"/>
    <path d="${ring(484, 7, s0 + 2)}" fill="${ink}"/><path d="${ring(475, 2, s0 + 3)}" fill="${red}"/>
    <path d="${borderDots}" fill="${red}"/>
    <g fill="${green}">${greens}</g><g fill="${red}">${reds}</g><g fill="${ochre}">${ochres}</g><g fill="${ink}">${inks}</g>
  </g>
  <g>${medallions}</g>`;
  }

  /* ---------- option 15: plate 4's tiled rim, painted by hand and without outlines ---------- */
  // Same layout as plate 4 (codes side by side across the rim, the rim cutting them off), but
  // there are no tile panels or lines between codes: the codes are painted straight onto a
  // continuous wash in soft dabs, so the rim reads as one painted pattern.
  let gpSeq = 0;
  function buildGridPaint(url, p) {
    const id = `gridpaint-${p.id}-${++gpSeq}`;
    const bg = light(p) ? mix(p.body, "#fdfaf3", .5) : mix(p.body, "#ffffff", .88);
    const wash = mix(bg, p.rim, .1);
    const ink = toContrast(p.rim, wash, 6.5);
    const rand = rng(hashStr("gridpaint" + p.id + url)), jit = (a) => (rand() - .5) * 2 * a;
    const qr = makeQR(url), n = qr.getModuleCount(), m = TILE / (n + 2 * TILE_QUIET), o = TILE_QUIET * m;
    const isFinder = (r, c) => (r < 7 && c < 7) || (r < 7 && c >= n - 7) || (r >= n - 7 && c < 7);
    // one painted code: soft round dabs for modules, painted solid squares for the finders
    let dabs = "";
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
      if (!qr.isDark(r, c) || isFinder(r, c)) continue;
      const x = o + (c + .5) * m + jit(m * .04), y = o + (r + .5) * m + jit(m * .04), k = 7, rot = rand() * 6.28;
      let d = "";
      for (let i = 0; i < k; i++) { const a = rot + i / k * 6.283, rr = m * (.55 + rand() * .07); d += `${i ? "L" : "M"}${f(x + Math.cos(a) * rr)},${f(y + Math.sin(a) * rr)}`; }
      dabs += d + "Z";
    }
    let fin = "";
    for (const [r0, c0] of [[0, 0], [0, n - 7], [n - 7, 0]]) {
      const x = o + c0 * m, y = o + r0 * m, w = .06 * m;
      fin += `M${f(x + jit(w))},${f(y + jit(w))}L${f(x + 7 * m + jit(w))},${f(y + jit(w))}L${f(x + 7 * m + jit(w))},${f(y + 7 * m + jit(w))}L${f(x + jit(w))},${f(y + 7 * m + jit(w))}Z` +
             `M${f(x + m)},${f(y + m)}v${f(5 * m)}h${f(5 * m)}v${f(-5 * m)}Z` +
             `M${f(x + 2 * m + jit(w))},${f(y + 2 * m + jit(w))}L${f(x + 5 * m + jit(w))},${f(y + 2 * m + jit(w))}L${f(x + 5 * m + jit(w))},${f(y + 5 * m + jit(w))}L${f(x + 2 * m + jit(w))},${f(y + 5 * m + jit(w))}Z`;
    }
    // tile across the plate, lined up as on plate 4 so whole codes sit at 3, 6 and 9 o'clock
    const x0 = (C - TILE / 2) % TILE - TILE, y0 = (BADGE_R + C - TILE / 2) % TILE - TILE;
    let uses = "";
    for (let y = y0; y < 1000; y += TILE) for (let x = x0; x < 1000; x += TILE) {
      const cx = Math.max(x, Math.min(C, x + TILE)), cy = Math.max(y, Math.min(C, y + TILE));
      const far = Math.max(...[[x, y], [x + TILE, y], [x, y + TILE], [x + TILE, y + TILE]].map(([a, b]) => Math.hypot(a - C, b - C)));
      if (Math.hypot(cx - C, cy - C) > R_OUT || far < R_IN) continue;
      uses += `<use href="#${id}-t" x="${f(x)}" y="${f(y)}"/>`;
    }
    const ringP = (r) => `M${C - r},${C}a${r},${r} 0 1 0 ${2 * r},0a${r},${r} 0 1 0 ${-2 * r},0Z`;
    const band = (r0, w0, seed) => {
      let a = "", b = "";
      for (let i = 0; i <= 180; i++) {
        const t = i / 180 * 6.283, wob = 1.6 * Math.sin(t * 3 + seed) + 1 * Math.sin(t * 8 + seed * 2), wd = w0 * (.7 + .5 * (.5 + .5 * Math.sin(t * 2 + seed)));
        a += `${i ? "L" : "M"}${f(C + Math.cos(t) * (r0 + wob - wd / 2))},${f(C + Math.sin(t) * (r0 + wob - wd / 2))}`;
        b = `L${f(C + Math.cos(t) * (r0 + wob + wd / 2))},${f(C + Math.sin(t) * (r0 + wob + wd / 2))}` + b;
      }
      return a + b + "Z";
    };
    // a few pale blooms in the wash so the band is not flat
    let blooms = "";
    for (let i = 0; i < 16; i++) {
      const a = rand() * 6.283, r = 340 + rand() * 130, R0 = 20 + rand() * 40, [x, y] = [C + Math.cos(a) * r, C + Math.sin(a) * r];
      let d = ""; for (let j = 0; j < 12; j++) { const t = j / 12 * 6.283, rr = R0 * (.8 + rand() * .35); d += `${j ? "L" : "M"}${f(x + Math.cos(t) * rr)},${f(y + Math.sin(t) * rr)}`; }
      blooms += d + "Z";
    }
    const s0 = rand() * 6;
    return `<defs>
    <clipPath id="${id}-clip"><path clip-rule="evenodd" d="${ringP(R_OUT)}${ringP(R_IN)}"/></clipPath>
    <g id="${id}-t"><path d="${dabs}" fill="${ink}"/><path fill-rule="evenodd" d="${fin}" fill="${ink}"/></g>
  </defs>
  <circle cx="${C}" cy="${C}" r="${R_OUT}" fill="${wash}"/>
  <path d="${blooms}" fill="${mix(wash, p.rim, .06)}" clip-path="url(#${id}-clip)"/>
  <circle cx="${C}" cy="${C}" r="${R_IN}" fill="${bg}"/>
  <g clip-path="url(#${id}-clip)">${uses}</g>
  <g data-hm="deco"><path d="${band(R_OUT - 4, 7, s0)}" fill="${ink}"/><path d="${band(R_IN, 5, s0 + 1)}" fill="${ink}"/></g>`;
  }

  /* ---------- option 16: a lady whose hair is a polka-dot flower; the QR is on a petal by her mouth ---------- */
  // An original, shaded ink-and-watercolour illustration: a lady whose hair is an enormous red
  // polka-dot flower (golden spiky centre, a green fly resting on it), a polka-dot black glove
  // raised on the left touching the flower, red lips, and on the right, near her mouth, a single
  // drooping polka-dot petal. That petal's dots ARE the QR code.
  const FLW = { qr: 180, qx: 652, qy: 618, spot: .56 };
  let bloomSeq = 0;
  function buildBloom(url, p) {
    const id = `bloom-${p.id}-${++bloomSeq}`;
    const paper = light(p) ? mix(p.body, "#fffdf8", .7) : mix(p.body, "#ffffff", .92);
    const RED_D = "#7d1a14", SPOT = "#fdf4ec", LINE = "#5a382c";
    const rand = rng(hashStr("bloom3" + p.id + url)), jit = (a) => (rand() - .5) * 2 * a;
    const qr = makeQR(url, "H"), n = qr.getModuleCount(), m = FLW.qr / n;
    const x0 = FLW.qx - FLW.qr / 2, y0 = FLW.qy - FLW.qr / 2, Q = 2;
    const isFinder = (r, c) => (r < 7 && c < 7) || (r < 7 && c >= n - 7) || (r >= n - 7 && c < 7);
    const aligns = alignmentCentres(n).filter(([r, c]) => !isFinder(r, c));
    const inAlign = (r, c) => aligns.some(([ar, ac]) => Math.abs(r - ar) <= 2 && Math.abs(c - ac) <= 2);

    const lobe = (cx, cy, rx, ry, rot, waves) => {
      let d = ""; const k = 72, a0 = rot * Math.PI / 180;
      for (let i = 0; i < k; i++) {
        const t = i / k * 6.283, w = 1 + .045 * Math.sin(t * waves + cx) + .02 * Math.sin(t * 11 + cy);
        const ex = Math.cos(t) * rx * w, ey = Math.sin(t) * ry * w;
        d += `${i ? "L" : "M"}${f(cx + ex * Math.cos(a0) - ey * Math.sin(a0))},${f(cy + ex * Math.sin(a0) + ey * Math.cos(a0))}`;
      }
      return d + "Z";
    };
    const inEllipse = ([cx, cy, rx, ry, rot], x, y, shrink = 0) => {
      const a = -rot * Math.PI / 180, dx = x - cx, dy = y - cy, u = dx * Math.cos(a) - dy * Math.sin(a), v = dx * Math.sin(a) + dy * Math.cos(a);
      return (u / (rx - shrink)) ** 2 + (v / (ry - shrink)) ** 2 < 1;
    };
    const blob = (x, y, r) => `M${f(x + r)},${f(y)}a${f(r)},${f(r * (.8 + rand() * .3))} ${f(rand() * 180)} 1 0 ${f(-2 * r)},0a${f(r)},${f(r * .92)} 0 1 0 ${f(2 * r)},0Z`;

    // ---- the flower that is her hair ----
    const hat = [
      [470, 255, 205, 175, -6, 5],      // crown
      [262, 190, 165, 120, -30, 4],     // back left petal
      [672, 178, 168, 118, 26, 4],      // back right petal
      [210, 352, 150, 132, 14, 4],      // left petal (the glove rests here)
      [720, 338, 150, 124, -12, 4],     // right petal
      [450, 432, 236, 118, -2, 6],      // front fold over the eyes
    ];
    const hatPath = hat.map((s) => lobe(...s)).join("");
    const opening = { x: 486, y: 196, rx: 108, ry: 62 };
    const inOpening = (x, y) => ((x - opening.x) / (opening.rx + 22)) ** 2 + ((y - opening.y) / (opening.ry + 18)) ** 2 < 1;
    // the hair's dots match the petal's (same spacing, size and density) so the petal does not stand out.
    // Each dot belongs to the top-most petal under it, so petals can be shaded separately.
    const ORDER = [1, 2, 3, 4, 0, 5];   // back petals first, the front fold over the eyes last
    const hatSpots = hat.map(() => "");
    for (let y = y0 - 90 * m; y < 580; y += m) for (let x = x0 - 110 * m; x < 920; x += m) {
      if (y < 15 || x < 30) continue;
      const px = x + m / 2 + jit(m * .1), py = y + m / 2 + jit(m * .1);
      if (inOpening(px, py) || rand() > .72) continue;
      const top = [...ORDER].reverse().find((i) => inEllipse(hat[i], px, py, 5));
      if (top === undefined) continue;
      hatSpots[top] += blob(px, py, m * FLW.spot * (.86 + rand() * .2));
    }

    // ---- the QR petal, drooping beside her mouth ----
    const qp = [FLW.qx - 2, FLW.qy - 4, 152, 192, -12, 5];
    const qpPath = lobe(...qp);
    let qSpots = "";
    const rMin = Math.floor((qp[1] - 210 - y0) / m), rMax = Math.ceil((qp[1] + 210 - y0) / m), cMin = Math.floor((qp[0] - 175 - x0) / m), cMax = Math.ceil((qp[0] + 175 - x0) / m);
    for (let r = rMin; r <= rMax; r++) for (let c = cMin; c <= cMax; c++) {
      const x = x0 + (c + .5) * m, y = y0 + (r + .5) * m;
      const inQR = r >= 0 && c >= 0 && r < n && c < n, inQuiet = !inQR && r >= -Q && c >= -Q && r < n + Q && c < n + Q;
      const sp = (k = 1) => blob(x + jit(m * .05), y + jit(m * .05), m * FLW.spot * k);
      if (inQR) { if (!isFinder(r, c) && !inAlign(r, c) && !qr.isDark(r, c)) qSpots += sp(); continue; }
      if (inQuiet) { qSpots += sp(); continue; }
      if (!inEllipse(qp, x, y, 3)) continue;
      if (rand() < .72) qSpots += sp(.86 + rand() * .2);   // the rest of the petal: the same dots, so the code does not show
    }
    const sqRing = (x, y, s, rx) => `M${f(x + rx)},${f(y)}h${f(s - 2 * rx)}a${f(rx)},${f(rx)} 0 0 1 ${f(rx)},${f(rx)}v${f(s - 2 * rx)}a${f(rx)},${f(rx)} 0 0 1 ${f(-rx)},${f(rx)}h${f(-(s - 2 * rx))}a${f(rx)},${f(rx)} 0 0 1 ${f(-rx)},${f(-rx)}v${f(-(s - 2 * rx))}a${f(rx)},${f(rx)} 0 0 1 ${f(rx)},${f(-rx)}Z`;
    let rings = "";
    for (const [r0, c0] of [[0, 0], [0, n - 7], [n - 7, 0]]) { const x = x0 + c0 * m, y = y0 + r0 * m; rings += sqRing(x + m, y + m, 5 * m, m * .5) + sqRing(x + 2 * m, y + 2 * m, 3 * m, m * .3); }
    for (const [ar, ac] of aligns) { const x = x0 + (ac - 2) * m, y = y0 + (ar - 2) * m; rings += sqRing(x + m, y + m, 3 * m, m * .4) + sqRing(x + 2 * m, y + 2 * m, m, m * .2); }

    // ---- the flower's open centre ----
    let lipDots = "", spikes = "";
    for (let i = 0; i < 74; i++) { const t = i / 74 * 6.283, w = .98 + rand() * .14; lipDots += blob(opening.x + Math.cos(t) * (opening.rx + 7) * w, opening.y + Math.sin(t) * (opening.ry + 7) * w, 3.2 + rand() * 1.6); }
    for (let i = 0; i < 80; i++) {
      const a = rand() * 6.283, rr = Math.sqrt(rand()), x = opening.x + Math.cos(a) * rr * (opening.rx - 28), y = opening.y + 6 + Math.sin(a) * rr * (opening.ry - 20);
      spikes += `M${f(x - 4.5)},${f(y + 5)}L${f(opening.x + (x - opening.x) * 1.06)},${f(y - 14)}L${f(x + 4.5)},${f(y + 5)}Z`;
    }

    // ---- the fly ----
    const fly = (x, y, deg) => `<g transform="translate(${x} ${y}) rotate(${deg})">
      <path d="M-4,-6C-30,-50 -84,-54 -92,-36C-74,-22 -36,-12 -4,-2Z" fill="url(#${id}-wing)" stroke="#3e474c" stroke-width="1.2"/>
      <path d="M-14,-12L-76,-38M-22,-8L-66,-22M-30,-17L-52,-42M-40,-12L-60,-34" stroke="#6b767c" stroke-width=".8"/>
      <path d="M4,-6C24,-54 74,-66 88,-50C74,-34 36,-14 6,-2Z" fill="url(#${id}-wing)" stroke="#3e474c" stroke-width="1.2"/>
      <path d="M12,-12L70,-50M20,-8L64,-32M26,-19L46,-50M36,-14L60,-44" stroke="#6b767c" stroke-width=".8"/>
      <path d="M-12,6L-40,28L-48,46M-6,10L-18,42L-15,60M8,10L22,40L20,58M12,6L42,24L52,42M-10,0L-40,4L-52,-4M10,0L40,2L50,-8" stroke="#1a2010" stroke-width="2.2" fill="none" stroke-linecap="round"/>
      <ellipse cx="0" cy="16" rx="15" ry="22" fill="url(#${id}-flyb)" stroke="#20310c" stroke-width="1.5"/>
      <path d="M-13,11h26M-12,19h24M-9,27h18" stroke="#2a4510" stroke-width="2"/>
      <ellipse cx="0" cy="-6" rx="14" ry="12" fill="url(#${id}-flyb)" stroke="#20310c" stroke-width="1.5"/>
      <path d="M-6,-14C-2,-10 2,-10 6,-14" stroke="#c9ef7a" stroke-width="2" fill="none" opacity=".7"/>
      <ellipse cx="0" cy="-23" rx="11" ry="7" fill="#3a5418"/>
      <ellipse cx="-9" cy="-25" rx="7.5" ry="8" fill="url(#${id}-eye)" stroke="#4a0f0a" stroke-width="1"/>
      <ellipse cx="9" cy="-25" rx="7.5" ry="8" fill="url(#${id}-eye)" stroke="#4a0f0a" stroke-width="1"/></g>`;

    // ---- the lady ----
    const lady = `
      <path d="M330,992C346,930 366,860 372,700L486,700C486,860 506,930 540,992Z" fill="url(#${id}-skin)"/>
      <path d="M480,760C486,870 508,932 540,992" stroke="${LINE}" stroke-width="1.6" fill="none" opacity=".7"/>
      <path d="M380,770C370,870 350,930 330,992" stroke="${LINE}" stroke-width="1.6" fill="none" opacity=".7"/>
      <path d="M392,812C412,830 446,834 470,820" stroke="#c99580" stroke-width="10" fill="none" opacity=".35" stroke-linecap="round"/>
      <path d="M318,470C312,580 334,690 392,752C420,782 458,786 484,762C528,722 552,630 548,480Z" fill="url(#${id}-skin)" stroke="${LINE}" stroke-width="1.8"/>
      <path d="M318,520C316,600 334,680 380,740" stroke="#c99580" stroke-width="16" fill="none" opacity=".28" stroke-linecap="round"/>
      <path d="M438,590C446,614 452,630 440,640C434,644 426,642 422,638" stroke="${LINE}" stroke-width="1.8" fill="none" stroke-linecap="round"/>
      <path d="M432,628C436,640 440,646 446,648" stroke="#c99580" stroke-width="5" fill="none" opacity=".35" stroke-linecap="round"/>
      <path d="M388,680C404,664 420,662 434,671C448,662 466,664 482,680C462,684 448,686 434,686C420,686 406,684 388,680Z" fill="url(#${id}-lip)"/>
      <path d="M390,682C406,710 464,710 480,682C462,692 406,692 390,682Z" fill="url(#${id}-lip)"/>
      <path d="M390,682C410,686 458,686 480,682" stroke="#7a1414" stroke-width="1.6" fill="none"/>
      <path d="M418,694C428,698 442,698 452,694" stroke="#ffffff" stroke-width="2.6" stroke-linecap="round" opacity=".55"/>
      <path d="M402,742C418,752 440,756 456,752" stroke="#c99580" stroke-width="2.4" fill="none" opacity=".6" stroke-linecap="round"/>`;

    // the face is drawn at 80% so the flower dominates; shoulders run out to the plate edge
    const shoulders = `<path d="M350,886C300,918 196,950 110,1000L870,1000C780,952 628,918 520,886Z" fill="url(#${id}-skin)"/>
      <path d="M350,888C300,918 196,950 110,1000M520,888C628,918 780,952 870,1000" stroke="${LINE}" stroke-width="1.6" fill="none" opacity=".6"/>
      <path d="M372,900C410,920 470,922 506,904" stroke="#c99580" stroke-width="12" fill="none" opacity=".3" stroke-linecap="round" filter="url(#${id}-blur6)"/>`;
    const ladySmall = `<g transform="translate(430 470) scale(.8) translate(-430 -470)">${lady}</g>`;

    // ---- the polka-dot glove, raised on the left, fingertips on the flower ----
    const gloveShape = `M96,992C106,900 136,820 168,740C178,704 172,670 164,640L150,520C146,494 170,486 178,508L196,590
      L196,452C194,426 222,422 226,448L232,584L246,436C248,412 276,412 276,438L268,590L292,478C298,456 324,462 320,486L300,626
      C296,684 276,734 262,780C242,860 228,930 222,992Z`;
    const glove = `<path d="${gloveShape}" fill="url(#${id}-dots)" stroke="#0e0c0b" stroke-width="3" stroke-linejoin="round"/>
      <path d="${gloveShape}" fill="url(#${id}-gshade)"/>
      <path d="M196,590L200,630M232,584L234,628M268,590L264,632" stroke="#0e0c0b" stroke-width="2.4" fill="none"/>
      <path d="M170,770C204,782 236,782 262,774M160,812C196,826 230,826 254,816" stroke="#0e0c0b" stroke-width="3.2" fill="none"/>`;

    return `<defs>
    <clipPath id="${id}-plate"><circle cx="${C}" cy="${C}" r="${R_OUT}"/></clipPath>
    <clipPath id="${id}-hat"><path d="${hatPath}"/></clipPath>
    <clipPath id="${id}-qp"><path d="${qpPath}"/></clipPath>
    <radialGradient id="${id}-skin" cx="42%" cy="40%" r="70%"><stop offset="0" stop-color="#f8e6da"/><stop offset=".7" stop-color="#f0d0bd"/><stop offset="1" stop-color="#deac94"/></radialGradient>
    <linearGradient id="${id}-lip" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#d9433b"/><stop offset="1" stop-color="#a61e21"/></linearGradient>
    <radialGradient id="${id}-hatg" cx="${opening.x}" cy="${opening.y + 60}" r="430" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#9f1f19"/><stop offset=".55" stop-color="#c4392c"/><stop offset="1" stop-color="#dc5039"/></radialGradient>
    <linearGradient id="${id}-qpg" x1="0" y1="0" x2=".3" y2="1"><stop offset="0" stop-color="#a5231b"/><stop offset=".6" stop-color="#c63b2e"/><stop offset="1" stop-color="#d84c38"/></linearGradient>
    <radialGradient id="${id}-well" cx="50%" cy="60%" r="60%"><stop offset="0" stop-color="#ffe07a"/><stop offset=".7" stop-color="#efb93a"/><stop offset="1" stop-color="#c9861e"/></radialGradient>
    <linearGradient id="${id}-wing" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#eef3f5" stop-opacity=".85"/><stop offset="1" stop-color="#b9c7cf" stop-opacity=".55"/></linearGradient>
    <radialGradient id="${id}-flyb" cx="35%" cy="30%" r="75%"><stop offset="0" stop-color="#b8ef5a"/><stop offset=".6" stop-color="#5f9d22"/><stop offset="1" stop-color="#2d4f10"/></radialGradient>
    <radialGradient id="${id}-eye" cx="35%" cy="30%" r="70%"><stop offset="0" stop-color="#ff8a6a"/><stop offset=".5" stop-color="#c0291c"/><stop offset="1" stop-color="#5e0f0a"/></radialGradient>
    <pattern id="${id}-dots" width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(20)"><rect width="9" height="9" fill="#131111"/><circle cx="2.5" cy="2.5" r="1.7" fill="#f4eee8"/><circle cx="7" cy="7" r="1.7" fill="#f4eee8"/></pattern>
    <linearGradient id="${id}-gshade" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#000" stop-opacity=".45"/><stop offset=".45" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".35"/></linearGradient>
    <filter id="${id}-blur4" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="4"/></filter>
    <filter id="${id}-blur6" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="6"/></filter>
    <filter id="${id}-blur12" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="12"/></filter>
    ${hat.map(([cx, cy, rx, ry], i) => {
      const gx = cx * .55 + 470 * .45, gy = cy * .55 + 300 * .45, R = Math.max(rx, ry) * 1.25;
      return `<clipPath id="${id}-lobe${i}"><path d="${lobe(...hat[i])}"/></clipPath>
    <radialGradient id="${id}-pg${i}" cx="${f(gx)}" cy="${f(gy)}" r="${f(R)}" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#951b15"/><stop offset=".5" stop-color="#bf3529"/><stop offset=".85" stop-color="#da5039"/><stop offset="1" stop-color="#ea6a4c"/></radialGradient>
    <radialGradient id="${id}-ps${i}" cx="${f(gx)}" cy="${f(gy)}" r="${f(R)}" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#3a0905" stop-opacity=".26"/><stop offset=".55" stop-color="#3a0905" stop-opacity=".07"/><stop offset="1" stop-color="#3a0905" stop-opacity="0"/></radialGradient>`;
    }).join("")}
    <linearGradient id="${id}-qps" x1="0" y1="0" x2=".25" y2="1"><stop offset="0" stop-color="#3a0905" stop-opacity=".45"/><stop offset=".35" stop-color="#3a0905" stop-opacity=".1"/><stop offset="1" stop-color="#3a0905" stop-opacity="0"/></linearGradient>
    <mask id="${id}-nocode"><rect width="1000" height="1000" fill="#fff"/><rect x="${f(x0 - (Q + 2) * m)}" y="${f(y0 - (Q + 2) * m)}" width="${f(FLW.qr + 2 * (Q + 2) * m)}" height="${f(FLW.qr + 2 * (Q + 2) * m)}" rx="${f(m * 3)}" fill="#000"/></mask>
  </defs>
  <circle cx="${C}" cy="${C}" r="${R_OUT}" fill="${paper}"/>
  <g clip-path="url(#${id}-plate)">
    <g data-hm="deco">${shoulders}${ladySmall}</g>
    <!-- the flower's shadow on her face -->
    <ellipse cx="438" cy="560" rx="150" ry="44" fill="#4a1a10" opacity=".38" filter="url(#${id}-blur12)"/>
    <!-- petals, back to front: each casts a soft shadow, has its own volume, dots shaded at the base, a lit rim -->
    ${ORDER.map((i) => `
    <path d="${lobe(...hat[i])}" fill="#2a0603" opacity=".35" transform="translate(5 10)" filter="url(#${id}-blur6)"/>
    <path d="${lobe(...hat[i])}" fill="url(#${id}-pg${i})" stroke="${RED_D}" stroke-width="3.4" stroke-linejoin="round"/>
    <g clip-path="url(#${id}-lobe${i})">
      <path d="${hatSpots[i]}" fill="${SPOT}"/>
      <path d="${lobe(...hat[i])}" fill="url(#${id}-ps${i})"/>
      <path d="${lobe(...hat[i])}" fill="none" stroke="#f6977d" stroke-width="16" opacity=".4" filter="url(#${id}-blur4)"/>
    </g>`).join("")}
    <!-- the open centre: lit rim, deep shadow inside, ridged golden well -->
    <ellipse cx="${opening.x}" cy="${opening.y}" rx="${opening.rx + 20}" ry="${opening.ry + 16}" fill="#f0c2b1"/>
    <path d="${lipDots}" fill="${SPOT}"/>
    <ellipse cx="${opening.x}" cy="${opening.y + 3}" rx="${opening.rx - 4}" ry="${opening.ry - 4}" fill="#5e170e"/>
    <ellipse cx="${opening.x}" cy="${opening.y + 9}" rx="${opening.rx - 16}" ry="${opening.ry - 14}" fill="url(#${id}-well)"/>
    <path d="${spikes}" fill="#d07c1c" stroke="#9b520e" stroke-width=".6"/>
    <path d="M${opening.x - opening.rx + 16},${opening.y + 4}C${opening.x - 60},${opening.y - 40} ${opening.x + 60},${opening.y - 40} ${opening.x + opening.rx - 16},${opening.y + 4}C${opening.x + 50},${opening.y - 14} ${opening.x - 50},${opening.y - 14} ${opening.x - opening.rx + 16},${opening.y + 4}Z" fill="#3a0a05" opacity=".55" filter="url(#${id}-blur4)"/>
    <!-- the QR petal: its shadow on her cheek, shaded at the base, lit rim kept off the code -->
    <ellipse cx="${FLW.qx - 30}" cy="${FLW.qy + 30}" rx="140" ry="186" fill="#3a0f08" opacity=".32" transform="rotate(-12 ${FLW.qx} ${FLW.qy})" filter="url(#${id}-blur12)"/>
    <path d="${qpPath}" fill="${RED_D}" stroke="${RED_D}" stroke-width="7" stroke-linejoin="round"/>
    <path d="${qpPath}" fill="url(#${id}-qpg)"/>
    <g clip-path="url(#${id}-qp)"><path d="${qSpots}" fill="${SPOT}"/><path d="${rings}" fill-rule="evenodd" fill="${SPOT}"/>
      <g mask="url(#${id}-nocode)"><path d="${qpPath}" fill="url(#${id}-qps)"/><path d="${qpPath}" fill="none" stroke="#f6977d" stroke-width="16" opacity=".4" filter="url(#${id}-blur4)"/></g></g>
    <path d="M${FLW.qx - 40},${FLW.qy - 190}C${FLW.qx - 30},${FLW.qy - 120} ${FLW.qx - 60},${FLW.qy - 60} ${FLW.qx - 110},${FLW.qy + 20}" stroke="${RED_D}" stroke-width="2.4" fill="none" opacity=".6" mask="url(#${id}-nocode)"/>
    ${fly(560, 132, -22)}
    <g clip-path="url(#${id}-hat)"><path d="${gloveShape}" fill="#1a0402" opacity=".45" transform="translate(16 8)" filter="url(#${id}-blur6)"/></g>
    <g data-hm="deco">${glove}</g>
    <path d="M206,470C212,520 214,560 212,600M246,452C252,500 254,540 252,580" stroke="#ffffff" stroke-width="6" opacity=".16" fill="none" stroke-linecap="round" filter="url(#${id}-blur4)"/>
  </g>
  <circle cx="${C}" cy="${C}" r="${R_OUT - 2}" fill="none" stroke="${mix(paper, "#000000", .14)}" stroke-width="3"/>`;
  }

  /* ---------- option 17: flowers patterned with organic cells; the QR grows in one petal ---------- */
  // A big five-petal flower with leaves and two smaller blooms. Every petal is covered in pale,
  // irregular rounded cells packed against each other with a thin coloured membrane between them,
  // like plant tissue under a magnifier. The front petal's cells ARE the QR code: a light module is
  // a cell, a dark module is membrane. The same cells, at the same size, cover every petal.
  const CELL = { qr: 200, qx: 500, qy: 650 };
  let cellSeq = 0;
  function buildCells(url, p) {
    const id = `cells-${p.id}-${++cellSeq}`;
    const paper = light(p) ? mix(p.body, "#fffdf8", .7) : mix(p.body, "#ffffff", .92);
    const base = toContrast(mix(p.rim, "#c8402e", .72), "#ffffff", 4.6);            // petal colour = membrane (mostly flower-red, tinted by the plate)
    const deep = mix(base, "#2a0806", .45), rimLight = mix(base, "#ffffff", .38);
    const cellCol = "#fcf1e6", leafC = toContrast(mix(p.rim, "#3f7a35", .7), "#ffffff", 3.4);
    const rand = rng(hashStr("cells" + p.id + url)), jit = (a) => (rand() - .5) * 2 * a;
    const qr = makeQR(url, "H"), n = qr.getModuleCount(), m = CELL.qr / n;
    const x0 = CELL.qx - CELL.qr / 2, y0 = CELL.qy - CELL.qr / 2, Q = 2;
    const isFinder = (r, c) => (r < 7 && c < 7) || (r < 7 && c >= n - 7) || (r >= n - 7 && c < 7);
    const aligns = alignmentCentres(n).filter(([r, c]) => !isFinder(r, c));
    const inAlign = (r, c) => aligns.some(([ar, ac]) => Math.abs(r - ar) <= 2 && Math.abs(c - ac) <= 2);
    const zone = (r, c) => (r >= 0 && c >= 0 && r < n && c < n) ? "qr" : (r >= -Q && c >= -Q && r < n + Q && c < n + Q) ? "quiet" : "out";

    const lobe = (cx, cy, rx, ry, rot, waves) => {
      let d = ""; const k = 72, a0 = rot * Math.PI / 180;
      for (let i = 0; i < k; i++) {
        const t = i / k * 6.283, w = 1 + .045 * Math.sin(t * waves + cx) + .02 * Math.sin(t * 11 + cy);
        const ex = Math.cos(t) * rx * w, ey = Math.sin(t) * ry * w;
        d += `${i ? "L" : "M"}${f(cx + ex * Math.cos(a0) - ey * Math.sin(a0))},${f(cy + ex * Math.sin(a0) + ey * Math.cos(a0))}`;
      }
      return d + "Z";
    };
    const inEllipse = ([cx, cy, rx, ry, rot], x, y, shrink = 0) => {
      const a = -rot * Math.PI / 180, dx = x - cx, dy = y - cy, u = dx * Math.cos(a) - dy * Math.sin(a), v = dx * Math.sin(a) + dy * Math.cos(a);
      return (u / (rx - shrink)) ** 2 + (v / (ry - shrink)) ** 2 < 1;
    };

    // petals, in drawing order (back to front). The last one is the front petal that holds the code.
    const F = { x: 500, y: 430 };
    const petals = [];
    for (const deg of [-90, -18, 198, 30, 150]) {   // back and side petals of the big flower
      const a = deg * Math.PI / 180;
      petals.push([F.x + Math.cos(a) * 205, F.y + Math.sin(a) * 190, 168 + jit(8), 140 + jit(8), deg + 90, 5]);
    }
    // two smaller blooms, partly behind the big one
    const small = [[178, 760, .55], [826, 214, .5]];
    const smallPetals = [];
    for (const [sx, sy, sc] of small) for (let k = 0; k < 5; k++) {
      const deg = k * 72 - 90 + sx % 30, a = deg * Math.PI / 180;
      smallPetals.push([sx + Math.cos(a) * 150 * sc, sy + Math.sin(a) * 150 * sc, 135 * sc, 110 * sc, deg + 90, 5]);
    }
    const front = [CELL.qx, CELL.qy - 6, 196, 170, 0, 6];
    const allPetals = [...smallPetals, ...petals, front];

    // the cell lattice: grid corners on the code's own grid, jittered so cells are irregular.
    // Inside the code and its border the jitter stays small so every module's centre is covered.
    const corner = new Map();
    const cornerAt = (r, c) => {
      const k = (r + 300) * 1000 + (c + 300);
      if (!corner.has(k)) {
        const near = r >= -Q - 1 && c >= -Q - 1 && r <= n + Q + 1 && c <= n + Q + 1;
        const j = near ? m * .14 : m * .2;   // irregular everywhere, a touch less inside the code
        corner.set(k, [x0 + c * m + jit(j), y0 + r * m + jit(j)]);
      }
      return corner.get(k);
    };
    // a cell: the four corners pulled in a little toward the middle, with softly rounded edges
    const cellPath = (r, c, inset) => {
      const P = [cornerAt(r, c), cornerAt(r, c + 1), cornerAt(r + 1, c + 1), cornerAt(r + 1, c)];
      const cx = P.reduce((a, q) => a + q[0], 0) / 4, cy = P.reduce((a, q) => a + q[1], 0) / 4;
      const Qp = P.map(([x, y]) => [cx + (x - cx) * (1 - inset), cy + (y - cy) * (1 - inset)]);
      const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      let d = "";
      for (let i = 0; i < 4; i++) {
        const a = Qp[i], b = Qp[(i + 1) % 4], c2 = Qp[(i + 2) % 4];
        const s0 = lerp(a, b, .3), s1 = lerp(a, b, .7), s2 = lerp(b, c2, .3);
        d += (i ? "" : `M${f(s0[0])},${f(s0[1])}`) + `L${f(s1[0])},${f(s1[1])}Q${f(b[0])},${f(b[1])} ${f(s2[0])},${f(s2[1])}`;
      }
      return d + "Z";
    };
    // assign every cell to the petal on top of it, so each petal can be shaded on its own
    const cellsBy = allPetals.map(() => "");
    const nuclei = allPetals.map(() => "");
    const rMin = Math.floor((20 - y0) / m), rMax = Math.ceil((990 - y0) / m), cMin = Math.floor((20 - x0) / m), cMax = Math.ceil((990 - x0) / m);
    for (let r = rMin; r < rMax; r++) for (let c = cMin; c < cMax; c++) {
      const z = zone(r, c), x = x0 + (c + .5) * m, y = y0 + (r + .5) * m;
      let idx = -1;
      for (let i = allPetals.length - 1; i >= 0; i--) if (inEllipse(allPetals[i], x, y, 4)) { idx = i; break; }
      if (z !== "out") idx = allPetals.length - 1;                                    // the code lives on the front petal
      if (idx < 0) continue;
      let lightCell;
      if (z === "qr") lightCell = !isFinder(r, c) && !inAlign(r, c) && !qr.isDark(r, c);
      else if (z === "quiet") lightCell = true;
      else {   // dense right next to the code's border, thinning further out, so the border has no edge
        const d = Math.max(-r - Q, r - (n - 1) - Q, -c - Q, c - (n - 1) - Q);
        lightCell = rand() < (d <= 2 ? .9 : d <= 4 ? .78 : .64);
      }
      if (!lightCell) continue;
      cellsBy[idx] += cellPath(r, c, z === "out" ? -.06 + rand() * .06 : -.08);   // cells press against each other (bigger cells also scan far better)
      // a faint nucleus, pale enough that scanners still see a light module
      const [nx, ny] = [x + jit(m * .18), y + jit(m * .18)];
      nuclei[idx] += `M${f(nx + m * .1)},${f(ny)}a${f(m * .1)},${f(m * .1)} 0 1 0 ${f(-m * .2)},0a${f(m * .1)},${f(m * .1)} 0 1 0 ${f(m * .2)},0Z`;
    }
    // finder and alignment squares: rings of cell-coloured tissue round a membrane centre
    const sqRing = (x, y, s, rx) => `M${f(x + rx)},${f(y)}h${f(s - 2 * rx)}a${f(rx)},${f(rx)} 0 0 1 ${f(rx)},${f(rx)}v${f(s - 2 * rx)}a${f(rx)},${f(rx)} 0 0 1 ${f(-rx)},${f(rx)}h${f(-(s - 2 * rx))}a${f(rx)},${f(rx)} 0 0 1 ${f(-rx)},${f(-rx)}v${f(-(s - 2 * rx))}a${f(rx)},${f(rx)} 0 0 1 ${f(rx)},${f(-rx)}Z`;
    let rings = "";
    for (const [r0, c0] of [[0, 0], [0, n - 7], [n - 7, 0]]) { const x = x0 + c0 * m, y = y0 + r0 * m; rings += sqRing(x + m, y + m, 5 * m, m * .6) + sqRing(x + 2 * m, y + 2 * m, 3 * m, m * .4); }
    for (const [ar, ac] of aligns) { const x = x0 + (ac - 2) * m, y = y0 + (ar - 2) * m; rings += sqRing(x + m, y + m, 3 * m, m * .5) + sqRing(x + 2 * m, y + 2 * m, m, m * .3); }

    // leaves behind the flowers
    const leaf = (x, y, L, W, deg) => {
      const a = deg * Math.PI / 180, ca = Math.cos(a), sa = Math.sin(a), P = (u, v) => `${f(x + u * ca - v * sa)},${f(y + u * sa + v * ca)}`;
      let veins = `M${P(0, 0)}Q${P(L * .5, W * .08)} ${P(L * .96, 0)}`;
      for (let i = 1; i < 7; i++) { const u = L * i / 7.5; veins += `M${P(u, 0)}Q${P(u + L * .07, -W * .35)} ${P(u + L * .12, -W * .6)}M${P(u, 0)}Q${P(u + L * .07, W * .35)} ${P(u + L * .12, W * .6)}`; }
      return { shape: `M${P(0, 0)}C${P(L * .25, -W)} ${P(L * .75, -W * .9)} ${P(L, 0)}C${P(L * .75, W * .9)} ${P(L * .25, W)} ${P(0, 0)}Z`, veins };
    };
    const leaves = [leaf(470, 520, 330, 95, 205), leaf(540, 520, 330, 95, -25), leaf(420, 360, 300, 85, 235), leaf(600, 360, 290, 85, -55), leaf(250, 820, 200, 60, 150), leaf(780, 150, 190, 55, -40)];

    // flower centre: rim, dark throat, spiky disk
    const ctr = { x: F.x, y: F.y - 10, r: 92 };
    let spikes = "";
    for (let i = 0; i < 64; i++) { const a = rand() * 6.283, rr = Math.sqrt(rand()) * (ctr.r - 32), x = ctr.x + Math.cos(a) * rr, y = ctr.y + 6 + Math.sin(a) * rr * .8; spikes += `M${f(x - 4)},${f(y + 5)}L${f(x + jit(2))},${f(y - 12)}L${f(x + 4)},${f(y + 5)}Z`; }
    let rimCells = "";
    for (let i = 0; i < 46; i++) { const t = i / 46 * 6.283, r0 = ctr.r + 10; const x = ctr.x + Math.cos(t) * r0, y = ctr.y + Math.sin(t) * r0 * .86; rimCells += `M${f(x + 6)},${f(y)}a6,5 ${f(t * 57)} 1 0 -12,0a6,5 0 1 0 12,0Z`; }

    const pad = (Q + 2) * m;
    const petalDraw = (i, isFront) => {
      const d = lobe(...allPetals[i]);
      const shade = isFront ? `<g mask="url(#${id}-nocode)"><path d="${d}" fill="url(#${id}-shade${i})"/><path d="${d}" fill="none" stroke="${rimLight}" stroke-width="14" opacity=".45" filter="url(#${id}-b4)"/></g>`
                            : `<path d="${d}" fill="url(#${id}-shade${i})"/><path d="${d}" fill="none" stroke="${rimLight}" stroke-width="14" opacity=".45" filter="url(#${id}-b4)"/>`;
      return `<path d="${d}" fill="#1c0503" opacity=".32" transform="translate(5 9)" filter="url(#${id}-b6)"/>
      <path d="${d}" fill="url(#${id}-pg${i})" stroke="${deep}" stroke-width="3" stroke-linejoin="round"/>
      <g clip-path="url(#${id}-clip${i})"><path d="${cellsBy[i]}" fill="${cellCol}"/><path d="${nuclei[i]}" fill="${mix(cellCol, base, .14)}"/>${isFront ? `<path d="${rings}" fill-rule="evenodd" fill="${cellCol}"/>` : ""}${shade}</g>`;
    };
    const gradCentre = (i) => { const [cx, cy, rx, ry] = allPetals[i]; const isSmall = i < smallPetals.length; const [fx, fy] = isSmall ? small[Math.floor(i / 5)] : [F.x, F.y]; return [cx * .5 + fx * .5, cy * .5 + fy * .5, Math.max(rx, ry) * 1.3]; };
    return `<defs>
    <clipPath id="${id}-plate"><circle cx="${C}" cy="${C}" r="${R_OUT}"/></clipPath>
    <filter id="${id}-b4" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="4"/></filter>
    <filter id="${id}-b6" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="6"/></filter>
    ${allPetals.map((pt_, i) => { const [gx, gy, R] = gradCentre(i); return `<clipPath id="${id}-clip${i}"><path d="${lobe(...pt_)}"/></clipPath>
    <radialGradient id="${id}-pg${i}" cx="${f(gx)}" cy="${f(gy)}" r="${f(R)}" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="${deep}"/><stop offset=".55" stop-color="${base}"/><stop offset="1" stop-color="${mix(base, "#ffffff", .12)}"/></radialGradient>
    <radialGradient id="${id}-shade${i}" cx="${f(gx)}" cy="${f(gy)}" r="${f(R)}" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#2a0705" stop-opacity=".24"/><stop offset=".55" stop-color="#2a0705" stop-opacity=".06"/><stop offset="1" stop-color="#2a0705" stop-opacity="0"/></radialGradient>`; }).join("")}
    <radialGradient id="${id}-well" cx="50%" cy="58%" r="60%"><stop offset="0" stop-color="#ffe07a"/><stop offset=".7" stop-color="#efb93a"/><stop offset="1" stop-color="#c9861e"/></radialGradient>
    <linearGradient id="${id}-leaf" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${mix(leafC, "#ffffff", .2)}"/><stop offset="1" stop-color="${mix(leafC, "#000000", .25)}"/></linearGradient>
    <mask id="${id}-nocode"><rect width="1000" height="1000" fill="#fff"/><rect x="${f(x0 - pad)}" y="${f(y0 - pad)}" width="${f(CELL.qr + 2 * pad)}" height="${f(CELL.qr + 2 * pad)}" rx="${f(m * 3)}" fill="#000"/></mask>
  </defs>
  <circle cx="${C}" cy="${C}" r="${R_OUT}" fill="${paper}"/>
  <g clip-path="url(#${id}-plate)">
    <g data-hm="deco">${leaves.map((l) => `<path d="${l.shape}" fill="#1a2a10" opacity=".25" transform="translate(5 8)" filter="url(#${id}-b6)"/><path d="${l.shape}" fill="url(#${id}-leaf)" stroke="${mix(leafC, "#000000", .35)}" stroke-width="2"/><path d="${l.veins}" stroke="${mix(leafC, "#ffffff", .35)}" stroke-width="1.6" fill="none" opacity=".7"/>`).join("")}</g>
    ${smallPetals.map((_, i) => petalDraw(i, false)).join("")}
    ${small.map(([sx, sy, sc]) => `<circle cx="${sx}" cy="${sy}" r="${f(48 * sc)}" fill="#5e170e"/><circle cx="${sx}" cy="${sy + 3}" r="${f(36 * sc)}" fill="url(#${id}-well)"/>`).join("")}
    ${petals.map((_, i) => petalDraw(smallPetals.length + i, false)).join("")}
    <ellipse cx="${ctr.x}" cy="${ctr.y + 6}" rx="${ctr.r + 26}" ry="${(ctr.r + 26) * .86}" fill="${mix(cellCol, base, .25)}"/>
    <path d="${rimCells}" fill="${cellCol}"/>
    <ellipse cx="${ctr.x}" cy="${ctr.y + 4}" rx="${ctr.r}" ry="${ctr.r * .84}" fill="#5e170e"/>
    <ellipse cx="${ctr.x}" cy="${ctr.y + 10}" rx="${ctr.r - 12}" ry="${(ctr.r - 12) * .8}" fill="url(#${id}-well)"/>
    <path d="${spikes}" fill="#d07c1c" stroke="#9b520e" stroke-width=".6"/>
    <path d="M${ctr.x - ctr.r + 10},${ctr.y}C${ctr.x - 40},${ctr.y - 60} ${ctr.x + 40},${ctr.y - 60} ${ctr.x + ctr.r - 10},${ctr.y}C${ctr.x + 40},${ctr.y - 30} ${ctr.x - 40},${ctr.y - 30} ${ctr.x - ctr.r + 10},${ctr.y}Z" fill="#2a0604" opacity=".5" filter="url(#${id}-b4)"/>
    ${petalDraw(allPetals.length - 1, true)}
  </g>
  <circle cx="${C}" cy="${C}" r="${R_OUT - 2}" fill="none" stroke="${mix(paper, "#000000", .14)}" stroke-width="3"/>`;
  }

  /* ---------- option 18: a fly agaric toadstool; the QR is in its warts, with no border ---------- */
  // A red toadstool cap covered in white warts of every size. The warts are built the same way
  // inside the code and out: light modules (or random cells outside the code) are grouped into
  // single dots, pairs and bigger 2x2 / 2x3 / 3x3 blobs, each with its own wobbly outline. There
  // is no clear border round the code; only a one-module row of light cells hugs the outside of
  // the three corner squares, which scanners need, and those just look like more warts.
  const TOAD = { qr: 232, qx: 500, qy: 318 };
  let toadSeq = 0;
  function buildToad(url, p) {
    const id = `toad-${p.id}-${++toadSeq}`;
    const paper = light(p) ? mix(p.body, "#fffdf8", .7) : mix(p.body, "#ffffff", .92);
    const capRed = toContrast(mix(p.rim, "#c9301f", .78), "#ffffff", 4.8);
    const capDeep = mix(capRed, "#2a0604", .42), capHi = mix(capRed, "#ff9a6e", .35);
    const wart = "#fbf2e4", wartEdge = "#ead6bd";
    const rand = rng(hashStr("toad" + p.id + url)), jit = (a) => (rand() - .5) * 2 * a;
    const qr = makeQR(url, "H"), n = qr.getModuleCount(), m = TOAD.qr / n;
    const x0 = TOAD.qx - TOAD.qr / 2, y0 = TOAD.qy - TOAD.qr / 2;
    const isFinder = (r, c) => (r < 7 && c < 7) || (r < 7 && c >= n - 7) || (r >= n - 7 && c < 7);
    const aligns = alignmentCentres(n).filter(([r, c]) => !isFinder(r, c));
    const inAlign = (r, c) => aligns.some(([ar, ac]) => Math.abs(r - ar) <= 2 && Math.abs(c - ac) <= 2);
    const inQR = (r, c) => r >= 0 && c >= 0 && r < n && c < n;
    // the light row hugging the outside of each corner square
    const hug = (r, c) => !inQR(r, c) && [[0, 0], [0, n - 7], [n - 7, 0]].some(([r0, c0]) => r >= r0 - 1 && r <= r0 + 7 && c >= c0 - 1 && c <= c0 + 7);

    // the cap: a dome; gills and stem below
    const capPath = "M70,566C64,236 270,62 500,62C730,62 936,236 930,566C760,622 240,622 70,566Z";
    const inCap = (x, y) => {   // dome test (approximate): inside the ellipse of the dome and above its rim
      const dx = (x - 500) / 432, dy = (y - 560) / 500;
      return dy <= 0 && dx * dx + dy * dy < .96 && y < 585 - Math.abs(x - 500) * .06;
    };

    // which cells are light: the code's own light modules; random cells elsewhere on the cap
    const key = (r, c) => (r + 300) * 1000 + (c + 300);
    const lightSet = new Set(), cells = [];
    const rMin = Math.floor((50 - y0) / m), rMax = Math.ceil((620 - y0) / m), cMin = Math.floor((50 - x0) / m), cMax = Math.ceil((950 - x0) / m);
    for (let r = rMin; r <= rMax; r++) for (let c = cMin; c <= cMax; c++) {
      const x = x0 + (c + .5) * m, y = y0 + (r + .5) * m;
      if (inQR(r, c)) { if (!isFinder(r, c) && !inAlign(r, c) && !qr.isDark(r, c)) { lightSet.add(key(r, c)); cells.push([r, c]); } continue; }
      if (!inCap(x, y)) continue;
      const d = Math.max(-r - 1, r - n, -c - 1, c - n) + 1;   // rings out from the code: 1 = touching it
      const ring = 0, near = .5;
      if (hug(r, c)) continue;                                   // drawn as one ring-shaped wart round the corner square
      if (d <= ring || rand() < (d <= ring + 2 ? near : .5)) { lightSet.add(key(r, c)); cells.push([r, c]); }
    }
    // group light cells into warts of different sizes (never across the code's edge)
    for (let i = cells.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [cells[i], cells[j]] = [cells[j], cells[i]]; }
    const used = new Set(), warts = [];
    const SHAPES = [[3, 3, .14], [2, 3, .16], [3, 2, .16], [2, 2, .34], [1, 3, .12], [3, 1, .12], [1, 2, .3], [2, 1, .3], [1, 1, 1]];   // try bigger warts first, so sizes vary a lot
    for (const [r, c] of cells) {
      if (used.has(key(r, c))) continue;
      const side = inQR(r, c);
      for (const [h, w, pr] of SHAPES) {
        if (rand() > pr) continue;
        let ok = true;
        for (let i = 0; i < h && ok; i++) for (let j = 0; j < w && ok; j++) {
          const rr = r + i, cc = c + j;
          if (!lightSet.has(key(rr, cc)) || used.has(key(rr, cc)) || inQR(rr, cc) !== side) ok = false;
        }
        if (!ok) continue;
        for (let i = 0; i < h; i++) for (let j = 0; j < w; j++) used.add(key(r + i, c + j));
        warts.push([r, c, h, w]); break;
      }
    }
    // draw a wart: a rounded blob filling its cells, edges wobbling inward only
    const wartPath = (r, c, h, w) => {
      const x = x0 + c * m, y = y0 + r * m, W = w * m, H = h * m, cx = x + W / 2, cy = y + H / 2;
      const inset = m * .02, k = 18 + (w + h) * 4;
      const ex = W / 2 - inset, ey = H / 2 - inset, pw = 2.6 + rand() * 1.4;   // superellipse: rounder or squarer cells
      let d = "";
      for (let i = 0; i < k; i++) {
        const t = i / k * 6.283, ct = Math.cos(t), st = Math.sin(t);
        const sx = Math.sign(ct) * Math.pow(Math.abs(ct), 2 / pw), sy = Math.sign(st) * Math.pow(Math.abs(st), 2 / pw);
        const wob = 1 - rand() * .05;
        d += `${i ? "L" : "M"}${f(cx + sx * ex * wob)},${f(cy + sy * ey * wob)}`;
      }
      return d + "Z";
    };
    let wartD = "", nuclei = "";
    for (const [r, c, h, w] of warts) {
      wartD += wartPath(r, c, h, w);
      if (h * w >= 2) { const cx = x0 + (c + w / 2) * m + jit(m * .2), cy = y0 + (r + h / 2) * m + jit(m * .2), rr = m * (.14 + rand() * .1); nuclei += `M${f(cx + rr)},${f(cy)}a${f(rr)},${f(rr)} 0 1 0 ${f(-2 * rr)},0a${f(rr)},${f(rr)} 0 1 0 ${f(2 * rr)},0Z`; }
    }
    // finder / alignment light rings, drawn as ring-shaped warts
    const sqRing = (x, y, s, rx) => `M${f(x + rx)},${f(y)}h${f(s - 2 * rx)}a${f(rx)},${f(rx)} 0 0 1 ${f(rx)},${f(rx)}v${f(s - 2 * rx)}a${f(rx)},${f(rx)} 0 0 1 ${f(-rx)},${f(rx)}h${f(-(s - 2 * rx))}a${f(rx)},${f(rx)} 0 0 1 ${f(-rx)},${f(-rx)}v${f(-(s - 2 * rx))}a${f(rx)},${f(rx)} 0 0 1 ${f(rx)},${f(-rx)}Z`;
    let rings = "";
    for (const [r0, c0] of [[0, 0], [0, n - 7], [n - 7, 0]]) {
      const x = x0 + c0 * m, y = y0 + r0 * m;
      rings += sqRing(x - m * .96, y - m * .96, 8.92 * m, m * 1.1) + sqRing(x, y, 7 * m, m * .6);       // a halo wart all round the corner square
      rings += sqRing(x + m, y + m, 5 * m, m * .45) + sqRing(x + 2 * m, y + 2 * m, 3 * m, m * .35);
    }
    for (const [ar, ac] of aligns) { const x = x0 + (ac - 2) * m, y = y0 + (ar - 2) * m; rings += sqRing(x + m, y + m, 3 * m, m * .6) + sqRing(x + 2 * m, y + 2 * m, m, m * .3); }

    // gills under the cap, stem with a skirt, moss and a small second toadstool
    let gills = "";
    for (let i = 0; i <= 60; i++) { const t = i / 60, x = 110 + t * 780; gills += `M${f(x)},${f(590 - Math.abs(x - 500) * .03)}L${f(500 + (x - 500) * .35)},${f(640)}`; }
    let moss = "";
    for (let i = 0; i < 140; i++) { const x = 120 + rand() * 760, y = 900 + rand() * 60, h = 14 + rand() * 26, a = jit(.5); moss += `M${f(x)},${f(y)}Q${f(x + Math.sin(a) * h * .5 + jit(4))},${f(y - h * .6)} ${f(x + Math.sin(a) * h)},${f(y - h)}`; }
    const pad = 2.5 * m;
    return `<defs>
    <clipPath id="${id}-plate"><circle cx="${C}" cy="${C}" r="${R_OUT}"/></clipPath>
    <clipPath id="${id}-cap"><path d="${capPath}"/></clipPath>
    <filter id="${id}-b5" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="5"/></filter>
    <filter id="${id}-b14" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="14"/></filter>
    <radialGradient id="${id}-capg" cx="40%" cy="22%" r="85%"><stop offset="0" stop-color="${capHi}"/><stop offset=".45" stop-color="${capRed}"/><stop offset="1" stop-color="${capDeep}"/></radialGradient>
    <linearGradient id="${id}-stem" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#d9cbb4"/><stop offset=".35" stop-color="#fbf5ea"/><stop offset=".7" stop-color="#efe4d2"/><stop offset="1" stop-color="#c4b398"/></linearGradient>
    <linearGradient id="${id}-gill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#cdbb9e"/><stop offset="1" stop-color="#f3e9d6"/></linearGradient>
    <mask id="${id}-nocode"><rect width="1000" height="1000" fill="#fff"/><rect x="${f(x0 - pad)}" y="${f(y0 - pad)}" width="${f(TOAD.qr + 2 * pad)}" height="${f(TOAD.qr + 2 * pad)}" rx="${f(m * 3)}" fill="#000"/></mask>
  </defs>
  <circle cx="${C}" cy="${C}" r="${R_OUT}" fill="${paper}"/>
  <g clip-path="url(#${id}-plate)">
    <ellipse cx="500" cy="955" rx="360" ry="46" fill="#3c2a14" opacity=".25" filter="url(#${id}-b14)"/>
    <g data-hm="deco">
      <path d="M408,610C400,720 380,840 362,960L640,960C622,840 602,720 594,610Z" fill="url(#${id}-stem)" stroke="#a8977c" stroke-width="2"/>
      <path d="M396,700C430,734 570,734 606,700C622,730 610,770 594,782C540,800 460,800 408,782C390,770 380,730 396,700Z" fill="#fbf4e8" stroke="#bfae92" stroke-width="2"/>
      <path d="M420,770C460,786 540,786 584,770" stroke="#cdbb9e" stroke-width="3" fill="none"/>
      <path d="M150,960C160,930 196,914 236,916C220,900 222,876 240,866C262,880 268,902 262,918C292,916 316,934 320,960Z" fill="#7aa04a" opacity=".85"/>
      <path d="${moss}" stroke="#5d8a34" stroke-width="2.4" fill="none" stroke-linecap="round"/>
      <path d="M760,960C766,900 772,860 780,830L806,830C814,860 818,900 822,960Z" fill="url(#${id}-stem)" stroke="#a8977c" stroke-width="1.6"/>
      <path d="M716,840C716,770 756,742 792,742C828,742 868,770 868,840C840,852 744,852 716,840Z" fill="${capRed}" stroke="${capDeep}" stroke-width="2"/>
      <path d="M752,780a7,6 0 1 0 14,0a7,6 0 1 0 -14,0ZM792,764a9,7 0 1 0 18,0a9,7 0 1 0 -18,0ZM826,792a6,5 0 1 0 12,0a6,5 0 1 0 -12,0ZM770,816a5,4 0 1 0 10,0a5,4 0 1 0 -10,0Z" fill="${wart}"/>
    </g>
    <path d="M100,580C240,650 760,650 900,580L860,640C700,690 300,690 140,640Z" fill="url(#${id}-gill)"/>
    <path d="${gills}" stroke="#b8a383" stroke-width="1.3" fill="none" opacity=".8"/>
    <path d="${capPath}" fill="#1c0503" opacity=".35" transform="translate(6 12)" filter="url(#${id}-b5)"/>
    <path d="${capPath}" fill="url(#${id}-capg)" stroke="${capDeep}" stroke-width="3"/>
    <g clip-path="url(#${id}-cap)">
      <path d="${wartD}" fill="${wart}"/>
      <path d="${nuclei}" fill="${wartEdge}"/>
      <path d="${rings}" fill-rule="evenodd" fill="${wart}"/>
      <g mask="url(#${id}-nocode)">
        <path d="M170,330C200,190 330,110 470,96" stroke="#ffffff" stroke-width="26" fill="none" opacity=".22" stroke-linecap="round" filter="url(#${id}-b14)"/>
        <path d="M80,560C160,600 840,600 920,560" stroke="#2a0604" stroke-width="40" fill="none" opacity=".25" filter="url(#${id}-b14)"/>
      </g>
    </g>
  </g>
  <circle cx="${C}" cy="${C}" r="${R_OUT - 2}" fill="none" stroke="${mix(paper, "#000000", .14)}" stroke-width="3"/>`;
  }

  const STYLES = [
    { id: "tiles",   num: 1, name: "QR rim",        about: "QR tiles all the way round the rim" },
    { id: "full",    num: 2, name: "QR plate",      about: "One QR covering the whole plate" },
    { id: "pattern", num: 3, name: "Patterned rim", about: "A pattern round the rim with one QR" },
    { id: "grid",    num: 4, name: "QR grid rim",   about: "QR tiles side by side, filling the rim" },
    { id: "orchard", num: 5, name: "QR orchard",    about: "A QR hidden in branches, leaves and apples" },
    { id: "cane",    num: 6, name: "QR cane weave", about: "A QR woven like a brown cane lattice" },
    { id: "papercut", num: 7, name: "QR paper-cut", about: "A scalloped paper-cut plate, QR on its point" },
    { id: "food",    num: 8, name: "Don't Play With Your Food", about: "A food-fight mess that hides the QR" },
    { id: "sampler", num: 9, name: "No Phones at the Table", about: "A cross-stitch sampler with a stitched QR" },
    { id: "mosaic",  num: 10, name: "Clean Your Plate", about: "A tile mosaic; the QR is in the tiles" },
    { id: "brush",   num: 11, name: "Hand-painted", about: "Loose ink brushwork; the QR is painted in the same strokes" },
    { id: "garden",  num: 12, name: "Watercolour garden", about: "Painted leaves and berries; the QR is painted in leaves" },
    { id: "rimpaint", num: 13, name: "Painted rim", about: "A hand-painted rim with QR tiles between painted sprigs" },
    { id: "folk",    num: 14, name: "Folk painted rim", about: "One-stroke folk tulips with QR medallions round the rim" },
    { id: "gridpaint", num: 15, name: "Painted QR rim", about: "Plate 4's tiled rim, hand-painted, no outlines" },
    { id: "bloom",   num: 16, name: "Flower hat", about: "A lady with polka-dot flower hair; the QR is a petal by her mouth" },
    { id: "cells",   num: 17, name: "Cell flower", about: "Flowers patterned with organic cells; the QR grows in one petal" },
    { id: "toad",    num: 18, name: "Toadstool", about: "A fly agaric whose warts hide the QR, with no border" },
  ];

  function build(url, plateId, { guides = false, style = "pattern" } = {}) {
    const p = PLATES.find((x) => x.id === plateId) || PLATES[0];
    const inner = style === "tiles" ? buildTiles(url, p, guides) : style === "grid" ? buildGrid(url, p, guides) : style === "full" ? buildFull(url, p) : style === "orchard" ? buildOrchard(url, p) : style === "cane" ? buildCane(url, p) : style === "papercut" ? buildPapercut(url, p) : style === "food" ? buildFood(url, p) : style === "sampler" ? buildSampler(url, p) : style === "mosaic" ? buildMosaic(url, p) : style === "brush" ? buildBrush(url, p) : style === "garden" ? buildGarden(url, p) : style === "rimpaint" ? buildRimPaint(url, p) : style === "folk" ? buildFolk(url, p) : style === "gridpaint" ? buildGridPaint(url, p) : style === "bloom" ? buildBloom(url, p) : style === "cells" ? buildCells(url, p) : style === "toad" ? buildToad(url, p) : buildPattern(url, p, guides);
    const hm = HANDMADE[style];
    if (!hm) return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 1000" width="1000" height="1000">
  <title>${esc(p.name)}: FOOD FIGHT plate, QR to ${esc(url)}</title>
  ${inner}
</svg>`;
    const id = `hm-${++hmSeq}`, seed = hashStr(p.id + style) % 997;
    const body = inner.replace(/data-hm="deco"/g, `filter="url(#${id}-deco)"`);
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 1000" width="1000" height="1000">
  <title>${esc(p.name)}: FOOD FIGHT plate, QR to ${esc(url)}</title>
  <defs>${handmadeFilter(`${id}-f`, hm.warp, hm.grain, seed)}${handmadeFilter(`${id}-deco`, hm.deco || 0, 0, seed + 7)}</defs>
  <g filter="url(#${id}-f)">${body}</g>
</svg>`;
  }

  /* ---------- the hand-made finish shared by plates 1-10 ----------
     warp:  how far edges wander (in plate units), like a hand-drawn or hand-painted line.
            Kept to about a sixth of a QR module so codes still read.
     grain: strength of the glaze texture: fine mottling and slow, uneven pooling of colour.
            Kept faint: anything darker than this on a code's light squares confuses scanners. */
  const HANDMADE = {
    tiles:    { warp: .6, grain: .5, deco: 3 },
    grid:     { warp: .6, grain: .5 },
    pattern:  { warp: .6, grain: .5, deco: 3.2 },
    full:     { warp: 1.6, grain: .5 },
    orchard:  { warp: 1.2, grain: .5 },
    cane:     { warp: 1.2, grain: .5 },
    papercut: { warp: 2.2, grain: 1 },
    food:     { warp: 2.6, grain: 1 },
    sampler:  { warp: 1.6, grain: 1 },
    mosaic:   { warp: 2.2, grain: .3 },
    garden:   { warp: 1.2, grain: .5 },
    rimpaint: { warp: .4, grain: .4, deco: 2.5 },
    folk:     { warp: .4, grain: .4, deco: 2 },
    gridpaint: { warp: .35, grain: .4, deco: 2.5 },
    bloom:    { warp: 1, grain: .4, deco: 3 },
    cells:    { warp: .6, grain: .4, deco: 2.5 },
    toad:     { warp: .6, grain: .4, deco: 2.5 },
  };
  let hmSeq = 0;
  function handmadeFilter(id, warp, grain, seed) {
    const warpPart = warp ? `<feTurbulence type="fractalNoise" baseFrequency=".03" numOctaves="2" seed="${seed}" result="w"/>
      <feDisplacementMap in="SourceGraphic" in2="w" scale="${warp}" xChannelSelector="R" yChannelSelector="G" result="d"/>` : `<feOffset in="SourceGraphic" result="d"/>`;
    const g = grain * .55;
    const grainPart = grain ? `<feTurbulence type="fractalNoise" baseFrequency=".75" numOctaves="1" seed="${seed + 3}" result="n1"/>
      <feColorMatrix in="n1" type="matrix" values="0 0 0 0 .3  0 0 0 0 .24  0 0 0 0 .18  ${f(g * .5)} 0 0 0 ${f(-g * .22)}" result="grain"/>
      <feTurbulence type="fractalNoise" baseFrequency=".007" numOctaves="2" seed="${seed + 5}" result="n2"/>
      <feColorMatrix in="n2" type="matrix" values="0 0 0 0 .55  0 0 0 0 .5  0 0 0 0 .42  ${f(g * .4)} 0 0 0 ${f(-g * .14)}" result="pool"/>
      <feComposite in="grain" in2="d" operator="in" result="grainIn"/>
      <feComposite in="pool" in2="d" operator="in" result="poolIn"/>
      <feMerge><feMergeNode in="d"/><feMergeNode in="poolIn"/><feMergeNode in="grainIn"/></feMerge>` : "";
    return `<filter id="${id}" x="-3%" y="-3%" width="106%" height="106%" color-interpolation-filters="sRGB">${warpPart}${grainPart}</filter>`;
  }

  // physical sizes for a plate of `cm` diameter
  function qrInfo(url, cm = 27, style = "pattern") {
    const mm = cm * 10 / 1000, rimMm = (R_OUT - R_IN) * mm;
    const ART = { food: 560, sampler: 420, mosaic: 600, brush: BRUSH_QR, garden: GARDEN_QR, bloom: FLW.qr, cells: CELL.qr, toad: TOAD.qr };
    if (ART[style]) { const n = makeQR(url, "H").getModuleCount(); return { modules: n, qrMm: ART[style] * mm, moduleMm: ART[style] / n * mm, rimMm }; }
    if (style === "papercut") { const n = makeQR(url, "H").getModuleCount(); return { modules: n, qrMm: PC.qr * mm, moduleMm: PC.qr / n * mm, rimMm }; }
    if (style === "full" || style === "orchard" || style === "cane") { const n = makeQR(url, "H").getModuleCount(); return { modules: n, qrMm: FULL * mm, moduleMm: FULL / n * mm, rimMm }; }
    const n = makeQR(url).getModuleCount();
    if (style === "folk") { const m = FK.tile / (n + 2 * FK.quiet); return { modules: n, qrMm: n * m * mm, moduleMm: m * mm, rimMm }; }
    if (style === "rimpaint") { const m = RP.tile / (n + 2 * RP.quiet); return { modules: n, qrMm: n * m * mm, moduleMm: m * mm, rimMm }; }
    if (style === "tiles" || style === "grid" || style === "gridpaint") { const m = TILE / (n + 2 * TILE_QUIET); return { modules: n, qrMm: n * m * mm, moduleMm: m * mm, rimMm }; }
    return { modules: n, qrMm: QR_SIZE * mm, moduleMm: QR_SIZE / n * mm, rimMm };
  }

  // download helpers shared by the pages
  function save(name, href) { const a = document.createElement("a"); a.href = href; a.download = name; a.click(); }
  function downloadSVG(url, plateId, style = "pattern") {
    save(`food-fight-${style}-${plateId}.svg`, URL.createObjectURL(new Blob([build(url, plateId, { style })], { type: "image/svg+xml" })));
  }
  function downloadPNG(url, plateId, cm = 27, style = "pattern") {
    const px = Math.round(cm / 2.54 * 300), img = new Image();
    img.onload = () => {
      const cv = document.createElement("canvas"); cv.width = cv.height = px;
      cv.getContext("2d").drawImage(img, 0, 0, px, px);
      cv.toBlob((b) => save(`food-fight-${style}-${plateId}.png`, URL.createObjectURL(b)), "image/png");
    };
    img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(build(url, plateId, { style }));
  }

  window.PlateRim = { PLATES, STYLES, build, qrInfo, downloadSVG, downloadPNG, DEFAULT_URL: "https://food-fight-production.up.railway.app/" };
})();
