// Sausage buttons (Join game, Join Alliance) are pixel-art sausages: drawn on a tiny canvas, then
// scaled up with crisp square pixels (image-rendering: pixelated), so the outline is stair-stepped
// like an old game. Each is filled with its --sausage-fill colour (retro.css) and redrawn when
// that changes (plate picked, alliance joined) or the button resizes.
(() => {
  const PX = 4;            // screen pixels per sausage pixel: bigger = chunkier
  const INK = "#111";

  function setup(btn) {
    const cvs = btn.querySelector("canvas.sausage");
    if (!cvs) return;
    const ctx = cvs.getContext("2d");

    function draw() {
      const cw = btn.clientWidth, ch = btn.clientHeight;
      if (!cw || !ch) return;
      const w = Math.max(20, Math.round(cw / PX)), h = Math.max(8, Math.round(ch / PX));
      cvs.width = w; cvs.height = h;

      // shape: a capsule bent along a downward curve (ends higher than the middle)
      const r = Math.max(2.5, h * 0.34);          // half the sausage's thickness
      const tipRoom = 4, shadow = 1;              // pixels kept free for the tied tips and the drop shadow
      const x0 = tipRoom + r, x1 = w - 1 - tipRoom - shadow - r;
      const mid = (x0 + x1) / 2, half = (x1 - x0) / 2;
      const yEnd = r + 0.5, sag = Math.max(1, h - shadow - 1.5 - 2 * r);
      const yc = (x) => { const t = Math.max(-1, Math.min(1, (x - mid) / half)); return yEnd + sag * (1 - t * t); };
      const inBody = (x, y) => {
        const px = x + 0.5, py = y + 0.5;
        if (px < x0) return Math.hypot(px - x0, py - yc(x0)) <= r;
        if (px > x1) return Math.hypot(px - x1, py - yc(x1)) <= r;
        return Math.abs(py - yc(px)) <= r;
      };
      // tied-off tips: a small blob just past each end, tilted up and out
      const tips = [[x0 - r - 1.8, yc(x0) - r * 0.3], [x1 + r + 1.8, yc(x1) - r * 0.3]];
      const inTip = (x, y) => tips.some(([tx, ty]) => Math.hypot((x + 0.5 - tx) / 2.1, (y + 0.5 - ty) / 1.5) <= 1);
      const inside = (x, y) => x >= 0 && y >= 0 && x < w && y < h && (inBody(x, y) || inTip(x, y));

      const fill = getComputedStyle(btn).getPropertyValue("--sausage-fill").trim() ||
                   getComputedStyle(document.documentElement).getPropertyValue("--ink").trim() || INK;
      ctx.clearRect(0, 0, w, h);
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          if (inside(x, y)) {
            const edge = !inside(x - 1, y) || !inside(x + 1, y) || !inside(x, y - 1) || !inside(x, y + 1);
            ctx.fillStyle = edge ? INK : fill;
          } else if (inside(x - shadow, y - shadow)) {
            ctx.fillStyle = INK;                                // hard drop shadow, down and right
          } else continue;
          ctx.fillRect(x, y, 1, 1);
        }
      }
      // a short solid highlight along the top of the casing, in chunky pixels
      ctx.fillStyle = "#ffffff80";
      for (let x = Math.round(x0 + half * 0.25); x <= Math.round(x1 - half * 0.25); x++) {
        const y = Math.round(yc(x) - r + 2);
        if (inside(x, y) && inside(x, y - 1)) ctx.fillRect(x, y, 1, 1);
      }
    }

    new ResizeObserver(draw).observe(btn);
    // game.js sets the plate colour, then fires ff:plate
    addEventListener("ff:plate", () => requestAnimationFrame(draw));
    // Join Alliance turns grey when you join: redraw when its class changes
    new MutationObserver(() => requestAnimationFrame(draw)).observe(btn, { attributes: true, attributeFilter: ["class", "style"] });
    draw();
  }

  document.querySelectorAll(".sausage-btn").forEach(setup);
})();
