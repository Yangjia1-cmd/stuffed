// Food worker: counts the food on your real plate during the loadout.
//   - Google MediaPipe object detector (EfficientDet-Lite2) for the foods it knows:
//     apple, banana, orange, broccoli, carrot, hot dog, sandwich, pizza, donut, cake
//   - food-core.js for blueberries, yellow and white cheese, dried orange, bread and Oreos, which MediaPipe has no class for
//   in:  { type: "init" } | { type: "detect", id, rgba: ArrayBuffer, w, h }
//   out: { type: "ready" } | { type: "error", message } | { type: "foods", id, foods: [{ label, score, bbox: [x,y,w,h] }] }
const MP = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.2.3";
const MODEL = "https://storage.googleapis.com/mediapipe-models/object_detector/efficientdet_lite2/int8/1/efficientdet_lite2.tflite";
const FOODS = ["apple", "banana", "orange", "broccoli", "carrot", "hot dog", "sandwich", "pizza", "donut", "cake"];
importScripts(MP + "/vision_bundle.js", "food-core.js?v=3");   // self.Vision, self.FoodCore

let detector = null, ready = null;
async function init() {
  const files = await Vision.FilesetResolver.forVisionTasks(MP + "/wasm");
  detector = await Vision.ObjectDetector.createFromOptions(files, {
    baseOptions: { modelAssetPath: MODEL, delegate: "CPU" },
    runningMode: "IMAGE", scoreThreshold: 0.3, maxResults: 25, categoryAllowlist: FOODS,
  });
}

const overlap = (a, b) => {
  const x = Math.max(0, Math.min(a[0] + a[2], b[0] + b[2]) - Math.max(a[0], b[0]));
  const y = Math.max(0, Math.min(a[1] + a[3], b[1] + b[3]) - Math.max(a[1], b[1]));
  return (x * y) / Math.min(a[2] * a[3], b[2] * b[3]);   // share of the smaller box covered
};

self.onmessage = async ({ data: m }) => {
  if (m.type === "init") {
    ready ||= init().then(() => true, (err) => { ready = null; self.postMessage({ type: "error", message: String(err?.message || err) }); return false; });
    if (await ready) self.postMessage({ type: "ready" });
    return;
  }
  if (m.type === "detect") {
    if (!(await ready)) return self.postMessage({ type: "foods", id: m.id, foods: [] });
    try {
      const px = new Uint8ClampedArray(m.rgba);
      const own = FoodCore.findPlateFoods(px, m.w, m.h);
      const res = detector.detect(new ImageData(px, m.w, m.h));
      const found = res.detections.map((d) => {
        const b = d.boundingBox;
        return { label: d.categories[0]?.categoryName, score: d.categories[0]?.score || 0, bbox: [b.originX, b.originY, b.width, b.height] };
      })
        // MediaPipe guesses a similar food for the ones it doesn't know (bread = sandwich or donut,
        // cheese = cake or orange): our own finder wins there
        .filter((f) => f.label && !own.some((c) => overlap(c.bbox, f.bbox) > 0.5))
        // two boxes on the same item: keep the more confident one
        .sort((a, b) => b.score - a.score)
        .filter((f, i, all) => !all.slice(0, i).some((g) => g.label === f.label && overlap(g.bbox, f.bbox) > 0.6));
      self.postMessage({ type: "foods", id: m.id, foods: [...own, ...found] });
    } catch (err) {
      self.postMessage({ type: "foods", id: m.id, foods: [], error: String(err?.message || err) });
    }
  }
};
