// Sound effects made on the fly with the Web Audio API (no audio files to download),
// plus matching vibration patterns. Usage: FF_SFX.play("hit"). Call FF_SFX.unlock() from a tap first:
// phones only allow sound after the player has touched the page.
(() => {
  let ctx = null, master = null, muted = localStorage.getItem("foodfight.muted") === "1";
  function unlock() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.5;
      master.connect(ctx.destination);
    }
    if (ctx.state === "suspended") ctx.resume();
  }
  // a short tone that slides from f0 to f1 Hz
  function tone(f0, f1, dur, type = "sine", vol = 0.4, delay = 0) {
    const t = ctx.currentTime + delay, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(master);
    o.start(t); o.stop(t + dur + 0.02);
  }
  // a burst of filtered noise (whooshes, splats)
  function noise(dur, freq, q = 1, vol = 0.4, delay = 0, sweepTo = null) {
    const t = ctx.currentTime + delay, len = Math.ceil(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    src.buffer = buf;
    f.type = "bandpass"; f.Q.value = q; f.frequency.setValueAtTime(freq, t);
    if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(master);
    src.start(t);
  }
  const SOUNDS = {
    throw:  () => noise(0.22, 600, 0.8, 0.35, 0, 2400),                                  // whoosh
    stab:   () => { noise(0.08, 3000, 2, 0.3); tone(900, 500, 0.08, "triangle", 0.15); },  // quick metal jab
    hit:    () => { tone(180, 60, 0.18, "sine", 0.6); noise(0.12, 900, 1, 0.35); },        // thud + splat
    hurt:   () => { tone(220, 90, 0.25, "sawtooth", 0.25); noise(0.15, 500, 1, 0.3); },
    block:  () => { tone(1200, 900, 0.18, "triangle", 0.3); tone(1800, 1500, 0.12, "sine", 0.15, 0.02); }, // plate clank
    break:  () => { noise(0.35, 2500, 0.7, 0.5); tone(700, 120, 0.3, "square", 0.12); },
    heal:   () => [523, 659, 784].forEach((f, i) => tone(f, f * 1.01, 0.22, "sine", 0.3, i * 0.08)), // rising chime
    reload: () => { tone(300, 300, 0.05, "square", 0.12); tone(450, 450, 0.06, "square", 0.12, 0.09); },
    empty:  () => tone(160, 140, 0.08, "square", 0.12),
    ko:     () => { tone(440, 110, 0.6, "sawtooth", 0.25); noise(0.4, 400, 1, 0.3, 0.1); },
    kill:   () => [392, 523, 659, 784].forEach((f, i) => tone(f, f, 0.14, "triangle", 0.3, i * 0.07)), // fanfare
    shield: () => tone(300, 900, 0.35, "sine", 0.3),
  };
  // vibration to go with each sound (phones that support it)
  const BUZZ = { hit: 30, hurt: [120, 40, 60], block: 40, break: [120, 60, 120], heal: [30, 40, 30], ko: [200, 80, 200], kill: [40, 40, 40, 40, 80], empty: 20, shield: [60, 40, 60] };
  function play(name) {
    if (BUZZ[name] != null) navigator.vibrate?.(BUZZ[name]);
    if (muted || !SOUNDS[name]) return;
    unlock();
    if (!ctx) return;
    try { SOUNDS[name](); } catch {}
  }
  function setMuted(on) { muted = on; localStorage.setItem("foodfight.muted", on ? "1" : "0"); }
  window.FF_SFX = { play, unlock, setMuted, get muted() { return muted; } };
})();
