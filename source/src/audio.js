// ============================================================================
// sound: made on the spot, no samples
// ============================================================================
// Wind that follows the gusts and the player's speed, the grass underfoot, a low hum near each megalith, and one more note of a
// chord for every one that is awake.
let AC, SND, muted = false;
function mkSound() {
  const ac = AC = new AudioContext(), sr = ac.sampleRate;
  const N = (C, o, ...to) => { const n = new C(ac, o); for (const d of to) n.connect(d); if (n.start && C !== AudioBufferSourceNode) n.start(); return n; };
  const G = (gain, ...to) => N(GainNode, { gain }, ...to), BQ = (type, frequency, Q, ...to) => N(BiquadFilterNode, { type, frequency, Q }, ...to);
  const noise = (s, f) => { const n = sr * s | 0, b = new AudioBuffer({ length: n, numberOfChannels: 2, sampleRate: sr }); for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); for (let i = 0; i < n; i++) d[i] = f(i / sr, Math.random() * 2 - 1); } return b; };
  const lim = N(DynamicsCompressorNode, { threshold: -10, knee: 8, ratio: 14, attack: .004, release: .25 }, ac.destination), out = G(.9, lim);
  let y = 0; const ir = noise(6, (t, r) => { y += (r - y) * (.05 + .5 * exp(-t * 2)); return y * exp(-t * 1.1); }), wet = N(ConvolverNode, { buffer: ir }, G(1.4, out));
  let b = 0; const br = noise(9, (t, r) => { b = (b + .02 * r) / 1.02; return b * 3.5 * min(1, t * 4, (9 - t) * 4); });
  const loop = (rate, ...to) => { const s = N(AudioBufferSourceNode, { buffer: br, loop: true, playbackRate: rate }, ...to); s.start(0, Math.random() * 8); return s; };
  const wind = G(.12, out), wF = BQ('bandpass', 380, .6, wind); loop(1, wF); const hiss = G(.03, out), hF = BQ('bandpass', 2600, .5, hiss); loop(1.7, hF); loop(2.3, hF);
  const rush = G(0, out), rF = BQ('bandpass', 700, .8, rush); loop(1.3, rF); const low = G(.25, out); loop(.5, BQ('lowpass', 110, .7, low));
  const hum = G(0, out, G(.5, wet)), hl = BQ('lowpass', 210, 2, hum); for (const f of [41.2, 41.45, 61.7, 82.6]) N(OscillatorNode, { type: 'sawtooth', frequency: f }, G(.22, hl));
  // the chord: D and its fifths, then the colours
  const notes = [73.42, 110, 146.83, 174.61, 220, 261.63, 329.63].map((f) => { const g = G(0, out, G(1.2, wet)); N(OscillatorNode, { frequency: f }, g); N(OscillatorNode, { frequency: f * 1.003 }, g); N(OscillatorNode, { type: 'triangle', frequency: f / 2 }, G(.4, g)); return g; });
  const set = (p, v, t = .3) => p.setTargetAtTime(v, ac.currentTime, t);
  const hit = (type, f, q, vol, a, d, rate = 1, send = 0) => { const t = ac.currentTime, g = G(0, out); if (send) g.connect(wet); const s = N(AudioBufferSourceNode, { buffer: br, playbackRate: rate * rr2(.85, 1.15) }, BQ(type, f * rr2(.8, 1.25), q, g)); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + a); g.gain.exponentialRampToValueAtTime(1e-4, t + a + d); s.start(t, Math.random() * 7, a + d + .1); };
  const rr2 = (a, c) => a + (c - a) * Math.random();
  const horn = (f, t0, dur, vol) => { const t = ac.currentTime + t0, g = G(0, out, G(1.6, wet)), l = BQ('lowpass', 90, 1.5, g); for (const k of [1, 1.004, .5, 2.003]) { const o = new OscillatorNode(ac, { type: 'sawtooth', frequency: f * k }); o.connect(l); o.start(t); o.stop(t + dur + .2); } l.frequency.setValueAtTime(90, t); l.frequency.linearRampToValueAtTime(900, t + dur * .35); l.frequency.linearRampToValueAtTime(80, t + dur); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + dur * .3); g.gain.linearRampToValueAtTime(0, t + dur); };
  SND = {
    step: (stone) => (stone ? hit('bandpass', 320, 1, .5, .004, .12, 1.4, .3) : (hit('bandpass', 1900, .6, .5, .03, .17, 2), hit('lowpass', 170, 1, .55, .006, .1))),
    land: (v) => { hit('lowpass', 130, 1, min(1.6, v * .12), .005, .3); hit('bandpass', 1500, .6, .6, .02, .35, 2); },
    wake: (i) => { horn(36.7, 0, 9, .34); horn(notes[i % 7] ? [73.42, 110, 146.83, 174.61, 220, 261.63, 329.63][i % 7] : 110, 1.6, 7, .1); hit('lowpass', 80, 1, 1.4, .02, 3.5, .6, .6); },
    last: () => { [36.7, 55, 73.4, 110, 146.8, 220].forEach((f, i) => horn(f, i * 1.1, 14, .17)); },
    // every frame: gust 0-1, speed (m/s), height over the ground, nearness 0-1 to a sleeping megalith, SITES
    tick: (g, sp, up, nr, S, air) => { const f = sstep(8, 45, sp); set(wind.gain, .08 + .2 * g + .1 * sstep(5, 120, up)); set(wF.frequency, 260 + 320 * g); set(hiss.gain, (.012 + .05 * g) * (1 - sstep(3, 40, up)) * 2); set(rush.gain, air ? .55 * f : .1 * f); set(rF.frequency, 400 + 25 * sp); set(hum.gain, .10 * nr); S.forEach((s, i) => set(notes[i].gain, s.on ? .016 : 0, 2)); },
    mute: (m) => set(out.gain, m ? 0 : .9, .1),
  };
}
const sound = () => { try { if (!AC) mkSound(); if (AC.state === 'suspended') AC.resume(); } catch (e) { console.warn(e); } };
