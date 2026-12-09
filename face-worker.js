// Face worker: finds faces and turns each into a 512-number fingerprint, off the main thread
// so the camera view never stutters. Runs ONNX Runtime Web (WebAssembly) with InsightFace models.
//   in:  { type: "init" }
//        { type: "detect", id, rgba: ArrayBuffer, w, h, size }   (size = detector input, multiple of 32)
//   out: { type: "ready" } | { type: "error", message }
//        { type: "faces", id, faces: [{ box: {x,y,width,height}, score, kps, pose, descriptor }] }
import * as ort from "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.1/dist/ort.wasm.min.mjs";
import { detInput, decodeDet, alignInput, normalize, headPose } from "./face-core.js?v=1";

ort.env.wasm.wasmPaths = "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.1/dist/";
ort.env.wasm.numThreads = 1;   // multithreading needs special page headers; one thread is plenty here
// The detector file declares a fixed 640 px output size; smaller inputs work fine but log a warning every frame.
ort.env.logLevel = "error";

let det = null, rec = null;
const MAX_EMBEDS = 3;          // fingerprints per frame (the biggest faces first)
const REUSE_MS = 700;          // a face that barely moved keeps its fingerprint this long
let cache = [];                // [{ box, descriptor, at }]

async function init() {
  const opts = { executionProviders: ["wasm"], graphOptimizationLevel: "all", logSeverityLevel: 3 };
  [det, rec] = await Promise.all([
    ort.InferenceSession.create(new URL("./models/det_500m.onnx", import.meta.url).href, opts),
    ort.InferenceSession.create(new URL("./models/w600k_mbf.onnx", import.meta.url).href, opts),
  ]);
  // warm up once so the first real frame isn't slow
  await det.run({ [det.inputNames[0]]: new ort.Tensor("float32", new Float32Array(3 * 320 * 320), [1, 3, 320, 320]) });
  await rec.run({ [rec.inputNames[0]]: new ort.Tensor("float32", new Float32Array(3 * 112 * 112), [1, 3, 112, 112]) });
}

const overlap = (a, b) => {
  const w = Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x));
  const h = Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y));
  const inter = w * h;
  return inter / (a.width * a.height + b.width * b.height - inter || 1);
};

// fresh: always compute new fingerprints (the face scan needs a new one for every pose)
async function detect({ rgba, w, h, size, fresh }) {
  const px = new Uint8Array(rgba);
  const { data, scale } = detInput(px, w, h, size);
  const out = await det.run({ [det.inputNames[0]]: new ort.Tensor("float32", data, [1, 3, size, size]) });
  const found = decodeDet(Object.values(out).map((t) => ({ data: t.data, dims: t.dims })), size, scale)
    .map((f) => ({ box: { x: f.x1, y: f.y1, width: f.x2 - f.x1, height: f.y2 - f.y1 }, score: f.score, kps: f.kps, pose: headPose(f.kps), descriptor: null }));

  const now = performance.now();
  cache = cache.filter((c) => now - c.at < REUSE_MS);
  let embeds = 0;
  for (const f of found.sort((a, b) => b.box.width - a.box.width)) {
    const hit = !fresh && cache.find((c) => overlap(c.box, f.box) > 0.6);
    if (hit) { f.descriptor = hit.descriptor; hit.box = f.box; continue; }
    if (embeds >= MAX_EMBEDS) continue;
    const r = await rec.run({ [rec.inputNames[0]]: new ort.Tensor("float32", alignInput(px, w, h, f.kps), [1, 3, 112, 112]) });
    f.descriptor = normalize(Object.values(r)[0].data);
    cache.push({ box: f.box, descriptor: f.descriptor, at: now });
    embeds++;
  }
  return found;
}

let ready = null;
self.onmessage = async ({ data: m }) => {
  if (m.type === "init") {
    ready ||= init().then(() => true, (err) => { ready = null; self.postMessage({ type: "error", message: String(err?.message || err) }); return false; });
    if (await ready) self.postMessage({ type: "ready" });
    return;
  }
  if (m.type === "detect") {
    if (!(await ready)) return self.postMessage({ type: "faces", id: m.id, faces: [] });
    try { self.postMessage({ type: "faces", id: m.id, faces: await detect(m) }); }
    catch (err) { self.postMessage({ type: "faces", id: m.id, faces: [], error: String(err?.message || err) }); }
  }
};
