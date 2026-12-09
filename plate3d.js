// Rotating 3D plate for the lobby hero (three.js).
// Pixel-art look: the scene is drawn at 1/PIXEL resolution and scaled up without smoothing,
// with flat "toon" colour bands and a thick dark outline around every object.
// Listens for:  ff:class  {detail: "meat"|"plant"|"carbs"}  -> swaps the food on the plate
//               ff:plate  {detail: plateId}                 -> swaps the plate style
//               ff:pause  {detail: boolean}                 -> stops/starts rotation
import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js";

// Plates for the Collection. `cost` = all-time coins needed to unlock.
// `blessing` = the passive effect the plate gives in battle (applied by the server).
export const PLATES = [
  { id: "porcelain",  name: "The Open Seat",     cost: 0,    body: "#f6f5f1", rim: "#d9d6cf", rough: 0.25, metal: 0,
    blessing: {
      name: "Second Serving",
      flavor: "A plate set for an unexpected guest. Its blessing promises that there is always room for one more, and another chance for you.",
      effect: "Health below 25% = 3 second shield",
    } },
  { id: "willow",     name: "The Wanderer's Offering", cost: 100, body: "#2f62b8", rim: "#ffffff", rough: 0.25, metal: 0,
    blessing: {
      name: "Fast Food",
      flavor: "A light dish carried by travelers and left behind after a shared meal. It represents generosity without attachment.",
      effect: "+10% faster attack cooldown",
    } },
  { id: "butcher",    name: "The Kilnward",      cost: 250,  body: "#8a3a24", rim: "#e0a24a", rough: 0.15, metal: 0.1,
    blessing: {
      name: "Guardie",
      flavor: "A ceremonial plate hardened in sacred fire. Its unbroken glaze represents shelter and endurance.",
      effect: "Health below 25% = 3 second shield. Shield heals health by 5% (does not stack)",
    } },
  { id: "terracotta", name: "The Iron Vow",      cost: 500,  body: "#c9cdd3", rim: "#a9afb8", rough: 0.45, metal: 0.3,
    blessing: {
      name: "The Anchoral",
      flavor: "A plate used when companions swear to stand together. Its weight represents a promise that cannot be moved.",
      effect: "Alliance gives 5% more health",
    } },
  { id: "golden",     name: "The Divided Threshold", cost: 1000, body: "#efe6d2", rim: "#b08a3e", rough: 0.3, metal: 0.25,
    dividers: true,
    blessing: {
      name: "Full Course",
      flavor: "Three portions offered as equals. It represents balance: no single ingredient carries the feast alone.",
      effect: "Melee and ranged attacks do the same damage for 10 seconds",
    } },
  { id: "midnight",   name: "The Hearthwell",    cost: 2000, body: "#f6e4cb", rim: "#d8742a", rough: 0.35, metal: 0.05,
    blessing: {
      name: "Soul Path",
      flavor: "Comfort, restoration and being welcomed.",
      effect: "Healing cooldown 1 second faster and 2% heals faster",
    } },
  { id: "harvest",    name: "The First Harvest", cost: 3500, body: "#f4f1e2", rim: "#6a9e3f", rough: 0.4, metal: 0,
    blessing: {
      name: "Fresh Start",
      flavor: "A plate carved for the first meal of a new season. It represents renewal after hardship.",
      effect: "Revives player to full health after death",
    } },
  { id: "unfinished", name: "The Unfinished Feast", cost: 5000, body: "#e4ddd0", rim: "#5b4a3a", rough: 0.5, metal: 0,
    broken: true,
    blessing: {
      name: "Last Bite",
      flavor: "A broken dish kept in use because its purpose is not yet fulfilled. It represents refusing to fall before your final act.",
      effect: "Below 25% health, attacks deal 50% more damage",
    } },
];
window.FF_PLATES = PLATES;


const PIXEL = 4;                 // one art pixel = 4 x 4 screen pixels
const OUTLINE = "#2b1f1b";       // dark brown outline, like hand-drawn pixel art
const OUTLINE_WIDTH = 0.05;      // how far the outline sticks out (scene units)

// three flat light bands (shadow, mid, lit) instead of smooth shading
const TOON_STEPS = (() => {
  const t = new THREE.DataTexture(new Uint8Array([70, 150, 255]), 3, 1, THREE.RedFormat);
  t.minFilter = t.magFilter = THREE.NearestFilter;
  t.needsUpdate = true;
  return t;
})();
const toon = (color) => new THREE.MeshToonMaterial({ color, gradientMap: TOON_STEPS });

// Outline pass: every object is drawn again, puffed out along its normals, back faces only,
// in solid dark brown. Drawn first, so the real object covers all but the rim.
const outlineMat = new THREE.ShaderMaterial({
  side: THREE.BackSide,
  uniforms: { color: { value: new THREE.Color(OUTLINE) }, width: { value: OUTLINE_WIDTH } },
  vertexShader: `
    uniform float width;
    void main() {
      vec4 mv = modelViewMatrix * vec4(position, 1.0);
      mv.xyz += normalize(normalMatrix * normal) * width;
      gl_Position = projectionMatrix * mv;
    }`,
  fragmentShader: `
    uniform vec3 color;
    void main() { gl_FragColor = vec4(color, 1.0); }`,
});

const host = document.getElementById("plate3d");
if (host) init(host);

function init(host) {
  const renderer = new THREE.WebGLRenderer({ antialias: false, alpha: true });
  renderer.setPixelRatio(1);              // we choose the (low) resolution ourselves in resize()
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.autoClear = false;             // two passes per frame: outlines, then colours
  renderer.domElement.style.imageRendering = "pixelated";
  host.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 50);
  camera.position.set(0, 2.6, 5.4);
  camera.lookAt(0, 0.1, 0);

  scene.add(new THREE.HemisphereLight(0xffffff, 0xb9b2a6, 1.1));
  const sun = new THREE.DirectionalLight(0xffffff, 2.6);
  sun.position.set(2.5, 5, 3);
  scene.add(sun);
  const fill = new THREE.DirectionalLight(0xfff2e0, 0.4);
  fill.position.set(-3, 2, -2);
  scene.add(fill);

  // the spinning group: plate + food
  const spin = new THREE.Group();
  const tilt = new THREE.Group();
  tilt.rotation.x = 0.18;
  tilt.add(spin);
  scene.add(tilt);

  // flat pixel shadow under the plate (doesn't spin)
  const shadow = new THREE.Mesh(new THREE.CircleGeometry(1.55, 40), new THREE.MeshBasicMaterial({ color: "#c9ccd2" }));
  shadow.rotation.x = -Math.PI / 2; shadow.position.y = -0.02; shadow.scale.set(1, 0.9, 1);
  tilt.add(shadow);

  /* ---------- plate ---------- */
  // Profile (radius, height) revolved around the Y axis: foot -> well -> rim -> lip -> back inside.
  const profile = [
    [0.0, 0.0], [0.85, 0.0], [0.92, 0.04], [1.0, 0.06], [1.3, 0.2], [1.52, 0.26], [1.56, 0.29],
    [1.52, 0.31], [1.3, 0.25], [1.02, 0.13], [0.9, 0.09], [0.0, 0.09],
  ].map(([r, h]) => new THREE.Vector2(r, h));
  const plateMat = new THREE.MeshToonMaterial({ side: THREE.DoubleSide, gradientMap: TOON_STEPS });
  const plate = new THREE.Mesh(new THREE.LatheGeometry(profile, 96), plateMat);
  const GAP = 0.55;   // missing wedge (radians) on The Unfinished Feast
  const wholeGeo = plate.geometry, brokenGeo = new THREE.LatheGeometry(profile, 96, GAP / 2, Math.PI * 2 - GAP);
  spin.add(plate);

  const rimMat = new THREE.MeshToonMaterial({ gradientMap: TOON_STEPS });
  const rim = new THREE.Mesh(new THREE.TorusGeometry(1.43, 0.025, 12, 128), rimMat);
  rim.rotation.x = Math.PI / 2;
  rim.position.y = 0.285;
  spin.add(rim);
  const rim2 = new THREE.Mesh(new THREE.TorusGeometry(1.1, 0.012, 8, 128), rimMat);
  const rimGeos = [rim.geometry, rim2.geometry];
  const rimBroken = [new THREE.TorusGeometry(1.43, 0.025, 12, 128, Math.PI * 2 - GAP), new THREE.TorusGeometry(1.1, 0.012, 8, 128, Math.PI * 2 - GAP)];
  rim2.rotation.x = Math.PI / 2;
  rim2.position.y = 0.17;
  spin.add(rim2);

  // three raised walls that split the plate into equal portions (The Divided Threshold)
  const dividers = new THREE.Group();
  for (let i = 0; i < 3; i++) {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.06, 0.04), rimMat);
    wall.position.set(0.5, 0.11, 0);
    const arm = new THREE.Group(); arm.rotation.y = (i * Math.PI * 2) / 3 + Math.PI / 6; arm.add(wall);
    dividers.add(arm);
  }
  spin.add(dividers);

  function setPlate(id) {
    const p = PLATES.find((x) => x.id === id) || PLATES[0];
    const was = dividers.visible;
    dividers.visible = !!p.dividers;
    plate.geometry = p.broken ? brokenGeo : wholeGeo;
    rim.geometry = p.broken ? rimBroken[0] : rimGeos[0];
    rim2.geometry = p.broken ? rimBroken[1] : rimGeos[1];
    // line the rings' gap up with the plate's (torus arcs start at +x; the plate gap faces +z)
    rim.rotation.z = rim2.rotation.z = p.broken ? Math.PI / 2 + GAP / 2 : 0;
    if (was !== dividers.visible && currentCls) setFood(currentCls);
    plateMat.color.set(p.body);
    rimMat.color.set(p.rim);
  }

  /* ---------- food ---------- */
  const mat = (color) => toon(color);   // flat-banded colours for every food
  const food = new THREE.Group();
  food.position.y = 0.09;
  spin.add(food);

  function drumstick() {
    const g = new THREE.Group();
    const meat = new THREE.Mesh(new THREE.SphereGeometry(0.22, 24, 16), mat("#9b4f27", 0.5));
    meat.scale.set(1.5, 0.9, 1);
    const bone = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.42, 12), mat("#f3ead8", 0.4));
    bone.rotation.z = Math.PI / 2; bone.position.x = 0.45;
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.07, 12, 10), mat("#f3ead8", 0.4));
    knob.position.x = 0.67;
    g.add(meat, bone, knob);
    return g;
  }
  function steak() {
    const s = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.45, 0.12, 28), mat("#7a2e1d", 0.55));
    s.scale.set(1.3, 1, 0.85);
    return s;
  }
  function broccoli() {
    const g = new THREE.Group();
    const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.09, 0.3, 10), mat("#9fcf6a"));
    stalk.position.y = 0.15; g.add(stalk);
    const crown = mat("#2f7d32", 0.8);
    [[0, 0.36, 0], [0.12, 0.32, 0.05], [-0.11, 0.32, 0.06], [0.03, 0.31, -0.12], [0, 0.42, 0.04]].forEach(([x, y, z]) => {
      const b = new THREE.Mesh(new THREE.SphereGeometry(0.12, 14, 10), crown); b.position.set(x, y, z); g.add(b);
    });
    return g;
  }
  function carrot() {
    const c = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.6, 16), mat("#f07d1f", 0.5));
    c.rotation.z = Math.PI / 2; c.position.y = 0.09;
    return c;
  }
  function tomato() {
    const t = new THREE.Mesh(new THREE.SphereGeometry(0.17, 20, 14), mat("#e0362b", 0.3));
    t.scale.y = 0.85; t.position.y = 0.14;
    return t;
  }
  // a slice of layer cake with frosting and a strawberry (the Sugarmancer's dessert plate)
  function cake() {
    const g = new THREE.Group(), wedge = Math.PI / 3;
    const sponge = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.2, 24, 1, false, 0, wedge), mat("#f1d7a6", 0.7));
    sponge.position.y = 0.1;
    const jam = new THREE.Mesh(new THREE.CylinderGeometry(0.341, 0.341, 0.03, 24, 1, false, 0, wedge), mat("#c8324a", 0.4));
    jam.position.y = 0.1;
    const frosting = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 0.05, 24, 1, false, 0, wedge), mat("#fff4f8", 0.35));
    frosting.position.y = 0.225;
    const berry = new THREE.Mesh(new THREE.SphereGeometry(0.06, 14, 10), mat("#e0362b", 0.3));
    berry.scale.y = 1.2;
    berry.position.set(Math.sin(wedge / 2) * 0.22, 0.3, Math.cos(wedge / 2) * 0.22);
    g.add(sponge, jam, frosting, berry);
    g.position.set(-0.12, 0, -0.18);   // centre the wedge on its spot
    return g;
  }
  function croissant() {
    const c = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.09, 12, 24, Math.PI * 1.2), mat("#e0a649", 0.6));
    c.rotation.x = -Math.PI / 2; c.position.y = 0.09;
    return c;
  }
  function donut() {
    const g = new THREE.Group();
    const d = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.09, 14, 28), mat("#d79a55", 0.6));
    const icing = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.07, 14, 28), mat("#f39ac0", 0.35));
    icing.position.z = 0.03;
    g.add(d, icing);
    g.rotation.x = -Math.PI / 2; g.position.y = 0.09;
    return g;
  }

  const MEALS = {
    meat:  () => [[drumstick(), -0.35, 0.25, 0.4], [drumstick(), 0.2, -0.35, 2.4], [steak(), 0.25, 0.35, 0.3], [broccoli(), -0.5, -0.3, 0.5]],
    plant: () => [[broccoli(), -0.35, -0.1, 0], [broccoli(), 0.05, -0.45, 1], [carrot(), 0.35, 0.3, 0.6], [tomato(), -0.15, 0.45, 0], [tomato(), 0.45, -0.15, 0]],
    // the Sugarmancer: desserts (plus a broccoli, like every plate)
    carbs: () => [[cake(), -0.1, -0.3, 0.3], [croissant(), 0.35, 0.3, 2], [donut(), -0.35, 0.4, 0], [broccoli(), 0.45, -0.3, 0.8]],
  };
  let currentCls = null;
  function setFood(cls) {
    currentCls = cls;
    food.clear();
    (MEALS[cls] || MEALS.meat)().forEach(([obj, x, z, rot], i) => {
      const holder = new THREE.Group();
      if (dividers.visible) {
        // divided plate: one portion per section (walls at 30/150/270 deg, sections centred between them)
        const a = Math.PI / 6 + Math.PI / 3 + (i % 3) * (Math.PI * 2) / 3, r = i < 3 ? 0.55 : 0.85;
        const b = a + (i < 3 ? 0 : 0.35);
        x = Math.cos(b) * r; z = -Math.sin(b) * r;
        obj.scale.multiplyScalar(0.85);
      }
      holder.add(obj); holder.position.set(x, 0, z); holder.rotation.y = rot;
      food.add(holder);
    });
    pop = 1;
  }

  /* ---------- interaction + loop ---------- */
  let paused = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let dragging = false, lastX = 0, velocity = 0, pop = 0;
  const el = renderer.domElement;
  el.style.touchAction = "pan-y";
  el.addEventListener("pointerdown", (e) => { dragging = true; lastX = e.clientX; el.setPointerCapture(e.pointerId); });
  el.addEventListener("pointermove", (e) => { if (!dragging) return; const dx = e.clientX - lastX; lastX = e.clientX; spin.rotation.y += dx * 0.012; velocity = dx * 0.012; });
  el.addEventListener("pointerup", () => { dragging = false; });
  el.addEventListener("pointercancel", () => { dragging = false; });

  addEventListener("ff:class", (e) => setFood(e.detail));
  addEventListener("ff:plate", (e) => setPlate(e.detail));
  addEventListener("ff:pause", (e) => { paused = e.detail; });

  function resize() {
    const w = host.clientWidth, h = host.clientHeight;
    if (!w || !h) return;
    // draw small, let the browser scale it up with hard pixel edges (CSS keeps the canvas full size)
    renderer.setSize(Math.max(1, Math.round(w / PIXEL)), Math.max(1, Math.round(h / PIXEL)), false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  new ResizeObserver(resize).observe(host);
  resize();

  const lobby = document.getElementById("lobby");
  let last = performance.now();
  renderer.setAnimationLoop((now) => {
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    if (lobby?.hidden) return;                       // don't draw while a game is running
    if (!dragging) {
      if (!paused) spin.rotation.y += dt * 0.55;
      spin.rotation.y += velocity; velocity *= 0.92;
    }
    tilt.position.y = paused ? 0 : Math.sin(now / 900) * 0.05;
    if (pop > 0) { pop = Math.max(0, pop - dt * 3); const s = 1 + Math.sin(pop * Math.PI) * 0.15; food.scale.set(s, s, s); }
    // pass 1: dark outlines (the shadow disc is hidden for this pass)
    renderer.clear();
    shadow.visible = false;
    scene.overrideMaterial = outlineMat;
    renderer.render(scene, camera);
    // pass 2: the real colours on top
    shadow.visible = true;
    scene.overrideMaterial = null;
    renderer.render(scene, camera);
  });

  setPlate(localStorage.getItem("foodfight.plate") || "porcelain");
  setFood(document.querySelector("input[name=cls]:checked")?.value || "meat");
}
