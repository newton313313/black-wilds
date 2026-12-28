// ============================================================================
// plants, stones and trees: small meshes, every one grown by code
// ============================================================================
// A vertex: place (3 floats), normal and how freely it bends in the wind, colour (square root) and how much light it lets through
const pV = [], pI = [], PLANTS = []; // PLANTS[k]: {first, count}: its part of the indices
const pf = new Float32Array(1), pu = new Uint32Array(pf.buffer);
const vtx = (p, n, bend, c, thin) => {
  for (const x of p) { pf[0] = x; pV.push(pu[0]); }
  pV.push((sn(norm(n)) | ((round(clamp(bend, 0, 1) * 127) & 255) << 24)) >>> 0);
  pV.push((c.reduce((s, x, i) => s | (round(sqrt(clamp(x, 0, 1)) * 255) << (i * 8)), 0) | (round(thin * 255) << 24)) >>> 0);
  return pV.length / 5 - 1;
};
const plant = (f) => { const a = pI.length; f(); PLANTS.push({ first: a, count: pI.length - a }); };
// a strip along the points P, half as wide as w(t), lying across the direction s
function ribbon(P, w, s, col, bend, thin) {
  let a = -1; const n = P.length - 1;
  P.forEach((p, i) => {
    const t = i / n, q = P[min(i + 1, n)], o = P[max(i - 1, 0)], T = norm(q.map((x, k) => x - o[k])), N = norm(cross(s, T)), W = w(t), c = typeof col === 'function' ? col(t) : col;
    const l = vtx(p.map((x, k) => x - s[k] * W), N, bend, c, thin); vtx(p.map((x, k) => x + s[k] * W), N, bend, c, thin); if (a >= 0) pI.push(a, a + 1, l, a + 1, l + 1, l); a = l;
  });
}
// a stem with k sides
function tube(P, w, k, col, bend, thin) {
  let a = -1; const n = P.length - 1;
  P.forEach((p, i) => {
    const q = P[min(i + 1, n)], o = P[max(i - 1, 0)], T = norm(q.map((x, j) => x - o[j])), X = norm(cross(T, abs(T[1]) < .9 ? [0, 1, 0] : [1, 0, 0])), Y = cross(T, X), l = pV.length / 5;
    for (let j = 0; j < k; j++) { const c = cos(j / k * TAU), s = sin(j / k * TAU), N = X.map((x, m) => x * c + Y[m] * s); vtx(p.map((x, m) => x + N[m] * w(i / n)), N, bend, col, thin); }
    if (a >= 0) for (let j = 0; j < k; j++) { const m = (j + 1) % k; pI.push(a + j, a + m, l + j, a + m, l + m, l + j); } a = l;
  });
}
const arc = (o, h, len, up, n, droop = 1) => Array.from({ length: n + 1 }, (_, i) => { const t = i / n, r = len * t * (1 - up * .8); return [o[0] + cos(h) * r, o[1] + len * (up * t - droop * (1 - up) * t * t * .75 + (1 - up) * t * .55), o[2] + sin(h) * r]; });
const side = (h) => [-sin(h), 0, cos(h)], sph = () => { const z = rr(-1, 1), a = rr(0, TAU), r = sqrt(1 - z * z); return [r * cos(a), z, r * sin(a)]; };
rseed(2);

plant(() => { // 0 plume grass: a fountain of leaves, and silver plumes over it
  for (let i = 0; i < 30; i++) { const h = rr(0, TAU), c = [mix(.20, .34, rnd()), mix(.22, .28, rnd()), .09]; ribbon(arc([cos(h) * .06, 0, sin(h) * .06], h, rr(.8, 1.35), rr(.5, .85), 5), (t) => .010 * (1 - t * t), side(h), c, .7, .8); }
  for (let s = 0; s < 5; s++) {
    const h = rr(0, TAU), L = rr(1.35, 1.95), P = arc([0, 0, 0], h, L, rr(.86, .97), 5, .6), e = P[5]; tube(P, () => .006, 3, [.34, .28, .12], .8, .5);
    for (let i = 0; i < 120; i++) { const t = rnd(), k = mix(.72, 1, t), q = P[4].map((x, j) => mix(P[3][j], e[j], clamp((k - .6) / .4, 0, 1))), a = rr(0, TAU), l = .17 * sin(PI * (.12 + .85 * t)) + .04, d = [cos(a) * .55, .8, sin(a) * .55]; ribbon([q, q.map((x, j) => x + d[j] * l * .6), q.map((x, j) => x + d[j] * l - (j === 1 ? l * .22 : 0))], (u) => .0030 * (1 - u * .8), side(a), [rr(.52, .68), rr(.46, .56), rr(.35, .44)], .95, 1); }
  }
});
plant(() => { // 1 dry umbels: a stalk, spokes, seed heads
  for (let s = 0; s < 3; s++) {
    const h = rr(0, TAU), P = arc([rr(-.1, .1), 0, rr(-.1, .1)], h, rr(.9, 1.5), .95, 4, .3), e = P[4], c = [.17, .105, .055]; tube(P, (t) => .010 - .005 * t, 4, c, .6, .2);
    for (let i = 0; i < 13; i++) { const a = i * 2.4, r = .17 * sqrt(i / 13), q = [e[0] + cos(a) * r, e[1] + .14 - r * r * 1.2, e[2] + sin(a) * r]; ribbon([e, q], () => .003, side(a), c, .65, .3); for (let k = 0; k < 9; k++) { const b = k * 2.4 + i, w = .024 * sqrt(k / 9) + .004, o = [q[0] + cos(b) * w, q[1] + .012 - w * w * 12, q[2] + sin(b) * w], s = .0055; ribbon([q, o], () => .0012, side(b), c, .65, .3); ribbon([[o[0] - cos(b) * s, o[1], o[2] - sin(b) * s], [o[0], o[1] + s, o[2]], [o[0] + cos(b) * s, o[1], o[2] + sin(b) * s]], (t) => s * (t === .5 ? 1 : .4), side(b), [rr(.22, .32), rr(.14, .19), .08], .65, .4); } }
    for (let i = 0; i < 4; i++) { const a = rr(0, TAU); ribbon(arc(P[1], a, .32, .3, 3), (t) => .022 * sin(PI * (.1 + .9 * t)), side(a), [.20, .17, .06], .6, .7); }
  }
});
plant(() => { // 2 small pale flowers
  for (let s = 0; s < 9; s++) {
    const h = rr(0, TAU), o = [rr(-.35, .35), 0, rr(-.35, .35)], P = arc(o, h, rr(.38, .72), .93, 3, .4), e = P[3]; ribbon(P, () => .004, side(h), [.12, .18, .05], .7, .6);
    for (let i = 0; i < 6; i++) { const a = i / 6 * TAU + h; ribbon([e, [e[0] + cos(a) * .022, e[1] + .012, e[2] + sin(a) * .022], [e[0] + cos(a) * .042, e[1] + .006, e[2] + sin(a) * .042]], (t) => [.004, .013, .004][round(t * 2)], side(a), [.86, .84, .78], .7, .9); }
    ribbon([[e[0] - .009, e[1] + .013, e[2]], [e[0] + .009, e[1] + .013, e[2]]], () => .009, [0, 0, 1], [.85, .52, .08], .7, .3);
  }
});
plant(() => { // 3 fern
  for (let f = 0; f < 9; f++) {
    const h = f / 9 * TAU + rr(-.25, .25), L = rr(.65, 1), P = arc([0, 0, 0], h, L, rr(.42, .6), 14), c = [rr(.09, .16), rr(.17, .22), .05]; ribbon(P, () => .005, side(h), [.14, .11, .05], .45, .5);
    for (let i = 2; i < 14; i++) for (const q of [-1, 1]) { const t = i / 14, l = .22 * L * sin(PI * pow(t, .75)) + .015, a = h + q * 1.2, p = P[i]; ribbon([p, [p[0] + cos(a) * l * .55, p[1] + .012, p[2] + sin(a) * l * .55], [p[0] + cos(a) * l, p[1] - .22 * l, p[2] + sin(a) * l]], (u) => .021 * (1 - u * .85), side(a), c, .5, .9); }
  }
});
plant(() => { // 4 heather: a low cushion of twigs in flower
  for (let i = 0; i < 260; i++) { const h = rr(0, TAU), q = .3 * sqrt(rnd()), L = rr(.16, .36) * (1.15 - q * 1.6), P = arc([cos(h) * q, 0, sin(h) * q], h + rr(-.6, .6), L, rr(.6, .95), 3, .3), p = rnd() < .6, c = [rr(.20, .30), rr(.10, .14), rr(.17, .24)]; ribbon(P, (t) => (p ? .003 + .0035 * t * (1.2 - t) * 2 : .004 * (1 - t * .7)), side(h + rr(-1, 1)), (t) => (p && t > .4 ? c : [.085, .095, .04]), .3, .7); }
});
plant(() => { // 5 seed heads: tall thin grass, heavy at the top
  for (let i = 0; i < 16; i++) { const h = rr(0, TAU), o = [rr(-.22, .22), 0, rr(-.22, .22)], P = arc(o, h, rr(.85, 1.35), rr(.84, .95), 6, 1.6); ribbon(P, () => .0045, side(h), [.36, .29, .12], .85, .7); for (const a of [h, h + 1.6]) ribbon(P.slice(4), (t) => .0085 * sin(PI * (.08 + .9 * t)), side(a), [.42, .31, .15], .85, .8); }
});
const rock = (sub, sq, rough) => () => { // 6, 7 stones: a ball knocked about by planes and noise
  const V = [], F = [], g = (1 + sqrt(5)) / 2; for (const [a, b] of [[1, g], [-1, g], [1, -g], [-1, -g]]) V.push([a, b, 0], [0, a, b], [b, 0, a]);
  for (let i = 0; i < 12; i++) for (let j = i + 1; j < 12; j++) for (let k = j + 1; k < 12; k++) { const d = (p, q) => hypot(...V[p].map((x, m) => x - V[q][m])); if (d(i, j) < 2.1 && d(j, k) < 2.1 && d(i, k) < 2.1) F.push(dot(cross(V[j].map((x, m) => x - V[i][m]), V[k].map((x, m) => x - V[i][m])), V[i]) > 0 ? [i, j, k] : [i, k, j]); }
  let T = F.map((f) => f.map((i) => norm(V[i]))); for (let s = 0; s < sub; s++) T = T.flatMap(([a, b, c]) => { const m = (p, q) => norm(p.map((x, i) => x + q[i])), d = m(a, b), e = m(b, c), f = m(c, a); return [[a, d, f], [d, b, e], [f, e, c], [d, e, f]]; });
  const cuts = Array.from({ length: 13 }, () => [sph(), rr(.55, .9)]), w = Array.from({ length: 6 }, () => [sph(), rr(2, 6), rr(0, 6)]);
  const at2 = (p) => { let r = 1; for (const [n, d] of cuts) { const q = dot(p, n); if (q > .1) r = min(r, d / q); } for (const [n, f, h] of w) r += rough * sin(dot(p, n) * f + h); return [p[0] * r, p[1] * r * sq + sq * .35, p[2] * r]; };
  const ix = new Map(), P = [], N = [], id = (p) => { const k = p.map((x) => round(x * 1e4)).join(); if (!ix.has(k)) { ix.set(k, P.length); P.push(at2(p)); N.push([0, 0, 0]); } return ix.get(k); };
  const Q = T.map((t) => t.map(id)); for (const [a, b, c] of Q) { const n = cross(P[b].map((x, i) => x - P[a][i]), P[c].map((x, i) => x - P[a][i])); for (const k of [a, b, c]) N[k] = N[k].map((x, i) => x + n[i]); }
  const o = pV.length / 5; P.forEach((p, i) => vtx(p, N[i], 0, [.155, .150, .142], 0)); for (const q of Q) pI.push(...q.map((i) => i + o));
};
plant(rock(3, .72, .018)); plant(rock(2, .5, .03));
const tree = (lv) => () => { // 8, 9 bare trees that have grown with the wind
  const grow = (p, d, L, w, k) => {
    const P = [p]; let q = p, e = d; for (let i = 0; i < 4; i++) { e = norm(e.map((x, j) => x + rr(-.2, .2) + [.13, .05, .09][j])); q = q.map((x, j) => x + e[j] * L / 4); P.push(q); }
    tube(P, (t) => w * (1 - t * .42), k > 2 ? 7 : k > 1 ? 5 : 3, [.075, .062, .052], k > 2 ? 0 : k > 1 ? .02 : .05, 0);
    if (k) for (let i = k > 2 ? 5 : 4; i--;) { const m = i ? ri(2, 4) : 4, a = norm(sph().map((x, j) => x * .85 + e[j] * .8 + [.22, .22, .15][j])); grow(P[m], a, L * rr(.5, .78), w * .5 * (m === 4 ? 1.1 : .9), k - 1); }
  };
  grow([0, -.03, 0], [.05, 1, .03], .33, .028, lv);
};
plant(tree(4)); plant(tree(3));

// how each kind is strewn: cell (m), size from - to, how far it is drawn, noise tiles, noise threshold, chance, height for size 1, how many at most
const STREW = [
  [4, .75, 1.35, 230, 53, .47, .85, 2, 6000], [2, .7, 1.25, 110, 71, .50, .55, 1.6, 6000], [1, .8, 1.35, 60, 97, .55, .60, .8, 8000], [2, .7, 1.5, 90, 67, .53, .60, .9, 5000], [1, .7, 1.7, 75, 59, .555, .75, .6, 9000],
  [2, .8, 1.3, 120, 43, .42, .60, 1.4, 7000], [32, .5, 4.2, 900, 37, .40, .75, 1.6, 3000], [8, .12, .75, 170, 61, .42, .55, 1.2, 4000], [64, 6, 15, 2400, 31, .48, .50, 1.1, 1500], [128, 4, 9, 2400, 23, .35, .35, 1.1, 800],
];
