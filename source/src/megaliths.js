// ============================================================================
// the black megaliths: a new set of random shapes for every seed
// ============================================================================
// Everything is built of convex blocks with n sides (a box has 4), which may taper. A block gives its faces to the mesh and
// its planes to the collisions, so whatever can be seen can be stood on.
const NMEG = 7;
const mV = [], mI = [];                 // the mesh: 11 words a vertex
const BLOCKS = [];                      // {s: megalith, c: middle, r: radius, pl: [nx, ny, nz, d …]}, relative to the megalith's foot
const sn = (v) => (round(clamp(v[0], -1, 1) * 127) & 255) | ((round(clamp(v[1], -1, 1) * 127) & 255) << 8) | ((round(clamp(v[2], -1, 1) * 127) & 255) << 16);
const fbits = new Float32Array(1), ubits = new Uint32Array(fbits.buffer), fb = (x) => { fbits[0] = x; return ubits[0]; };
let mSite = 0, mFace = 0, mTop = 0; // mTop: the highest corner so far
// a flat face; pts go round it seen from outside, anticlockwise; t: the direction of its u
function face(pts, n, t, mat = 0) {
  const b = cross(n, t), us = pts.map((p) => dot(p, t)), vs = pts.map((p) => dot(p, b)), u0 = min(...us), v0 = min(...vs), W = max(...us) - u0, H = max(...vs) - v0;
  const o = mV.length / 11, meta = (floor(rnd() * 255) | (mSite << 8) | (mat << 16) | ((mFace++ & 255) << 24)) >>> 0;
  for (const p of pts) mTop = max(mTop, p[1]);
  pts.forEach((p, i) => mV.push(fb(p[0]), fb(p[1]), fb(p[2]), sn(n) >>> 0, sn(t) >>> 0, fb(us[i] - u0), fb(vs[i] - v0), fb(W), fb(H), meta, 0));
  for (let i = 2; i < pts.length; i++) mI.push(o, o + i - 1, o + i);
}
// a block: n sides, middle o, half sizes h, axes R, the top's size against the bottom's (tx, tz)
function block(o, h, R = rotY(0), { n = 4, tx = 1, tz = tx, mat = 0, solid = true } = {}) {
  const ring = (y, sx, sz) => Array.from({ length: n }, (_, i) => {
    if (n === 4) return at(R, o, [-1, 1, 1, -1][i] * h[0] * sx, y, [1, 1, -1, -1][i] * h[2] * sz);
    const a = -(i + .5) / n * TAU; return at(R, o, cos(a) * h[0] * sx, y, sin(a) * h[2] * sz);
  });
  const lo = ring(-h[1], 1, 1), hi = ring(h[1], tx, tz), pl = [], add = (p, q) => pl.push(p[0], p[1], p[2], dot(p, q));
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, a = lo[i], b = lo[j], c = hi[j], d = hi[i], e = hypot(...c.map((x, k) => x - d[k])) > 1e-3 ? c : d;
    const N = norm(cross(b.map((x, k) => x - a[k]), (e === c ? d : e).map((x, k) => x - a[k])));
    face(hypot(...c.map((x, k) => x - d[k])) > 1e-3 ? [a, b, c, d] : [a, b, d], N, norm(b.map((x, k) => x - a[k])), mat); add(N, a);
  }
  if (tx > .001) face(hi, R[1], R[0], mat); add(R[1], hi[0]);
  const dn = R[1].map((x) => -x); face([...lo].reverse(), dn, R[0], mat); add(dn, lo[0]);
  if (solid) BLOCKS.push({ s: mSite, c: o, r: hypot(...h) * (n === 4 ? 1 : 1.02) * max(1, tx, tz), pl });
}
// a box with smaller blocks let into and out of its big sides
function clad(o, h, R, amount = 1) {
  block(o, h, R);
  for (const [a, b, c] of [[0, 1, 2], [2, 1, 0]]) for (const s of [-1, 1]) {
    if (h[a] * h[b] < 220 || rnd() > amount) continue;
    const cut = (u0, v0, u1, v1, k) => {
      const W = u1 - u0, H = v1 - v0;
      if (k > 5 || max(W, H) < 9 || (k > 2 && rnd() < .3)) {
        if (rnd() < .42) return;
        const g = .5, d = rnd() < .12 ? rr(3, 8) : rr(.5, 2.6), q = [0, 0, 0], z = [0, 0, 0]; q[a] = (u0 + u1) / 2; q[b] = (v0 + v1) / 2; q[c] = s * (h[c] + d / 2 - .1);
        z[a] = W / 2 - g; z[b] = H / 2 - g; z[c] = d / 2 + .1; if (z[a] > .6 && z[b] > .6) block(at(R, o, ...q), z, R); return;
      }
      const t = rr(.28, .72); if (W > H) { cut(u0, v0, u0 + W * t, v1, k + 1); cut(u0 + W * t, v0, u1, v1, k + 1); } else { cut(u0, v0, u1, v0 + H * t, k + 1); cut(u0, v0 + H * t, u1, v1, k + 1); }
    };
    cut(-h[a], -h[b], h[a], h[b], 0);
  }
}
const DEEP = 45; // how far they go into the ground

// the kinds. Each is built round its foot at (0, 0, 0), H metres tall or so, turned by a random yaw
const KINDS = {
  slab: ['獨碑', (H) => { // one great slab, cut into upright pieces
    const Y = rr(0, TAU), R = rotY(Y), W = H * rr(.13, .2), D = H * rr(.035, .06), n = ri(2, 5), cuts = Array.from({ length: n - 1 }, () => rr(-.8, .8)).sort((a, b) => a - b); let x = -1;
    for (const c of [...cuts, 1]) { const w = (c - x) * W / 2, h = H * (c === 1 && n > 2 ? rr(.55, .8) : rr(.82, 1)) / 2, z = rr(-.35, .35) * D; if (w > 1.5) clad(at(R, [0, h - DEEP / 2, 0], (c + x) * W / 2, 0, z), [w - rr(.5, 1.6), h + DEEP / 2, D * rr(.75, 1.15)], R); x = c; }
  }],
  stack: ['疊石', (H) => { // boxes thrown one on another, each hanging out
    const Y = rr(0, TAU), n = ri(5, 9); let y = -DEEP, x = 0, z = 0, pw = H * .16;
    for (let i = 0; i < n; i++) {
      const h = (H + DEEP) / n * rr(.6, 1.35) / 2, w = H * rr(.09, .24), d = H * rr(.07, .17), R = rotY(Y + (rnd() < .7 ? 0 : rr(-.5, .5)) + (i % 2) * PI / 2);
      if (i) { x += rr(-.5, .5) * pw; z += rr(-.5, .5) * pw; } clad([x, y + h, z], [w, h, d], R, .8); y += h * 2 - .3; pw = min(w, d);
    }
  }],
  ring: ['斷環', (H) => { // a great ring on its edge, with a piece missing
    const Y = rr(0, TAU), R0 = rotY(Y), n = ri(26, 38), gap = ri(3, 7), g0 = rr(.05, .45), one = (r, th, wd, k, tilt) => {
      for (let i = 0; i < n; i++) {
        const f = i / n; if (k && ((f - g0 + 1) % 1) * n < gap) continue;
        const a = f * TAU, c = cos(a), s = sin(a), y = H * .5 - H * .06 + s * r; if (y < -DEEP - 20) continue;
        const X = R0[0], T = turn([X[0] * -s, c, X[2] * -s], X, 0), O = [X[0] * c, s, X[2] * c], Z = R0[2], rot = (v) => turn(v, [0, 1, 0], tilt);
        const e = r + rr(-.5, .5) * th * .25; block(rot([X[0] * c * e, y, X[2] * c * e]), [r * PI / n * rr(.93, 1.0), th * rr(.42, .55), wd * rr(.8, 1.1)], [T, O, Z].map((v) => norm(rot(v))).map((v, j) => (j === 2 ? norm(cross(rot(T), rot(O))) : v)));
      }
    };
    one(H * .5, H * rr(.07, .12), H * rr(.03, .07), 1, 0); if (rnd() < .65) one(H * .3, H * .025, H * .02, 0, rr(.5, 1.4));
  }],
  invert: ['倒塔', (H) => { // steps that grow outward as they rise
    const Y = rr(0, TAU), n = ri(6, 10), w0 = H * rr(.04, .07), w1 = H * rr(.2, .3), p = rr(1, 2); let y = -DEEP;
    for (let i = 0; i < n; i++) { const h = (H + DEEP) / n / 2, w = mix(w0, w1, pow(i / (n - 1), p)); clad([0, y + h, 0], [w, h * .82, w * rr(.8, 1)], rotY(Y), .8); block([0, y + h * 1.9, 0], [w * .62, h * .22, w * .62], rotY(Y)); y += h * 2; }
  }],
  lattice: ['空方', (H) => { // a cube with its middle taken out, twice over
    const S = H * rr(.62, .8), Y = rr(0, TAU), R = rnd() < .5 ? rotY(Y) : lean(rotY(Y), rr(0, TAU), rr(.12, .5)), c = [0, S * rr(.44, .62), 0], drop = rr(.05, .2);
    const m = (o, s, k) => { for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (let l = -1; l < 2; l++) {
      if ((i === 0) + (j === 0) + (l === 0) > 1) continue; const q = at(R, o, i * s / 3, j * s / 3, l * s / 3); if (rnd() < drop) continue;
      if (k && rnd() < .8) m(q, s / 3, k - 1); else block(q, [s / 6 - .15, s / 6 - .15, s / 6 - .15], R);
    } };
    m(c, S, 1); block([0, c[1] - S * .5 - DEEP / 2, 0], [S * .07, S * .22 + DEEP / 2, S * .07], rotY(Y));
  }],
  twist: ['扭塔', (H) => { // slabs that turn a little with every floor
    const n = ri(3, 6), k = ri(26, 44), w = H * rr(.09, .15), dt = rr(.03, .13) * (rnd() < .5 ? -1 : 1), Y = rr(0, TAU), wv = rr(.1, .35), ph = rr(0, TAU), h = (H + DEEP) / k / 2;
    for (let i = 0; i < k; i++) { const f = i / k, s = w * (1.15 - f * .55 + wv * sin(f * 7 + ph)); block([0, -DEEP + h * (2 * i + 1), 0], [s, h * (i % 6 === 5 ? .55 : .93), s * (n === 4 ? .8 : 1)], rotY(Y + i * dt), { n }); block([0, -DEEP + h * (2 * i + 2), 0], [s * .55, h * .5, s * .55], rotY(Y), { n: 4 }); }
  }],
  thorns: ['群刺', (H) => { // a burst of tapering spikes
    const n = ri(9, 17);
    for (let i = 0; i < n; i++) { const a = i / n * TAU + rr(-.3, .3), q = i ? rnd() : 0, r = i ? H * rr(.03, .2) : 0, h = H * (i ? rr(.35, .9) * (1 - q * .3) : 1), w = h * rr(.035, .07), R = lean(rotY(rr(0, TAU)), a, i ? rr(.06, .5) : .03), L = h + DEEP; block(at(R, [cos(a) * r, -DEEP, sin(a) * r], 0, L / 2, 0), [w, L / 2, w * rr(.6, 1)], R, { n: pick([3, 4, 5, 6]), tx: rr(.02, .25) }); }
  }],
  afloat: ['懸石', (H) => { // an obelisk that has come apart and hangs in the air
    const n = pick([4, 4, 5, 6]), k = ri(5, 9), w = H * rr(.07, .12), Y = rr(0, TAU); let y = -DEEP, i = 0;
    for (; i < k; i++) { const f = i / k, h = (H * .8 + DEEP) / k * rr(.6, 1.3) / 2, s = w * (1.2 - f * .75), R = i ? lean(rotY(Y + rr(-.5, .5) * f), rr(0, TAU), rr(0, .22) * f) : rotY(Y); const o = [rr(-.4, .4) * w * f, y + h, rr(-.4, .4) * w * f]; if (n === 4) clad(o, [s, h, s], R, .7); else block(o, [s, h, s], R, { n, tx: .93 }); y += h * 2 + (i ? rr(.02, .07) : .025) * H; }
    for (let j = ri(8, 18); j--;) { const a = rr(0, TAU), r = w * rr(1.5, 3.4), s = rr(2.5, 12); block([cos(a) * r, rr(.15, .95) * H, sin(a) * r], [s, s * rr(.5, 2), s * rr(.5, 1)], lean(rotY(rr(0, 6)), rr(0, 6), rr(0, 1))); }
  }],
  gate: ['巨門', (H) => { // towers with beams across
    const Y = rr(0, TAU), R = rotY(Y), n = ri(2, 3), G = H * rr(.2, .34), w = H * rr(.055, .09), d = H * rr(.05, .1), hs = [];
    for (let i = 0; i < n; i++) { const h = H * rr(.75, 1) / 2; hs.push(h * 2); clad(at(R, [0, h - DEEP / 2, 0], (i - (n - 1) / 2) * G, 0, 0), [w, h + DEEP / 2, d], R); }
    for (let i = 0; i < n - 1; i++) for (let k = ri(1, 3); k--;) { const y = min(hs[i], hs[i + 1]) * (k ? rr(.35, .75) : .9), t = H * rr(.02, .05); clad(at(R, [0, y, 0], (i + .5 - (n - 1) / 2) * G, 0, rr(-.3, .3) * d), [G / 2 + w * rr(.6, 1.5), t, d * rr(.5, 1.05)], R, .8); }
  }],
  organ: ['風琴', (H) => { // a row of thin fins that rise and fall
    const Y = rr(0, TAU), n = ri(17, 34), p = H * rr(.016, .024), a = rr(.5, 1.6), ph = rr(0, TAU), bend = rr(-.05, .05), D = H * rr(.07, .13); let x = [0, 0], y = Y, P = [];
    for (let i = 0; i < n; i++) { P.push([x[0], x[1], y]); x = [x[0] + cos(y) * p, x[1] - sin(y) * p]; y += bend; }
    const cx = P.reduce((s, q) => s + q[0], 0) / n, cz = P.reduce((s, q) => s + q[1], 0) / n;
    P.forEach((q, i) => { const h = H * (.55 + .33 * sin(i / n * TAU * a + ph) + rr(-.06, .12)) / 2; block([q[0] - cx, h - DEEP / 2, q[1] - cz], [p * .3, h + DEEP / 2, D * (.7 + .3 * cos(i / n * TAU + ph))], rotY(q[2])); });
  }],
};

// ---------------------------------------------------------------- where they stand, and what each looks like
// SITES[i]: x, z (its foot), r (its radius near the ground), H, name, hx, hz (its heart, from the foot); y: once the ground is made
rseed(1);
const SITES = [];
{
  const kinds = Object.keys(KINDS); for (let i = kinds.length; i--;) { const j = ri(0, i); [kinds[i], kinds[j]] = [kinds[j], kinds[i]]; }
  while (SITES.length < NMEG) {
    let x = WP / 2, z = WP / 2;
    for (let k = 0; k < 400 && SITES.length; k++) {
      const a = rr(0, TAU), d = rr(950, 1500), o = pick(SITES); x = wrap(o.x + cos(a) * d); z = wrap(o.z + sin(a) * d);
      if (SITES.every((s) => hypot(near(s.x - x), near(s.z - z)) > 940)) break;
    }
    const i = mSite = SITES.length, H = i ? rr(230, 560) : rr(420, 620), [name, make] = KINDS[kinds[i]], b0 = BLOCKS.length; mTop = 0; make(H);
    let r = 20; const top = mTop;
    for (const b of BLOCKS.slice(b0)) { const e = b.c[1] - b.r < 40 ? hypot(b.c[0], b.c[2]) + min(b.r, 60) : 0; r = max(r, min(e, H * .5)); }
    const ha = rr(0, TAU), hr = r + 34, S = { x, z, r, H: top, name, hx: cos(ha) * hr, hz: sin(ha) * hr, awake: 0, on: !!SAVE.awake?.[i] };
    // broken pieces round about, half sunk
    for (let k = ri(12, 26); k--;) { const a = rr(0, TAU), q = r * rr(.9, 2.1), s = rr(1.2, 3) * (rnd() < .25 ? 3.2 : 1), c = [cos(a) * q, s * rr(-.4, .5), sin(a) * q]; if (hypot(c[0] - S.hx, c[2] - S.hz) > 22) block(c, [s, s * rr(.5, 2.4), s * rr(.4, 1)], lean(rotY(rr(0, 6)), rr(0, 6), rr(0, .9))); }
    // the heart
    block([0, .42, 0], [.27, .42, .27], rotY(0), { mat: 1, tx: .001, solid: false }); block([0, -.42, 0], [.27, .42, .27], [[1, 0, 0], [0, -1, 0], [0, 0, -1]], { mat: 1, tx: .001, solid: false });
    SITES.push(S);
  }
}
const TALLEST = max(...SITES.map((s) => s.H));
