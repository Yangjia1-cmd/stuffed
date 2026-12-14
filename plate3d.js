// Rotating 3D plate for the lobby hero (three.js).
// Pixel-art look: the scene is drawn at 1/PIXEL resolution and scaled up without smoothing,
// with flat "toon" colour bands and a thick dark outline around every object.
// Listens for:  ff:class  {detail: "meat"|"plant"|"carbs"}  -> swaps the food on the plate
//                                                            (plates in PLATE_MENUS keep their own food)
//               ff:plate  {detail: plateId}                 -> swaps the plate style
//               ff:pause  {detail: boolean}                 -> stops/starts rotation
import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js";

// Plates for the Collection. Everyone can use every plate.
// `foods` = what is on the plate (same as the laser-cut plate and PLATE_MENUS below).
// `blessing` = the passive effect the plate gives in battle (applied by the server).
export const PLATES = [
  { id: "porcelain", foods: "Ramen, onigiri, drumstick, apple, sushi, steak, pizza, cookie, egg",  name: "The Open Seat",     body: "#f6f5f1", rim: "#d9d6cf", rough: 0.25, metal: 0,
    blessing: {
      name: "Second Serving",
      flavor: "A plate set for an unexpected guest. Its blessing promises that there is always room for one more, and another chance for you.",
      effect: "Health below 25% = 3 second shield",
    } },
  { id: "willow", foods: "Ramen, onigiri, sushi, egg",     name: "The Wanderer's Offering", body: "#2f62b8", rim: "#ffffff", rough: 0.25, metal: 0,
    blessing: {
      name: "Fast Food",
      flavor: "A light dish carried by travelers and left behind after a shared meal. It represents generosity without attachment.",
      effect: "+10% faster attack cooldown",
    } },
  { id: "butcher", foods: "Cookies, donuts, cupcake",    name: "The Kilnward",      body: "#8a3a24", rim: "#e0a24a", rough: 0.15, metal: 0.1,
    blessing: {
      name: "Guardie",
      flavor: "A ceremonial plate hardened in sacred fire. Its unbroken glaze represents shelter and endurance.",
      effect: "Health below 25% = 3 second shield. Shield heals health by 5% (does not stack)",
    } },
  { id: "terracotta", foods: "Burger, pizza, drumstick", name: "The Iron Vow",      body: "#c9cdd3", rim: "#a9afb8", rough: 0.45, metal: 0.3,
    blessing: {
      name: "The Anchoral",
      flavor: "A plate used when companions swear to stand together. Its weight represents a promise that cannot be moved.",
      effect: "Alliance gives 5% more health",
    } },
  { id: "golden", foods: "Apple, carrot, watermelon",     name: "The Divided Threshold", body: "#efe6d2", rim: "#b08a3e", rough: 0.3, metal: 0.25,
    dividers: true,
    blessing: {
      name: "Full Course",
      flavor: "Three portions offered as equals. It represents balance: no single ingredient carries the feast alone.",
      effect: "Melee and ranged attacks do the same damage for 10 seconds",
    } },
  { id: "midnight", foods: "Steak, drumstick, carrot, burger",   name: "The Hearthwell",    body: "#f6e4cb", rim: "#d8742a", rough: 0.35, metal: 0.05,
    blessing: {
      name: "Soul Path",
      flavor: "Comfort, restoration and being welcomed.",
      effect: "Healing cooldown 1 second faster and 2% heals faster",
    } },
  { id: "harvest", foods: "Egg, cupcake, apple, donut",    name: "The First Harvest", body: "#f4f1e2", rim: "#6a9e3f", rough: 0.4, metal: 0,
    blessing: {
      name: "Fresh Start",
      flavor: "A plate carved for the first meal of a new season. It represents renewal after hardship.",
      effect: "Revives player to full health after death",
    } },
  { id: "unfinished", foods: "Onigiri, watermelon, drumstick, cupcake", name: "The Unfinished Feast", body: "#e4ddd0", rim: "#5b4a3a", rough: 0.5, metal: 0,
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
    attribute vec3 hull;   // see closedOutline(); zero on objects that don't have it
    void main() {
      vec3 n = dot(hull, hull) > 0.0 ? hull : normal;
      vec4 mv = modelViewMatrix * vec4(position, 1.0);
      mv.xyz += normalize(normalMatrix * n) * width;
      gl_Position = projectionMatrix * mv;
    }`,
  fragmentShader: `
    uniform vec3 color;
    void main() { gl_FragColor = vec4(color, 1.0); }`,
});

// Plates with their own food: the foods of design 8 in lasterplate.html.
// A plate listed here always shows this food; a plate that isn't listed shows the chosen class's food.
const PLATE_MENUS = {
  porcelain: "fullMenu",   // The Open Seat = 8.1 "Full menu"
  willow: "japaneseSet",   // The Wanderer's Offering = 8.2 "Japanese set"
  butcher: "sweetTooth",   // The Kilnward = 8.3 "Sweet tooth"
  terracotta: "fastFood",  // The Iron Vow = 8.4 "Fast food"
  golden: "garden",        // The Divided Threshold = 8.5 "Garden"
  midnight: "steakhouse",  // The Hearthwell = 8.6 "Steakhouse"
  harvest: "breakfast",    // The First Harvest = 8.7 "Breakfast"
  unfinished: "picnic",    // The Unfinished Feast = 8.8 "Picnic"
};

// Sharp-edged shapes (boxes, discs) have split normals at their edges, which tears holes in the outline.
// This stores one averaged direction per corner, so the outline stays closed all the way round.
function closedOutline(geo) {
  const p = geo.attributes.position, n = geo.attributes.normal, sum = new Map(), keys = [];
  for (let i = 0; i < p.count; i++) {
    const k = [p.getX(i), p.getY(i), p.getZ(i)].map((v) => Math.round(v * 1e4)).join();
    keys.push(k);
    if (!sum.has(k)) sum.set(k, new Map());
    const v = [n.getX(i), n.getY(i), n.getZ(i)];
    sum.get(k).set(v.map((c) => c.toFixed(2)).join(), v);   // each face direction counts once
  }
  const out = [];
  for (const k of keys) { const t = [0, 0, 0]; for (const v of sum.get(k).values()) v.forEach((c, i) => { t[i] += c; }); out.push(...t); }
  geo.setAttribute("hull", new THREE.Float32BufferAttribute(out, 3));
  return geo;
}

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

  let menu = null;   // the current plate's own meal, if it has one
  let plateId = null;
  function setPlate(id) {
    plateId = id;
    const oldMenu = menu;
    menu = PLATE_MENUS[id] || null;
    const p = PLATES.find((x) => x.id === id) || PLATES[0];
    const was = dividers.visible;
    dividers.visible = !!p.dividers;
    plate.geometry = p.broken ? brokenGeo : wholeGeo;
    rim.geometry = p.broken ? rimBroken[0] : rimGeos[0];
    rim2.geometry = p.broken ? rimBroken[1] : rimGeos[1];
    // line the rings' gap up with the plate's (torus arcs start at +x; the plate gap faces +z)
    rim.rotation.z = rim2.rotation.z = p.broken ? Math.PI / 2 + GAP / 2 : 0;
    if ((was !== dividers.visible || menu !== oldMenu) && currentCls) setFood(currentCls);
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

  // ---- the foods of plates 8.1-8.8 that the class meals don't have ----
  const part = (g, geo, color, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(closedOutline(geo), mat(color)); m.position.set(x, y, z); g.add(m); return m; };
  function ramen() {
    const g = new THREE.Group();
    part(g, new THREE.CylinderGeometry(0.34, 0.19, 0.26, 24), "#d8392f", 0, 0.13);        // bowl
    part(g, new THREE.CylinderGeometry(0.29, 0.29, 0.03, 24), "#f6c445", 0, 0.265);       // noodles
    part(g, new THREE.SphereGeometry(0.1, 14, 10), "#ffffff", -0.12, 0.28, 0.08).scale.y = 0.6;   // egg
    part(g, new THREE.SphereGeometry(0.055, 12, 8), "#f59a23", -0.12, 0.33, 0.08);
    part(g, new THREE.BoxGeometry(0.1, 0.05, 0.1), "#4f9d3a", 0.1, 0.29, 0.12);           // greens
    for (const z of [-0.12, -0.02]) part(g, new THREE.CylinderGeometry(0.022, 0.022, 0.42, 6), "#e0a860", 0.2, 0.38, z).rotation.z = -0.9;   // chopsticks
    return g;
  }
  function onigiri() {
    const g = new THREE.Group();
    const rice = part(g, new THREE.CylinderGeometry(0.3, 0.3, 0.2, 3), "#ffffff", 0, 0.15);
    rice.rotation.x = -Math.PI / 2;                                                       // stands up, point at the top
    part(g, new THREE.BoxGeometry(0.2, 0.2, 0.23), "#24402f", 0, 0.1);                 // nori
    return g;
  }
  function friedEgg() {
    const g = new THREE.Group();
    for (const [x, z, r] of [[0, 0, 0.25], [0.12, 0.08, 0.2], [-0.12, 0.06, 0.18]]) part(g, new THREE.CylinderGeometry(r, r, 0.05, 20), "#ffffff", x, 0.03, z);
    part(g, new THREE.SphereGeometry(0.12, 16, 10), "#ffb81f", 0, 0.06).scale.y = 0.7;    // yolk
    return g;
  }
  function cookie() {
    const g = new THREE.Group();
    part(g, new THREE.CylinderGeometry(0.25, 0.26, 0.08, 22), "#d99a4e", 0, 0.04);
    for (const [x, z] of [[0, 0], [0.13, 0.06], [-0.12, 0.09], [0.05, -0.15], [-0.11, -0.1]]) part(g, new THREE.BoxGeometry(0.065, 0.04, 0.065), "#5b3218", x, 0.085, z);   // chips
    return g;
  }
  function sushi() {
    const g = new THREE.Group();
    part(g, new THREE.BoxGeometry(0.46, 0.14, 0.24), "#ffffff", 0, 0.07);                 // rice
    part(g, new THREE.BoxGeometry(0.52, 0.09, 0.28), "#ff8552", 0, 0.185);                // fish
    part(g, new THREE.BoxGeometry(0.1, 0.25, 0.3), "#24402f", 0, 0.125);                  // nori band
    return g;
  }
  function pizza() {
    const g = new THREE.Group(), wedge = Math.PI / 3.4;
    const slice = (r, h, color, y, r0) => part(g, new THREE.CylinderGeometry(r, r, h, 12, 1, false, -wedge / 2, wedge), color, 0, y, r0);
    slice(0.6, 0.06, "#c98238", 0.03, -0.35);                                             // crust
    slice(0.51, 0.04, "#ffc93c", 0.06, -0.35);                                            // cheese
    for (const [x, z] of [[-0.1, 0.06], [0.11, 0.04], [0, -0.1]]) part(g, new THREE.CylinderGeometry(0.06, 0.06, 0.03, 12), "#d63a2b", x, 0.09, z);   // pepperoni
    return g;
  }
  function apple() {
    const g = new THREE.Group();
    part(g, new THREE.SphereGeometry(0.2, 20, 14), "#e0322b", 0, 0.18).scale.y = 0.92;
    part(g, new THREE.CylinderGeometry(0.022, 0.022, 0.14, 6), "#6b4226", 0, 0.41);       // stem
    const leaf = part(g, new THREE.SphereGeometry(0.08, 10, 8), "#5fae3c", 0.09, 0.42); leaf.scale.set(1.2, 0.5, 0.7);
    return g;
  }
  function cupcake() {
    const g = new THREE.Group();
    part(g, new THREE.CylinderGeometry(0.21, 0.15, 0.2, 18), "#4fa3c7", 0, 0.1);          // wrapper
    part(g, new THREE.SphereGeometry(0.25, 18, 12), "#ffd3e4", 0, 0.25).scale.y = 0.55;   // frosting, two swirls
    part(g, new THREE.SphereGeometry(0.16, 16, 10), "#ffd3e4", 0, 0.37).scale.y = 0.65;
    part(g, new THREE.SphereGeometry(0.07, 12, 8), "#d8232f", 0, 0.5);                    // cherry
    return g;
  }
  function burger() {
    const g = new THREE.Group();
    part(g, new THREE.CylinderGeometry(0.27, 0.24, 0.09, 20), "#e0a04c", 0, 0.045);       // bottom bun
    part(g, new THREE.CylinderGeometry(0.29, 0.29, 0.08, 20), "#6b3320", 0, 0.13);        // patty
    part(g, new THREE.BoxGeometry(0.42, 0.03, 0.42), "#ffc93c", 0, 0.18);                 // cheese
    part(g, new THREE.CylinderGeometry(0.31, 0.31, 0.04, 14), "#5fae3c", 0, 0.21);        // lettuce
    part(g, new THREE.SphereGeometry(0.28, 20, 8, 0, Math.PI * 2, 0, Math.PI / 2), "#e0a04c", 0, 0.23).scale.y = 0.75;   // top bun
    for (const [x, y, z] of [[0, 0.44, 0], [0.13, 0.41, 0.06], [-0.11, 0.41, 0.1], [0.03, 0.41, -0.14], [-0.14, 0.4, -0.06]]) part(g, new THREE.BoxGeometry(0.04, 0.03, 0.04), "#fff1cf", x, y, z);   // sesame
    return g;
  }
  function watermelon() {   // half a slice standing on its rind, flat side up
    const g = new THREE.Group(), R = 0.36;
    const half = (r, depth, color, y) => {
      const shape = new THREE.Shape(); shape.absarc(0, 0, r, Math.PI, Math.PI * 2, false); shape.closePath();
      part(g, new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 18 }), color, 0, y, -depth / 2);
    };
    half(R, 0.16, "#3f8f3a", R); half(R - 0.05, 0.175, "#e9f5c9", R + 0.004); half(R - 0.08, 0.19, "#f0433f", R + 0.008);   // rind, white, flesh
    for (const [x, y] of [[-0.14, 0.27], [0, 0.29], [0.14, 0.27], [-0.07, 0.18], [0.07, 0.18]]) part(g, new THREE.BoxGeometry(0.035, 0.045, 0.21), "#2b1f1b", x, y);   // seeds
    return g;
  }
  function leafyCarrot() {
    const g = new THREE.Group(), root = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.58, 16), mat("#f07d1f"));
    root.rotation.z = Math.PI / 2; root.position.y = 0.12; g.add(root);
    for (const a of [-0.5, 0, 0.5]) {
      const leaf = part(g, new THREE.SphereGeometry(0.13, 10, 8), "#4f9d3a", 0.29 + Math.cos(a) * 0.11, 0.13, Math.sin(a) * 0.16);
      leaf.scale.set(1, 0.45, 0.4); leaf.rotation.y = -a;
    }
    return g;
  }
  function grilledSteak() {
    const g = new THREE.Group(); g.add(steak());
    for (const x of [-0.26, 0, 0.26]) part(g, new THREE.BoxGeometry(0.06, 0.03, 0.42), "#3f150c", x, 0.065).rotation.y = 0.4;   // grill marks
    return g;
  }
  const sized = (obj, k, y = 0) => { obj.scale.multiplyScalar(k); obj.position.y = y; return obj; };

  const MEALS = {
    // The Open Seat: every food on plate 8.1, ramen in the middle and the rest round it in 8.1's order
    fullMenu: () => [[sized(ramen(), 0.85), 0], [onigiri(), 1], [sized(drumstick(), 0.56, 0.12), 2], [apple(), 3], [sushi(), 4],
      [sized(steak(), 0.56, 0.09), 5], [sized(pizza(), 1.15, 0.04), 6], [sized(cookie(), 1, 0.04), 7], [sized(friedEgg(), 1, 0.04), 8]]
      .map(([obj, i]) => { const a = Math.PI / 2 + ((i - 1) * Math.PI) / 4, r = i ? 0.86 : 0; return [obj, Math.cos(a) * r, Math.sin(a) * r, i ? Math.PI / 2 - a : 0]; }),
    // The Wanderer's Offering: ramen, onigiri, sushi, egg
    japaneseSet: () => [[sized(ramen(), 1.35), -0.3, -0.35, 0], [sized(onigiri(), 1.3), -0.35, 0.5, -0.4],
      [sized(sushi(), 1.3), 0.5, -0.3, 0.5], [sized(friedEgg(), 1.3, 0.04), 0.42, 0.45, 0]],
    // The Kilnward: cookies, donuts and a cupcake
    sweetTooth: () => [[sized(cupcake(), 1.35), 0, -0.1, 0], [sized(cookie(), 1.25, 0.04), -0.6, 0.35, 0], [sized(donut(), 1.25, 0.12), 0.2, 0.66, 0],
      [sized(cookie(), 1.25, 0.04), 0.6, -0.4, 1], [sized(donut(), 1.25, 0.12), -0.45, -0.6, 0]],
    // The Iron Vow: burger, pizza, drumstick
    fastFood: () => [[sized(burger(), 1.35), -0.4, -0.2, 0], [sized(pizza(), 1.3, 0.04), 0.5, -0.2, -0.5], [sized(drumstick(), 0.85, 0.18), 0, 0.6, 0.2]],
    // The Divided Threshold: one food per section (setFood places them)
    garden: () => [[sized(apple(), 1.5), 0, 0, 0], [sized(leafyCarrot(), 1.2), 0, 0, 5.24], [sized(watermelon(), 1.3), 0, 0, 0]],
    // The Hearthwell: steak, drumstick, carrot, burger
    steakhouse: () => [[sized(grilledSteak(), 0.85, 0.09), 0.35, 0.45, 0.2], [sized(burger(), 1.2), -0.45, -0.35, 0],
      [sized(drumstick(), 0.75, 0.16), 0.3, -0.5, 0.3], [sized(leafyCarrot(), 1), -0.5, 0.4, 0.5]],
    // The First Harvest: egg, cupcake, apple, donut
    breakfast: () => [[sized(friedEgg(), 1.35, 0.04), -0.35, 0.45, 0], [sized(cupcake(), 1.25), -0.4, -0.4, 0],
      [sized(apple(), 1.35), 0.45, -0.4, 0], [sized(donut(), 1.3, 0.12), 0.45, 0.4, 0]],
    // The Unfinished Feast: onigiri, watermelon, drumstick, cupcake (kept clear of the missing wedge at the front)
    picnic: () => [[sized(onigiri(), 1.25), -0.55, 0.25, -0.3], [sized(watermelon(), 1.15), 0.35, -0.5, 0.2],
      [sized(drumstick(), 0.7, 0.15), 0.5, 0.25, -0.4], [sized(cupcake(), 1.2), -0.4, -0.5, 0]],
    meat:  () => [[drumstick(), -0.35, 0.25, 0.4], [drumstick(), 0.2, -0.35, 2.4], [steak(), 0.25, 0.35, 0.3], [broccoli(), -0.5, -0.3, 0.5]],
    plant: () => [[broccoli(), -0.35, -0.1, 0], [broccoli(), 0.05, -0.45, 1], [carrot(), 0.35, 0.3, 0.6], [tomato(), -0.15, 0.45, 0], [tomato(), 0.45, -0.15, 0]],
    // the Sugarmancer: desserts (plus a broccoli, like every plate)
    carbs: () => [[cake(), -0.1, -0.3, 0.3], [croissant(), 0.35, 0.3, 2], [donut(), -0.35, 0.4, 0], [broccoli(), 0.45, -0.3, 0.8]],
  };
  let currentCls = null;
  function setFood(cls) {
    currentCls = cls;
    food.clear();
    (MEALS[menu] || MEALS[cls] || MEALS.meat)().forEach(([obj, x, z, rot], i) => {
      const holder = new THREE.Group();
      if (dividers.visible) {
        // divided plate: one portion per section (walls at 30/150/270 deg, sections centred between them)
        const a = Math.PI / 6 + Math.PI / 3 + (i % 3) * (Math.PI * 2) / 3, r = menu ? 0.68 : i < 3 ? 0.55 : 0.85;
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

  // pass 1: dark outlines (without the shadow disc), pass 2: the real colours on top
  function drawOutlined(withShadow = true) {
    shadow.visible = false;
    scene.overrideMaterial = outlineMat;
    renderer.render(scene, camera);
    shadow.visible = withShadow;
    scene.overrideMaterial = null;
    renderer.render(scene, camera);
  }

  // A still picture of every plate with its food (for the "Which plate did you get?" screen).
  // Draws each one with this same renderer, then puts the lobby plate back as it was.
  let pictures = null;
  window.FF_PLATE_PICTURES = () => {
    if (pictures) return pictures;
    const was = { id: plateId, cls: currentCls, turn: spin.rotation.y, y: tilt.position.y, w: el.width, h: el.height, aspect: camera.aspect };
    const pics = {};
    renderer.setSize(120, 120, false);
    camera.aspect = 1; camera.updateProjectionMatrix();
    spin.rotation.y = 0; tilt.position.y = 0; food.scale.set(1, 1, 1);
    for (const p of PLATES) {
      setPlate(p.id); setFood(currentCls);
      drawFrame();
      pics[p.id] = el.toDataURL();   // read back right after drawing, before the browser clears it
    }
    renderer.setSize(was.w, was.h, false);
    camera.aspect = was.aspect; camera.updateProjectionMatrix();
    spin.rotation.y = was.turn; tilt.position.y = was.y;
    setPlate(was.id); setFood(was.cls);
    return (pictures = pics);
  };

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
    drawFrame();
  });

  function drawFrame() {
    renderer.clear();
    if (menu) {
      // full plate of food: draw the plate first, then the food on top of it, so the plate's surface
      // never covers the food's outlines (white food on a white plate needs them all the way round)
      food.visible = false;
      drawOutlined();
      food.visible = true;
      renderer.clearDepth();
      const under = [plate, rim, rim2, dividers].filter((o) => o.visible);
      under.forEach((o) => { o.visible = false; });
      drawOutlined(false);
      under.forEach((o) => { o.visible = true; });
    } else drawOutlined();
  }

  setPlate(localStorage.getItem("foodfight.plate") || "porcelain");
  setFood(document.querySelector("input[name=cls]:checked")?.value || "meat");
}
