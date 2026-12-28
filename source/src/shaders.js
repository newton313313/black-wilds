// ============================================================================
// WGSL. Positions in the scene's shaders are relative to the camera.
// ============================================================================
const W_COMMON = /*wgsl*/`
struct Frame { vp: mat4x4f, cr: vec4f, cu: vec4f, cf: vec4f, cam: vec4f, sun: vec4f, sunC: vec4f, skyZ: vec4f, skyH: vec4f,
  misc: vec4f, wind: vec4f, ply: vec4f, ext: vec4f, shA: mat4x4f, shB: mat4x4f, s0: array<vec4f, 8>, s1: array<vec4f, 8> };
@group(0) @binding(0) var<uniform> U: Frame;
@group(0) @binding(1) var sRep: sampler;
@group(0) @binding(2) var tNoise: texture_2d<f32>;
@group(0) @binding(3) var tHei: texture_2d<f32>;
@group(0) @binding(4) var tNor: texture_2d<f32>;
const WP = 8192.;
fn pcg(a: vec3u) -> vec3u { var v = a * 1664525u + 1013904223u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; v ^= v >> vec3u(16u); v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; return v; }
fn h3(c: vec2i, k: u32) -> vec3f { return vec3f(pcg(vec3u(vec2u(c), k))) * 2.3283064e-10; }
fn noi(p: vec2f, tiles: f32) -> vec4f { return textureSampleLevel(tNoise, sRep, p * (tiles / WP), 0.); }
// the ground's height: the triangles the ground is drawn with
fn hAt(p: vec2f) -> f32 {
  let g = p * .25; let c = vec2i(floor(g)); let f = g - floor(g);
  let b = textureLoad(tHei, (c + vec2i(1, 0)) & vec2i(2047), 0).x; let d = textureLoad(tHei, (c + vec2i(0, 1)) & vec2i(2047), 0).x;
  if (f.x + f.y < 1.) { let a = textureLoad(tHei, c & vec2i(2047), 0).x; return a + f.x * (b - a) + f.y * (d - a); }
  let e = textureLoad(tHei, (c + 1) & vec2i(2047), 0).x; return e + (1. - f.x) * (d - e) + (1. - f.y) * (b - e);
}
fn nAt(p: vec2f) -> vec4f { return textureSampleLevel(tNor, sRep, p / WP, 0.); }
fn nUp(t: vec4f) -> vec3f { return normalize(vec3f(t.x, 1., t.y)); }
// the grass's colour from place to place: olive, straw and rust
fn grassCol(p: vec2f) -> vec3f {
  let a = noi(p, 9.); let b = noi(p + 731., 61.);
  let dry = smoothstep(.36, .64, a.r * .65 + b.g * .35);
  var c = mix(vec3f(.115, .150, .045), vec3f(.335, .270, .105), dry);
  c = mix(c, vec3f(.250, .125, .055), smoothstep(.56, .72, a.g * .6 + b.r * .4) * .75);
  return c * (.72 + .56 * b.b);
}
// how thick the grass stands here, 0 (bare) to 1
fn lush(p: vec2f) -> f32 { let b = noi(p + 211., 83.); return smoothstep(.30, .47, b.r * .7 + b.a * .3); }
fn gust(p: vec2f) -> f32 { let q = noi(p - U.wind.xy, 40.).r * .65 + noi(p * 1. - U.wind.xy * 1.7, 190.).g * .35; return smoothstep(.34, .72, q) * U.wind.z; }
fn skyBase(d: vec3f) -> vec3f {
  let y = max(d.y, 0.); let m = max(dot(d, U.sun.xyz), 0.);
  return mix(U.skyH.rgb, U.skyZ.rgb, 1. - exp(-y * 3.4)) + U.sunC.rgb * (.014 * pow(m, 5.) + .05 * pow(m, 48.));
}
fn mist(y: f32) -> f32 { return U.skyH.w * exp(-max(y, -70.) / 95.); }
fn fogT(p: vec3f) -> f32 {
  let d = length(p); let k = p.y / 95.; var f = 1.; if (abs(k) > .001) { f = (1. - exp(-k)) / k; }
  return exp(-d * (mist(U.cam.y) * f + .00011)) * (1. - smoothstep(2900., 3850., length(p.xz)));
}
fn fog(c: vec3f, p: vec3f) -> vec3f { return mix(skyBase(normalize(p)), c, fogT(p)); }
fn ambient(n: vec3f) -> vec3f { let s = mix(U.skyH.rgb, U.skyZ.rgb, .45); return mix(s * vec3f(.30, .27, .20), s, n.y * .5 + .5) * .9; }
fn site(i: u32) -> vec3f { var d = U.s0[i].xy - U.cam.xz; d -= round(d / WP) * WP; return vec3f(d.x, U.s0[i].z - U.cam.y, d.y); }
`;
// the shadow maps and the sky's reflection
const W_LIT = /*wgsl*/`
@group(1) @binding(0) var sCmp: sampler_comparison;
@group(1) @binding(1) var tShA: texture_depth_2d;
@group(1) @binding(2) var tShB: texture_depth_2d;
@group(1) @binding(3) var tEnv: texture_2d<f32>;
fn shA(p: vec3f, r: f32) -> f32 {
  let q = (U.shA * vec4f(p, 1.)).xyz; let u = q.xy * vec2f(.5, -.5) + .5; if (any(abs(q.xy) > vec2f(.99))) { return 1.; }
  let o = r / 2048.;
  return (textureSampleCompareLevel(tShA, sCmp, u + vec2f(-o, -o * .4), q.z) + textureSampleCompareLevel(tShA, sCmp, u + vec2f(o * .4, -o), q.z)
    + textureSampleCompareLevel(tShA, sCmp, u + vec2f(o, o * .4), q.z) + textureSampleCompareLevel(tShA, sCmp, u + vec2f(-o * .4, o), q.z)) * .25;
}
fn shB(p: vec3f) -> f32 {
  let q = (U.shB * vec4f(p, 1.)).xyz; let u = q.xy * vec2f(.5, -.5) + .5; let e = max(abs(q.x), abs(q.y)); if (e > .98) { return 1.; }
  let o = 1. / 2048.;
  let s = (textureSampleCompareLevel(tShB, sCmp, u + vec2f(-o, -o * .4), q.z) + textureSampleCompareLevel(tShB, sCmp, u + vec2f(o * .4, -o), q.z)
    + textureSampleCompareLevel(tShB, sCmp, u + vec2f(o, o * .4), q.z) + textureSampleCompareLevel(tShB, sCmp, u + vec2f(-o * .4, o), q.z)) * .25;
  return mix(s, 1., smoothstep(.8, .98, e));
}
fn shade(p: vec3f, n: vec3f) -> f32 { return min(shA(p + n * 3. + U.sun.xyz * 5., 1.3), shB(p + n * .12 + U.sun.xyz * .1)); }
fn env(d: vec3f, l: f32) -> vec3f { return textureSampleLevel(tEnv, sRep, vec2f(atan2(d.z, d.x) * .1591549 + .5, clamp(acos(clamp(d.y, -1., 1.)) * .3183099, .02, .98)), l).rgb; }
// plants let the light through: they glow when the sun is behind them
fn leaf(alb: vec3f, n: vec3f, v: vec3f, sh: f32, thin: f32) -> vec3f {
  let l = U.sun.xyz; let d = dot(n, l); let wrapD = max(d * .75 + .25, 0.);
  let back = pow(max(dot(v, l), 0.), 5.) * thin;
  let sp = pow(max(dot(n, normalize(l - v)), 0.), 24.) * .05 * thin;
  return alb * (U.sunC.rgb * sh * (wrapD * .62 + back * 1.1 * vec3f(1., .95, .55)) + ambient(n)) + U.sunC.rgb * sh * sp;
}
`;

// ---------------------------------------------------------------- made once: the noise texture, the ground, its normals
const W_MAKE = /*wgsl*/`
struct Par { seed: u32, n: u32, a: u32, b: u32, s: array<vec4f, 8> };
@group(0) @binding(0) var<uniform> P: Par;
@group(0) @binding(1) var oNoise: texture_storage_2d<rgba8unorm, write>;
@group(0) @binding(2) var<storage, read_write> H: array<f32>;
@group(0) @binding(3) var oNor: texture_storage_2d<rgba16float, write>;
fn pcg(a: vec3u) -> vec3u { var v = a * 1664525u + 1013904223u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; v ^= v >> vec3u(16u); v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; return v; }
fn gr(c: vec2i, per: i32, s: u32) -> vec2f { let w = ((c % per) + per) % per; let a = f32(pcg(vec3u(vec2u(w), s)).x) * 1.4629181e-9; return vec2f(cos(a), sin(a)); }
// gradient noise that repeats every per cells, about -.7 to .7
fn gn(p: vec2f, per: i32, s: u32) -> f32 {
  let c = vec2i(floor(p)); let f = p - floor(p); let u = f * f * f * (f * (f * 6. - 15.) + 10.);
  return mix(mix(dot(gr(c, per, s), f), dot(gr(c + vec2i(1, 0), per, s), f - vec2f(1., 0.)), u.x),
    mix(dot(gr(c + vec2i(0, 1), per, s), f - vec2f(0., 1.)), dot(gr(c + 1, per, s), f - 1.), u.x), u.y);
}
fn fbm(u: vec2f, per: i32, oct: i32, s: u32) -> f32 { var v = 0.; var a = 1.; var q = per; var t = 0.; for (var i = 0; i < oct; i++) { v += a * gn(u * f32(q), q, s + u32(i)); t += a; a *= .5; q *= 2; } return v / t; }
fn worley(u: vec2f, per: i32, s: u32) -> f32 {
  let p = u * f32(per); let c = vec2i(floor(p)); var m = 9.;
  for (var j = -1; j < 2; j++) { for (var i = -1; i < 2; i++) { let k = c + vec2i(i, j); let w = ((k % per) + per) % per; let h = vec2f(pcg(vec3u(vec2u(w), s)).xy) * 2.3283064e-10; m = min(m, distance(p, vec2f(k) + h)); } }
  return m;
}
@compute @workgroup_size(8, 8) fn noise(@builtin(global_invocation_id) id: vec3u) {
  let u = (vec2f(id.xy) + .5) / 512.;
  textureStore(oNoise, id.xy, vec4f(.5 + 1.15 * fbm(u, 4, 7, 11u), .5 + 1.15 * fbm(u, 5, 7, 31u), 1. - (worley(u, 12, 5u) * .6 + worley(u, 27, 6u) * .4), .5 + .95 * fbm(u, 40, 3, 71u)));
}
fn base(p: vec2f) -> f32 {
  let u = p / 8192.; let s = P.seed;
  let q = u + vec2f(gn(u * 9., 9, s + 90u), gn(u * 9., 9, s + 91u)) * .022;
  var h = 105. * gn(q * 5., 5, s) + 52. * gn(q * 11., 11, s + 1u);
  let r = 1. - abs(gn(q * 7., 7, s + 2u)) * 2.6; h += 46. * r * r * r * smoothstep(-.1, .45, gn(u * 4., 4, s + 3u)) * step(0., r); // a few long ridges
  h += 15. * gn(u * 29., 29, s + 4u) + 6.5 * gn(u * 63., 63, s + 5u) + 2.6 * gn(u * 141., 141, s + 6u) + 1.1 * gn(u * 330., 330, s + 7u);
  return h;
}
@compute @workgroup_size(8, 8) fn height(@builtin(global_invocation_id) id: vec3u) {
  let p = vec2f(id.xy) * 4.; var h = base(p);
  for (var i = 0u; i < P.n; i++) { // level ground under the megaliths
    let c = P.s[i]; var d = p - c.xy; d -= round(d / 8192.) * 8192.; let r = length(d);
    if (r < c.z * 2.4) { h = mix(h, base(c.xy) + (h - base(c.xy)) * .12, 1. - smoothstep(c.z * .9, c.z * 2.4, r)); }
  }
  H[id.y * 2048u + id.x] = h;
}
fn at(x: i32, y: i32) -> f32 { return H[u32(y & 2047) * 2048u + u32(x & 2047)]; }
@compute @workgroup_size(8, 8) fn normals(@builtin(global_invocation_id) id: vec3u) {
  let x = i32(id.x); let y = i32(id.y); let h = at(x, y);
  let g = vec2f(at(x - 1, y) - at(x + 1, y), at(x, y - 1) - at(x, y + 1)) / 8.;
  let hollow = (at(x - 6, y) + at(x + 6, y) + at(x, y - 6) + at(x, y + 6)) * .25 - h; // above 0 in dips
  textureStore(oNor, id.xy, vec4f(g, clamp(hollow * .12, -1., 1.), h));
}
`;

// ---------------------------------------------------------------- every frame: which blades and plants to draw
// Blades stand on a grid of cells `s` wide. Ring k draws one blade for every 2^k x 2^k cells: of each four of the ring
// inside, the one picked by a hash goes on, and the other three shrink away toward the ring's edge, so nothing pops.
const W_SCATTER = /*wgsl*/`
struct Ring { a: vec4f, b: vec4u, c: vec4f };
struct Args { v: u32, n: atomic<u32>, a: u32, b: u32, c: u32 };
@group(1) @binding(0) var<uniform> R: Ring;
@group(1) @binding(1) var<storage, read_write> out: array<vec4f>;
@group(1) @binding(2) var<storage, read_write> args: Args;
fn child(c: vec2i, j: u32) -> vec2i { let per = i32(R.b.w >> j) - 1; let h = pcg(vec3u(vec2u(c & vec2i(per)), 77u + j)).x; return vec2i(i32(h >> 13u) & 1, i32(h >> 21u) & 1); }
fn seen(p: vec3f, r: f32) -> bool { let q = U.vp * vec4f(p, 1.); return q.w > -r && abs(q.x) < q.w * 1.02 + r * 1.6 && abs(q.y) < q.w * 1.02 + r * 1.9; }
@compute @workgroup_size(8, 8) fn grass(@builtin(global_invocation_id) id: vec3u) {
  let k = u32(R.a.y); let S = R.a.x * exp2(R.a.y); let n = i32(R.b.x);
  if (any(id.xy >= vec2u(R.b.x))) { return; }
  let c = vec2i(floor(U.cam.xz / S)) - n / 2 + vec2i(id.xy);
  let mid = (vec2f(c) + .5) * S - U.cam.xz; if (length(mid) > R.a.w + S) { return; }
  let stays = all((c & vec2i(1)) == child(c >> vec2u(1u), k + 1u));
  var q = c; for (var j = k; j > 0u; j--) { q = q * 2 + child(q, j); }
  let leafId = q & vec2i(i32(R.b.w) - 1); let h = h3(leafId, 3u);
  let w = (vec2f(q) + h.xy) * R.a.x; let r2 = w - U.cam.xz; let y = hAt(w) - U.cam.y; let p = vec3f(r2.x, y, r2.y);
  let d = length(p); if (d < R.a.z || d >= R.a.w) { return; }
  if (!seen(p + vec3f(0., .4, 0.), 1.)) { return; }
  let t = (d - R.c.x) / (R.a.w - R.c.x); let g = h3(leafId, 9u);
  var grow = 1.; if (!stays || R.c.y > 0.) { grow = clamp((1. - t - g.x * .8) * 5., 0., 1.); }
  if (grow <= .02) { return; }
  // tufts: the blades near a tuft's middle share its height, lean and colour
  var best = 9.; var tc = vec2i(0); let cp = w * .8; let ci = vec2i(floor(cp)); var to = vec2f(0.);
  for (var j = -1; j < 2; j++) { for (var i = -1; i < 2; i++) { let e = ci + vec2i(i, j); let v = vec2f(e) + h3(e, 21u).xy - cp; let m = dot(v, v); if (m < best) { best = m; tc = e; to = v; } } }
  let th = h3(tc, 33u); let lu = lush(w);
  let tuft = exp(-best * 2.4);
  if (g.y > lu * .93 + .07 + tuft * .25) { return; }
  let tall = noi(w + 97., 47.).g;
  let ht = (.20 + .34 * g.z + (.62 * th.x + .1) * tuft + .55 * smoothstep(.52, .75, tall)) * mix(.45, 1., lu) * grow;
  let i = atomicAdd(&args.n, 1u); if (i >= R.b.z) { return; }
  let ang = mix(h.z * 6.2831853, atan2(-to.y, -to.x) + (h.z - .5) * 2.2, .75);
  // as wide as a pixel or so at any distance
  let wd = (.0046 + .0038 * th.y) * max(1., d / R.c.z);
  out[i * 2u] = vec4f(p, ht);
  out[i * 2u + 1u] = vec4f(ang, .16 + .5 * tuft * th.z + .3 * g.z, wd, floor(th.y * 255.) + g.x * .99);
}
// plants, stones and trees: one per cell of side s at most, where the kind likes it
@compute @workgroup_size(8, 8) fn plants(@builtin(global_invocation_id) id: vec3u) {
  let S = R.a.x; let n = i32(R.b.x); if (any(id.xy >= vec2u(R.b.x))) { return; }
  let kind = R.b.y; let c = vec2i(floor(U.cam.xz / S)) - n / 2 + vec2i(id.xy);
  let lc = c & vec2i(i32(R.b.w) - 1); let h = h3(lc, 100u + kind); let g = h3(lc, 130u + kind);
  let w = (vec2f(c) + h.xy) * S; let r2 = w - U.cam.xz; let hd = length(r2); if (hd > R.a.w) { return; }
  let q = noi(w + f32(kind) * 1371., R.c.x); let m = smoothstep(R.c.y, R.c.y + .16, q.r * .7 + q.a * .3);
  if (g.x > m * R.c.z) { return; }
  let nn = nAt(w); let p = vec3f(r2.x, hAt(w) - U.cam.y, r2.y);
  let sz = mix(R.a.y, R.a.z, g.y * g.y) * (1. - smoothstep(R.a.w * .72, R.a.w, hd + g.z * R.a.w * .12));
  if (sz < .02) { return; }
  if (hd > 45. && !seen(p + vec3f(0., R.c.w * sz * .5, 0.), R.c.w * sz)) { return; }
  // none inside the megaliths' feet
  for (var i = 0u; i < 8u; i++) { let s = site(i); if (U.s0[i].w > 0. && length(s.xz - r2) < U.s0[i].w * .8 && kind > 5u) { return; } }
  let i = atomicAdd(&args.n, 1u); if (i >= R.b.z) { return; }
  out[i * 2u] = vec4f(p, sz); out[i * 2u + 1u] = vec4f(h.z * 6.2831853, g.z, nn.x, nn.y);
}
`;
const W_CLAMP = /*wgsl*/`
@group(0) @binding(0) var<storage, read_write> a: array<u32>;
@group(0) @binding(1) var<storage, read> cap: array<u32>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) { let i = id.x * 64u + 1u; a[i] = min(a[i], cap[id.x]); }
`;

// ---------------------------------------------------------------- the ground: five nested grids round the camera
const W_GROUND = W_COMMON + W_LIT + /*wgsl*/`
struct V { @builtin(position) c: vec4f, @location(0) p: vec3f };
fn vert(vi: u32, l: u32) -> vec3f {
  let cell = vi >> 2u; let k = vec2i(i32(cell & 127u), i32(cell >> 7u)) - 64; let s = 4. * f32(1u << l); let O = floor(U.cam.xz / (2. * s)) * 2. * s;
  if (l > 0u) { let r = vec2f(k) + (O - floor(U.cam.xz / s) * s) / s; if (all(r >= vec2f(-32.)) && all(r < vec2f(32.))) { return vec3f(0., 0., 0.); } }
  var w = O + (vec2f(k) + vec2f(f32(vi & 1u), f32((vi >> 1u) & 1u))) * s;
  let a = abs(w - U.cam.xz); let t = clamp((max(a.x, a.y) / (64. * s) - .75) / .17, 0., 1.);
  w -= fract(w / (2. * s)) * 2. * s * t;
  return vec3f(w.x - U.cam.x, hAt(w) - U.cam.y, w.y - U.cam.z);
}
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) l: u32) -> V { var o: V; o.p = vert(vi, l); o.c = U.vp * vec4f(o.p, 1.); return o; }
@fragment fn fs(i: V) -> @location(0) vec4f {
  let w = U.cam.xz + i.p.xz; let d = length(i.p); let v = i.p / d;
  let t = textureSample(tNor, sRep, w / WP); let far = smoothstep(14., 130., d);
  let k = textureSample(tNoise, sRep, w * (1400. / WP)); let m = textureSample(tNoise, sRep, w * (190. / WP));
  var n = normalize(nUp(t) + vec3f(k.r - .5, 0., k.g - .5) * mix(1.3, .25, far) + vec3f(m.g - .5, 0., m.r - .5) * .6);
  let lu = lush(w); let G = grassCol(w);
  let soil = mix(vec3f(.060, .046, .031), vec3f(.13, .105, .070), k.r) * (.6 + .8 * k.b);
  // between the blades it is dark; far off the ground stands for the grass itself
  let gu = gust(w);
  var a = mix(soil, G * .55, .35 * lu); a = mix(a, mix(soil * 1.6, G * (.62 + .5 * m.b * k.b + .35 * gu), mix(.35, 1., lu)), far);
  a *= 1. + t.z * .35;
  let sh = shade(i.p, nUp(t));
  let ao = mix(.45, .92, far);
  let c = leaf(a, normalize(mix(n, vec3f(0., 1., 0.), .3)), v, sh, far * lu) * ao;
  return vec4f(fog(c, i.p), 1.);
}
`;
const W_GROUND_SH = (W_COMMON + W_GROUND.slice(W_GROUND.indexOf('struct V'), W_GROUND.indexOf('@vertex'))) + /*wgsl*/`
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) l: u32) -> @builtin(position) vec4f { return U.shA * vec4f(vert(vi, l), 1.); }
`;

// ---------------------------------------------------------------- a blade: a curved strip, lit at its vertices
const W_GRASS = W_COMMON + W_LIT + /*wgsl*/`
override SEG: f32 = 7.;
@group(2) @binding(0) var<storage, read> B: array<vec4f>;
struct V { @builtin(position) c: vec4f, @location(0) col: vec3f };
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> V {
  let a = B[ii * 2u]; let b = B[ii * 2u + 1u]; let p = a.xyz; let h = a.w; let w = p.xz + U.cam.xz;
  let t = floor(f32(vi) * .5) / SEG; let side = f32(vi & 1u) * 2. - 1.; let hue = floor(b.w) / 255.; let rn = fract(b.w);
  let gu = gust(w); let time = U.cam.w;
  let f = vec2f(cos(b.x), sin(b.x));
  // its own lean, the wind's, and the player's feet
  var l = f * b.y * h + vec2f(.83, .56) * h * (gu * .85 + .1 * U.wind.z * sin(time * (2.6 + rn * 2.) + rn * 40. + w.x * .7) * (.4 + gu));
  l += vec2f(-f.y, f.x) * h * .07 * sin(time * (4. + 3. * rn) + rn * 90.) * (.3 + gu);
  let fd = p - U.ply.xyz; let q = length(fd.xz); let push = (1. - smoothstep(.15, 1.15, q)) * (1. - smoothstep(.3, 1.4, abs(fd.y)));
  l += fd.xz / max(q, .05) * push * h * 1.1;
  let ll = length(l); let mx = h * .93; if (ll > mx) { l *= mx / ll; }
  let up = sqrt(max(h * h - dot(l, l), .0004));
  let tip = vec3f(l.x, up, l.y); let md = vec3f(l.x * .22, max(up * .72, h * .35), l.y * .22);
  let e = 2. * (1. - t) * t * md + t * t * tip; let tg = normalize(2. * (1. - t) * md + 2. * t * (tip - md) + vec3f(0., .001, 0.));
  let v = normalize(p + e); var sd = normalize(cross(tg, v)); let own = normalize(vec3f(-f.y, 0., f.x)); sd = normalize(sd + own * sign(dot(sd, own)) * .75);
  let pos = p + e + sd * side * b.z * (1. - pow(t, 1.25)) * select(1., .75, t == 0.);
  var n = normalize(cross(sd, tg)); if (dot(n, v) > 0.) { n = -n; } n = normalize(n + sd * side * .45 + vec3f(0., .55, 0.));
  var g = grassCol(w); g = mix(g, g * vec3f(1.35, 1.12, .8), hue) * (.78 + .5 * rn);
  g = mix(g, vec3f(dot(g, vec3f(.45, .45, .1))) * vec3f(1.25, 1.08, .72), t * t * .6); // the tips have dried
  let far = smoothstep(40., 220., length(p));
  let dark = mix(mix(.16, 1.22, pow(t, .8)), 1., far * .55);
  let sh = shade(p + vec3f(0., e.y, 0.), vec3f(0., 1., 0.));
  var o: V; o.col = fog(leaf(g * dark, n, v, sh, .35 + .75 * t) , pos);
  o.c = U.vp * vec4f(pos, 1.); return o;
}
@fragment fn fs(i: V) -> @location(0) vec4f { return vec4f(i.col, 1.); }
`;

// ---------------------------------------------------------------- plants, stones, trees
const W_PLANT_V = /*wgsl*/`
@group(GRP) @binding(0) var<storage, read> B: array<vec4f>;
struct VI { @location(0) p: vec3f, @location(1) n: vec4f, @location(2) c: vec4f, @builtin(instance_index) i: u32 };
struct V { @builtin(position) c: vec4f, @location(0) p: vec3f, @location(1) n: vec3f, @location(2) col: vec4f };
fn place(v: VI) -> V {
  let a = B[v.i * 2u]; let b = B[v.i * 2u + 1u]; let cs = vec2f(cos(b.x), sin(b.x)); let s = a.w;
  var q = v.p * s; q = vec3f(q.x * cs.x - q.z * cs.y, q.y, q.x * cs.y + q.z * cs.x);
  var n = vec3f(v.n.x * cs.x - v.n.z * cs.y, v.n.y, v.n.x * cs.y + v.n.z * cs.x);
  let w = a.xz + U.cam.xz; let gu = gust(w); let T = U.cam.w;
  let bend = v.n.w * max(q.y, 0.) * (gu * .55 + .12 * sin(T * (1.7 + b.y) + b.y * 50. + q.y * 1.5) * U.wind.z);
  q += vec3f(.83 * bend, -abs(bend) * .22, .56 * bend);
  let f = a.xyz + q - U.ply.xyz; let r = length(f.xz); let push = (1. - smoothstep(.2, 1.3, r)) * clamp(q.y * 1.2, 0., 1.) * v.n.w * (1. - smoothstep(.5, 2.2, abs(f.y)));
  q += vec3f(f.x, 0., f.z) / max(r, .05) * push * .7;
  q.y -= dot(q.xz, vec2f(b.z, b.w)) * (1. - v.n.w); // stiff things sit on the slope
  var o: V; o.p = a.xyz + q; o.n = n; o.col = vec4f(v.c.rgb * v.c.rgb * (.75 + .5 * b.y), v.c.a); return o;
}
`;
const W_PLANT = W_COMMON + W_LIT + W_PLANT_V.replace('GRP', '2') + /*wgsl*/`
@vertex fn vs(v: VI) -> V { var o = place(v); o.c = U.vp * vec4f(o.p, 1.); return o; }
@fragment fn fs(i: V, @builtin(front_facing) ff: bool) -> @location(0) vec4f {
  let v = normalize(i.p); var n = normalize(i.n); let thin = i.col.a; var a = i.col.rgb;
  if (thin < .05) { let w = i.p + U.cam.xyz; let k = textureSampleLevel(tNoise, sRep, w.xz * .11 + w.y * .07, 1.); let m = textureSampleLevel(tNoise, sRep, w.zy * .45, 1.); a *= .55 + .9 * k.r * (.5 + m.b); a = mix(a, vec3f(.10, .11, .05), smoothstep(.5, .75, k.g) * clamp(n.y, 0., 1.) * .7); n = normalize(n + (vec3f(k.r, k.g, m.g) - .5) * .9); }
  else if (dot(n, v) > 0.) { n = -n; }
  let sh = shade(i.p, n);
  return vec4f(fog(leaf(a, n, v, sh, thin), i.p), 1.);
}
`;
const W_PLANT_SH = W_COMMON + W_PLANT_V.replace('GRP', '1') + /*wgsl*/`
@vertex fn vs(v: VI) -> @builtin(position) vec4f { return U.shB * vec4f(place(v).p, 1.); }
`;

// ---------------------------------------------------------------- the black megaliths
const W_MEGA_V = /*wgsl*/`
struct VI { @location(0) p: vec3f, @location(1) n: vec4f, @location(2) t: vec4f, @location(3) uv: vec4f, @location(4) m: vec4u };
struct V { @builtin(position) c: vec4f, @location(0) p: vec3f, @location(1) n: vec3f, @location(2) t: vec3f, @location(3) uv: vec2f, @location(4) @interpolate(flat) dim: vec2f, @location(5) @interpolate(flat) m: vec4u, @location(6) y: f32 };
fn place(v: VI) -> V {
  var o: V; let s = site(v.m.y); var q = v.p; o.n = v.n.xyz; o.t = v.t.xyz; let T = U.cam.w;
  if (v.m.z == 1u) { // the heart that waits in front of it: it floats and turns
    let k = U.s1[v.m.y]; let a = T * .5; let cs = vec2f(cos(a), sin(a)); q *= 1. - .35 * k.w;
    q = vec3f(q.x * cs.x - q.z * cs.y, q.y + 2.1 + .22 * sin(T * 1.3) + 5. * k.w, q.x * cs.y + q.z * cs.x) + vec3f(k.x, k.z - U.s0[v.m.y].z, k.y);
    o.n = vec3f(o.n.x * cs.x - o.n.z * cs.y, o.n.y, o.n.x * cs.y + o.n.z * cs.x);
  }
  o.p = s + q; o.uv = v.uv.xy; o.dim = v.uv.zw; o.m = v.m; o.y = q.y; return o;
}
`;
const W_MEGA = W_COMMON + W_LIT + W_MEGA_V + /*wgsl*/`
@vertex fn vs(v: VI) -> V { var o = place(v); o.c = U.vp * vec4f(o.p, 1.); return o; }
fn hh(x: f32) -> f32 { return fract(sin(x * 91.345 + 1.7) * 43758.547); }
@fragment fn fs(i: V) -> @location(0) vec4f {
  let v = normalize(i.p); let d = length(i.p); var n = normalize(i.n); let k = U.s1[i.m.y]; let gx = dpdx(i.uv); let gy = dpdy(i.uv); let px = max(length(abs(gx) + abs(gy)), .002);
  if (i.m.z == 1u) { // the heart
    let fr = pow(1. - abs(dot(n, v)), 2.); let pu = .75 + .25 * sin(U.cam.w * 2.);
    return vec4f(fog(mix(vec3f(.9, .20, .03), vec3f(1., .62, .25), fr) * (.35 + .5 * smoothstep(1.4, 2.9, i.y - (k.z - U.s0[i.m.y].z)) + 4.5 * fr) * pu * mix(1., .4, k.w) * U.misc.w, i.p), 1.);
  }
  // panels: the face is cut in two again and again, each time across its longer side
  var lo = vec2f(0.); var hi = i.dim; var h = hh(f32(i.m.x) + .37 * f32(i.m.w)); var big = 1e6; let u = clamp(i.uv, vec2f(.001), i.dim - .001);
  // the longest seams of some faces are the ones that will shine
  let lit = i32(floor(3.2 * hh(h + 71.) * smoothstep(7., 26., max(i.dim.x, i.dim.y))));
  for (var j = 0; j < 9; j++) {
    let s = hi - lo; let L = max(s.x, s.y); if (L < 5. || L < px * 5. || (j > 3 && hh(h + 5.) < .22)) { break; }
    let r = .28 + .44 * hh(h + 2.);
    if (s.x > s.y) { let c = lo.x + s.x * r; if (j < lit) { big = min(big, abs(u.x - c)); } if (u.x < c) { hi.x = c; h = hh(h + 11.); } else { lo.x = c; h = hh(h + 23.); } }
    else { let c = lo.y + s.y * r; if (j < lit) { big = min(big, abs(u.y - c)); } if (u.y < c) { hi.y = c; h = hh(h + 31.); } else { lo.y = c; h = hh(h + 47.); } }
  }
  let e1 = u - lo; let e2 = hi - u; let e = min(min(e1.x, e2.x), min(e1.y, e2.y));
  let T = normalize(i.t); let Bt = cross(n, T);
  let gap = 1. - smoothstep(.05, .05 + px * 1.2, e); let vis = clamp(2. / (1. + px * 4.), 0., 1.);
  // a bevel along each panel's edge, and the stone's own grain
  let bw = .32; var tl = vec2f(0.);
  if (e < bw) { if (e == e1.x) { tl.x = -1.; } else if (e == e2.x) { tl.x = 1.; } else if (e == e1.y) { tl.y = -1.; } else { tl.y = 1.; } }
  let g1 = textureSampleGrad(tNoise, sRep, i.uv * .045 + h, gx * .045, gy * .045); let g2 = textureSampleGrad(tNoise, sRep, i.uv * .31, gx * .31, gy * .31); let near = 1. - smoothstep(20., 160., d);
  let N0 = n; n = normalize(n + (T * tl.x + Bt * tl.y) * .55 * vis * smoothstep(px * 2., px * .5, bw) + (T * (g1.r - .5) + Bt * (g1.g - .5)) * .10 + (T * (g2.g - .5) + Bt * (g2.r - .5)) * .22 * near + (T * (hh(h) - .5) + Bt * (hh(h + 3.) - .5)) * .035);
  let rough = clamp(.30 + .45 * hh(h + 7.) * g1.b + .25 * g1.a, .12, .95);
  let alb = vec3f(.0105, .0108, .0125) * (.6 + 1.1 * hh(h + 9.) + .8 * g1.r) * (1. - .85 * gap * vis);
  let sh = min(shA(i.p + N0 * 5. + U.sun.xyz * 6., 1.2), shB(i.p + N0 * .15 + U.sun.xyz * .12));
  let L = U.sun.xyz; let nl = max(dot(n, L), 0.); let H = normalize(L - v); let nv = max(-dot(n, v), 0.02);
  let a2 = pow(rough, 4.); let nh = max(dot(n, H), 0.); let q = nh * nh * (a2 - 1.) + 1.; let F = .04 + .96 * pow(1. - max(dot(H, -v), 0.), 5.);
  let sp = a2 / (3.14159 * q * q) * F * .25 / max(mix(nl, 1., .5 * rough) * mix(nv, 1., .5 * rough), .05);
  var R = reflect(v, n); let below = smoothstep(.12, -.25, R.y); R.y = abs(R.y);
  let Fe = .035 + (1. - rough * .75) * .5 * pow(1. - nv, 5.);
  let sky = mix(env(normalize(R), 1.5 + rough * 4.5), ambient(vec3f(0., -1., 0.)) * .35, below);
  let ao = mix(.45, 1., smoothstep(-4., 14., i.y)) * (1. - .6 * gap * vis);
  var c = alb * (U.sunC.rgb * nl * sh + ambient(n) * ao) + U.sunC.rgb * nl * sh * min(sp, 6.) + sky * Fe * ao;
  // awake: light runs up its longest seams
  let wave = k.w * 1.15 * U.ext.x - i.y; // ext.x: the tallest megalith
  if (k.w > 0. && wave > 0.) {
    let lw = max(.09, px * .4); let ln = 1. - smoothstep(lw * .6, lw * .6 + px, big); let halo = exp(-big * .5) * .035;
    let front = exp(-wave * .022) * 5. * (1. - smoothstep(.97, 1., k.w)); let fl = .75 + .25 * sin(U.cam.w * .7 + i.y * .02 + f32(i.m.y));
    c += vec3f(1., .34, .07) * (ln * min(1., .22 / px + .22) * 2.6 + halo) * (fl + front) * U.misc.w;
    c += vec3f(1., .43, .11) * front * .05 * (1. - gap);
  }
  return vec4f(fog(c, i.p), 1.);
}
`;
const W_MEGA_SH = W_COMMON + W_MEGA_V + /*wgsl*/`
@vertex fn vsA(v: VI) -> @builtin(position) vec4f { return U.shA * vec4f(place(v).p, 1.); }
@vertex fn vsB(v: VI) -> @builtin(position) vec4f { return U.shB * vec4f(place(v).p, 1.); }
`;

// ---------------------------------------------------------------- the sky: haze, clouds, stars, aurora
const W_SKY = W_COMMON + /*wgsl*/`
struct V { @builtin(position) c: vec4f, @location(0) u: vec2f };
@vertex fn vs(@builtin(vertex_index) i: u32) -> V { let u = vec2f(f32(i & 1u) * 4. - 1., f32(i >> 1u) * 4. - 1.); return V(vec4f(u, 0., 1.), u); }
fn dens(p: vec2f) -> f32 {
  let w = U.wind.xy * .9; let a = noi(p + w, 2.).r; let b = noi(p + w * 1.3 + 900., 7.); let c = noi(p + w * 1.6, 23.);
  return smoothstep(.0, .42, a * .62 + b.g * .36 + b.b * .16 + c.r * .12 - .60 + U.ext.y);
}
fn sky(d: vec3f, full: bool) -> vec3f {
  var c = skyBase(d); let night = U.skyZ.w; let L = U.sun.xyz; let m = max(dot(d, L), 0.);
  if (d.y > .004) {
    if (full && night > .01) {
      let q = d * 190.; let ax = abs(d); var uv = q.xy / ax.z; var f = 0u; if (ax.x > ax.y && ax.x > ax.z) { uv = q.yz / ax.x; f = 1u; } else if (ax.y > ax.z) { uv = q.xz / ax.y; f = 2u; }
      let h = h3(vec2i(floor(uv)) + 512, 5u + f); let r = length(fract(uv) - .2 - .6 * h.yz); let b = pow(h.x, 22.);
      c += vec3f(.8, .9, 1.) * smoothstep(.16, .0, r) * b * 1.6 * night * smoothstep(.02, .25, d.y) * (.75 + .25 * sin(U.cam.w * (2. + 5. * h.y) + h.z * 50.));
    }
    if (night > .3 && U.ext.z > .01) { // the aurora, once all are awake
      var au = vec3f(0.); let T = U.cam.w; let jt = fract(sin(dot(floor(d.xy * 1700.) + d.z, vec2f(12.9898, 78.233))) * 43758.547);
      for (var i = 0; i < 18; i++) {
        let hh = 1. + (f32(i) + jt) * .055; let p = d.xz / (d.y + .18) * hh; let q = p * 420. + vec2f(T * 5., 0.);
        let n = noi(q + 60. * noi(q * .7 + T * 3., 20.).rg, 9.).r; let band = smoothstep(.055, .0, abs(n - .5)); let ray = .45 + .55 * noi(vec2f(p.x * 900. + p.y * 300., T * 4.), 60.).g;
        au += mix(vec3f(.10, .95, .45), vec3f(.55, .22, .95), f32(i) / 17.) * band * ray * exp(-f32(i) * .13);
      }
      c += au * .036 * U.ext.z * smoothstep(.03, .3, d.y);
    }
    let p = U.cam.xz * .5 + d.xz / (d.y + .05) * 900.; let a = dens(p);
    if (a > .003) {
      let s = normalize(L.xz + vec2f(.001)) * (1.2 - L.y); var o = 0.; o = dens(p + s * 70.) * .5 + dens(p + s * 190.) * .5;
      let lit = exp(-o * 2.6) * (.35 + .65 * exp(-a * 1.2)); let edge = pow(m, 6.) * exp(-a * 3.) * 1.4;
      let base = mix(U.skyH.rgb, U.skyZ.rgb, .35);
      let cc = base * mix(1.05, .62, a) + U.sunC.rgb * (lit * .16 + edge * .22);
      c = mix(c, cc, a * .93 * smoothstep(.015, .16, d.y));
    }
    if (full) { let s = smoothstep(.99985, .99993, m); c += U.sunC.rgb * s * mix(14., 5., night) * (1. - .92 * a); }
  }
  return c;
}
@fragment fn fs(i: V) -> @location(0) vec4f { return vec4f(sky(normalize(U.cf.xyz + U.cr.xyz * i.u.x + U.cu.xyz * i.u.y), true), 1.); }
// all round, for the black stone to mirror
@fragment fn fsEnv(i: V) -> @location(0) vec4f {
  let a = i.u.x * 3.14159265; let t = (.5 - i.u.y * .5) * 3.14159265; let d = vec3f(cos(a) * sin(t), cos(t), sin(a) * sin(t));
  return vec4f(sky(vec3f(d.x, max(d.y, .0), d.z), false), 1.);
}
`;

// ---------------------------------------------------------------- lights in the air: seeds on the wind, rising sparks, the hearts' beams, birds
const W_FX = W_COMMON + /*wgsl*/`
struct V { @builtin(position) c: vec4f, @location(0) u: vec2f, @location(1) @interpolate(flat) col: vec4f };
fn quad(vi: u32) -> vec2f { return vec2f(f32(vi & 1u), f32(vi >> 1u)) * 2. - 1.; }
@vertex fn vsSeed(@builtin(vertex_index) vi: u32, @builtin(instance_index) i: u32) -> V {
  let h = h3(vec2i(i32(i), 7), 1u); let g = h3(vec2i(i32(i), 9), 2u); let T = U.cam.w; let B = vec3f(70., 22., 70.);
  var p = h * B + vec3f(U.wind.x * .5 + sin(T * .4 + g.x * 9.) * 1.5, sin(T * .23 + g.y * 9.) * 1.6 - T * .05, U.wind.y * .5 + cos(T * .37 + g.z * 9.) * 1.5) - U.cam.xyz;
  p = (fract(p / B + .5) - .5) * B; let hg = hAt(p.xz + U.cam.xz) - U.cam.y; if (p.y < hg) { p.y = hg + fract(h.y * 7.) * 3.; }
  let q = U.vp * vec4f(p, 1.); let u = quad(vi); let s = .012 + .018 * g.x; let v = normalize(p);
  var o: V; o.u = u; let r = normalize(cross(v, vec3f(0., 1., 0.))); let up = cross(r, v); o.c = U.vp * vec4f(p + (r * u.x + up * u.y) * max(s, q.w * .0011), 1.);
  let lit = .10 + 1.1 * pow(max(dot(v, U.sun.xyz), 0.), 6.);
  o.col = vec4f((U.sunC.rgb * lit + U.skyH.rgb * .15) * .55 * (1. - smoothstep(18., 33., length(p))) * smoothstep(.4, 1.5, length(p)), 1.); return o;
}
// sparks: 260 to a megalith, in the column of rising air over its heart
@vertex fn vsRise(@builtin(vertex_index) vi: u32, @builtin(instance_index) i: u32) -> V {
  let s = i / 260u; let k = U.s1[s]; let h = h3(vec2i(i32(i), 3), 4u); let g = h3(vec2i(i32(i), 5), 6u); let top = U.ext.w; let T = U.cam.w; let c = site(s);
  let y = fract(h.x + T * (.035 + .03 * g.x)) ; let a = h.y * 6.283 + T * (.5 + g.y) + y * 9.; let r = (2. + 9. * sqrt(h.z)) * (1. + y * .7);
  let p = c + vec3f(k.x + cos(a) * r, k.z - U.s0[s].z + y * top, k.y + sin(a) * r);
  let u = quad(vi); let q = U.vp * vec4f(p, 1.); let z = max(.05 + .07 * g.z, q.w * .0013);
  var o: V; o.u = u; let v = normalize(p); let R = normalize(cross(v, vec3f(0., 1., 0.))); o.c = U.vp * vec4f(p + (R * u.x + vec3f(0., 1., 0.) * u.y * 2.5) * z, 1.);
  o.col = vec4f(vec3f(1., .46, .13) * 3. * k.w * smoothstep(0., .02, y) * (1. - y) * fogT(p) * U.misc.w, 1.); if (k.w <= 0. || U.s0[s].w <= 0.) { o.c = vec4f(0., 0., -1., 1.); } return o;
}
// a thin beam over each heart, seen from far off
@vertex fn vsBeam(@builtin(vertex_index) vi: u32, @builtin(instance_index) i: u32) -> V {
  let k = U.s1[i]; let u = quad(vi); let c = site(i); let b = c + vec3f(k.x, k.z - U.s0[i].z, k.y); let y = (u.y * .5 + .5) * mix(230., 900., k.w);
  let p = b + vec3f(0., y + 2., 0.); let d = length(p.xz); let R = normalize(vec3f(-p.z, 0., p.x));
  var o: V; o.u = vec2f(u.x, 0.); let w = max(.35, d * .0022); o.c = U.vp * vec4f(p + R * u.x * w, 1.);
  o.col = vec4f(vec3f(1., .50, .17) * mix(.55, .4, k.w) * (.35 / w + .35) * (1. - (u.y * .5 + .5)) * fogT(p) * smoothstep(3., 60., d) * U.misc.w * (.8 + .2 * sin(U.cam.w * 1.5)), 1.);
  if (U.s0[i].w <= 0.) { o.c = vec4f(0., 0., -1., 1.); } return o;
}
@fragment fn fs(i: V) -> @location(0) vec4f { let r = dot(i.u, i.u); return vec4f(i.col.rgb * pow(max(1. - r, 0.), 1.5), 0.); }
// birds: flocks that circle the megaliths
struct B { @builtin(position) c: vec4f, @location(0) p: vec3f };
@vertex fn vsBird(@builtin(vertex_index) vi: u32, @builtin(instance_index) i: u32) -> B {
  let s = i % 8u; let h = h3(vec2i(i32(i), 11), 8u); let g = h3(vec2i(i32(i), 13), 9u); let f = h3(vec2i(i32(s), 17), 10u); let T = U.cam.w;
  let a = f.x * 6.283 + T * .045 * select(-1., 1., f.y > .5) + (h.x - .5) * .5; let R = U.s0[s].w * (1.1 + f.z * .5) + 40. * (h.y - .5); let yb = 90. + 160. * f.y + 30. * (h.z - .5) + 14. * sin(T * .21 + h.x * 5.);
  let c = site(s) + vec3f(cos(a) * R + 9. * sin(T * .5 + g.x * 20.), yb, sin(a) * R + 9. * cos(T * .43 + g.y * 20.));
  let dr = select(-1., 1., f.y > .5); let fw = normalize(vec3f(-sin(a), .0, cos(a))) * dr; let rt = vec3f(-fw.z, 0., fw.x);
  let fl = sin(T * (7. + 3. * g.z) + g.x * 30.) * smoothstep(-.6, .3, sin(T * .7 + g.y * 40.));
  var P = array<vec3f, 9>(vec3f(0., 0., .55), vec3f(-.1, 0., -.1), vec3f(.1, 0., -.1), vec3f(0., 0., .2), vec3f(-1., 1., -.15), vec3f(0., 0., -.2), vec3f(0., 0., .2), vec3f(0., 0., -.2), vec3f(1., 1., -.15));
  let q = P[vi]; let p = c + (rt * q.x + fw * q.z + vec3f(0., 1., 0.) * q.y * (fl * .7 + .15)) * 1.5;
  var o: B; o.p = p; o.c = U.vp * vec4f(p, 1.); if (U.s0[s].w <= 0. || U.skyZ.w > .8) { o.c = vec4f(0., 0., -1., 1.); } return o;
}
@fragment fn fsBird(i: B) -> @location(0) vec4f { return vec4f(fog(vec3f(.012), i.p), 1.); }
`;

// ---------------------------------------------------------------- the sun's light in the mist, and the megaliths' shadows through it
const W_VOL = W_COMMON + W_LIT + /*wgsl*/`
@group(2) @binding(0) var tDep: DEPTHTEX;
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { return vec4f(f32(i & 1u) * 4. - 1., f32(i >> 1u) * 4. - 1., 0., 1.); }
@fragment fn fs(@builtin(position) c: vec4f) -> @location(0) vec4f {
  let full = vec2f(textureDimensions(tDep)); let px = vec2i(c.xy * 2.); let z = textureLoad(tDep, min(px, vec2i(full) - 1), 0);
  let u = c.xy * 2. / full * vec2f(2., -2.) + vec2f(-1., 1.); let r = U.cf.xyz + U.cr.xyz * u.x + U.cu.xyz * u.y; let rl = length(r);
  let D = min(rl * .15 / max(z, 1e-7), 3300.); let v = r / rl; let j = fract(52.9829189 * fract(dot(floor(c.xy), vec2f(.06711056, .00583715))));
  var od = 0.; var sum = 0.; var t0 = 0.; const N = 26.;
  for (var i = 0.; i < N; i += 1.) {
    let e = (i + 1.) / N; let t1 = D * e * e; let t = mix(t0, t1, j); let p = v * t; let w = p.xz + U.cam.xz;
    let m = mist(U.cam.y + p.y) * (.55 + .9 * noi(w + U.wind.xy * .6 + p.y * 2., 17.).r) + .00008; let dt = t1 - t0;
    sum += m * dt * exp(-od - m * dt * .5) * shA(p, .6); od += m * dt; t0 = t1;
  }
  let m = dot(v, U.sun.xyz); let ph = .06 + .36 * pow(max(m * .5 + .5, 0.), 6.) + .5 * pow(max(m, 0.), 24.);
  return vec4f(sum * ph, D, 0., 1.);
}
`;
// full-screen steps: mips, bloom, the mist's blur, the final picture
const W_POST = /*wgsl*/`
struct Pm { a: vec4f, b: vec4f, sunC: vec4f };
@group(0) @binding(0) var t0: texture_2d<f32>;
@group(0) @binding(1) var sm: sampler;
@group(0) @binding(2) var t1: texture_2d<f32>;
@group(0) @binding(3) var t2: texture_2d<f32>;
@group(0) @binding(4) var<uniform> P: Pm;
struct V { @builtin(position) c: vec4f, @location(0) u: vec2f };
@vertex fn vs(@builtin(vertex_index) i: u32) -> V { let u = vec2f(f32(i & 1u) * 4. - 1., f32(i >> 1u) * 4. - 1.); return V(vec4f(u, 0., 1.), u * vec2f(.5, -.5) + .5); }
fn S(u: vec2f) -> vec3f { return textureSampleLevel(t0, sm, u, 0.).rgb; }
@fragment fn fsMip(i: V) -> @location(0) vec4f { return textureSampleLevel(t0, sm, i.u, 0.); }
fn down(u: vec2f) -> vec3f { let o = 1. / vec2f(textureDimensions(t0)); return S(u) * .25 + (S(u + o * vec2f(-1.5, -1.5)) + S(u + o * vec2f(1.5, -1.5)) + S(u + o * vec2f(-1.5, 1.5)) + S(u + o * vec2f(1.5, 1.5))) * .1875; }
@fragment fn fsDown0(i: V) -> @location(0) vec4f { let c = min(down(i.u), vec3f(12.)); let l = max(max(c.r, c.g), c.b) * P.a.x; return vec4f(c * smoothstep(.55, 2.2, l), 1.); }
@fragment fn fsDown(i: V) -> @location(0) vec4f { return vec4f(down(i.u), 1.); }
@fragment fn fsUp(i: V) -> @location(0) vec4f { let o = 1. / vec2f(textureDimensions(t0)); return vec4f((S(i.u) * 4. + (S(i.u + o * vec2f(1., 0.)) + S(i.u - o * vec2f(1., 0.)) + S(i.u + o * vec2f(0., 1.)) + S(i.u - o * vec2f(0., 1.))) * 2. + S(i.u + o) + S(i.u - o) + S(i.u + o * vec2f(1., -1.)) + S(i.u + o * vec2f(-1., 1.))) / 16., 1.); }
@fragment fn fsBlur(i: V) -> @location(0) vec4f {
  let c = vec2i(i.c.xy); let mx = vec2i(textureDimensions(t0)) - 1; let z = textureLoad(t0, c, 0).y; var s = 0.; var w = 0.;
  for (var y = -2; y < 3; y++) { for (var x = -2; x < 3; x++) { let q = textureLoad(t0, clamp(c + vec2i(x, y), vec2i(0), mx), 0); let k = exp(-abs(q.y - z) / (z * .06 + .5)); s += q.x * k; w += k; } }
  return vec4f(s / w, z, 0., 1.);
}
fn aces(x: vec3f) -> vec3f { // Hill's fit: bright colours go to white, as on film
  let m = mat3x3f(vec3f(.59719, .076, .0284), vec3f(.35458, .90834, .13383), vec3f(.04823, .01566, .83777)); let v = m * x;
  let y = (v * (v + .0245786) - .000090537) / (v * (.983729 * v + .4329510) + .238081);
  return clamp(mat3x3f(vec3f(1.60475, -.10208, -.00327), vec3f(-.53108, 1.10813, -.07276), vec3f(-.07367, -.00605, 1.07602)) * y, vec3f(0.), vec3f(1.));
}
@fragment fn fsFinal(i: V) -> @location(0) vec4f {
  let q = i.u - .5; let r = dot(q, q);
  var c = S(i.u); let o = 1. / vec2f(textureDimensions(t0)); // a touch of sharpening
  let b = (S(i.u + vec2f(o.x, 0.)) + S(i.u - vec2f(o.x, 0.)) + S(i.u + vec2f(0., o.y)) + S(i.u - vec2f(0., o.y))) * .25; c = max(c + clamp(c - b, -c * .25, c * .25) * P.a.w, vec3f(0.));
  c += textureSampleLevel(t2, sm, i.u, 0.).x * P.sunC.rgb;
  c += textureSampleLevel(t1, sm, i.u, 0.).rgb * .16;
  c *= P.a.x * (1. - r * .75); c = aces(c * 1.35);
  let l = dot(c, vec3f(.3, .6, .1)); c = mix(vec3f(l), c, 1.10); c = pow(max(c, vec3f(0.)), vec3f(1. / 2.2));
  c = mix(c, c * c * (3. - 2. * c), .22);
  let g = fract(sin(dot(floor(i.c.xy) + P.a.y, vec2f(12.9898, 78.233))) * 43758.5453); c += (g - .5) * .018;
  return vec4f(mix(c, P.b.rgb, P.b.a), 1.);
}
`;
