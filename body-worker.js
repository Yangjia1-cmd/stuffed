// Body worker: finds people with Google MediaPipe's object detector (EfficientDet-Lite0),
// so a locked player stays locked when their face is hidden (e.g. behind their own phone).
//   in:  { type: "init" } | { type: "detect", id, rgba: ArrayBuffer, w, h }
//   out: { type: "ready" } | { type: "error", message } | { type: "bodies", id, bodies: [{ class: "person", score, bbox: [x,y,w,h] }] }
const MP = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.2.3";
const MODEL = "https://storage.googleapis.com/mediapipe-models/object_detector/efficientdet_lite0/int8/1/efficientdet_lite0.tflite";
importScripts(MP + "/vision_bundle.js");   // defines self.Vision

let detector = null, ready = null;
async function init() {
  const files = await Vision.FilesetResolver.forVisionTasks(MP + "/wasm");
  detector = await Vision.ObjectDetector.createFromOptions(files, {
    baseOptions: { modelAssetPath: MODEL, delegate: "CPU" },
    runningMode: "IMAGE", scoreThreshold: 0.35, maxResults: 10, categoryAllowlist: ["person"],
  });
}

self.onmessage = async ({ data: m }) => {
  if (m.type === "init") {
    ready ||= init().then(() => true, (err) => { ready = null; self.postMessage({ type: "error", message: String(err?.message || err) }); return false; });
    if (await ready) self.postMessage({ type: "ready" });
    return;
  }
  if (m.type === "detect") {
    if (!(await ready)) return self.postMessage({ type: "bodies", id: m.id, bodies: [] });
    try {
      const img = new ImageData(new Uint8ClampedArray(m.rgba), m.w, m.h);
      const res = detector.detect(img);
      const bodies = res.detections.map((d) => {
        const b = d.boundingBox;
        return { class: "person", score: d.categories[0]?.score || 0, bbox: [b.originX, b.originY, b.width, b.height] };
      });
      self.postMessage({ type: "bodies", id: m.id, bodies });
    } catch (err) {
      self.postMessage({ type: "bodies", id: m.id, bodies: [], error: String(err?.message || err) });
    }
  }
};
