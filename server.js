// FOOD FIGHT multiplayer server: serves the game and relays hits between real players.
// Run: node server.js   (then open http://localhost:8765)
const http = require("http");
const fs = require("fs");
const path = require("path");
const { WebSocketServer } = require("ws");

const PORT = process.env.PORT || 8765;
const ROOT = __dirname;
// Saved data (leaderboard, alliances). On Railway, DATA_DIR points at a mounted volume so it
// survives redeploys; locally it's this folder.
const DATA_DIR = process.env.DATA_DIR || ROOT;
try { fs.mkdirSync(DATA_DIR, { recursive: true }); } catch {}
const BOARD_FILE = path.join(DATA_DIR, "leaderboard.json");
const ALLIANCE_FILE = path.join(DATA_DIR, "alliances.json");

const MAX_HP = 100;   // The Guarden Gardian has more (see CLASSES)
const KO_MS = 5000;   // a stuffed player stays visible as knocked out this long, then they're removed
const THROW_GAP_MS = 500;
const CLASSES = {
  meat:  { dmgMul: 1,   regen: 1, bounceEvery: 0, meleeMul: 1.3 }, // The Butcherer: melee attacks deal 30% more damage
  plant: { dmgMul: 1,   regen: 1, bounceEvery: 0, maxHp: 200 }, // The Guarden Gardian: 200 health instead of 100
  carbs: { dmgMul: 1,   regen: 1, bounceEvery: 3 }, // The Sugarmancer: every 3rd hit bounces
};
const BOUNCE_SHARE = 0.5; // a bounce deals 50% of the hit that triggered it

// Plates (must match plate3d.js). Everyone can use every plate.
const PLATES = ["porcelain", "willow", "butcher", "terracotta", "golden", "midnight", "harvest", "unfinished"];
// Low-health shield: once per life, dropping below 25% health grants a small shield
// (absorbs up to SHIELD_HP damage) for SHIELD_MS. Given by:
//   The Open Seat  -> blessing "Second Serving"
//   The Kilnward   -> blessing "Guardie": the shield also heals 5% health each time it activates
//                     (5% of max health per shield; it doesn't stack or repeat while the shield is up)
const SECOND_SERVING = { below: 25, SHIELD_HP: 20, SHIELD_MS: 3000 };
const SHIELD_PLATES = {
  porcelain: { blessing: "Second Serving", heal: 0 },
  butcher:   { blessing: "Guardie", heal: 5 },
};
// The Wanderer's Offering's blessing "Fast Food": attack cooldown is 10% shorter.
const FAST_FOOD = { plate: "willow", cooldownMul: 0.9 };
const throwGap = (p) => THROW_GAP_MS * (blessed(p, FAST_FOOD.plate) ? FAST_FOOD.cooldownMul : 1);
// The Iron Vow's blessing "The Anchoral": if anyone in an alliance uses The Iron Vow and at least
// one ally is in the game with them, every member of that alliance gets +5% max health.
// (Doesn't stack: two Iron Vow members still give +5%.)
const ANCHORAL = { plate: "terracotta", bonus: 5 };
// Range: the thrower's phone reports whether the target was close (melee) or far (ranged),
// judged by how big their face looks on camera. Ranged throws lose 25% damage...
const RANGED_MUL = 0.75;
// ...except during The Divided Threshold's blessing "Full Course": melee and ranged do the same damage
// for 10 seconds. It starts with your first far throw of each life.
const FULL_COURSE = { plate: "golden", ms: 10000 };
// Healing cooldown: after taking damage, health doesn't recover for HEAL_DELAY_MS.
const HEAL_DELAY_MS = 3000;
// The Hearthwell's blessing "Soul Path": healing cooldown 1 second shorter and healing 2% faster.
const SOUL_PATH = { plate: "midnight", delayCut: 1000, healMul: 1.02 };
const healDelay = (p) => HEAL_DELAY_MS - (blessed(p, SOUL_PATH.plate) ? SOUL_PATH.delayCut : 0);
const healMul = (p) => (blessed(p, SOUL_PATH.plate) ? SOUL_PATH.healMul : 1);
const REGEN_TICK_MS = 250;
// The First Harvest's blessing "Fresh Start": the first time you'd be stuffed, you're revived on the spot
// at full health instead (no KO, no kill for the attacker). It recharges after your next real KO.
const FRESH_START = { plate: "harvest" };
// The Unfinished Feast's blessing "Last Bite": below 25% health, your attacks deal 50% more damage.
const LAST_BITE = { plate: "unfinished", below: 25, dmgMul: 1.5 };
const lastBiteActive = (p) => blessed(p, LAST_BITE.plate) && p.hp > 0 && p.hp < p.maxHp * LAST_BITE.below / 100;
const BASE_REGEN = 2; // hp per second
// Weapons (picked into 3 loadout slots after the face scan). Melee weapons only work when the
// target is close: their full or half body fills the attacker's screen.
// range "melee" = up close (full or half body on screen); "reach" = up to about 2 m, from any angle.
const WEAPONS = {
  fork:      { range: "melee", dmg: [5, 5] },
  knife:     { range: "melee", dmg: [5, 5], bleed: 3 },   // bleed: lose 1 health per second for 3 seconds; stacks
  spoon:     { range: "melee", dmg: [4, 4] },             // carrying a spoon: 3% chance to block an incoming attack
  chopstick: { range: "reach", dmg: [5, 5] },
};
// Ranged weapons = only the food scanned on the player's real plate during the loadout (must match
// PLATE_FOODS in game.js). Each item = PLATE_PER_ITEM throws that never reload. A hit lands at any
// distance for 50% of the fork's damage, with no far-throw penalty and no Butcherer melee bonus.
const PLATE_PER_ITEM = 5, PLATE_MAX_ITEMS = 10;
for (const f of ["blueberry", "cheese", "whitecheese", "driedorange", "bread", "oreo", "apple", "banana", "orange", "broccoli", "carrot", "hotdog", "sandwich", "pizza", "donut", "cake"]) {
  WEAPONS["p_" + f] = { range: "ranged", dmg: [2.5, 2.5], plate: true, gapMs: 200 };
}
// join message's { p_oreo: 2, ... } -> starting ammo; only known plate foods, at most 10 of each
function plateAmmo(plateFood) {
  const ammo = {};
  for (const [wid, n] of Object.entries(plateFood && typeof plateFood === "object" ? plateFood : {})) {
    const count = Math.min(PLATE_MAX_ITEMS, Math.floor(Number(n)) || 0);
    if (WEAPONS[wid]?.plate && count > 0) ammo[wid] = { left: count * PLATE_PER_ITEM, reloadAt: Infinity };
  }
  return ammo;
}
// Out of plate food mid-battle: that slot turns into "Scan plate". Tapping it gives PROTECT_MS of
// protection (no damage taken, no attacking) to rescan the real plate. Scan in time and the slot
// refills; run out of time (or give up) and you're back in the fight with a COOLDOWN_MS wait
// before you can try again.
const RESCAN = { protectMs: 15000, cooldownMs: 20000, graceMs: 2000 };
const isProtected = (p) => p.protectedUntil > Date.now();
const SPOON_BLOCK = Number(process.env.FF_SPOON_BLOCK || 0.03);
const inRange = (weapon, range) => weapon.range === "ranged" || (weapon.range === "melee" ? range === "melee" : range !== "ranged");
// take one piece of ammo; false while reloading. A spent round reloads in full after reloadMs.
// Plate food never reloads: false once it's all thrown.
function useAmmo(p, wid) {
  const w = WEAPONS[wid];
  if (w.plate) {
    const a = p.ammo[wid];
    if (!a || a.left <= 0) return false;
    a.left--;
    return true;
  }
  if (!w.ammo) return true;
  const a = (p.ammo[wid] ||= { left: w.ammo, reloadAt: 0 });
  if (a.left <= 0) {
    if (Date.now() < a.reloadAt) return false;
    a.left = w.ammo;
  }
  a.left--;
  if (a.left === 0) a.reloadAt = Date.now() + w.reloadMs;
  return true;
}

// The plate is your one shield: hold Block to raise it and it fully blocks 7 attacks, then breaks.
// A broken plate gives no blessing and rebuilds itself after PLATE_REBUILD_MS.
// While it isn't being used it repairs 5% every 7 seconds.
// Durability is counted in points: 140 = whole, each blocked attack costs 20 (1/7), each repair adds 7 (5%).
const PLATE_HP = 140, PLATE_PER_BLOCK = 20, PLATE_HEAL = 7, PLATE_HEAL_MS = 7000;
const PLATE_REBUILD_MS = 10000;
function blessed(p, plateId) { return p.plate === plateId && !p.plateBroken; }
const plateMsg = (p, extra = {}) => ({ type: "plate", hp: p.plateHp, max: PLATE_HP, broken: !!p.plateBroken, ...extra });
function breakPlate(p) {
  p.plateBroken = true; p.plateHp = 0; p.blocking = false;
  p.shieldUntil = 0; p.shieldHp = 0; p.fullCourseUntil = 0;   // blessings stop
  send(p.ws, plateMsg(p, { ms: PLATE_REBUILD_MS }));
  recomputeMaxHp(); sendRoster();
  clearTimeout(p.plateTimer);
  p.plateTimer = setTimeout(() => {
    if (!players.has(p.id)) return;
    fixPlate(p);
  }, PLATE_REBUILD_MS);
}
function fixPlate(p) {
  clearTimeout(p.plateTimer);
  p.plateBroken = false; p.plateHp = PLATE_HP; p.plateHealAt = Date.now() + PLATE_HEAL_MS;
  send(p.ws, plateMsg(p));
  recomputeMaxHp(); sendRoster();
}
// Heal action: tap Heal in battle to get 25 health back instantly (capped at max), then a 10 second cooldown.
const HEAL = { amount: 25, cooldownMs: 10000 };
const LOADOUT_SLOTS = 3;   // weapon slots; the 4th (locked) slot is always your plate

/* ---------------- static files ---------------- */
// Only these files are served. Models are big and never change, so phones may cache them for a year.
const FILES = {
  "/index.html": "text/html", "/style.css": "text/css", "/retro.css": "text/css", "/game.js": "text/javascript", "/plate3d.js": "text/javascript",
  "/sfx.js": "text/javascript", "/face-core.js": "text/javascript", "/face-worker.js": "text/javascript", "/body-worker.js": "text/javascript",
  "/food-core.js": "text/javascript", "/food-worker.js": "text/javascript", "/sausage.js": "text/javascript",
  "/models/det_500m.onnx": "application/octet-stream", "/models/w600k_mbf.onnx": "application/octet-stream",
};
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split("?")[0]);
  if (p.startsWith("/mockup")) p = p.slice("/mockup".length);
  // the address players should use (for QR codes): set PUBLIC_URL, or Railway fills in its own domain
  if (p === "/config.js") {
    const pub = process.env.PUBLIC_URL || (process.env.RAILWAY_PUBLIC_DOMAIN ? "https://" + process.env.RAILWAY_PUBLIC_DOMAIN + "/" : "");
    res.writeHead(200, { "Content-Type": "text/javascript; charset=utf-8", "Cache-Control": "no-store" });
    return res.end("window.FF_CONFIG = " + JSON.stringify({ publicUrl: pub }) + ";");
  }
  if (p === "/health") { res.writeHead(200, { "Content-Type": "text/plain" }); return res.end("ok"); }   // for Railway's health check
  if (p === "" || p === "/") p = "/index.html";
  if (!FILES[p]) { res.writeHead(404); return res.end("Not found"); }
  fs.readFile(path.join(ROOT, p), (err, data) => {
    if (err) { res.writeHead(404); return res.end("Not found"); }
    const binary = FILES[p] === "application/octet-stream";
    res.writeHead(200, {
      "Content-Type": FILES[p] + (binary ? "" : "; charset=utf-8"),
      "Cache-Control": binary ? "public, max-age=31536000, immutable" : "no-store",
    });
    res.end(data);
  });
});

/* ---------------- leaderboard ---------------- */
let board = {};
try { board = JSON.parse(fs.readFileSync(BOARD_FILE, "utf8")); } catch { board = {}; }
let saveTimer = null;
// best = most kills in one life (the Last player standing board). coins are spent in the Shop.
// Kills and deaths bought in the Shop are stored apart (shopKills, shopDeaths): they count on
// the Kills, Fewest deaths and Alliance boards, never on Last player standing.
const KO_COINS = 50;
function boardRow(name) {
  const key = name.toLowerCase();
  return (board[key] ||= { name, best: 0, kills: 0, deaths: 0, coins: 0 });
}
function boardList() {
  return Object.values(board).filter((r) => !r.lobby)   // picked an alliance but hasn't played yet
    .sort((a, b) => (b.best || 0) - (a.best || 0) || b.kills - a.kills || a.deaths - b.deaths)
    .map((r) => ({ name: r.name, alliance: r.alliance, best: r.best || 0, coins: r.coins || 0,
      kills: r.kills + (r.shopKills || 0), deaths: r.deaths + (r.shopDeaths || 0),
      realKills: r.kills, realDeaths: r.deaths }));   // without the Shop: breaks ties on Last player standing
}

/* ---------------- shop ---------------- */
// who: "me", "alliance" (everyone in your alliance, you included) or "player" (anyone you pick).
// Must match SHOP in game.js.
const SHOP = {
  kill:          { cost: 100, who: "me",       kills: 1 },
  allianceKill:  { cost: 150, who: "alliance", kills: 1 },
  death:         { cost: 20,  who: "me",       deaths: 1 },
  allianceDeath: { cost: 50,  who: "alliance", deaths: 1 },
  removeDeath:   { cost: 50,  who: "me",       deaths: -1 },
  giveDeath:     { cost: 50,  who: "player",   deaths: 1 },
};
// Alliance money = all members' coins added together. Any member can spend it on alliance items; the
// price is split evenly (someone with less than their share pays what they have, the rest cover it).
const coinsOf = (rows) => rows.reduce((sum, r) => sum + (r.coins || 0), 0);
function splitCost(rows, cost) {
  const payers = rows.slice().sort((a, b) => (a.coins || 0) - (b.coins || 0));
  payers.forEach((r, i) => {
    const pay = Math.min(r.coins || 0, Math.floor(cost / (payers.length - i)));
    r.coins = (r.coins || 0) - pay;
    cost -= pay;
  });
}
function buy(name, itemId, targetName, useAllianceMoney) {
  const fail = (message) => ({ type: "shopResult", ok: false, message });
  const item = Object.hasOwn(SHOP, itemId) && SHOP[itemId];
  const find = (n) => { const key = String(n || "").trim().toLowerCase(); return Object.hasOwn(board, key) && !board[key].lobby ? board[key] : null; };
  const row = find(name);
  if (!item) return fail("That isn't in the shop.");
  if (!row) return fail("Play a round first to get on the leaderboard.");
  let rows = [row];
  if (item.who === "alliance") {
    if (!row.alliance) return fail("Join an alliance first.");
    rows = Object.values(board).filter((r) => !r.lobby && r.alliance?.toLowerCase() === row.alliance.toLowerCase());
  }
  if (item.who === "player") {
    const target = find(targetName);
    if (!target || target === row) return fail("Choose another player first.");
    rows = [target];
  }
  if (item.deaths < 0 && row.deaths + (row.shopDeaths || 0) <= 0) return fail("You have no deaths to take away.");
  const payers = useAllianceMoney && item.who === "alliance" ? rows : [row];
  const money = coinsOf(payers);
  if (money < item.cost) return fail(`${payers === rows ? "Your alliance needs" : "You need"} ${item.cost - money} more coins.`);
  splitCost(payers, item.cost);
  for (const r of rows) {
    if (item.kills) r.shopKills = (r.shopKills || 0) + item.kills;
    if (item.deaths) r.shopDeaths = (r.shopDeaths || 0) + item.deaths;
  }
  const what = item.kills ? "+1 kill" : item.deaths < 0 ? "-1 death" : "+1 death";
  const whom = item.who === "me" ? "you" : item.who === "player" ? rows[0].name : `everyone in ${row.alliance}`;
  return { type: "shopResult", ok: true, message: `Bought${payers === rows && item.who === "alliance" ? " with alliance money" : ""}: ${what} for ${whom}.` };
}

// Created alliances (so others can find and join them before anyone has played in them).
let registry = {};
try { registry = JSON.parse(fs.readFileSync(ALLIANCE_FILE, "utf8")); } catch { registry = {}; }
const cleanAlliance = (s) => String(s || "").trim().replace(/\s+/g, " ").slice(0, 20);
function registerAlliance(name) {
  const key = name.toLowerCase();
  if (registry[key]) return registry[key].name;
  if (Object.keys(registry).length >= 500) return null;
  registry[key] = { name };
  fs.writeFile(ALLIANCE_FILE, JSON.stringify(registry, null, 2), () => {});
  return name;
}
// Put a player (and their all-time stats) in an alliance, or "" to take them out.
function setRowAlliance(row, alliance) {
  if (!alliance) { delete row.alliance; return; }
  const existing = Object.values(board).find((r) => r.alliance?.toLowerCase() === alliance.toLowerCase());
  row.alliance = existing ? existing.alliance : alliance;   // keep the first spelling
}
// Each player row remembers the alliance they last joined; an alliance's score is the
// combined kills and deaths of its members, as shown on the leaderboard (Shop ones included).
function allianceList() {
  const teams = {};
  for (const [key, r] of Object.entries(registry)) teams[key] = { name: r.name, members: 0, kills: 0, deaths: 0 };
  for (const r of Object.values(board)) {
    if (!r.alliance) continue;
    const t = (teams[r.alliance.toLowerCase()] ||= { name: r.alliance, members: 0, kills: 0, deaths: 0 });
    t.members++; t.kills += r.kills + (r.shopKills || 0); t.deaths += r.deaths + (r.shopDeaths || 0);
  }
  // in the lobby with an alliance picked but no name typed yet
  for (const c of wss.clients) if (c.lobbyAlliance && teams[c.lobbyAlliance]) teams[c.lobbyAlliance].members++;
  return Object.values(teams).sort((a, b) => b.kills - a.kills || a.deaths - b.deaths);
}
const boardMsg = () => ({ type: "board", board: boardList(), alliances: allianceList() });
function boardChanged() {
  broadcast(boardMsg());
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => fs.writeFile(BOARD_FILE, JSON.stringify(board, null, 2), () => {}), 1000);
}

/* ---------------- players ---------------- */
const wss = new WebSocketServer({ server, path: "/ws" });
const players = new Map(); // id -> player
let nextId = 1;

const send = (ws, msg) => { if (ws.readyState === 1) ws.send(JSON.stringify(msg)); };
const broadcast = (msg) => { const s = JSON.stringify(msg); wss.clients.forEach((c) => c.readyState === 1 && c.send(s)); };
const isKO = (p) => p.koUntil > Date.now();

const isAlly = (a, b) => !!a.allianceKey && a.allianceKey === b.allianceKey;
function maxHpFor(p) {
  const base = CLASSES[p.cls].maxHp || MAX_HP;
  if (!p.allianceKey) return base;
  const team = [...players.values()].filter((q) => q.allianceKey === p.allianceKey);
  return team.length >= 2 && team.some((q) => blessed(q, ANCHORAL.plate)) ? base * (1 + ANCHORAL.bonus / 100) : base;
}
// re-check everyone's max health after someone joins or leaves; a raised max also adds the extra health
function recomputeMaxHp() {
  for (const p of players.values()) {
    const next = maxHpFor(p);
    if (next === p.maxHp) continue;
    if (!isKO(p)) p.hp = next > p.maxHp ? p.hp + (next - p.maxHp) : Math.min(p.hp, next);
    p.maxHp = next;
  }
}
const publicPlayer = (p) => ({ id: p.id, name: p.name, cls: p.cls, hp: Math.round(p.hp), maxHp: p.maxHp, ko: isKO(p),
  alliance: p.alliance, samples: p.samples });
const sendRoster = () => broadcast({ type: "roster", players: [...players.values()].map(publicPlayer) });

// A face sample is the 512-number ArcFace fingerprint of one photo of the player's face.
const DESCRIPTOR_LEN = 512;
function validDescriptor(d) {
  return Array.isArray(d) && d.length === DESCRIPTOR_LEN && d.every((x) => typeof x === "number" && Number.isFinite(x) && Math.abs(x) <= 1);
}
const validSamples = (s) => Array.isArray(s) && s.length >= 1 && s.length <= 8 && s.every(validDescriptor);

// bounce: null for a normal hit, or the damage to deal for a Sugarmancer bounce.
// charge: how many hits toward the next bounce (sent back so the thrower's HUD can show it).
const shieldActive = (p) => p.shieldUntil > Date.now() && p.shieldHp > 0;

// kind: "hit" (a weapon attack), "bounce" (Sugarmancer) or "bleed" (knife). fixed = exact damage for bounce/bleed.
function applyHit(attacker, target, food, cat, { fixed = null, kind = "hit", charge = null, range = "melee", base = [22, 30] } = {}) {
  const bounce = fixed;
  const fullCourse = attacker.fullCourseUntil > Date.now() && !attacker.plateBroken;
  // during Full Course a far throw counts as a close one (same damage, Butcherer bonus included)
  const hitRange = fullCourse ? "melee" : range;
  const isRangedWeapon = WEAPONS[food]?.range === "ranged";
  const rangeMul = isRangedWeapon ? 1 : hitRange === "ranged" ? RANGED_MUL : (CLASSES[attacker.cls].meleeMul || 1);
  const lastBite = bounce == null && lastBiteActive(attacker);
  // whole-number weapons round to whole damage; half-point weapons (plate food 2.5) keep one decimal
  const round = Number.isInteger(base[0]) ? Math.round : (x) => Math.round(x * 10) / 10;
  let dmg = bounce ?? round((base[0] + Math.random() * (base[1] - base[0])) * CLASSES[attacker.cls].dmgMul * rangeMul * (lastBite ? LAST_BITE.dmgMul : 1));
  const isBounce = kind === "bounce", isBleed = kind === "bleed";
  const raw = dmg;
  // blocks (not against bleeding): a carried spoon has a 3% chance to stop the whole attack;
  // a raised plate soaks the hit until it breaks
  let blockedBy = null, plateDmg = 0;
  // rescanning their plate: fully protected (bleeding pauses too)
  if (isProtected(target)) {
    if (!isBleed) send(attacker.ws, { type: "hitConfirm", targetId: target.id, name: target.name, food, dmg: 0, absorbed: 0, hp: target.hp, bounce: isBounce, charge, blockedBy: "rescan" });
    return { dmg: 0, raw, landed: false };
  }
  if (!isBleed) {
    if (target.loadout?.includes("spoon") && Math.random() < SPOON_BLOCK) {
      blockedBy = "spoon";
      send(target.ws, { type: "hit", by: attacker.name, food, cat, dmg: 0, absorbed: 0, hp: target.hp, bounce: isBounce, blockedBy });
      send(attacker.ws, { type: "hitConfirm", targetId: target.id, name: target.name, food, dmg: 0, absorbed: 0, hp: target.hp, bounce: isBounce, charge, blockedBy });
      return { dmg: 0, raw, landed: false };
    }
    if (target.blocking && !target.plateBroken) {
      blockedBy = "plate";
      plateDmg = dmg;   // the whole attack is stopped
      dmg = 0;
      target.plateHp = Math.max(0, target.plateHp - PLATE_PER_BLOCK);
      target.plateHealAt = Date.now() + PLATE_HEAL_MS;   // repairs restart after it's used
    }
  }
  // an active shield soaks damage first
  let absorbed = 0;
  if (shieldActive(target)) {
    absorbed = Math.min(dmg, target.shieldHp);
    target.shieldHp -= absorbed;
    dmg -= absorbed;
  }
  target.hp = Math.max(0, target.hp - dmg);
  if (dmg > 0) target.lastHurt = Date.now();   // healing cooldown restarts
  send(target.ws, { type: "hit", by: attacker.name, food, cat, dmg, absorbed, hp: target.hp, bounce: isBounce, bleed: isBleed, blockedBy, plateDmg, plateHp: target.plateHp, plateMax: PLATE_HP });
  if (blockedBy === "plate" && target.plateHp <= 0) breakPlate(target);
  const landed = dmg > 0 || absorbed > 0;
  send(attacker.ws, { type: "hitConfirm", targetId: target.id, name: target.name, food, dmg, absorbed, hp: target.hp, bounce: isBounce, bleed: isBleed, charge, blockedBy, plateDmg,
    range: kind === "hit" ? range : null, fullCourse: kind === "hit" && range === "ranged" && fullCourse, lastBite });

  // Fresh Start: instead of being stuffed, come back at full health right away
  if (target.hp <= 0 && blessed(target, FRESH_START.plate) && !target.reviveUsed) {
    target.reviveUsed = true;
    target.hp = target.maxHp;
    target.bleeds = [];
    send(target.ws, { type: "blessing", kind: "revive", name: "Fresh Start", ms: 2000, hp: target.hp });
    broadcast({ type: "revived", id: target.id, name: target.name, by: attacker.name, hp: target.hp });
    sendRoster();
    return { dmg, raw, landed: false };
  }

  // Shield plates: still alive but just dropped below 25% -> shield, once per life
  const sp = !target.plateBroken && SHIELD_PLATES[target.plate];
  if (sp && !target.blessingUsed && target.hp > 0 && target.hp < target.maxHp * SECOND_SERVING.below / 100) {
    target.blessingUsed = true;
    target.shieldHp = SECOND_SERVING.SHIELD_HP;
    target.shieldUntil = Date.now() + SECOND_SERVING.SHIELD_MS;
    const healed = Math.min(Math.round(target.maxHp * sp.heal / 100), target.maxHp - target.hp);   // Guardie: +5% when the shield comes up
    target.hp += healed;
    send(target.ws, { type: "blessing", name: sp.blessing, shield: SECOND_SERVING.SHIELD_HP, ms: SECOND_SERVING.SHIELD_MS, healed, hp: Math.round(target.hp) });
    broadcast({ type: "shield", id: target.id, ms: SECOND_SERVING.SHIELD_MS });
  }

  if (target.hp <= 0) {
    target.koUntil = Infinity;   // this life is over: they rejoin from the lobby, starting at 0 kills
    target.bleeds = [];
    attacker.kills++; target.deaths++;
    const killer = boardRow(attacker.name);
    killer.kills++; killer.coins = (killer.coins || 0) + KO_COINS;
    boardRow(target.name).deaths++;
    // stuffing someone heals the attacker to max health (and stops any bleeding on them)
    const healed = players.has(attacker.id) && !isKO(attacker);
    if (healed) {
      attacker.hp = attacker.maxHp; attacker.bleeds = [];
      // kills this life; keep the highest (a bleed kill after the attacker died doesn't count)
      const row = boardRow(attacker.name);
      row.best = Math.max(row.best || 0, attacker.kills);
    }
    broadcast({ type: "ko", victimId: target.id, victim: target.name, byId: attacker.id, by: attacker.name, healed, coins: KO_COINS });
    if (healed) broadcast({ type: "hp", hps: { [attacker.id]: Math.round(attacker.hp) } });
    setTimeout(() => {
      if (!players.delete(target.id)) return;
      clearTimeout(target.plateTimer);
      recomputeMaxHp();
      sendRoster();
    }, KO_MS);
    sendRoster();
    boardChanged();
  }
  return { dmg, raw, landed };
}

wss.on("connection", (ws) => {
  let me = null;
  send(ws, boardMsg());

  ws.on("message", (raw) => {
    let msg;
    try { msg = JSON.parse(raw); } catch { return; }

    if (msg.type === "join" && !me) {
      const name = String(msg.name || "").trim().slice(0, 20);
      if (!name || !CLASSES[msg.cls] || !validSamples(msg.samples)) {
        return send(ws, { type: "error", message: "Join failed: name, class and a face scan are required." });
      }
      const plate = PLATES.includes(msg.plate) ? msg.plate : "porcelain";
      const alliance = cleanAlliance(msg.alliance);
      if (alliance) registerAlliance(alliance);
      const ammo = plateAmmo(msg.plateFood);
      // plate food is only allowed if it was scanned (has ammo)
      // each player picks ONE melee card after the face scan (fork, chopstick, spoon or
      // knife). Keep only the first card weapon sent, in slot 1; the other slots are plate food.
      const picked = [...new Set((Array.isArray(msg.loadout) ? msg.loadout : []).filter((w) => WEAPONS[w] && (!WEAPONS[w].plate || ammo[w])))];
      const card = picked.find((w) => !WEAPONS[w].plate) || "fork";
      const loadout = [card, ...picked.filter((w) => WEAPONS[w].plate)].slice(0, LOADOUT_SLOTS);
      me = { id: nextId++, ws, name, cls: msg.cls, plate, alliance, allianceKey: alliance.toLowerCase(), hp: CLASSES[msg.cls].maxHp || MAX_HP, maxHp: CLASSES[msg.cls].maxHp || MAX_HP, koUntil: 0, samples: msg.samples, kills: 0, deaths: 0, lastThrow: 0,
             blessingUsed: false, shieldHp: 0, shieldUntil: 0, fullCourseUsed: false, fullCourseUntil: 0, lastHurt: 0, reviveUsed: false, loadout, bleeds: [],
             blocking: false, plateHp: PLATE_HP, plateBroken: false, plateTimer: null, plateHealAt: 0, ammo, healReadyAt: 0 };
      players.set(me.id, me);
      recomputeMaxHp();
      const row = boardRow(name);
      // joining an alliance moves you (and your all-time stats) onto that alliance's board line
      setRowAlliance(row, alliance);
      delete row.lobby; ws.lobbyAlliance = null;   // they've played now: show them on the player boards
      send(ws, { type: "welcome", id: me.id });
      send(ws, plateMsg(me));
      sendRoster();
      boardChanged();
      return;
    }

    if (msg.type === "buy") {
      const result = buy(msg.name, msg.item, msg.target, msg.pay === "alliance");
      if (result.ok) boardChanged();
      return send(ws, result);
    }

    // picked (or left) an alliance in the lobby: they count as a member right away
    if (msg.type === "setAlliance" && !me) {
      const name = String(msg.name || "").trim().slice(0, 20), alliance = cleanAlliance(msg.alliance);
      const key = name.toLowerCase();
      if (alliance && !registerAlliance(alliance)) return;
      ws.lobbyAlliance = alliance && !name ? alliance.toLowerCase() : null;
      if (name) {
        // a new name gets a hidden row (lobby) until they play, so they aren't ranked with 0 deaths
        if (alliance && !Object.hasOwn(board, key)) boardRow(name).lobby = true;
        if (Object.hasOwn(board, key)) {
          if (!alliance && board[key].lobby) delete board[key];
          else setRowAlliance(board[key], alliance);
        }
      }
      return boardChanged();
    }

    if (msg.type === "createAlliance") {
      const name = cleanAlliance(msg.name);
      if (!name) return;
      const existed = !!registry[name.toLowerCase()];
      const saved = registerAlliance(name);
      if (!saved) return send(ws, { type: "error", message: "Too many alliances." });
      send(ws, { type: "allianceCreated", name: saved, existed });
      if (!existed) boardChanged();
      return;
    }

    if (msg.type === "block" && me) {
      me.blocking = !!msg.on && !me.plateBroken && !isKO(me);
      me.plateHealAt = Date.now() + PLATE_HEAL_MS;   // using the plate restarts the 7-second repair timer
      return;
    }

    if (msg.type === "heal" && me) {
      const now = Date.now();
      if (isKO(me)) return send(ws, { type: "healResult", ok: false, reason: "ko" });
      if (now < me.healReadyAt) return send(ws, { type: "healResult", ok: false, reason: "cooldown", ms: me.healReadyAt - now });
      if (me.hp >= me.maxHp) return send(ws, { type: "healResult", ok: false, reason: "full" });   // no cooldown spent
      const healed = Math.min(HEAL.amount, me.maxHp - me.hp);
      me.hp += healed;
      me.healReadyAt = now + HEAL.cooldownMs;
      send(ws, { type: "healResult", ok: true, healed: Math.round(healed), hp: me.hp, ms: HEAL.cooldownMs });
      broadcast({ type: "hp", hps: { [me.id]: Math.round(me.hp) } });
      return;
    }

    // tapped "Scan plate" on a slot whose plate food ran out
    if (msg.type === "rescan" && me) {
      const now = Date.now(), slot = Number(msg.slot), wid = me.loadout[slot];
      if (isKO(me)) return send(ws, { type: "rescanResult", ok: false, reason: "ko" });
      if (!WEAPONS[wid]?.plate || (me.ammo[wid]?.left || 0) > 0) return send(ws, { type: "rescanResult", ok: false, reason: "notEmpty", weapon: wid, left: me.ammo[wid]?.left || 0 });
      if (now < (me.rescanReadyAt || 0)) return send(ws, { type: "rescanResult", ok: false, reason: "cooldown", ms: me.rescanReadyAt - now });
      me.protectedUntil = now + RESCAN.protectMs;
      me.rescanSlot = slot;
      me.rescanReadyAt = me.protectedUntil + RESCAN.cooldownMs;   // if the scan never finishes
      me.blocking = false;
      return send(ws, { type: "rescanResult", ok: true, started: true, ms: RESCAN.protectMs });
    }
    // rescan finished in time: the slot takes the scanned food
    if (msg.type === "rescanDone" && me) {
      const now = Date.now(), slot = me.rescanSlot;
      if (slot == null || now > me.protectedUntil + RESCAN.graceMs) return send(ws, { type: "rescanResult", ok: false, reason: "late", ms: Math.max(0, (me.rescanReadyAt || 0) - now) });
      const ammo = plateAmmo(msg.plateFood), wid = msg.weapon;
      const elsewhere = me.loadout.some((w, i) => w === wid && i !== slot);
      if (!ammo[wid] || elsewhere) return send(ws, { type: "rescanResult", ok: false, reason: "badFood" });
      me.loadout[slot] = wid;
      me.ammo[wid] = ammo[wid];
      me.protectedUntil = 0; me.rescanSlot = null; me.rescanReadyAt = 0;
      return send(ws, { type: "rescanResult", ok: true, done: true, slot, weapon: wid, left: ammo[wid].left });
    }
    // time ran out or they gave up: back to the fight, 20 second wait before the next try
    if (msg.type === "rescanEnd" && me) {
      if (me.rescanSlot == null) return;
      const now = Date.now();
      me.protectedUntil = 0; me.rescanSlot = null; me.rescanReadyAt = now + RESCAN.cooldownMs;
      return send(ws, { type: "rescanResult", ok: false, reason: "ended", ms: RESCAN.cooldownMs });
    }

    if (msg.type === "throw" && me) {
      const now = Date.now();
      if (isProtected(me)) return;   // no attacking while rescanning
      const wid = me.loadout.includes(msg.weapon) ? msg.weapon : null;
      if (!wid) return;
      const weapon = WEAPONS[wid];
      if (isKO(me)) return;
      // plate food spends one item on every throw, misses included (the client reports those with no
      // target). Always spent, even if throws arrive bunched up (a busy phone can deliver several
      // at once), so the server's count matches the phone's. The cooldown below only limits damage.
      if (weapon.ammo || weapon.plate) {
        if (!useAmmo(me, wid)) return send(ws, { type: "error", message: weapon.plate ? `No ${wid.slice(2)}s left` : `Reloading ${wid}s…` });
      }
      if (me.blocking || now - me.lastThrow < (weapon.gapMs ?? throwGap(me))) return;
      if (weapon.ammo || weapon.plate) me.lastThrow = now;
      const target = players.get(msg.targetId);
      if (!target || target === me || isKO(target) || isAlly(me, target)) return;
      // melee weapons need the target up close; chopsticks reach about 2 m
      const range = ["melee", "reach", "ranged"].includes(msg.range) ? msg.range : "melee";
      if (!inRange(weapon, range)) return send(ws, { type: "error", message: "Too far! Get closer to use the " + wid });
      me.lastThrow = now;
      const food = wid, cat = "meat";
      // Sugarmancer: every 3rd successful hit bounces to the nearest other opponent
      // the thrower can see (client sends `visible` sorted nearest-to-target first).
      const every = CLASSES[me.cls].bounceEvery;
      let bounces = false;
      if (every) {
        me.hitCount = (me.hitCount || 0) + 1;
        bounces = me.hitCount % every === 0;
      }
      const charge = every ? me.hitCount % every : null;
      // Full Course: the first far throw of each life starts 10 seconds of full-damage far throws
      if (range === "ranged" && blessed(me, FULL_COURSE.plate) && !me.fullCourseUsed) {
        me.fullCourseUsed = true;
        me.fullCourseUntil = now + FULL_COURSE.ms;
        send(ws, { type: "blessing", kind: "course", name: "Full Course", ms: FULL_COURSE.ms });
      }
      const res = applyHit(me, target, food, cat, { charge, range, base: weapon.dmg });
      // knife: the target bleeds 1 health per second for 3 seconds; every landed stab adds another bleed
      if (weapon.bleed && res.landed && !isKO(target)) target.bleeds.push({ by: me, left: weapon.bleed });

      if (bounces && Array.isArray(msg.visible)) {
        const next = msg.visible.map((id) => players.get(id))
          .find((p) => p && p !== me && p !== target && !isKO(p) && !isAlly(me, p));
        if (next) applyHit(me, next, food, cat, { fixed: Math.round(res.raw * BOUNCE_SHARE), kind: "bounce" });
      }
    }
  });

  ws.on("close", () => {
    if (me) { clearTimeout(me.plateTimer); players.delete(me.id); recomputeMaxHp(); sendRoster(); }
    if (ws.lobbyAlliance) { ws.lobbyAlliance = null; broadcast(boardMsg()); }
  });
});

/* ---------------- bleed tick: each active bleed takes 1 health per second ---------------- */
setInterval(() => {
  for (const t of players.values()) {
    if (!t.bleeds?.length) continue;
    if (isKO(t)) { t.bleeds = []; continue; }
    const dmg = t.bleeds.length;
    const by = t.bleeds[t.bleeds.length - 1].by;   // credit the most recent stabber
    t.bleeds.forEach((b) => b.left--);
    t.bleeds = t.bleeds.filter((b) => b.left > 0);
    applyHit(by, t, "bleed", "meat", { fixed: dmg, kind: "bleed" });
  }
}, 1000);

/* ---------------- plate repair: +5% every 7 seconds while it isn't being used ---------------- */
setInterval(() => {
  const now = Date.now();
  for (const p of players.values()) {
    if (p.blocking || p.plateBroken || isKO(p) || p.plateHp >= PLATE_HP || now < p.plateHealAt) continue;
    p.plateHp = Math.min(PLATE_HP, p.plateHp + PLATE_HEAL);
    p.plateHealAt = now + PLATE_HEAL_MS;
    send(p.ws, plateMsg(p, { repaired: PLATE_HEAL }));
  }
}, 250);

/* ---------------- regen tick ---------------- */
setInterval(() => {
  const hps = {};
  let changed = false;
  for (const p of players.values()) {
    if (isKO(p) || p.hp >= p.maxHp || Date.now() - p.lastHurt < healDelay(p)) continue;
    const before = Math.round(p.hp);
    p.hp = Math.min(p.maxHp, p.hp + BASE_REGEN * CLASSES[p.cls].regen * healMul(p) * REGEN_TICK_MS / 1000);
    if (Math.round(p.hp) !== before) { hps[p.id] = Math.round(p.hp); changed = true; }
  }
  if (changed) broadcast({ type: "hp", hps });
}, REGEN_TICK_MS);

server.listen(PORT, () => console.log(`FOOD FIGHT server on http://localhost:${PORT}`));
