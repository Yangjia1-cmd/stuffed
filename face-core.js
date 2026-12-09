// Face pipeline math (no browser APIs, so it also runs in Node for testing).
// Models: InsightFace "buffalo_s" pack
//   det_500m.onnx  : SCRFD-500M face detector, gives a box + 5 points (eyes, nose, mouth corners)
//   w600k_mbf.onnx : MobileFaceNet ArcFace recognizer, gives a 512-number face fingerprint
// Pixels come in as RGBA (canvas ImageData layout).

export const EMBED_SIZE = 512;
const STRIDES = [8, 16, 32];
const ANCHORS = 2;   // SCRFD has 2 anchors per grid cell

/* ---------- detection input: letterbox the frame into an S x S square (top-left), CHW RGB ---------- */
export function detInput(rgba, w, h, S) {
  const scale = Math.min(S / w, S / h);
  const nw = Math.round(w * scale), nh = Math.round(h * scale);
  const plane = S * S, out = new Float32Array(3 * plane).fill((0 - 127.5) / 128);
  const inv = 1 / scale;
  for (let y = 0; y < nh; y++) {
    const sy = Math.min(h - 1, Math.max(0, (y + 0.5) * inv - 0.5)), y0 = sy | 0, y1 = Math.min(h - 1, y0 + 1), fy = sy - y0;
    for (let x = 0; x < nw; x++) {
      const sx = Math.min(w - 1, Math.max(0, (x + 0.5) * inv - 0.5)), x0 = sx | 0, x1 = Math.min(w - 1, x0 + 1), fx = sx - x0;
      const a = (y0 * w + x0) * 4, b = (y0 * w + x1) * 4, c = (y1 * w + x0) * 4, d = (y1 * w + x1) * 4;
      const o = y * S + x;
      for (let ch = 0; ch < 3; ch++) {
        const top = rgba[a + ch] + (rgba[b + ch] - rgba[a + ch]) * fx;
        const bot = rgba[c + ch] + (rgba[d + ch] - rgba[c + ch]) * fx;
        out[ch * plane + o] = (top + (bot - top) * fy - 127.5) / 128;
      }
    }
  }
  return { data: out, scale };
}

/* ---------- detection output: decode SCRFD's 9 outputs into faces (original frame coordinates) ---------- */
// outputs: array of { data: Float32Array, dims: number[] } in any order; sorted out by size here.
export function decodeDet(outputs, S, scale, thresh = 0.5, nmsIou = 0.4) {
  const byStride = {};
  for (const o of outputs) {
    const k = o.dims[o.dims.length - 1];                    // 1 = score, 4 = box, 10 = keypoints
    const n = o.data.length / k;
    const stride = STRIDES.find((s) => (S / s) * (S / s) * ANCHORS === n);
    if (!stride) continue;
    (byStride[stride] ||= {})[k === 1 ? "score" : k === 4 ? "box" : "kps"] = o.data;
  }
  const faces = [];
  for (const s of STRIDES) {
    const g = byStride[s];
    if (!g?.score || !g.box || !g.kps) continue;
    const cols = S / s;
    for (let i = 0; i < g.score.length; i++) {
      const score = g.score[i];
      if (score < thresh) continue;
      const cell = (i / ANCHORS) | 0, cx = (cell % cols) * s, cy = ((cell / cols) | 0) * s;
      const b = g.box, k = g.kps;
      const face = {
        score,
        x1: (cx - b[i * 4] * s) / scale, y1: (cy - b[i * 4 + 1] * s) / scale,
        x2: (cx + b[i * 4 + 2] * s) / scale, y2: (cy + b[i * 4 + 3] * s) / scale,
        kps: [],
      };
      for (let p = 0; p < 5; p++) face.kps.push([(cx + k[i * 10 + p * 2] * s) / scale, (cy + k[i * 10 + p * 2 + 1] * s) / scale]);
      faces.push(face);
    }
  }
  return nms(faces, nmsIou);
}
function nms(faces, iouMax) {
  faces.sort((a, b) => b.score - a.score);
  const keep = [];
  for (const f of faces) {
    if (keep.every((k) => iou(k, f) <= iouMax)) keep.push(f);
  }
  return keep;
}
function iou(a, b) {
  const w = Math.max(0, Math.min(a.x2, b.x2) - Math.max(a.x1, b.x1));
  const h = Math.max(0, Math.min(a.y2, b.y2) - Math.max(a.y1, b.y1));
  const inter = w * h, union = (a.x2 - a.x1) * (a.y2 - a.y1) + (b.x2 - b.x1) * (b.y2 - b.y1) - inter;
  return union > 0 ? inter / union : 0;
}

/* ---------- recognition input: rotate/scale the face so eyes, nose and mouth land on fixed spots ---------- */
// ArcFace's standard 112 x 112 positions for: left eye, right eye, nose, left mouth, right mouth
const TEMPLATE = [[38.2946, 51.6963], [73.5318, 51.5014], [56.0252, 71.7366], [41.5493, 92.3655], [70.7299, 92.2041]];
// best rotation + scale + shift mapping the 5 face points onto the template (least squares)
function similarity(src, dst) {
  let mx = 0, my = 0, mu = 0, mv = 0;
  for (let i = 0; i < 5; i++) { mx += src[i][0]; my += src[i][1]; mu += dst[i][0]; mv += dst[i][1]; }
  mx /= 5; my /= 5; mu /= 5; mv /= 5;
  let num1 = 0, num2 = 0, den = 0;
  for (let i = 0; i < 5; i++) {
    const x = src[i][0] - mx, y = src[i][1] - my, u = dst[i][0] - mu, v = dst[i][1] - mv;
    num1 += x * u + y * v; num2 += x * v - y * u; den += x * x + y * y;
  }
  const a = num1 / den, b = num2 / den;
  return { a, b, tx: mu - (a * mx - b * my), ty: mv - (b * mx + a * my) };
}
export function alignInput(rgba, w, h, kps) {
  const { a, b, tx, ty } = similarity(kps, TEMPLATE);
  const n = a * a + b * b, plane = 112 * 112, out = new Float32Array(3 * plane);
  for (let v = 0; v < 112; v++) {
    for (let u = 0; u < 112; u++) {
      // inverse map: template pixel -> frame pixel, then bilinear sample
      const du = u - tx, dv = v - ty;
      const sx = (a * du + b * dv) / n, sy = (-b * du + a * dv) / n;
      const x0 = Math.floor(sx), y0 = Math.floor(sy), fx = sx - x0, fy = sy - y0;
      const o = v * 112 + u;
      for (let ch = 0; ch < 3; ch++) {
        const px = (xx, yy) => (xx < 0 || yy < 0 || xx >= w || yy >= h ? 0 : rgba[(yy * w + xx) * 4 + ch]);
        const top = px(x0, y0) + (px(x0 + 1, y0) - px(x0, y0)) * fx;
        const bot = px(x0, y0 + 1) + (px(x0 + 1, y0 + 1) - px(x0, y0 + 1)) * fx;
        out[ch * plane + o] = (top + (bot - top) * fy - 127.5) / 127.5;
      }
    }
  }
  return out;
}

/* ---------- fingerprints ---------- */
export function normalize(v) {
  let s = 0;
  for (let i = 0; i < v.length; i++) s += v[i] * v[i];
  s = Math.sqrt(s) || 1;
  const out = new Float32Array(v.length);
  for (let i = 0; i < v.length; i++) out[i] = v[i] / s;
  return out;
}
// 1 = identical, around 0 = unrelated. Both inputs must already be normalized.
export function cosine(a, b) {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i] * b[i];
  return s;
}

/* ---------- head pose from the 5 points (for the guided scan) ---------- */
//  yaw:   nose offset from the middle of the eyes, in eye-widths (sign flips with turning direction)
//  pitch: where the nose sits between the eye line and the mouth line (drops when tilting the head up)
export function headPose(kps) {
  const [le, re, nose, lm, rm] = kps;
  const eyes = [(le[0] + re[0]) / 2, (le[1] + re[1]) / 2], mouth = [(lm[0] + rm[0]) / 2, (lm[1] + rm[1]) / 2];
  const eyeW = Math.hypot(re[0] - le[0], re[1] - le[1]) || 1;
  return { yaw: (nose[0] - eyes[0]) / eyeW, pitch: (nose[1] - eyes[1]) / ((mouth[1] - eyes[1]) || 1) };
}
