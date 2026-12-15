/* FOOD FIGHT prototype: real players only.
   Join -> guided face scan (so other phones can recognize you) -> aim the back camera at
   another player. Their face gets a blue box; tap it to throw. The server applies the hit
   to that player's phone. */
(() => {
  const $ = (s) => document.querySelector(s);
  const $$ = (s) => [...document.querySelectorAll(s)];

  /* ---------------- data ---------------- */
  const CAT_COLOR = { meat: "#d6453d", plant: "#3a9b4a", carbs: "#d9a227" };
  const CLASSES = {
    meat:  { label: "The Butcherer", desc: "Melee attacks deal 30% more damage.",                 ammo: "burger" },
    plant: { label: "The Guarden Gardian", desc: "Starts with 200 health instead of 100.", maxHp: 200,    ammo: "broccoli" },
    carbs: { label: "The Sugarmancer",desc: "Every third successful hit bounces to one nearby opponent for 50% damage.", ammo: "candy" },
  };
  // Weapons: the four cards (melee) + plate food. melee = target must be close (full or half body on screen).
  const WEAPONS = {
    fork:      { emoji: "🍴", label: "Fork",      range: "melee", color: "#d6453d", desc: "5 damage. You have to be up close." },
    knife:     { emoji: "🔪", label: "Knife",     range: "melee", color: "#b3261e", desc: "5 damage, then they bleed 1 health per second for 3 seconds. Bleeds stack." },
    spoon:     { emoji: "🥄", label: "Spoon",     range: "melee", color: "#7a8a9a", desc: "4 damage. Carrying it gives you a 3% chance to block any attack." },
    chopstick: { emoji: "🥢", label: "Chopstick", range: "reach", color: "#b8862b", desc: "5 damage from up to about 2 m away, from any angle." },
  };
  // Ranged weapons = only the food scanned on your real plate (loadout -> "Scan my plate").
  // Each item on the plate = 5 throws, no reload: when they're gone, they're gone.
  // A hit does 2.5 damage (half a fork) at any distance.
  // Weapon ids are "p_" + the detector's label without spaces; server.js has the same list.
  const PLATE_FOODS = {
    blueberry: ["🫐", "Blueberry", "blueberries", "#3d4a8a"], cheese: ["🧀", "Yellow cheese", "yellow cheese", "#f2a516"],
    "white cheese": ["⬜", "White cheese", "white cheese", "#f1ead0"], "dried orange": ["🍊", "Dried orange", "dried oranges", "#e07b12"],
    bread:     ["🍞", "Bread", "bread", "#d9b67a"],
    oreo:      ["🍪", "Oreo", "Oreos", "#2b2b2b"],      apple:  ["🍎", "Apple", "apples", "#d6453d"],
    banana:    ["🍌", "Banana", "bananas", "#f2d14b"],  orange: ["🍊", "Orange", "oranges", "#f08a1c"],
    broccoli:  ["🥦", "Broccoli", "broccoli", "#3a9b4a"], carrot: ["🥕", "Carrot", "carrots", "#ef7d22"],
    "hot dog": ["🌭", "Hot dog", "hot dogs", "#c4572f"], sandwich: ["🥪", "Sandwich", "sandwiches", "#d9a227"],
    pizza:     ["🍕", "Pizza", "pizza slices", "#e9b44c"], donut: ["🍩", "Donut", "donuts", "#d77fa1"],
    cake:      ["🍰", "Cake", "cake slices", "#f3d9c4"],
  };
  // always listed on the scan screen, so they can be added by hand if the scanner doesn't work
  const MAIN_FOODS = ["blueberry", "cheese", "white cheese", "dried orange", "bread", "oreo"];
  const PER_ITEM = 5, MAX_ITEMS = 10;   // throws per item; most items of one food counted
  const plateWid = (label) => "p_" + label.replace(/\s+/g, "");
  for (const [label, [emoji, name, plural, color]] of Object.entries(PLATE_FOODS)) {
    WEAPONS[plateWid(label)] = { emoji, label: name, plural, color, range: "ranged", plate: true, ammo: PER_ITEM, gapMs: 250 };
  }
  const RANGE_TAG = { melee: "Melee · close", reach: "Melee · 2 m reach", ranged: "Ranged · any distance" };
  const SLOTS = 3;   // battle slots: your card, then 2 plate foods; slot 4 is locked to your plate
  // name -> [category, emoji]. (Food list kept for messages.)
  const FOODS = {
    "hot dog": ["meat", "🌭"], burger: ["meat", "🍔"], hamburger: ["meat", "🍔"], steak: ["meat", "🥩"],
    chicken: ["meat", "🍗"], bacon: ["meat", "🥓"], sausage: ["meat", "🌭"], ham: ["meat", "🍖"],
    meat: ["meat", "🍖"], meatball: ["meat", "🍖"], fish: ["meat", "🐟"], sushi: ["meat", "🍣"], shrimp: ["meat", "🍤"],
    apple: ["plant", "🍎"], banana: ["plant", "🍌"], orange: ["plant", "🍊"], broccoli: ["plant", "🥦"],
    carrot: ["plant", "🥕"], salad: ["plant", "🥗"], tomato: ["plant", "🍅"], grapes: ["plant", "🍇"],
    strawberry: ["plant", "🍓"], avocado: ["plant", "🥑"], corn: ["plant", "🌽"], watermelon: ["plant", "🍉"],
    bread: ["carbs", "🍞"], toast: ["carbs", "🍞"], pizza: ["carbs", "🍕"], pasta: ["carbs", "🍝"],
    noodles: ["carbs", "🍜"], rice: ["carbs", "🍚"], donut: ["carbs", "🍩"], bagel: ["carbs", "🥯"],
    cake: ["carbs", "🍰"], fries: ["carbs", "🍟"], potato: ["carbs", "🥔"], sandwich: ["carbs", "🥪"],
    cookie: ["carbs", "🍪"], croissant: ["carbs", "🥐"], pancake: ["carbs", "🥞"], taco: ["carbs", "🌮"],
  };
  // The game's permanent address. Every QR code (lobby corner + How to play) points here, so a
  // printed QR keeps working. Set this to the Railway link once it's live; while it's empty the QR
  // uses whatever address this page was opened from.
  const GAME_URL = "https://food-fight-production.up.railway.app/";
  const THROW_COOLDOWN = 600;
  // A target whose face fills at least this much of the screen width is close (melee, about 1.5 m or nearer);
  // anything smaller is far (ranged) and takes 25% less damage, unless you have Full Course.
  const MELEE_FRAC = 0.14;
  // ...and at least this much is within about 2 m (chopstick reach)
  const REACH_FRAC = 0.07;
  const PLATE_HP = 140, PLATE_PER_BLOCK = 20;   // the plate blocks 7 attacks
  const RANGE_LABEL = { melee: "close", reach: "2 m", ranged: "far" };
  // distance from the face size; when we're following their body (face turned away), from the body height
  function rangeOf(t, aw, ah) {
    if (t.via === "body" && t.bodyH) { const f = t.bodyH / ah; return f >= 0.9 ? "melee" : f >= 0.55 ? "reach" : "ranged"; }
    const f = t.w / aw;
    return f >= MELEE_FRAC ? "melee" : f >= REACH_FRAC ? "reach" : "ranged";
  }

  // Face matching: ArcFace 512-number fingerprints compared by cosine similarity (1 = identical).
  // In testing the same person scored 0.95+ and different people at most 0.23.
  const MATCH = { threshold: 0.4, margin: 0.08, minFacePx: 36 };
  // Lock-on: once a player's face is confirmed we follow that person, even when their face is
  // covered (e.g. by their own phone), using any face or body still found near the lock.
  const LOCK_TTL_MS = 2500;   // drop a lock after this long with no face or body to follow
  const GAP_MS = 350;         // after this long without a face, the box shows as "following body"

  // Guided scan, one instruction at a time. Each step moves on after `limit` so nobody gets stuck.
  const STEPS = [
    { text: "Look straight at the camera", need: 2, pose: "front", limit: 9000 },
    { text: "Slowly turn your head to the right →", need: 1, pose: "right", limit: 8000 },
    { text: "← Now slowly turn to the left", need: 1, pose: "left", limit: 8000 },
    { text: "↑ Now tilt your head up", need: 1, pose: "up", limit: 8000 },
  ];
  const SCAN_TARGET = STEPS.reduce((n, s) => n + s.need, 0);
  const MIN_SAMPLES = 2, SAMPLE_GAP_MS = 400;

  const sfx = (name) => window.FF_SFX?.play(name);
  const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  /* ---------------- server connection ---------------- */
  let ws = null, roster = [], myId = null;
  const listeners = [];

  function connect() {
    if (ws && ws.readyState <= 1) return;
    ws = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/ws`);
    ws.onopen = () => { if (allianceChoice) sendAlliance(); if ($("#shop").open) renderShop(); };
    ws.onmessage = (e) => { const m = JSON.parse(e.data); handle(m); listeners.slice().forEach((fn) => fn(m)); };
    ws.onclose = () => {
      const wasPlaying = myId != null;
      myId = null; roster = [];
      updateOnline();
      if (wasPlaying && S?.running) { leaveGame(); alert("Lost connection to the game. Join again."); }
      setTimeout(connect, 2000);
    };
  }
  const sendMsg = (m) => ws?.readyState === 1 && ws.send(JSON.stringify(m));
  const waitFor = (type) => new Promise((resolve) => {
    const fn = (m) => { if (m.type === type || m.type === "error") { listeners.splice(listeners.indexOf(fn), 1); resolve(m); } };
    listeners.push(fn);
  });

  function handle(m) {
    switch (m.type) {
      case "board": renderBoard(m.board); renderAlliances(m.alliances || []); break;
      case "roster": {
        const old = new Map(roster.map((p) => [p.id, p]));
        roster = m.players.map((p) => ({ ...p, shieldUntil: old.get(p.id)?.shieldUntil, samples: p.samples.map((d) => new Float32Array(d)) }));
        const mine = roster.find((p) => p.id === myId);
        if (S && mine) { setMyHp(mine.hp, mine.maxHp); updateAllianceHud(); }
        updateOnline(); break;
      }
      case "hp":
        for (const p of roster) if (m.hps[p.id] != null) p.hp = m.hps[p.id];
        if (S && m.hps[myId] != null) setMyHp(m.hps[myId]);
        break;
      case "hit": onHitMe(m); break;
      case "hitConfirm": onHitConfirm(m); break;
      case "ko": onKO(m); break;
      case "shopResult": onShopResult(m); break;
      case "error": if (S?.running) feed(m.message); break;
      case "blessing": onBlessing(m); break;
      case "healResult": onHealResult(m); break;
      case "plate": onPlate(m); break;
      case "revived": {   // someone's Fresh Start saved them
        const p = roster.find((x) => x.id === m.id);
        if (p) { p.hp = m.hp; p.ko = false; }
        if (S?.running && m.id !== myId) feed(`✦ ${m.name} was revived by Fresh Start!`);
        if (S?.running) renderFaces();
        break;
      }
      case "shield": {
        const p = roster.find((x) => x.id === m.id);
        if (p) p.shieldUntil = performance.now() + m.ms;
        break;
      }
    }
  }
  function updateOnline() {
    const n = roster.length;
    $("#online").textContent = n;
    const online = $("#online-lobby");   // its heading was removed; skip if it isn't on the page
    if (online) online.textContent = n ? `${n} playing now` : "";
  }

  /* ---------------- collection (plates) ---------------- */
  function choosePlate(id) {
    const plates = window.FF_PLATES || [];
    const p = plates.find((x) => x.id === id) || plates[0];
    if (!p) return;
    localStorage.setItem("foodfight.plate", p.id);
    // Some plates re-skin the site (retro.css):
    //   blue ("wanderer"): The Wanderer's Offering
    //   brown ("unfinished"): The Unfinished Feast
    //   red  ("kilnward"): The Kilnward, The First Harvest
    //   pale yellow ("hearthwell"): The Hearthwell
    //   steel grey ("ironvow"): The Iron Vow
    //   cream ("threshold"): The Divided Threshold
    // The light ones use the plate's colour as it looks on screen (the 3D lighting brightens it).
    const THEMES = {
      willow: ["wanderer", "#2f62b8"], unfinished: ["unfinished", "#655240"],
      butcher: ["kilnward", "#8a3a24"], harvest: ["kilnward", "#8a3a24"],
      midnight: ["hearthwell", "#ffffe2"],
      terracotta: ["ironvow", "#e2e5eb"],
      golden: ["threshold", "#ffffea"],
    };
    const [theme, themeColor] = THEMES[p.id] || ["", "#e9ebee"];
    document.documentElement.dataset.theme = theme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", themeColor);
    // Join game button takes the plate's colour; dark plate → white text, light plate → black text
    const btn = $("#join-btn");
    if (btn && p.body) {
      const [r, g, b] = [1, 3, 5].map((i) => parseInt(p.body.slice(i, i + 2), 16) / 255)
        .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
      const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      btn.style.setProperty("--plate-btn", p.body);
      btn.style.setProperty("--plate-ink", lum > 0.179 ? "#111" : "#fff");
    }
    $("#plate-label").textContent = p.name;
    // curved along the rim of the plate frame: blessing over the top, plate name under the bottom
    $("#rim-name").textContent = p.name;
    $("#rim-blessing").textContent = p.blessing ? `✦ ${p.blessing.name} ✦` : "";
    $("#plate3d").setAttribute("aria-label", `Your plate, rotating` + (p.blessing ? `. Blessing: ${p.blessing.name}` : ""));
    dispatchEvent(new CustomEvent("ff:plate", { detail: p.id }));
  }
  function renderCollection() {
    const plates = window.FF_PLATES || [];
    const current = localStorage.getItem("foodfight.plate") || "porcelain";
    const shown = plates.find((p) => p.id === current) || plates[0];
    // the plate you're using, with its blessing spelled out
    $("#plate-detail").innerHTML = shown ? `
      <span class="plate-thumb" data-plate-id="${shown.id}" style="--body:${shown.body};--rim:${shown.rim}"></span>
      <div><small>Using</small><b>${escapeHtml(shown.name)}</b>
      ${shown.blessing ? `<p class="blessing-name">✦ Blessing: ${escapeHtml(shown.blessing.name)}</p>
        <p class="blessing-flavor">${escapeHtml(shown.blessing.flavor)}</p>
        <p class="blessing-effect">${escapeHtml(shown.blessing.effect)}</p>` : `<p class="blessing-flavor">No blessing yet.</p>`}</div>` : "";
    $("#plate-grid").innerHTML = plates.map((p) => `<button type="button" class="plate-card${p.id === current ? " current" : ""}" data-id="${p.id}">
        <span class="plate-thumb" style="--body:${p.body};--rim:${p.rim}"></span>
        <b>${escapeHtml(p.name)}</b>
        ${p.blessing ? `<em>✦ ${escapeHtml(p.blessing.name)}</em>` : ""}
        <small>${p.id === current ? "Using" : "Tap to use"}</small>
      </button>`).join("");
    $$(".plate-card").forEach((b) => b.addEventListener("click", () => {
      choosePlate(b.dataset.id); renderCollection();
      $("#plate-detail").scrollIntoView({ block: "nearest", behavior: "smooth" });
    }));
  }

  /* ---------------- leaderboard ---------------- */
  let boardRows = [];          // player rows from the server; empty until it answers
  let flashMeOnBoard = null;   // set after you're stuffed, so the next board update highlights your row
  // Four all-time boards: Last player standing, Kills and Fewest deaths rank the same player rows
  // three ways (Last player standing = most kills in one life);
  // Alliance ranks alliances. Everyone who has ever joined is on them, and anyone can view them.
  const BOARD_SORTS = {
    best:   (a, b) => b.best - a.best || b.realKills - a.realKills || a.realDeaths - b.realDeaths,   // Shop kills don't count here
    kills:  (a, b) => b.kills - a.kills || a.deaths - b.deaths,
    deaths: (a, b) => a.deaths - b.deaths || b.kills - a.kills,
  };
  let boardTab = localStorage.getItem("foodfight.boardTab") || "best";
  if (!BOARD_SORTS[boardTab] && boardTab !== "alliance") boardTab = "best";
  function setBoardTab(tab) {
    boardTab = tab;
    localStorage.setItem("foodfight.boardTab", tab);
    $$(".board-tab").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.board === tab)));
    $("#player-board").hidden = tab === "alliance";
    $("#alliance-board").hidden = tab !== "alliance";
    renderBoard(boardRows);
  }
  $$(".board-tab").forEach((b) => b.addEventListener("click", () => setBoardTab(b.dataset.board)));
  $$(".board-tab").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.board === boardTab)));
  $("#player-board").hidden = boardTab === "alliance";
  $("#alliance-board").hidden = boardTab !== "alliance";
  function renderBoard(rows) {
    boardRows = rows;
    const medal = ["🥇", "🥈", "🥉"];
    const key = BOARD_SORTS[boardTab] ? boardTab : "best";
    const sorted = rows.slice().sort(BOARD_SORTS[key]);
    $$("#player-board th[data-col]").forEach((th) => th.classList.toggle("key", th.dataset.col === key));
    const cell = (col, v) => `<td class="n${col === key ? " key" : ""}">${v}</td>`;
    $("#board-empty").hidden = rows.length > 0;
    $("#board-body").innerHTML = sorted.map((r, i) => `
      <tr class="${S && r.name.toLowerCase() === S.name.toLowerCase() ? "you" : ""}">
        <td>${medal[i] ? medal[i] + " " : ""}${i + 1}</td>
        <td>${escapeHtml(r.name)}</td>
        ${cell("best", r.best)}${cell("kills", r.kills)}${cell("deaths", r.deaths)}
      </tr>`).join("");
    if (flashMeOnBoard && flashMeOnBoard()) flashMeOnBoard = null;
    if ($("#shop").open) renderShop();
  }

  /* ---------------- shop ---------------- */
  // Spend coins (50 per kill) on leaderboard numbers. Bought kills and deaths count on the Kills,
  // Fewest deaths and Alliance boards, not on Last player standing. The server checks everything; prices must match SHOP in server.js.
  const SHOP = [
    { id: "kill", icon: "⚔", name: "+1 kill", who: "For you", cost: 100 },
    { id: "allianceKill", icon: "⚔", name: "+1 kill for your alliance", who: "Adds 1 extra kill to members in alliance", cost: 150, alliance: true },
    { id: "death", icon: "💀", name: "+1 death", who: "For you", cost: 20 },
    { id: "allianceDeath", icon: "💀", name: "+1 death for your alliance", who: "Adds 1 extra death to members in alliance", cost: 50, alliance: true },
    { id: "removeDeath", icon: "🛡", name: "Take 1 death away", who: "From you", cost: 50 },
    { id: "giveDeath", icon: "🎯", name: "Give 1 death", who: "To any player", cost: 50, target: true },
  ];
  let shopTarget = "";
  const shopName = () => $("#name").value.trim().slice(0, 20);
  function renderShop() {
    const name = shopName();
    const me = boardRows.find((r) => r.name.toLowerCase() === name.toLowerCase());
    const coins = me?.coins || 0;
    // alliance money: every member's coins added together
    const pool = me?.alliance ? boardRows.filter((r) => r.alliance?.toLowerCase() === me.alliance.toLowerCase()).reduce((sum, r) => sum + r.coins, 0) : 0;
    $("#shop-team").hidden = !me?.alliance;
    $("#shop-team-name").textContent = me?.alliance ? `⚑ ${me.alliance} alliance money` : "";
    $("#shop-team-coins").textContent = `🪙 ${pool.toLocaleString()}`;
    $("#shop-who").textContent = me ? me.name : name || "No name yet";
    $("#shop-coins").textContent = `🪙 ${coins.toLocaleString()}`;
    $("#shop-hint").textContent = ws?.readyState !== 1 ? "Not connected to the game server, so the shop can't load your coins yet." : !name ? "Type your name in the lobby first." : !me ? "Play a round first to get on the leaderboard." : "";
    const others = boardRows.filter((r) => r !== me).sort((a, b) => a.name.localeCompare(b.name));
    if (!others.some((r) => r.name === shopTarget)) shopTarget = "";
    $("#shop-list").innerHTML = SHOP.map((item) => {
      const noTeam = item.alliance && !me?.alliance;
      const no = !me || coins < item.cost || noTeam || (item.id === "removeDeath" && me.deaths <= 0) || (item.target && !shopTarget);
      const who = noTeam ? `${item.who}. Join an alliance first.` : item.who;
      return `<li>
        <span class="shop-icon">${item.icon}</span>
        <div><b>${item.name}</b><small>${escapeHtml(who)}</small>${item.target ? `
          <select id="shop-target" aria-label="Player who gets the death"><option value="">Choose a player</option>${others.map((r) =>
            `<option value="${escapeHtml(r.name)}"${r.name === shopTarget ? " selected" : ""}>${escapeHtml(r.name)}</option>`).join("")}</select>` : ""}</div>
        <button type="button" data-buy="${item.id}" aria-label="Buy ${item.name} for ${item.cost} coins"${no ? " disabled" : ""}>🪙 ${item.cost}</button>${item.alliance ? `
        <button type="button" class="team-pay" data-buy="${item.id}" data-pay="alliance"${noTeam || pool < item.cost ? " disabled" : ""}>Use alliance money · 🪙 ${item.cost}</button>` : ""}
      </li>`;
    }).join("");
  }
  function onShopResult(m) {
    $("#shop-msg").textContent = m.message;
    sfx(m.ok ? "heal" : "empty");
  }

  // alliance board: members' combined kills and deaths
  let allianceRows = [];
  function renderAlliances(rows) {
    allianceRows = rows;
    const medal = ["🥇", "🥈", "🥉"];
    const mine = myAllianceChoice().toLowerCase();
    $("#alliance-empty").hidden = rows.length > 0;
    $("#alliance-body").innerHTML = rows.map((r, i) => `
      <tr class="${mine && r.name.toLowerCase() === mine ? "you" : ""}">
        <td>${medal[i] ? medal[i] + " " : ""}${i + 1}</td>
        <td>⚑ ${escapeHtml(r.name)} <small>${r.members} ${r.members === 1 ? "member" : "members"}</small></td>
        <td class="n">${r.kills}</td>
        <td class="n">${r.deaths}</td>
      </tr>`).join("");
    if ($("#alliance-sheet")?.open) renderAllianceSheet();
  }

  /* ---------------- alliance picker ---------------- */
  // Everyone starts solo on every visit; joining is a choice made in the Join Alliance sheet.
  let allianceChoice = "";
  const myAllianceChoice = () => allianceChoice;
  function setAlliance(name) {
    allianceChoice = (name || "").trim().replace(/\s+/g, " ").slice(0, 20);
    updateAllianceButton();
    renderAlliances(allianceRows);
    sendAlliance();
  }
  // tell the server, so you count as a member before you've played
  const sendAlliance = () => sendMsg({ type: "setAlliance", name: $("#name").value.trim().slice(0, 20), alliance: allianceChoice });
  function updateAllianceButton() {
    const a = myAllianceChoice();
    $("#open-alliance").classList.toggle("joined", !!a);
    $("#alliance-status").innerHTML = a
      ? `⚑ You're in <b>${escapeHtml(a)}</b> · <button type="button" id="go-solo">Play solo instead</button>`
      : "Playing solo";
  }
  function allianceView(which) {
    ["home", "join", "create"].forEach((v) => ($(`#alliance-${v}`).hidden = v !== which));
    if (which === "join") { $("#alliance-search").value = ""; renderAllianceSheet(); }
    if (which === "create") { $("#alliance-create-msg").textContent = ""; $("#alliance-name").value = ""; }
  }
  function renderAllianceSheet() {
    const mine = myAllianceChoice().toLowerCase();
    const q = ($("#alliance-search")?.value || "").trim().toLowerCase();
    const list = allianceRows.filter((r) => r.name.toLowerCase().includes(q));
    $("#alliance-list").innerHTML = list.length ? list.map((r) => {
      const isMine = r.name.toLowerCase() === mine;
      return `<li class="${isMine ? "mine" : ""}"><span class="who"><b>⚑ ${escapeHtml(r.name)}</b>
        <small>${r.members} ${r.members === 1 ? "member" : "members"} · ${r.kills} ${r.kills === 1 ? "kill" : "kills"} · ${r.deaths} ${r.deaths === 1 ? "death" : "deaths"}</small></span>
        ${isMine ? "<span>✓ Joined</span>" : `<button type="button" data-join="${escapeHtml(r.name)}">Join</button>`}</li>`;
    }).join("") : `<li class="none">${q ? "No alliance matches “" + escapeHtml(q) + "”" : "No alliances yet. Go back and create one!"}</li>`;
  }

  /* ---------------- lobby ---------------- */
  function initLobby() {
    connect();
    loadFaceModels();   // start the downloads now so the scan doesn't wait for them
    loadBodyModel();
    $("#name").value = localStorage.getItem("foodfight.name") || "";
    localStorage.removeItem("foodfight.alliance");   // old saved choice: everyone now starts solo
    updateAllianceButton();
    $("#name").addEventListener("change", () => { if (allianceChoice) sendAlliance(); });
    $("#open-alliance").addEventListener("click", () => { allianceView("home"); $("#alliance-sheet").showModal(); });
    $("#alliance-status").addEventListener("click", (e) => { if (e.target.id === "go-solo") setAlliance(""); });
    $("#alliance-go-join").addEventListener("click", () => allianceView("join"));
    $("#alliance-go-create").addEventListener("click", () => allianceView("create"));
    $$(".alliance-back").forEach((b) => b.addEventListener("click", () => allianceView("home")));
    $("#alliance-search").addEventListener("input", renderAllianceSheet);
    $("#alliance-list").addEventListener("click", (e) => {
      const b = e.target.closest("[data-join]");
      if (b) { setAlliance(b.dataset.join); $("#alliance-sheet").close(); }
    });
    $("#alliance-create").addEventListener("submit", async (e) => {
      e.preventDefault();
      const typed = $("#alliance-name").value.trim().replace(/\s+/g, " ").slice(0, 20);
      if (!typed) return;
      const reply = waitFor("allianceCreated");
      if (ws?.readyState !== 1) { connect(); $("#alliance-create-msg").textContent = "Connecting to the game server… try again in a second."; return; }
      sendMsg({ type: "createAlliance", name: typed });
      const res = await Promise.race([reply, sleep(5000).then(() => null)]);
      if (!res) { $("#alliance-create-msg").textContent = "The game server didn't answer. Try again."; return; }
      setAlliance(res.name);
      if (res.existed) { $("#alliance-create-msg").textContent = `“${res.name}” already exists, so you joined it.`; await sleep(1200); }
      $("#alliance-sheet").close();
    });
    const updateClass = () => {
      const cls = $("input[name=cls]:checked").value;
      $("#class-desc").textContent = CLASSES[cls].desc;
      dispatchEvent(new CustomEvent("ff:class", { detail: cls }));   // 3D plate shows this class's food
    };
    $$("input[name=cls]").forEach((r) => r.addEventListener("change", updateClass));
    const savedCls = localStorage.getItem("foodfight.cls");
    if (savedCls && CLASSES[savedCls]) $(`input[value=${savedCls}]`).checked = true;
    updateClass();
    choosePlate(localStorage.getItem("foodfight.plate") || "porcelain");

    let paused = false;
    $("#motion-toggle").addEventListener("click", (e) => {
      paused = !paused;
      e.currentTarget.setAttribute("aria-pressed", paused);
      e.currentTarget.textContent = paused ? "▶" : "❚❚";
      dispatchEvent(new CustomEvent("ff:pause", { detail: paused }));
    });

    // corner buttons -> sheets
    $("#open-collection").addEventListener("click", () => { renderCollection(); $("#collection").showModal(); });
    $("#open-shop").addEventListener("click", () => { connect(); $("#shop-msg").textContent = ""; renderShop(); $("#shop").showModal(); });
    $("#shop-list").addEventListener("change", (e) => { if (e.target.id === "shop-target") { shopTarget = e.target.value; renderShop(); } });
    $("#shop-list").addEventListener("click", (e) => {
      const b = e.target.closest("[data-buy]"); if (!b) return;
      window.FF_SFX?.unlock();
      if (ws?.readyState !== 1) { connect(); $("#shop-msg").textContent = "Connecting to the game server… try again in a second."; return; }
      $$("#shop-list button").forEach((x) => (x.disabled = true));   // no double buys; the new board turns them back on
      const reply = waitFor("shopResult");
      sendMsg({ type: "buy", name: shopName(), item: b.dataset.buy, target: shopTarget, pay: b.dataset.pay });
      Promise.race([reply, sleep(5000)]).then(renderShop);
    });
    $("#open-howto").addEventListener("click", () => $("#howto").showModal());
    $$(".sheet").forEach((d) => {
      d.querySelector(".sheet-close").addEventListener("click", () => d.close());
      d.addEventListener("click", (e) => { if (e.target === d) d.close(); });   // tap outside to close
    });

    // QR codes: always shown in the lobby corner, and in How to play
    // QR address: the fixed GAME_URL, else the public address the server reports, else this page's own address
    const url = GAME_URL || window.FF_CONFIG?.publicUrl || location.origin + location.pathname;
    // localhost / home-network addresses only work on this computer or this Wi-Fi: say so under the QR
    const localOnly = /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(new URL(url).hostname);
    $("#lobby-qr small").textContent = localOnly ? "This computer only" : "Tap to enlarge";
    $("#lobby-qr").classList.toggle("local-only", localOnly);
    $("#share-url").textContent = url.replace(/^https?:\/\//, "").replace(/\/$/, "");
    $("#qr-big-url").textContent = $("#share-url").textContent;
    if (window.qrcode) {
      const qr = qrcode(0, "M"); qr.addData(url); qr.make();
      // margin = the blank border scanners need: 4 squares wide (4 squares x 4 px each)
      const svg = qr.createSvgTag({ cellSize: 4, margin: 16, scalable: true });
      $("#qr").innerHTML = svg;
      $("#lobby-qr-code").innerHTML = svg;
      $("#qr-big-code").innerHTML = svg;
    }
    // tap the corner QR to show it full screen for a friend to scan
    $("#lobby-qr").addEventListener("click", () => $("#qr-big").showModal());
    $("#qr-big-close").addEventListener("click", () => $("#qr-big").close());
    $("#qr-big").addEventListener("click", (e) => { if (e.target === $("#qr-big")) $("#qr-big").close(); });

    $("#join-form").addEventListener("submit", (e) => {
      e.preventDefault();
      const name = $("#name").value.trim().slice(0, 20);
      if (!name) return;
      const cls = $("input[name=cls]:checked").value;
      localStorage.setItem("foodfight.name", name);
      localStorage.setItem("foodfight.cls", cls);
      window.FF_SFX?.unlock();   // phones only allow sound after a tap
      startGame(name, cls);
    });
  }

  /* ---------------- vision engine (Web Workers) ----------------
     face-worker.js: ONNX Runtime Web + InsightFace (SCRFD face finder + ArcFace fingerprints)
     body-worker.js: Google MediaPipe person detector (keeps a lock when the face is hidden)
     The page grabs a camera frame, hands the pixels to a worker, and gets boxes back, so the
     camera view and the HUD never wait on the models. */
  const FRAME_MAX = 1280, BODY_MAX = 640;   // longest side of the frame sent to each worker
  const frameCanvas = document.createElement("canvas");
  const frameCtx = frameCanvas.getContext("2d", { willReadFrequently: true });
  // copy the current video frame (at most `max` px on its long side) -> { rgba buffer, w, h, k }
  function grabFrame(video, max) {
    const vw = video.videoWidth, vh = video.videoHeight;
    if (!vw || !vh) return null;
    const k = Math.min(1, max / Math.max(vw, vh));
    const w = Math.round(vw * k), h = Math.round(vh * k);
    if (frameCanvas.width !== w) frameCanvas.width = w;
    if (frameCanvas.height !== h) frameCanvas.height = h;
    frameCtx.drawImage(video, 0, 0, w, h);
    return { rgba: frameCtx.getImageData(0, 0, w, h).data.buffer, w, h, k };
  }
  // one worker = one model. Requests are answered by id.
  function makeWorker(url, opts, kind) {
    const wk = { worker: null, ready: false, loading: null, seq: 0, pending: new Map() };
    wk.load = () => {
      if (wk.loading) return wk.loading;
      wk.loading = new Promise((resolve) => {
        try { wk.worker = new Worker(url, opts); } catch (err) { console.warn(err); wk.loading = null; return resolve(false); }
        wk.worker.onmessage = ({ data: m }) => {
          if (m.type === "ready") { wk.ready = true; resolve(true); }
          else if (m.type === "error") { console.warn(kind + " worker:", m.message); wk.loading = null; wk.worker.terminate(); resolve(false); }
          else if (m.type === kind) { const fn = wk.pending.get(m.id); wk.pending.delete(m.id); fn?.(m[kind] || []); if (m.error) console.warn(m.error); }
        };
        wk.worker.onerror = (e) => { console.warn(kind + " worker failed", e.message); wk.loading = null; resolve(false); };
        wk.worker.postMessage({ type: "init" });
      });
      return wk.loading;
    };
    wk.ask = (msg, transfer) => new Promise((resolve) => {
      if (!wk.ready) return resolve([]);
      const id = ++wk.seq;
      wk.pending.set(id, resolve);
      wk.worker.postMessage({ ...msg, type: "detect", id }, transfer);
    });
    return wk;
  }
  const faceEngine = makeWorker("face-worker.js?v=1", { type: "module" }, "faces");
  const bodyEngine = makeWorker("body-worker.js?v=1", undefined, "bodies");
  let faceReady = false;
  const loadFaceModels = () => faceEngine.load().then((ok) => (faceReady = ok));
  const loadBodyModel = () => bodyEngine.load();

  // faces in video pixels: [{ box: {x,y,width,height}, score, kps, pose: {yaw,pitch}, descriptor: Float32Array(512) | null }]
  // size: detector input (bigger finds smaller, farther faces but is slower). fresh: skip the worker's fingerprint reuse.
  async function detectFaces(video, size = 480, fresh = false) {
    const f = grabFrame(video, FRAME_MAX);
    if (!f) return [];
    const faces = await faceEngine.ask({ rgba: f.rgba, w: f.w, h: f.h, size, fresh }, [f.rgba]);
    if (f.k !== 1) for (const d of faces) {
      d.box = { x: d.box.x / f.k, y: d.box.y / f.k, width: d.box.width / f.k, height: d.box.height / f.k };
    }
    return faces;
  }
  // people in video pixels: [{ class: "person", score, bbox: [x, y, w, h] }]
  async function detectBodies(video) {
    const f = grabFrame(video, BODY_MAX);
    if (!f) return [];
    const bodies = await bodyEngine.ask({ rgba: f.rgba, w: f.w, h: f.h }, [f.rgba]);
    return bodies.map((b) => ({ ...b, bbox: b.bbox.map((n) => n / f.k) }));
  }

  // food on the real plate, in video pixels: [{ label: "oreo" | "apple" | ..., score, bbox: [x, y, w, h] }]
  const foodEngine = makeWorker("food-worker.js?v=3", undefined, "foods");
  async function detectFoods(video) {
    const f = grabFrame(video, 960);
    if (!f) return [];
    const foods = await foodEngine.ask({ rgba: f.rgba, w: f.w, h: f.h }, [f.rgba]);
    return foods.map((d) => ({ ...d, bbox: d.bbox.map((n) => n / f.k) }));
  }

  /* ---------------- plate scan (loadout): count the real food on your plate ----------------
     Live: the back camera looks at the plate, boxes show what was found, and the counts are the
     most common result of the last few frames (so one bad frame doesn't change them). The player
     can fix a count with − / + before using it. Resolves { label: count } or null if cancelled. */
  let plateScanId = 0;
  // limitMs: close by itself after this long (mid-battle rescan). rescan: reuse the battle camera.
  // manual: no camera, the player types in their food with − / + (starting from `start`). The
  // "Enter manually" button on the scan screen switches to this at any time.
  function scanPlate({ limitMs = 0, rescan = false, manual = false, start = {} } = {}) {
    const id = ++plateScanId;
    const video = $("#food-cam");
    const live = () => plateScanId === id && !$("#food-scan").hidden;
    const scanning = () => live() && !manual;
    let counts = { ...start }, edited = false;
    const history = [];
    const status = (t, warn = false) => { $("#food-status").textContent = t; $("#food-status").classList.toggle("warn", warn); };
    let shown = null;
    const renderCounts = () => {
      const rows = [...MAIN_FOODS.map((label) => [label, counts[label] || 0]),
        ...Object.entries(counts).filter(([label, n]) => !MAIN_FOODS.includes(label) && (n > 0 || edited))];
      // only rebuild when a number changed, so a tap on − / + is never lost to a redraw
      const key = JSON.stringify(rows);
      if (key === shown) return;
      shown = key;
      $("#food-counts").innerHTML = rows.map(([label, n]) => {
        const [emoji, name, plural] = PLATE_FOODS[label];
        return `<div class="food-row"><span>${emoji}</span><b>${n} ${n === 1 ? name : plural}</b><small>= ${n * PER_ITEM} throws</small>
          <button type="button" data-food="${label}" data-d="-1" aria-label="One less ${name}">−</button>
          <button type="button" data-food="${label}" data-d="1" aria-label="One more ${name}">+</button></div>`;
      }).join("");
      const total = Object.values(counts).reduce((a, b) => a + b, 0);
      $("#food-use").disabled = total === 0;
      $("#food-use").textContent = total ? `Use ${total} item${total === 1 ? "" : "s"} (${total * PER_ITEM} throws)` : "Use this food";
    };
    const drawBoxes = (foods) => {
      const vw = video.videoWidth, vh = video.videoHeight, el = video.getBoundingClientRect();
      if (!vw || !el.width) return;
      const s = Math.min(el.width / vw, el.height / vh), ox = (el.width - vw * s) / 2, oy = (el.height - vh * s) / 2;
      $("#food-boxes").innerHTML = foods.map((f) => {
        const [x, y, w, h] = f.bbox, info = PLATE_FOODS[f.label];
        return info ? `<div class="food-box" style="left:${ox + x * s}px;top:${oy + y * s}px;width:${w * s}px;height:${h * s}px"><i>${info[0]} ${info[1]}</i></div>` : "";
      }).join("");
    };
    // most common count per food over the last 5 frames
    const steady = () => {
      const out = {};
      for (const label of new Set(history.flatMap((h) => Object.keys(h)))) {
        const seen = history.map((h) => h[label] || 0), tally = {};
        seen.forEach((n) => (tally[n] = (tally[n] || 0) + 1));
        out[label] = +Object.entries(tally).sort((a, b) => b[1] - a[1] || b[0] - a[0])[0][0];
      }
      return out;
    };

    return new Promise((resolve) => {
      const finish = (result) => {
        if (plateScanId !== id) return;
        plateScanId++;
        $("#food-scan").hidden = true;
        $("#food-boxes").innerHTML = "";
        clearInterval(timer);
        if (rescan) video.srcObject = null;   // the battle keeps using the camera
        else stopCamera();
        resolve(result);
      };
      // mid-battle rescan: protected for limitMs, then straight back to the fight
      let timer = null;
      const setMode = () => {
        $("#food-scan h2").textContent = manual ? "Enter your food" : rescan ? "Loadout · Rescan your plate" : "Scan your plate";
        $("#food-sub").textContent = manual ? "Count the food on your plate and tap + for each item." : "Hold your phone above the plate.";
        $("#food-stage").hidden = $("#food-manual").hidden = $("#food-rule-tip").hidden = manual;
        if (manual) { edited = true; $("#food-boxes").innerHTML = ""; status(""); }
      };
      $("#food-manual").onclick = () => {
        manual = true;
        if (rescan) video.srcObject = null;   // the battle keeps using the camera
        else stopCamera();
        setMode(); renderCounts();
        $("#food-scan").scrollTop = 0;
      };
      $("#food-cancel").textContent = rescan ? "Back to the fight" : "Cancel";
      $("#food-timer").hidden = !limitMs;
      if (limitMs) {
        const end = performance.now() + limitMs;
        const tick = () => {
          const left = Math.max(0, Math.ceil((end - performance.now()) / 1000));
          $("#food-timer").textContent = `🛡 Protected · ${left}s left`;
          $("#food-timer").classList.toggle("low", left <= 5);
          if (left <= 0) finish(null);
        };
        tick();
        timer = setInterval(tick, 250);
      }
      $("#food-use").onclick = () => finish(Object.fromEntries(Object.entries(counts).map(([l, n]) => [l, Math.min(MAX_ITEMS, n)])));
      $("#food-cancel").onclick = () => finish(null);
      $("#food-counts").onclick = (e) => {
        const b = e.target.closest("[data-food]"); if (!b) return;
        edited = true;   // the player's numbers win from now on
        counts[b.dataset.food] = Math.max(0, Math.min(MAX_ITEMS, (counts[b.dataset.food] || 0) + +b.dataset.d));
        renderCounts();
      };
      $("#food-scan").hidden = false;
      $("#food-counts").innerHTML = "";
      renderCounts();
      status("Starting camera… Allow access if asked.");
      setMode();

      if (!manual) (async () => {
        const cam = rescan && stream?.active
          ? (video.srcObject = stream, await video.play().catch(() => {}), true)
          : await openCamera(video, "environment").then(() => true, () => false);
        if (!scanning()) {
          // switched to manual (or closed) while the camera was still starting: turn it off again
          if (cam && !rescan && (live() || (plateScanId === id + 1 && !$("#loadout").hidden))) stopCamera();
          return;
        }
        if (!cam) return status("The camera is blocked. Add your food below with +.", true);
        if (!foodEngine.ready) status("Loading food recognition…");
        const ok = await Promise.race([foodEngine.load(), sleep(45000).then(() => false)]);
        if (!scanning()) return;
        if (!ok) return status("The scanner didn't load. Add your food below with +.", true);
        while (scanning()) {
          let foods = [];
          try { foods = await detectFoods(video); } catch {}
          if (!scanning()) return;
          drawBoxes(foods);
          const frame = {};
          for (const f of foods) if (PLATE_FOODS[f.label]) frame[f.label] = (frame[f.label] || 0) + 1;
          history.push(frame); if (history.length > 5) history.shift();
          if (!edited) { counts = steady(); renderCounts(); }
          const total = Object.values(counts).reduce((a, b) => a + b, 0);
          status(total ? "Looks right? Tap Use. Fix a count with − / +." : "Hold the phone above your plate so the whole plate is in view. Not working? Add your food with +.");
          await sleep(150);
        }
      })();
    });
  }

  // Each player's score = their closest scan sample (cosine similarity of ArcFace fingerprints:
  // the same person is usually above 0.5, different people below 0.25).
  // Confident = similar enough AND clearly more similar than anyone else.
  const cosine = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; };
  function matchFace(descriptor, people, facePx) {
    if (!descriptor || facePx < MATCH.minFacePx) return null;
    const ranked = people.map((p) => ({
      p, sim: Math.max(...p.samples.map((s) => (s.length === descriptor.length ? cosine(descriptor, s) : -1))),
    })).sort((a, b) => b.sim - a.sim);
    if (!ranked.length) return null;
    const [best, second] = ranked;
    const ok = best.sim >= MATCH.threshold && (!second || best.sim - second.sim >= MATCH.margin);
    return ok ? { player: best.p, distance: 1 - best.sim } : null;
  }

  /* ---------------- cameras ---------------- */
  let stream = null;
  async function openCamera(video, facing) {
    stopCamera();
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: facing }, audio: false });
    video.srcObject = stream;
    await video.play().catch(() => {});
    for (let i = 0; i < 50 && video.readyState < 2; i++) await sleep(100);
  }
  function stopCamera() { stream?.getTracks().forEach((t) => t.stop()); stream = null; }

  /* ---------------- game ---------------- */
  let S = null;

  function startGame(name, cls) {
    flashMeOnBoard = null;
    S = { name, cls, plate: localStorage.getItem("foodfight.plate") || "porcelain", hp: 100, kills: 0, ammo: {}, plateFood: {}, lastThrow: 0,
          running: true, faces: [], tracks: [], locked: null, loop: null, ko: false, scanId: 0 };
    $("#lobby").hidden = true;
    $("#game").hidden = false;
    $("#ko").hidden = true;
    $("#arena").innerHTML = ""; $("#faces").innerHTML = "";
    $("#feed").textContent = ""; $("#feed").classList.remove("on");
    $("#hud-name").textContent = `${name} · ${CLASSES[cls].label}`;
    $("#kills").textContent = 0;
    S.maxHp = CLASSES[cls].maxHp || 100;
    setMyHp(S.maxHp);
    updateAllianceHud();
    $("#hotbar").innerHTML = "";
    $("#heal").classList.remove("cooling"); $("#heal-label").textContent = "+25"; $("#heal-cd").style.height = "0%";
    if (cls === "carbs") showBounceCharge(0); else $("#ammo-hint").textContent = "Tap a blue box to attack";
    runFaceScan();
  }

  /* ---------------- guided face scan ---------------- */
  const ring = (frac) => { $("#scan-progress").style.strokeDashoffset = 295.3 * (1 - Math.min(1, frac)); };
  function scanStep(text, warn = false) { const el = $("#scan-step"); el.textContent = text; el.classList.toggle("warn", warn); }
  function scanDots(active) {
    $$("#scan-dots li").forEach((li, i) => { li.className = i < active ? "complete" : i === active ? "active" : ""; });
  }

  async function runFaceScan() {
    const id = ++S.scanId;
    const current = () => S?.running && S.scanId === id;
    const dialog = $(".scan-dialog");
    $("#scan").hidden = false;
    dialog.classList.remove("done");
    $("#scan-retry").hidden = true;
    ring(0); scanDots(0);

    // camera and face engine start together
    scanStep("Starting camera… Allow access if asked.");
    const cam = openCamera($("#selfie"), "user").then(() => true, () => false);
    const engine = loadFaceModels();
    if (!(await cam)) return current() && scanFail("Camera access was blocked. Allow the camera in your browser settings, then try again.");
    if (!faceReady) scanStep("Loading face recognition…");
    const ok = await Promise.race([engine, sleep(45000).then(() => false)]);
    if (!current()) return;
    if (!ok) return scanFail("Face recognition didn't load. Check your connection and try again.");

    const samples = [];
    const frontPitch = [];
    for (let s = 0; s < STEPS.length && current(); s++) {
      const step = STEPS[s];
      scanDots(s); scanStep(step.text);
      const start = performance.now();
      let got = 0, lastSample = 0;
      while (current() && got < step.need && performance.now() - start < step.limit) {
        let dets = [];
        try { dets = await detectFaces($("#selfie"), 320, true); } catch {}
        if (!current()) return;
        if (dets.length === 0) { scanStep("Can't see your face. Move into the circle", true); await sleep(120); continue; }
        if (dets.length > 1) { scanStep("Only one face please", true); await sleep(120); continue; }
        const d = dets[0];
        if (d.box.width < 70 || !d.descriptor) { scanStep("Move a little closer", true); await sleep(120); continue; }
        const { yaw, pitch } = d.pose;   // from the 5 face points (eyes, nose, mouth corners)
        const basePitch = frontPitch.length ? frontPitch.reduce((a, b) => a + b) / frontPitch.length : 0.6;
        const poseOk = step.pose === "front" ? Math.abs(yaw) < 0.15
          : step.pose === "right" ? yaw < -0.2
          : step.pose === "left" ? yaw > 0.2
          : pitch < basePitch - 0.08 && Math.abs(yaw) < 0.25;   // up
        scanStep(step.text);
        if (!poseOk || performance.now() - lastSample < SAMPLE_GAP_MS) { await sleep(60); continue; }
        if (step.pose === "front") frontPitch.push(pitch);
        samples.push(Array.from(d.descriptor, (x) => Math.round(x * 1000) / 1000));   // 3 decimals keeps messages small
        got++; lastSample = performance.now();
        ring(samples.length / SCAN_TARGET);
        const stage = $("#scan-stage"); stage.classList.remove("pulse"); void stage.offsetWidth; stage.classList.add("pulse");
      }
    }
    if (!current()) return;
    if (samples.length < MIN_SAMPLES) return scanFail("Couldn't get a clear look at your face. Find better light and try again.");

    // done: join the game with these face samples
    ring(1); scanDots(STEPS.length);
    dialog.classList.add("done");
    scanStep("Face confirmed!");
    await sleep(700);
    if (!current()) return;
    $("#scan").hidden = true;
    stopCamera();
    await pickRealPlate();                  // the plate they were given in real life
    if (!current()) return;
    const card = await pickCard();          // the only melee weapon for this round
    if (!current()) return;
    S.loadout = [card, ...await chooseLoadout()];   // then plate food
    if (!current()) return;
    selectWeapon(S.loadout[0]);
    connect();
    for (let i = 0; i < 30 && ws.readyState !== 1; i++) await sleep(100);
    const reply = waitFor("welcome");
    sendMsg({ type: "join", name: S.name, cls: S.cls, plate: localStorage.getItem("foodfight.plate") || "porcelain",
      alliance: allianceChoice, loadout: S.loadout, plateFood: S.plateFood, samples });
    const res = await Promise.race([reply, sleep(8000).then(() => ({ type: "error", message: "The game server didn't answer." }))]);
    if (!current()) return;
    if (res.type === "error") { $("#scan").hidden = false; return scanFail(res.message); }
    myId = res.id;
    startArena();
  }

  /* ---------------- which plate did you get: right after the face scan ---------------- */
  // The player matches the real plate in their hands to one of these, by its food and name.
  // That plate is their shield and blessing for the round.
  function pickRealPlate() {
    const plates = ownedPlates();
    if (!plates.length) return Promise.resolve();   // plate3d.js didn't load: keep the saved plate
    let pics = {};
    try { pics = window.FF_PLATE_PICTURES?.() || {}; } catch {}
    let picked = null;
    $("#plate-choices").innerHTML = plates.map((p) => `
      <button type="button" class="plate-choice" data-plate="${p.id}" aria-pressed="false">
        ${pics[p.id] ? `<img src="${pics[p.id]}" alt="">` : `<span class="plate-thumb" style="--body:${p.body};--rim:${p.rim}"></span>`}
        <b>${escapeHtml(p.name)}</b><small>${escapeHtml(p.foods || "")}</small>
      </button>`).join("");
    const render = () => {
      $$("#plate-choices .plate-choice").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.plate === picked?.id)));
      $("#plate-go").disabled = !picked;
      $("#plate-go").textContent = picked ? "This is my plate" : "Choose your plate";
      $("#plate-desc").textContent = picked?.blessing ? `✦ ${picked.blessing.name}: ${picked.blessing.effect}` : "";
    };
    return new Promise((resolve) => {
      $("#plate-choices").onclick = (e) => {
        const b = e.target.closest("[data-plate]"); if (!b) return;
        picked = plates.find((p) => p.id === b.dataset.plate);
        render();
      };
      $("#plate-go").onclick = () => {
        if (!picked) return;
        choosePlate(picked.id);   // saves it and updates the lobby
        S.plate = picked.id;
        $("#plate-screen").hidden = true;
        resolve();
      };
      render();
      $("#plate-screen").hidden = false;
      $("#plate-choices").scrollTop = 0;
    });
  }

  /* ---------------- pick a card: after the plate ---------------- */
  // Four face-down cards, one per melee weapon, shuffled every time. The player taps one without
  // knowing what it is; it flips over and that weapon is their only melee weapon for the round.
  const CARD_WEAPONS = ["fork", "chopstick", "spoon", "knife"];
  function pickCard() {
    const deck = CARD_WEAPONS.slice();
    for (let i = deck.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [deck[i], deck[j]] = [deck[j], deck[i]]; }
    let picked = -1;   // no swapping: the first card tapped is final
    const render = () => {
      $("#card-pick").innerHTML = deck.map((id, i) => {
        if (i !== picked) return `<button type="button" class="melee-card back" data-card="${i}" aria-label="Card ${i + 1}, face down"${picked >= 0 ? " disabled" : ""}><span>?</span></button>`;
        const w = WEAPONS[id];
        return `<div class="melee-card picked">
          <i class="corner">${w.emoji}</i><span>${w.emoji}</span><b>${w.label}</b><small>${RANGE_TAG[w.range]}</small><i class="corner bottom">${w.emoji}</i>
        </div>`;
      }).join("");
      const w = WEAPONS[deck[picked]];
      $("#card-desc").textContent = w ? `You got the ${w.label}! ${w.desc}` : "Tap a card to flip it. You only get one pick.";
      $("#card-go").disabled = !w;
      $("#card-go").textContent = w ? "Continue" : "Pick a card";
    };
    return new Promise((resolve) => {
      $("#card-pick").onclick = (e) => {
        const b = e.target.closest("[data-card]"); if (!b || picked >= 0) return;
        picked = +b.dataset.card;
        render();
        $("#card-go").focus({ preventScroll: true });
      };
      $("#card-go").onclick = () => {
        if (picked < 0) return;
        $("#card-screen").hidden = true;
        resolve(deck[picked]);
      };
      render();
      $("#card-screen").hidden = false;
    });
  }

  /* ---------------- loadout: food slots + locked plate slot (the melee card is already picked) ---------------- */
  const ownedPlates = () => window.FF_PLATES || [];
  const FOOD_SLOTS = SLOTS - 1;   // in battle, slot 1 is the card
  function chooseLoadout() {
    // food slots start empty every round
    const slots = Array(FOOD_SLOTS).fill(null);
    const freeSlot = () => slots.indexOf(null);
    let picking = false;
    $("#plate-pick-msg").textContent = "";
    const render = () => {
      const plates = window.FF_PLATES || [];
      const plate = plates.find((p) => p.id === S.plate) || plates[0];
      const owned = ownedPlates();
      $("#loadout-slots").innerHTML = slots.map((w, i) => w
        ? `<button type="button" class="slot filled" data-slot="${i}"><span>${WEAPONS[w].emoji}</span>${WEAPONS[w].label}<small>Food ${i + 1}</small></button>`
        : `<button type="button" class="slot" data-slot="${i}"><span>＋</span>Plate food<small>Food ${i + 1}</small></button>`).join("") +
        // locked to your plate (shield + blessing). Tap to swap if you own more than one.
        (plate ? `<button type="button" class="slot filled plate-slot${picking ? " picking" : ""}" data-plate-slot aria-label="Locked: your plate ${escapeHtml(plate.name)}${owned.length > 1 ? ". Tap to change" : ""}">
          <span class="plate-thumb" style="--body:${plate.body};--rim:${plate.rim}"></span>
          <div><small>🔒 Your plate</small><b>${escapeHtml(plate.name)}</b>${plate.blessing ? `<em>✦ ${escapeHtml(plate.blessing.name)}</em>` : ""}</div>
          ${owned.length > 1 ? `<i class="swap">${picking ? "Close" : "Change"}</i>` : ""}</button>` : "");
      $("#plate-pick").hidden = !picking;
      $("#plate-pick").innerHTML = picking ? owned.map((p) => `
        <button type="button" class="plate-opt${p.id === plate?.id ? " current" : ""}" data-plate="${p.id}">
          <span class="plate-thumb" style="--body:${p.body};--rim:${p.rim}"></span>
          <b>${escapeHtml(p.name)}</b>${p.blessing ? `<small>✦ ${escapeHtml(p.blessing.name)}</small>` : ""}
        </button>`).join("") : "";
      // ranged weapons: only the food scanned on your real plate
      const scanned = Object.keys(S.plateFood).filter((id) => S.plateFood[id] > 0);
      $("#plate-food-summary").textContent = scanned.length
        ? scanned.map((id) => `${WEAPONS[id].emoji} ${S.plateFood[id]} ${S.plateFood[id] === 1 ? WEAPONS[id].label : WEAPONS[id].plural} = ${S.plateFood[id] * PER_ITEM} throws`).join(" · ")
        : "Put real food on your plate and scan it: 1 food item = 5 throws.";
      $("#plate-food-scan").textContent = scanned.length ? "📷 Scan my plate again" : "📷 Scan my plate";
      const list = scanned;
      $("#weapon-list").innerHTML = list.map((id) => {
        const w = WEAPONS[id], n = S.plateFood[id];
        const tag = w.plate ? "From your plate · any distance" : RANGE_TAG[w.range];
        const desc = w.plate ? `${n} on your plate × ${PER_ITEM} = ${n * PER_ITEM} throws. 2.5 damage at any distance. No reload: when they're gone, they're gone.` : w.desc;
        return `
        <button type="button" class="weapon ${slots.includes(id) ? "equipped" : ""}${w.plate ? " from-plate" : ""}" data-weapon="${id}">
          <span>${w.emoji}</span><div><b>${w.label}${w.plate ? ` ×${n * PER_ITEM}` : ""}</b> <em class="${w.range}">${tag}</em><small>${desc}</small></div>
        </button>`;
      }).join("");
    };
    return new Promise((resolve) => {
      $("#loadout-slots").onclick = (e) => {
        if (e.target.closest("[data-plate-slot]")) {
          if (ownedPlates().length > 1) { picking = !picking; $("#plate-pick-msg").textContent = picking ? "Pick the plate to bring into this round." : ""; }
          else $("#plate-pick-msg").textContent = "🔒 This is your only plate.";
          render(); return;
        }
        const b = e.target.closest("[data-slot]"); if (!b) return;
        slots[+b.dataset.slot] = null; render();
      };
      $("#plate-pick").onclick = (e) => {
        const b = e.target.closest("[data-plate]"); if (!b) return;
        choosePlate(b.dataset.plate);   // saves it and updates the lobby label
        S.plate = b.dataset.plate;
        picking = false;
        const p = (window.FF_PLATES || []).find((x) => x.id === S.plate);
        $("#plate-pick-msg").textContent = p ? `🍽 ${p.name} is now your shield${p.blessing ? ` · ✦ ${p.blessing.name}` : ""}` : "";
        render();
      };
      $("#weapon-list").onclick = (e) => {
        const b = e.target.closest("[data-weapon]"); if (!b) return;
        const id = b.dataset.weapon, at = slots.indexOf(id);
        if (at >= 0) slots[at] = null;                       // tap an equipped weapon to take it out
        else { const free = freeSlot(); if (free >= 0) slots[free] = id; else $("#plate-pick-msg").textContent = "Both food slots are full. Tap one to empty it."; }
        render();
      };
      const addPlateFood = async (opts) => {
        const counts = await scanPlate(opts);
        if (!counts || !S) return;
        S.plateFood = {};
        for (const [label, n] of Object.entries(counts)) if (n > 0) S.plateFood[plateWid(label)] = Math.min(MAX_ITEMS, n);
        // drop plate food that's no longer on the plate, then put new food into empty slots
        for (let i = 0; i < FOOD_SLOTS; i++) if (slots[i] && WEAPONS[slots[i]].plate && !S.plateFood[slots[i]]) slots[i] = null;
        for (const id of Object.keys(S.plateFood)) {
          const free = freeSlot();
          if (!slots.includes(id) && free >= 0) slots[free] = id;
        }
        const n = Object.values(S.plateFood).reduce((a, b) => a + b, 0);
        $("#plate-pick-msg").textContent = n ? `🍽 ${n} item${n === 1 ? "" : "s"} on your plate = ${n * PER_ITEM} throws` : "No food found on your plate.";
        render();
      };
      $("#plate-food-scan").onclick = () => addPlateFood();
      // manual starts from what was already counted, so it can also fix a scan
      $("#plate-food-manual").onclick = () => addPlateFood({ manual: true,
        start: Object.fromEntries(Object.keys(PLATE_FOODS).filter((l) => S.plateFood[plateWid(l)]).map((l) => [l, S.plateFood[plateWid(l)]])) });
      $("#loadout-go").onclick = () => {
        const chosen = slots.filter(Boolean);
        $("#loadout").hidden = true;
        S.ammo = {};   // fresh ammo for this round (plate food counts come from the scan)
        resolve(chosen);
      };
      render();
      $("#loadout").hidden = false;
    });
  }
  function selectWeapon(id) {
    if (!S || !WEAPONS[id]) return;
    S.weapon = id;
    $("#hotbar").innerHTML = Array.from({ length: SLOTS }, (_, i) => {
      const w = S.loadout[i];
      // plate food all thrown: the slot becomes "Scan plate" (with the cooldown after a failed rescan)
      if (w && WEAPONS[w].plate && ammoOf(w).left <= 0) {
        const wait = Math.ceil(((S.rescanReadyAt || 0) - performance.now()) / 1000);
        return `<button type="button" class="hot rescan${wait > 0 ? " cooling" : ""}" data-rescan="${i}" aria-label="Scan your plate again${wait > 0 ? `, ready in ${wait} seconds` : ""}"><span>📷</span>${wait > 0 ? `Scan in ${wait}s` : "Scan plate"}</button>`;
      }
      return w ? `<button type="button" class="hot ${w === id ? "active" : ""}" data-weapon="${w}" aria-pressed="${w === id}"><span>${WEAPONS[w].emoji}</span>${WEAPONS[w].label}${WEAPONS[w].ammo ? `<i class="ammo" data-ammo="${w}"></i>` : ""}</button>`
               : `<button type="button" class="hot" disabled><span>＋</span>Empty</button>`;
    }).join("");
    renderAmmo();
  }

  /* ---------------- ammo (plate food): 5 throws per scanned item, no reload ---------------- */
  function ammoOf(wid) {
    const w = WEAPONS[wid];
    if (!w?.ammo || !S) return null;
    // plate food: 5 throws per scanned item and never reloads
    const a = ((S.ammo ||= {})[wid] ||= w.plate ? { left: (S.plateFood?.[wid] || 0) * PER_ITEM, reloadAt: Infinity } : { left: w.ammo, reloadAt: 0 });
    if (!w.plate && a.left <= 0 && performance.now() >= a.reloadAt) { a.left = w.ammo; if (S.running) { feed(`${w.emoji} Reloaded: ${w.ammo} ${w.plural} ready`); sfx("reload"); } }
    return a;
  }
  function renderAmmo() {
    if (!S) return;
    $$("#hotbar [data-ammo]").forEach((el) => {
      const wid = el.dataset.ammo, a = ammoOf(wid);
      const reloading = a.left <= 0, plate = WEAPONS[wid].plate;
      el.textContent = reloading && !plate ? `${Math.ceil((a.reloadAt - performance.now()) / 1000)}s` : `${a.left}`;
      el.closest(".hot").classList.toggle("reloading", reloading);
    });
    if (S.cls === "carbs") return;   // the Sugarmancer's hint shows bounce charge
    const a = ammoOf(S.weapon), w = WEAPONS[S.weapon];
    $("#ammo-hint").textContent = !a ? "Tap a blue box to attack"
      : a.left <= 0 && w.plate ? `${w.emoji} Out of ${w.plural}! Tap 📷 Scan plate to refill`
      : a.left <= 0 ? `${w.emoji} Reloading… ${Math.ceil((a.reloadAt - performance.now()) / 1000)}s`
      : w.plate ? `${w.emoji} ${a.left} ${a.left === 1 ? w.label : w.plural} left · tap anywhere to throw`
      : `${w.emoji} ${a.left} / ${w.ammo} ${w.plural} · tap anywhere to throw`;
  }
  function spendAmmo(wid) {
    const a = ammoOf(wid);
    if (!a) return true;
    if (a.left <= 0) return false;
    a.left--;
    if (a.left === 0 && WEAPONS[wid].plate) {
      feed(`${WEAPONS[wid].emoji} That was your last ${WEAPONS[wid].label}! Tap 📷 Scan plate to refill`);
      selectWeapon(S.weapon);   // the slot turns into "Scan plate"
    }
    else if (a.left === 0) {
      a.reloadAt = performance.now() + WEAPONS[wid].reloadMs;
      feed(`${WEAPONS[wid].emoji} Out of ${WEAPONS[wid].plural}! Reloading for ${WEAPONS[wid].reloadMs / 1000}s`);
      clearInterval(S.ammoTimer);
      S.ammoTimer = setInterval(() => { renderAmmo(); if (!S?.running || ammoOf(wid).left > 0) { clearInterval(S.ammoTimer); renderAmmo(); } }, 250);
    }
    renderAmmo();
    return true;
  }

  /* ---------------- rescan: refill a plate-food slot mid-battle ----------------
     Tap "Scan plate" -> 15 seconds of protection on the plate scan screen. Scan in time and the
     slot refills with what's on your plate; otherwise you're back in the fight and must wait
     20 seconds before scanning again. (server.js checks all of this.) */
  const RESCAN_COOLDOWN = 20000;
  async function rescanSlot(slot) {
    if (!S?.running || myId == null || S.ko || !$("#food-scan").hidden) return;
    const wait = (S.rescanReadyAt || 0) - performance.now();
    if (wait > 0) { feed(`📷 You can scan your plate again in ${Math.ceil(wait / 1000)}s`); return; }
    setBlocking(false);
    const reply = waitFor("rescanResult");
    sendMsg({ type: "rescan", slot });
    const res = await Promise.race([reply, sleep(5000).then(() => ({ ok: false }))]);
    if (!S?.running) return;
    if (!res.ok) {
      if (res.reason === "cooldown") startRescanCooldown(res.ms);
      else if (res.reason === "notEmpty" && WEAPONS[res.weapon]?.plate) {   // the server counted fewer throws: use its number
        S.ammo[res.weapon] = { left: res.left, reloadAt: Infinity };
        selectWeapon(S.weapon);
        feed(`${WEAPONS[res.weapon].emoji} You still have ${res.left} ${res.left === 1 ? WEAPONS[res.weapon].label : WEAPONS[res.weapon].plural}`);
      }
      else feed(res.message || "Couldn't start the plate scan. Try again.");
      return;
    }
    sfx("block");
    const others = S.loadout.filter((w, i) => w && i !== slot);
    const counts = await scanPlate({ limitMs: res.ms, rescan: true });
    if (!S?.running) return;
    // the slot takes the food with the most items that isn't already in another slot
    const pick = Object.entries(counts || {}).filter(([label, n]) => n > 0 && !others.includes(plateWid(label)))
      .sort((a, b) => b[1] - a[1])[0];
    if (pick) {
      const wid = plateWid(pick[0]), n = Math.min(MAX_ITEMS, pick[1]);
      const done = waitFor("rescanResult");
      sendMsg({ type: "rescanDone", weapon: wid, plateFood: { [wid]: n } });
      const r = await Promise.race([done, sleep(5000).then(() => ({ ok: false }))]);
      if (!S?.running) return;
      if (r.ok) {
        S.loadout[slot] = wid;
        S.plateFood[wid] = n;
        S.ammo[wid] = { left: r.left, reloadAt: Infinity };
        selectWeapon(wid);
        feed(`${WEAPONS[wid].emoji} Refilled: ${r.left} ${WEAPONS[wid].plural} ready!`);
        sfx("reload");
        return;
      }
      if (r.reason === "late") { feed("⏱ Too late! Back to the fight"); startRescanCooldown(r.ms || RESCAN_COOLDOWN); return; }
    }
    // nothing usable scanned in time (or gave up)
    if (counts && !pick) feed("That food is already in another slot");
    sendMsg({ type: "rescanEnd" });
    feed(`⏱ No food scanned. Back to the fight! Scan again in ${RESCAN_COOLDOWN / 1000}s`);
    startRescanCooldown(RESCAN_COOLDOWN);
  }
  function startRescanCooldown(ms) {
    S.rescanReadyAt = performance.now() + ms;
    selectWeapon(S.weapon);
    clearInterval(S.rescanTimer);
    // count down in place (rebuilding the hotbar every second would swallow taps on it)
    S.rescanTimer = setInterval(() => {
      if (!S?.running) return clearInterval(S?.rescanTimer);
      const wait = Math.ceil((S.rescanReadyAt - performance.now()) / 1000);
      $$("#hotbar [data-rescan]").forEach((b) => {
        b.classList.toggle("cooling", wait > 0);
        b.innerHTML = `<span>📷</span>${wait > 0 ? `Scan in ${wait}s` : "Scan plate"}`;
        b.setAttribute("aria-label", `Scan your plate again${wait > 0 ? `, ready in ${wait} seconds` : ""}`);
      });
      if (wait <= 0) { clearInterval(S.rescanTimer); feed("📷 You can scan your plate again"); }
    }, 1000);
  }

  function scanFail(text) {
    stopCamera();
    scanStep(text, true);
    $("#scan-retry").hidden = false;
  }

  async function startArena() {
    try { await openCamera($("#camera"), "environment"); $("#cam-fallback").hidden = true; }
    catch { $("#cam-fallback").hidden = false; return; }
    feed("Aim at a player. Recognized players get a blue box");
    initPlateShield();
    loadBodyModel();
    clearInterval(S.loop);
    let busy = false;
    S.loop = setInterval(async () => {
      const v = $("#camera");
      if (busy || !S?.running || v.readyState < 2 || !faceReady) return;
      busy = true;
      try {
        const faces = await detectFaces(v);
        // only pay for body detection when a locked player's face has gone missing
        const needBody = updateLocksFromFaces(faces);
        if (needBody && bodyEngine.ready) updateLocksFromBodies(await detectBodies(v));
        finishLocks();
      } catch (err) { console.warn(err); }
      busy = false;
    }, 60);
  }

  function leaveGame() {
    if (!S) return;
    S.running = false;
    clearInterval(S.loop);
    stopCamera();
    $("#scan").hidden = true;
    $("#plate-screen").hidden = true;
    $("#card-screen").hidden = true;
    $("#loadout").hidden = true;
    $("#food-scan").hidden = true; plateScanId++;
    if (myId != null) { myId = null; ws?.close(); }  // server drops us; we reconnect as a spectator
    $("#game").hidden = true;
    $("#lobby").hidden = false;
  }

  /* ---------------- tracking players ---------------- */
  function videoToScreen() {
    const v = $("#camera"), r = v.getBoundingClientRect();
    const scale = Math.max(r.width / v.videoWidth, r.height / v.videoHeight);
    return { scale, ox: (r.width - v.videoWidth * scale) / 2, oy: (r.height - v.videoHeight * scale) / 2 };
  }

  /* A lock = { pid, x, y, w, h (screen px, head box), via: "face" | "body", seen, faceSeen }.
     1. A confidently recognized face creates or refreshes the lock for that player.
     2. An unrecognized face (e.g. half hidden behind a phone) near a lock continues it,
        unless that face is confidently someone else.
     3. A lock with no face this frame follows the head area of the nearest person's body.
     4. A lock with nothing to follow for LOCK_TTL_MS is dropped. */
  const screenBox = (x, y, w, h) => {
    const { scale, ox, oy } = videoToScreen();
    const W = w * scale, H = h * scale;
    return { x: ox + x * scale + W / 2, y: oy + y * scale + H / 2, w: W, h: H };
  };
  const near = (a, b, k) => Math.hypot(a.x - b.x, a.y - b.y) < Math.max(a.w, b.w) * k;

  function updateLocksFromFaces(dets) {
    const now = performance.now();
    const others = roster.filter((p) => p.id !== myId && p.samples?.length);
    S.tracks = S.tracks.filter((t) => others.some((p) => p.id === t.pid));   // player left
    S.tracks.forEach((t) => (t.updated = false));

    const faces = dets.map((d) => {
      const b = d.box;
      return { ...screenBox(b.x, b.y, b.width, b.height), m: matchFace(d.descriptor, others, b.width), used: false };
    });

    // 1. confident recognitions (closest first, one face per player)
    faces.filter((f) => f.m).sort((a, b) => a.m.distance - b.m.distance).forEach((f) => {
      let t = S.tracks.find((x) => x.pid === f.m.player.id);
      if (t?.updated) return;
      if (!t) { t = { pid: f.m.player.id }; S.tracks.push(t); }
      Object.assign(t, { x: f.x, y: f.y, w: f.w, h: f.h, via: "face", seen: now, faceSeen: now, updated: true });
      f.used = true;
    });
    // 2. unrecognized faces continue the nearest lock that hasn't been updated yet
    for (const f of faces) {
      if (f.used || f.m) continue;
      const t = S.tracks.filter((x) => !x.updated && near(x, f, 1.2))
        .sort((a, b) => Math.hypot(a.x - f.x, a.y - f.y) - Math.hypot(b.x - f.x, b.y - f.y))[0];
      if (t) { Object.assign(t, { x: f.x, y: f.y, w: f.w, h: f.h, via: "face", seen: now, faceSeen: now, updated: true }); f.used = true; }
    }
    return S.tracks.some((t) => !t.updated);
  }

  // 3. follow the body: estimate the head box at the top of each person box
  function updateLocksFromBodies(preds) {
    const now = performance.now();
    const heads = preds.filter((p) => p.class === "person").map((p) => {
      const [x, y, w, h] = p.bbox;
      const hw = w * 0.42, hh = Math.min(h * 0.22, hw * 1.25);
      const box = screenBox(x + (w - hw) / 2, y + h * 0.02, hw, hh);
      return { ...box, body: screenBox(x, y, w, h), used: false };
    });
    // skip bodies whose head area already holds a tracked face
    heads.forEach((hd) => { if (S.tracks.some((t) => t.updated && near(t, hd, 0.9))) hd.used = true; });
    for (const t of S.tracks.filter((x) => !x.updated)) {
      const hd = heads.filter((h) => !h.used && (near(t, h, 1.6) ||
          (Math.abs(t.x - h.body.x) < h.body.w / 2 && Math.abs(t.y - h.body.y) < h.body.h / 2)))
        .sort((a, b) => Math.hypot(a.x - t.x, a.y - t.y) - Math.hypot(b.x - t.x, b.y - t.y))[0];
      if (!hd) continue;
      // keep the face size we last saw; just move to where the head is now
      Object.assign(t, { x: hd.x, y: hd.y, w: t.w || hd.w, h: t.h || hd.h, via: "body", bodyH: hd.body.h, seen: now, updated: true });
      hd.used = true;
    }
  }

  function finishLocks() {
    const now = performance.now();
    S.tracks = S.tracks.filter((t) => now - t.seen < LOCK_TTL_MS);
    const ar = arenaRect(), aw = ar.width || innerWidth, ah = ar.height || innerHeight;
    S.faces = S.tracks.map((t) => ({
      x: t.x, y: t.y, w: t.w, h: t.h, range: rangeOf(t, aw, ah),
      gap: now - (t.faceSeen || 0) > GAP_MS,
      player: roster.find((p) => p.id === t.pid),
    })).filter((f) => f.player);
    renderFaces();
  }

  function renderFaces() {
    $("#faces").innerHTML = S.faces.map((f) => {
      const p = f.player;
      const shielded = p.shieldUntil > performance.now();
      const ally = isAlly(p);
      const cls = (p.ko ? "face out" : "face") + (ally ? " ally" : "") + (S.locked === p.id ? " locked" : "") + (f.gap ? " gap" : "") +
        (shielded ? " shielded" : "") + (f.y - f.h / 2 < 130 ? " below" : "");
      return `<div class="${cls}" style="left:${f.x - f.w / 2}px;top:${f.y - f.h / 2}px;width:${f.w}px;height:${f.h}px">
        <div class="ftag"><span>${ally ? "⚑ Ally · " : ""}${escapeHtml(p.name)}${p.ko ? " · stuffed!" : ""}${!ally && !p.ko ? `<em class="frange">${RANGE_LABEL[f.range]}</em>` : ""}</span>
        <div class="fhp"><i style="width:${Math.max(0, Math.min(100, (p.hp / (p.maxHp || 100)) * 100))}%"></i></div></div></div>`;
    }).join("");
  }

  const myAlliance = () => (roster.find((p) => p.id === myId)?.alliance || "").toLowerCase();
  const isAlly = (p) => !!myAlliance() && (p.alliance || "").toLowerCase() === myAlliance();
  const hittable = () => S.faces.filter((f) => !f.player.ko && !isAlly(f.player));
  const boxAt = (list, px, py) => list.find((f) => Math.abs(px - f.x) < f.w / 2 + 24 && Math.abs(py - f.y) < f.h / 2 + 24);
  const faceAt = (px, py) => boxAt(hittable(), px, py);
  function faceNearReticle() {
    const r = arenaRect(), cx = r.width / 2, cy = r.height / 2;
    return hittable().sort((a, b) => Math.hypot(a.x - cx, a.y - cy) - Math.hypot(b.x - cx, b.y - cy))[0];
  }

  /* ---------------- throwing ---------------- */
  const arenaRect = () => $("#arena").getBoundingClientRect();
  function attack(weaponId = S?.weapon, tapX, tapY) {
    if (!S?.running || myId == null || S.ko || !$("#scan").hidden || !$("#plate-screen").hidden || !$("#card-screen").hidden || !$("#loadout").hidden || !$("#food-scan").hidden || !WEAPONS[weaponId]) return;
    if (S.blocking) { feed("Lower your plate to attack"); return; }
    const now = performance.now();
    // Fast Food (The Wanderer's Offering): 10% shorter cooldown
    const w = WEAPONS[weaponId];
    const cooldown = (w.gapMs ?? THROW_COOLDOWN) * (S.plate === "willow" ? 0.9 : 1);
    if (now - S.lastThrow < cooldown) return;

    const r = arenaRect();
    if (tapX != null && !faceAt(tapX, tapY)) {
      const friend = boxAt(S.faces, tapX, tapY);
      if (friend && isAlly(friend.player)) { feed(`⚑ ${friend.player.name} is your ally`); return; }
    }
    if (w.ammo && !spendAmmo(weaponId)) {
      sfx("empty");
      feed(w.plate ? `${w.emoji} No ${w.plural} left` : `${w.emoji} Reloading… ${Math.ceil((ammoOf(weaponId).reloadAt - now) / 1000)}s`);
      return;
    }
    S.lastThrow = now;
    const target = (tapX != null && faceAt(tapX, tapY)) || faceNearReticle();
    // ranged weapons are thrown from the bottom of the screen instead of jabbed
    const from = { x: r.width / 2, y: r.height - 40 };
    const deliver = (at, done) => {
      sfx(w.range === "ranged" ? "throw" : "stab");
      return w.range === "ranged" ? projectile(from, at, w.emoji, done) : strike(at, w.emoji, done);
    };

    if (!target) {
      const spot = { x: tapX ?? r.width / 2, y: tapY ?? r.height / 2 };
      deliver(spot, () => {
        // the server counts every throw, misses included, so its ammo matches ours (sent on landing, like hits)
        if (w.ammo) sendMsg({ type: "throw", targetId: null, weapon: weaponId });
        if (w.range === "ranged") splat(spot.x, spot.y, w.color);
        feed("Missed! No player in sight");
      });
      return;
    }
    // close weapons need their full or half body on screen; chopsticks reach about 2 m; plate food reaches anywhere
    const ok = w.range === "ranged" || (w.range === "melee" ? target.range === "melee" : target.range !== "ranged");
    if (!ok) {   // only melee weapons get here, so no ammo was spent
      S.lastThrow = 0;
      popText(target.x, target.y - target.h / 2 - 40, "too far", "#8a8a8a");
      feed(w.range === "melee"
        ? `Too far for the ${w.label.toLowerCase()}! Get close enough to see their full or half body`
        : "Too far for chopsticks! Get within about 2 m");
      return;
    }
    const p = target.player;
    S.locked = p.id;
    deliver(target, () => {
      splat(target.x, target.y, w.color);
      // other players in view, nearest to the target first (used for the Sugarmancer bounce)
      const nearby = hittable().filter((f) => f.player.id !== p.id)
        .sort((a, b) => Math.hypot(a.x - target.x, a.y - target.y) - Math.hypot(b.x - target.x, b.y - target.y));
      sendMsg({ type: "throw", targetId: p.id, weapon: weaponId, food: weaponId, cat: "meat", range: target.range, visible: nearby.map((f) => f.player.id) });
    });
  }
  // melee hit animation: the weapon jabs into the target
  function strike(at, emoji, done) {
    const el = document.createElement("div");
    el.className = "strike"; el.textContent = emoji;
    el.style.left = at.x + "px"; el.style.top = at.y + "px";
    $("#arena").appendChild(el);
    setTimeout(() => { el.remove(); done(); }, 260);
  }

  function projectile(from, target, emoji, onHit) {
    const el = document.createElement("div");
    el.className = "proj";
    el.textContent = emoji;
    $("#arena").appendChild(el);
    const t0 = performance.now(), ms = 420;
    const step = (now) => {
      const k = Math.min(1, (now - t0) / ms);
      const x = from.x + (target.x - from.x) * k, y = from.y + (target.y - from.y) * k - Math.sin(k * Math.PI) * 70;
      el.style.transform = `translate(${x}px, ${y}px) rotate(${k * 540}deg) scale(${1.5 - k * 0.6})`;
      if (k < 1) requestAnimationFrame(step); else { el.remove(); onHit(); }
    };
    requestAnimationFrame(step);
  }
  function splat(x, y, color) {
    const el = document.createElement("div");
    el.className = "splat"; el.style.left = x + "px"; el.style.top = y + "px"; el.style.setProperty("--c", color);
    $("#arena").appendChild(el); setTimeout(() => el.remove(), 520);
  }
  function popText(x, y, text, color) {
    const el = document.createElement("div");
    el.className = "dmg"; el.textContent = text; el.style.color = color;
    el.style.left = x + "px"; el.style.top = y + "px";
    $("#arena").appendChild(el); setTimeout(() => el.remove(), 900);
  }

  /* ---------------- server events ---------------- */
  function onHitConfirm(m) {
    const p = roster.find((x) => x.id === m.targetId);
    if (p) p.hp = m.hp;
    if (!S?.running) return;
    const f = S.faces.find((x) => x.player.id === m.targetId);
    const r = arenaRect();
    if (m.bleed) {   // knife bleed tick
      popText(f ? f.x + 30 : r.width / 2, f ? f.y - f.h / 2 - 20 : r.height / 3, `-${m.dmg} 🩸`, "#b3261e");
      renderFaces();
      return;
    }
    if (m.blockedBy === "rescan") {   // they're rescanning their plate: protected
      popText(f ? f.x : r.width / 2, f ? f.y - f.h / 2 - 40 : r.height / 3, "🛡 protected", "#2f7cf6");
      feed(`🛡 ${m.name} is rescanning their plate and can't be hurt for now`);
      renderFaces();
      return;
    }
    if (m.blockedBy && !m.dmg) {   // the whole attack was stopped
      sfx("block");
      popText(f ? f.x : r.width / 2, f ? f.y - f.h / 2 - 40 : r.height / 3, m.blockedBy === "spoon" ? "🥄 blocked" : "🍽 blocked", "#2f7cf6");
      feed(m.blockedBy === "spoon" ? `🥄 ${m.name}'s spoon blocked it!` : `🍽 ${m.name} blocked with their plate`);
      if (m.charge != null) showBounceCharge(m.charge);
      renderFaces();
      return;
    }
    if (m.bounce) {
      // show the sugar bouncing from the player we hit to the next one
      const from = S.faces.find((x) => x.player.id === S.locked);
      const emoji = WEAPONS[S.weapon]?.emoji || "🍬";
      const land = () => popText(f ? f.x : r.width / 2, f ? f.y - f.h / 2 - 40 : r.height / 3, `-${m.dmg}`, "#d9a227");
      if (from && f) projectile(from, f, emoji, () => { splat(f.x, f.y, "#d9a227"); land(); }); else land();
      feed(`🍬 Bounce! Also hit ${m.name} for ${m.dmg}`);
    } else {
      sfx("hit");
      const rangeTag = (m.range === "ranged" && WEAPONS[m.food]?.range !== "ranged" ? (m.fullCourse ? " far ✦" : " far") : "") + (m.lastBite ? " 🔥" : "");
      popText(f ? f.x : r.width / 2, f ? f.y - f.h / 2 - 40 : r.height / 3,
        (m.absorbed ? `-${m.dmg} 🛡${m.absorbed}` : `-${m.dmg}`) + rangeTag + (m.food === "knife" ? " 🩸" : ""), m.absorbed ? "#3a9b4a" : "#d6453d");
      if (m.food === "knife") feed(`🔪 ${m.name} is bleeding`);

      if (m.fullCourse && WEAPONS[m.food]?.range !== "ranged") feed("✦ Full Course: far throw at full damage");
      if (m.absorbed) feed(`🛡 ${m.name}'s shield blocked ${m.absorbed}`);
      if (m.charge != null) showBounceCharge(m.charge);
    }
    renderFaces();
  }
  // Sugarmancer HUD: hits until the next bounce
  function showBounceCharge(charge) {
    const left = 3 - charge;   // charge 0 means this hit just bounced; the next bounce is 3 hits away
    $("#ammo-hint").textContent = left === 1 ? "🍬 Next hit bounces!" : `🍬 Bounce in ${left} hits`;
  }
  // The Open Seat's blessing fired: show a shield around the screen for its duration
  function onBlessing(m) {
    if (!S?.running) return;
    if (m.kind === "revive") {   // The First Harvest: back to full health instead of being stuffed
      setMyHp(m.hp);
      feed("✦ Fresh Start! You were revived at full health");
      const b = $("#bubble");
      b.classList.remove("course"); b.classList.add("revive"); b.style.animationDuration = m.ms + "ms";
      b.querySelector("span").textContent = "✦ Fresh Start";
      b.hidden = false;
      clearTimeout(S.bubbleTimer);
      S.bubbleTimer = setTimeout(() => (b.hidden = true), m.ms);
      navigator.vibrate?.([80, 50, 80]);
      return;
    }
    $("#bubble").classList.remove("revive");
    if (m.kind === "course") {   // The Divided Threshold: timed, gold glow
      feed(`✦ Full Course! Far throws hit full damage for ${m.ms / 1000}s`);
      const b = $("#bubble");
      b.classList.add("course"); b.style.animationDuration = m.ms + "ms";
      b.querySelector("span").textContent = `✦ Full Course · ${m.ms / 1000}s`;
      b.hidden = false;
      clearTimeout(S.bubbleTimer);
      S.bubbleTimer = setTimeout(() => (b.hidden = true), m.ms);
      navigator.vibrate?.(60);
      return;
    }
    feed(`✦ ${m.name}! Shield for ${m.ms / 1000}s` + (m.healed ? ` and +${m.healed} health` : ""));
    if (m.hp != null) setMyHp(m.hp);
    const b = $("#bubble");
    b.classList.remove("course"); b.style.animationDuration = m.ms + "ms";
    b.querySelector("span").textContent = `🛡 ${m.name}` + (m.healed ? ` +${m.healed}` : "");
    b.hidden = false;
    clearTimeout(S.bubbleTimer);
    S.bubbleTimer = setTimeout(() => (b.hidden = true), m.ms);
    sfx("shield");
  }
  /* ---------------- heal: +25 health instantly, 10 second cooldown ---------------- */
  const HEAL_AMOUNT = 25, HEAL_COOLDOWN = 10000;
  function heal() {
    if (!S?.running || myId == null || !$("#scan").hidden || !$("#plate-screen").hidden || !$("#card-screen").hidden || !$("#loadout").hidden) return;
    if (S.ko) { feed("You can't heal while stuffed"); return; }
    const left = (S.healReadyAt || 0) - performance.now();
    if (left > 0) { feed(`❤️‍🩹 Heal recharging… ${Math.ceil(left / 1000)}s`); return; }
    if (S.hp >= S.maxHp) { feed("❤️‍🩹 You're already at full health"); return; }
    sendMsg({ type: "heal" });   // the server applies it and starts the cooldown
  }
  function onHealResult(m) {
    if (!S?.running) return;
    if (!m.ok) {
      if (m.reason === "cooldown") { startHealCooldown(m.ms); feed(`❤️‍🩹 Heal recharging… ${Math.ceil(m.ms / 1000)}s`); }
      else if (m.reason === "full") feed("❤️‍🩹 You're already at full health");
      return;
    }
    setMyHp(m.hp);
    feed(`❤️‍🩹 Healed +${m.healed}`);
    const r = arenaRect();
    popText(r.width / 2, r.height / 2 - 60, `+${m.healed} ❤️‍🩹`, "#3a9b4a");
    sfx("heal");
    startHealCooldown(m.ms);
  }
  function startHealCooldown(ms = HEAL_COOLDOWN) {
    S.healReadyAt = performance.now() + ms;
    const btn = $("#heal");
    clearInterval(S.healTimer);
    const tick = () => {
      const left = S.healReadyAt - performance.now();
      const ready = left <= 0 || !S.running;
      btn.classList.toggle("cooling", !ready);
      $("#heal-label").textContent = ready ? `+${HEAL_AMOUNT}` : `${Math.ceil(left / 1000)}s`;
      $("#heal-cd").style.height = ready ? "0%" : (left / HEAL_COOLDOWN) * 100 + "%";
      if (ready) clearInterval(S.healTimer);
    };
    tick(); S.healTimer = setInterval(tick, 100);
  }

  /* ---------------- plate shield ---------------- */
  function initPlateShield() {
    const p = (window.FF_PLATES || []).find((x) => x.id === S.plate);
    if (p) { $("#block-plate").style.setProperty("--body", p.body); $("#block-plate").style.setProperty("--rim", p.rim); }
    S.plateBroken = false; S.blocking = false;
    setPlateHp(PLATE_HP);
  }
  function setPlateHp(hp) {
    if (!S) return;
    S.plateHp = hp;
    $("#block-dur").style.width = Math.max(0, hp / PLATE_HP) * 100 + "%";
    $("#block").title = `Plate: ${Math.round((hp / PLATE_HP) * 100)}% · ${Math.ceil(hp / PLATE_PER_BLOCK)} blocks left`;
  }
  function setBlocking(on) {
    if (!S?.running || myId == null) return;
    on = on && !S.plateBroken && !S.ko;
    if (on === !!S.blocking) return;
    S.blocking = on;
    sendMsg({ type: "block", on });
    $("#block").classList.toggle("on", on);
    $("#game").classList.toggle("blocking", on);
  }
  function onPlate(m) {
    if (!S) return;
    setPlateHp(m.hp);
    const wasBroken = S.plateBroken;
    S.plateBroken = m.broken;
    $("#block").classList.toggle("broken", m.broken);
    clearInterval(S.plateTimer);
    if (m.broken) {
      setBlocking(false);
      S.blocking = false; $("#block").classList.remove("on"); $("#game").classList.remove("blocking");
      const until = performance.now() + (m.ms || 10000);
      const tick = () => { $("#block-label").textContent = Math.max(0, Math.ceil((until - performance.now()) / 1000)) + "s"; };
      tick(); S.plateTimer = setInterval(tick, 250);
      if (S.running) { feed("💥 Your plate broke! No blessing until it rebuilds (10s)"); sfx("break"); }
    } else {
      $("#block-label").textContent = "Block";
      if (wasBroken && S.running) feed("🍽 Your plate rebuilt itself. Blessing is back");
    }
  }

  function onHitMe(m) {
    if (!S?.running) return;
    setMyHp(m.hp);
    if (m.bleed) {   // knife bleed tick: small red pulse, no shake
      feed(`🩸 Bleeding: -${m.dmg}`);
      const fl = $("#flash"); fl.classList.remove("on"); void fl.offsetWidth; fl.classList.add("on");
      return;
    }
    const w = WEAPONS[m.food];
    const what = w ? `${w.emoji} ${w.label.toLowerCase()}` : m.food;
    if (m.blockedBy === "spoon") { feed(`🥄 Your spoon blocked ${m.by}'s ${what}!`); sfx("block"); return; }
    if (m.blockedBy === "plate") {
      setPlateHp(m.plateHp);
      const left = Math.ceil(m.plateHp / PLATE_PER_BLOCK);
      feed(left > 0 ? `🍽 Your plate blocked it · ${left} ${left === 1 ? "block" : "blocks"} left` : "🍽 Your plate blocked it, but it's breaking!");
      sfx("block");
      return;
    }
    feed((m.bounce ? `${m.by}'s ${what} bounced onto you: -${m.dmg}` : `${m.by} hit you with a ${what}: -${m.dmg}`) + (m.food === "knife" && !m.bounce ? " 🩸" : "") +
      (m.absorbed ? ` (🛡 blocked ${m.absorbed})` : ""));
    const fl = $("#flash"); fl.classList.remove("on"); void fl.offsetWidth; fl.classList.add("on");
    const g = $("#game"); g.classList.remove("shake"); void g.offsetWidth; g.classList.add("shake");
    sfx("hurt");
  }
  function onKO(m) {
    const v = roster.find((p) => p.id === m.victimId);
    if (v) { v.ko = true; v.hp = 0; }
    if (!S?.running) return;
    if (m.victimId === myId) {
      S.ko = true;
      sfx("ko");
      $("#bubble").hidden = true;
      // out of the game: back to the lobby, where your row on the leaderboard is highlighted
      $("#ko-text").textContent = `${m.by} stuffed you. You got ${S.kills} ${S.kills === 1 ? "kill" : "kills"} this life.`;
      $("#ko").hidden = false;
      setTimeout(() => {
        if (!S?.running || !S.ko) return;
        leaveGame();
        showMeOnBoard();
      }, 3500);
    } else if (m.byId === myId) {
      S.kills++;
      $("#kills").textContent = S.kills;
      feed(`You stuffed ${m.victim}! +${m.coins} 🪙` + (m.healed ? " · ❤️ Full health!" : ""));
      sfx("kill");
    } else {
      feed(`${m.by} stuffed ${m.victim}`);
    }
  }
  // after being stuffed: scroll the lobby to the all-time leaderboard and flash your row
  function showMeOnBoard() {
    if (boardTab === "alliance") setBoardTab("deaths");   // your own row lives on the player boards
    const wrap = $("#board-body").closest(".board-wrap");
    wrap?.scrollIntoView({ block: "start", behavior: "smooth" });
    const flash = () => {
      const row = $("#board-body tr.you");
      if (!row) return false;
      row.scrollIntoView({ block: "nearest", behavior: "smooth" });
      row.classList.remove("flash"); void row.offsetWidth; row.classList.add("flash");
      return true;
    };
    // the board update (with this death counted) arrives when the lobby reconnects; flash then too
    flash();
    flashMeOnBoard = flash;
  }
  function setMyHp(hp, maxHp = S?.maxHp || 100) {
    if (!S) return;
    S.hp = hp; S.maxHp = maxHp;
    if (hp > 0) S.ko = false;
    $("#hp-fill").style.width = Math.min(100, (hp / maxHp) * 100) + "%";
    $("#hp-text").textContent = maxHp > 100 ? `${Math.ceil(hp)} / ${maxHp}` : Math.ceil(hp);
    // Last Bite (The Unfinished Feast): below 25% your attacks hit 50% harder
    const biting = S.plate === "unfinished" && hp > 0 && hp < maxHp * 0.25;
    if (biting && !S.biting) feed("🔥 Last Bite! Your attacks hit 50% harder");
    S.biting = biting;
    $(".me").classList.toggle("lastbite", biting);
  }
  // name tag line: alliance, how many allies are in the game, and whether The Anchoral is active
  function updateAllianceHud() {
    if (!S) return;
    const mine = roster.find((p) => p.id === myId);
    const alliance = mine?.alliance || allianceChoice;
    const allies = alliance ? roster.filter((p) => p.id !== myId && p.alliance?.toLowerCase() === alliance.toLowerCase()).length : 0;
    $("#hud-name").textContent = `${S.name} · ${CLASSES[S.cls].label}`;
    $("#hud-alliance").hidden = !alliance;
    $("#hud-alliance").textContent = alliance
      ? `⚑ ${alliance} · ${allies} all${allies === 1 ? "y" : "ies"}${S.maxHp > (CLASSES[S.cls].maxHp || 100) ? " · ✦ +5%" : ""}`
      : "";
  }
  // One notification at a time at the top of the screen: a new message replaces the old one
  // (no stacking), then it fades out after 3 seconds.
  // one line of text at a time: a new message replaces the old one
  let feedTimer = null;
  function feed(msg) {
    const line = $("#feed");
    line.textContent = msg;
    line.classList.add("on");
    line.style.fontSize = "";
    // a long message shrinks to stay on one line
    const over = line.scrollWidth / line.clientWidth;
    if (over > 1) line.style.fontSize = `${Math.max(11, Math.floor(parseFloat(getComputedStyle(line).fontSize) / over))}px`;
    clearTimeout(feedTimer);
    feedTimer = setTimeout(() => line.classList.remove("on"), 2500);
  }

  /* ---------------- wiring ---------------- */
  $("#heal").addEventListener("click", heal);
  $("#arena").addEventListener("pointerdown", (e) => {
    const r = arenaRect();
    attack(undefined, e.clientX - r.left, e.clientY - r.top);
  });
  $("#hotbar").addEventListener("click", (e) => {
    const r = e.target.closest("[data-rescan]"); if (r) return rescanSlot(+r.dataset.rescan);
    const b = e.target.closest("[data-weapon]"); if (b) selectWeapon(b.dataset.weapon);
  });
  $("#loadout-cancel").addEventListener("click", leaveGame);
  $("#card-cancel").addEventListener("click", leaveGame);
  $("#plate-cancel").addEventListener("click", leaveGame);
  // hold to block
  $("#block").addEventListener("pointerdown", (e) => { e.preventDefault(); $("#block").setPointerCapture(e.pointerId); setBlocking(true); });
  ["pointerup", "pointercancel", "lostpointercapture"].forEach((ev) => $("#block").addEventListener(ev, () => setBlocking(false)));
  $("#block").addEventListener("contextmenu", (e) => e.preventDefault());
  $("#quit").addEventListener("click", leaveGame);
  $("#scan-cancel").addEventListener("click", leaveGame);
  $("#scan-retry").addEventListener("click", () => runFaceScan());
  addEventListener("keydown", (e) => {
    if ($("#game").hidden || e.target.tagName === "INPUT") return;
    if (e.key === " ") { e.preventDefault(); attack(); }
    if (["1", "2", "3"].includes(e.key) && S?.loadout?.[+e.key - 1]) selectWeapon(S.loadout[+e.key - 1]);
    if ((e.key === "b" || e.key === "4") && !e.repeat) setBlocking(true);   // slot 4 = your plate
    if (e.key === "h" && !e.repeat) heal();
  });
  addEventListener("keyup", (e) => {
    if (e.key === "b" || e.key === "4") setBlocking(false);
    if (e.key === "Escape") leaveGame();
  });

  initLobby();
})();
