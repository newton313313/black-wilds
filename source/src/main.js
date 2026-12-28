// ============================================================================
// the renderer, the walk and the game
// ============================================================================
const $ = (id) => document.getElementById(id), body = document.body, canvas = $('c');
const say = (m, f) => { $('s').textContent = m; $('b').firstChild.style.width = f * 100 + '%'; return new Promise((r) => setTimeout(r, 30)); };
const fail = (m) => { throw new Error(m, { cause: 1 }); }; // cause marks a message that is shown as it is
const touchy = matchMedia('(pointer:coarse)').matches; if (touchy) body.classList.add('t');
if (!navigator.gpu) fail('這個遊戲需要 WebGPU，請用新版的 Chrome 或 Edge 開啟。');
const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' }); if (!adapter) fail('找不到可用的顯示卡（WebGPU）。');
const hasTS = adapter.features.has('timestamp-query'), device = await adapter.requestDevice({ requiredFeatures: hasTS ? ['timestamp-query'] : [] });
device.addEventListener('uncapturederror', (e) => console.error('GPU: ' + e.error.message));
let dead = false; device.lost.then((l) => { if (l.reason !== 'destroyed') { dead = true; body.className = 'l e'; $('s').textContent = '顯示卡中斷了，請重新整理頁面。'; } });
// quality: 0 low, 1 medium, 2 high
let LV = +(localStorage.blackwildsQ ?? (touchy ? 0 : 2));
const QS = [{ s: .125, r: 14, px: 1.0e6, shB: 1024, aa: 4 }, { s: .0625, r: 15, px: 2.1e6, shB: 2048, aa: 4 }, { s: .03125, r: 15, px: 3.7e6, shB: 2048, aa: 4 }][LV];
const Q = device.queue, ctx = canvas.getContext('webgpu'), FMT = navigator.gpu.getPreferredCanvasFormat(), HDR = 'rgba16float', DEP = 'depth32float';
ctx.configure({ device, format: FMT, alphaMode: 'opaque' });
const TU = GPUTextureUsage, BU = GPUBufferUsage, SS = GPUShaderStage, VF = SS.VERTEX | SS.FRAGMENT, ALL = VF | SS.COMPUTE;
const mod = (code) => device.createShaderModule({ code }), tex = (w, h, format, usage, o = {}) => device.createTexture({ size: [w, h], format, usage, mipLevelCount: o.mips || 1, sampleCount: o.aa || 1 });
const buf = (data, usage) => { const b = device.createBuffer({ size: (data.byteLength + 3) & ~3, usage: usage | BU.COPY_DST }); Q.writeBuffer(b, 0, data); return b; };
const layout = (vis, ...e) => device.createBindGroupLayout({ entries: e.map((x, binding) => ({ binding, visibility: vis, ...x })) });
const group = (l, ...r) => device.createBindGroup({ layout: l, entries: r.map((resource, binding) => ({ binding, resource })) });
const plOf = (...bindGroupLayouts) => device.createPipelineLayout({ bindGroupLayouts });
const sRep = device.createSampler({ addressModeU: 'repeat', addressModeV: 'repeat', magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear', maxAnisotropy: 8 });
const sLin = device.createSampler({ magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear' }), sCmp = device.createSampler({ compare: 'less', magFilter: 'linear', minFilter: 'linear' });

// ---------------------------------------------------------------- full-screen steps
const mPost = mod(W_POST), fT = { texture: {} }, bglP = layout(SS.FRAGMENT, fT, { sampler: {} }, fT, fT, { buffer: {} }), plP = plOf(bglP);
const post = (entryPoint, format, add) => device.createRenderPipelineAsync({ layout: plP, vertex: { module: mPost }, fragment: { module: mPost, entryPoint, targets: [{ format, blend: add && { color: { srcFactor: 'one', dstFactor: 'one' }, alpha: {} } }] } });
const [pMip8, pMipH, pDown0, pDown, pUp, pBlur, pFinal] = await Promise.all([post('fsMip', 'rgba8unorm'), post('fsMip', HDR), post('fsDown0', HDR), post('fsDown', HDR), post('fsUp', HDR, true), post('fsBlur', HDR), post('fsFinal', FMT)]);
const PM = new Float32Array(12), bPM = buf(PM, BU.UNIFORM), blank = tex(1, 1, HDR, TU.TEXTURE_BINDING).createView();
const pgroup = (a, b = blank, c = blank) => group(bglP, a, sLin, b, c, { buffer: bPM });
const clear0 = [0, 0, 0, 1], pass = (enc, view, pipe, bg, loadOp = 'clear') => { const p = enc.beginRenderPass({ colorAttachments: [{ view, loadOp, storeOp: 'store', clearValue: clear0 }] }); p.setPipeline(pipe); p.setBindGroup(0, bg); p.draw(3); p.end(); };
const view1 = (t, l) => t.createView({ baseMipLevel: l, mipLevelCount: 1 });
const mipSteps = (t, pipe) => Array.from({ length: t.mipLevelCount - 1 }, (_, i) => [view1(t, i + 1), pipe, pgroup(view1(t, i))]);

// ---------------------------------------------------------------- made once: noise, ground, normals
await say('推起山丘…', .25);
const NH = 2048, tNoise = tex(512, 512, 'rgba8unorm', TU.STORAGE_BINDING | TU.TEXTURE_BINDING | TU.RENDER_ATTACHMENT, { mips: 10 }), tHei = tex(NH, NH, 'r32float', TU.COPY_DST | TU.TEXTURE_BINDING), tNor = tex(NH, NH, HDR, TU.STORAGE_BINDING | TU.TEXTURE_BINDING | TU.RENDER_ATTACHMENT, { mips: 12 });
let HM; // the ground's height every 4 m
{
  const par = new ArrayBuffer(144), pf32 = new Float32Array(par), pu32 = new Uint32Array(par); pu32[0] = (SEED * 131 + 17) >>> 0; pu32[1] = NMEG; SITES.forEach((s, i) => pf32.set([s.x, s.z, s.r + 40, 0], 4 + i * 4));
  const bH = device.createBuffer({ size: NH * NH * 4, usage: BU.STORAGE | BU.COPY_SRC }), rd = device.createBuffer({ size: NH * NH * 4, usage: BU.MAP_READ | BU.COPY_DST });
  const l = layout(SS.COMPUTE, { buffer: {} }, { storageTexture: { format: 'rgba8unorm' } }, { buffer: { type: 'storage' } }, { storageTexture: { format: HDR } }), m = mod(W_MAKE), g = group(l, { buffer: buf(new Uint8Array(par), BU.UNIFORM) }, view1(tNoise, 0), { buffer: bH }, view1(tNor, 0));
  const [a, b, c] = await Promise.all(['noise', 'height', 'normals'].map((entryPoint) => device.createComputePipelineAsync({ layout: plOf(l), compute: { module: m, entryPoint } })));
  const enc = device.createCommandEncoder(), p = enc.beginComputePass(); p.setBindGroup(0, g); p.setPipeline(a); p.dispatchWorkgroups(64, 64); p.setPipeline(b); p.dispatchWorkgroups(256, 256); p.setPipeline(c); p.dispatchWorkgroups(256, 256); p.end();
  enc.copyBufferToTexture({ buffer: bH, bytesPerRow: NH * 4 }, { texture: tHei }, [NH, NH]); enc.copyBufferToBuffer(bH, 0, rd, 0, NH * NH * 4);
  for (const s of [...mipSteps(tNoise, pMip8), ...mipSteps(tNor, pMipH)]) pass(enc, ...s);
  Q.submit([enc.finish()]); await rd.mapAsync(GPUMapMode.READ); HM = new Float32Array(rd.getMappedRange().slice(0)); rd.destroy(); bH.destroy();
}
const hAt = (x, z) => {
  const gx = x / 4, gz = z / 4, i = floor(gx), j = floor(gz), u = gx - i, v = gz - j, H = (a, b) => HM[((j + b) & 2047) * 2048 + ((i + a) & 2047)], b = H(1, 0), d = H(0, 1);
  if (u + v < 1) { const a = H(0, 0); return a + u * (b - a) + v * (d - a); } const e = H(1, 1); return e + (1 - u) * (d - e) + (1 - v) * (b - e);
};
for (const s of SITES) { s.y = hAt(s.x, s.z); s.hy = hAt(s.x + s.hx, s.z + s.hz); s.lift = 0; }

// ---------------------------------------------------------------- the frame's numbers, shadow maps, the sky's mirror
await say('長出草…', .5);
const UB = new Float32Array(160), ubo = buf(UB, BU.UNIFORM), dF = { texture: { sampleType: 'unfilterable-float' } }, dT = { texture: { sampleType: 'depth' } };
const bgl0 = layout(ALL, { buffer: {} }, { sampler: {} }, { texture: {} }, dF, { texture: {} }), bg0 = group(bgl0, { buffer: ubo }, sRep, tNoise.createView(), tHei.createView(), tNor.createView());
const tShA = tex(2048, 2048, DEP, TU.RENDER_ATTACHMENT | TU.TEXTURE_BINDING), tShB = tex(QS.shB, QS.shB, DEP, TU.RENDER_ATTACHMENT | TU.TEXTURE_BINDING), vShA = tShA.createView(), vShB = tShB.createView();
const tEnv = tex(256, 128, HDR, TU.RENDER_ATTACHMENT | TU.TEXTURE_BINDING, { mips: 7 }), envMips = mipSteps(tEnv, pMipH), vEnv0 = view1(tEnv, 0);
const bgl1 = layout(VF, { sampler: { type: 'comparison' } }, dT, dT, { texture: {} }), bg1 = group(bgl1, sCmp, vShA, vShB, tEnv.createView());
const bglB = layout(SS.VERTEX, { buffer: { type: 'read-only-storage', hasDynamicOffset: true } });

// ---------------------------------------------------------------- blades and plants: where to put them, how many to draw
const RINGS = 6, LODS = [[7, 0, 1], [3, 2, 3], [1, 4, 5]], GCAP = 400000, NK = STREW.length;
const NARG = 3 + NK, bArg0 = buf(new Uint32Array(NARG * 64), BU.COPY_SRC), bArg = device.createBuffer({ size: NARG * 256, usage: BU.STORAGE | BU.INDIRECT | BU.COPY_DST | BU.COPY_SRC }), arg0 = new Uint32Array(NARG * 64), caps = new Uint32Array(NARG);
const align = (x) => (x + 255) & ~255, bBlade = device.createBuffer({ size: align(GCAP * 32) * 3, usage: BU.STORAGE }); let po = 0; const pOff = STREW.map((s) => { const o = po; po += align(s[8] * 32); return o; }), bPlant = device.createBuffer({ size: po, usage: BU.STORAGE });
LODS.forEach(([seg], i) => { arg0[i * 64] = seg * 2 + 1; caps[i] = GCAP; }); PLANTS.forEach((p, i) => { arg0.set([p.count, 0, p.first, 0, 0], (3 + i) * 64); caps[3 + i] = STREW[i][8]; }); Q.writeBuffer(bArg0, 0, arg0);
const JOBS = []; // [parameters' offset, workgroups, buffer's group, blades' or plants']
const rf = new ArrayBuffer((RINGS + NK) * 256), rF32 = new Float32Array(rf), rU32 = new Uint32Array(rf);
const bglS = layout(SS.COMPUTE, { buffer: { hasDynamicOffset: true, minBindingSize: 48 } }, { buffer: { type: 'storage' } }, { buffer: { type: 'storage' } });
{
  const par = device.createBuffer({ size: rf.byteLength, usage: BU.UNIFORM | BU.COPY_DST });
  for (let k = 0; k < RINGS + NK; k++) {
    const o = k * 64; let n, bg;
    if (k < RINGS) {
      const S = QS.s * 2 ** k, R1 = QS.r * 2 ** k, R0 = k ? R1 / 2 : 0, lod = k >> 1; n = ceil(R1 * 2 / S / 8) * 8;
      rF32.set([QS.s, k, R0, R1], o); rU32.set([n, lod, GCAP, WP / QS.s], o + 4); rF32.set([k ? R0 : R1 * .4, k === RINGS - 1 ? 1 : 0, QS.r * .62, 0], o + 8);
      bg = group(bglS, { buffer: par, size: 48 }, { buffer: bBlade, offset: align(GCAP * 32) * lod, size: GCAP * 32 }, { buffer: bArg, offset: lod * 256, size: 20 });
    } else {
      const i = k - RINGS, [S, a, b, R1, tiles, th, ch, h, cap] = STREW[i]; n = ceil(R1 * 2 / S / 8) * 8;
      rF32.set([S, a, b, R1], o); rU32.set([n, i, cap, WP / S], o + 4); rF32.set([tiles, th, ch, h], o + 8);
      bg = group(bglS, { buffer: par, size: 48 }, { buffer: bPlant, offset: pOff[i], size: cap * 32 }, { buffer: bArg, offset: (3 + i) * 256, size: 20 });
    }
    JOBS.push([k * 256, n / 8, bg, k < RINGS]);
  }
  Q.writeBuffer(par, 0, rf);
}
const bglC = layout(SS.COMPUTE, { buffer: { type: 'storage' } }, { buffer: { type: 'read-only-storage' } }), bgC = group(bglC, { buffer: bArg }, { buffer: buf(caps, BU.STORAGE) });
const bgBlade = group(bglB, { buffer: bBlade, size: align(GCAP * 32) }), bgPlant = STREW.map((s, i) => group(bglB, { buffer: bPlant, offset: pOff[i], size: s[8] * 32 }));

// ---------------------------------------------------------------- pipelines
const vbP = { arrayStride: 20, attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x3' }, { shaderLocation: 1, offset: 12, format: 'snorm8x4' }, { shaderLocation: 2, offset: 16, format: 'unorm8x4' }] };
const vbM = { arrayStride: 44, attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x3' }, { shaderLocation: 1, offset: 12, format: 'snorm8x4' }, { shaderLocation: 2, offset: 16, format: 'snorm8x4' }, { shaderLocation: 3, offset: 20, format: 'float32x4' }, { shaderLocation: 4, offset: 36, format: 'uint8x4' }] };
const AA = QS.aa, add = { color: { srcFactor: 'one', dstFactor: 'one' }, alpha: { srcFactor: 'zero', dstFactor: 'one' } };
const draw = (code, layouts, o = {}) => { const m = typeof code === 'string' ? mod(code) : code; return device.createRenderPipelineAsync({ layout: plOf(...layouts), vertex: { module: m, entryPoint: o.vs || 'vs', buffers: o.vb ? [o.vb] : [], constants: o.k }, fragment: { module: m, entryPoint: o.fs || 'fs', targets: [{ format: HDR, blend: o.add && add }] }, primitive: { topology: o.strip ? 'triangle-strip' : 'triangle-list', cullMode: o.cull || 'none' }, depthStencil: { format: DEP, depthWriteEnabled: !o.add && !o.sky, depthCompare: o.sky ? 'greater-equal' : 'greater' }, multisample: { count: AA } }); };
const shad = (code, layouts, vs, vb, bias) => device.createRenderPipelineAsync({ layout: plOf(...layouts), vertex: { module: mod(code), entryPoint: vs, buffers: vb ? [vb] : [] }, primitive: { cullMode: 'none' }, depthStencil: { format: DEP, depthWriteEnabled: true, depthCompare: 'less', depthBias: bias, depthBiasSlopeScale: 2 } });
const mGrass = mod(W_GRASS), mFx = mod(W_FX), mScat = mod(W_COMMON + W_SCATTER), mSky = mod(W_SKY), L01 = [bgl0, bgl1], L012 = [bgl0, bgl1, bglB];
const [pGround, pB0, pB1, pB2, pPlant, pMega, pSky, pSeed, pRise, pBeam, pBird, sGround, sMegaA, sMegaB, sPlant, cGrass, cPlants, cClamp, pEnv] = await Promise.all([
  draw(W_GROUND, L01, { cull: 'none' }), ...LODS.map(([SEG]) => draw(mGrass, L012, { strip: 1, k: { SEG } })), draw(W_PLANT, L012, { vb: vbP }), draw(W_MEGA, L01, { vb: vbM, cull: 'back' }), draw(mSky, [bgl0], { sky: 1 }),
  draw(mFx, [bgl0], { vs: 'vsSeed', add: 1, strip: 1 }), draw(mFx, [bgl0], { vs: 'vsRise', add: 1, strip: 1 }), draw(mFx, [bgl0], { vs: 'vsBeam', add: 1, strip: 1 }), draw(mFx, [bgl0], { vs: 'vsBird', fs: 'fsBird' }),
  shad(W_GROUND_SH, [bgl0], 'vs', null, 2), shad(W_MEGA_SH, [bgl0], 'vsA', vbM, 1), shad(W_MEGA_SH, [bgl0], 'vsB', vbM, 1), shad(W_PLANT_SH, [bgl0, bglB], 'vs', vbP, 1),
  ...['grass', 'plants'].map((entryPoint) => device.createComputePipelineAsync({ layout: plOf(bgl0, bglS), compute: { module: mScat, entryPoint } })), device.createComputePipelineAsync({ layout: plOf(bglC), compute: { module: mod(W_CLAMP) } }),
  device.createRenderPipelineAsync({ layout: plOf(bgl0), vertex: { module: mSky }, fragment: { module: mSky, entryPoint: 'fsEnv', targets: [{ format: HDR }] } }),
]);
const bglV = layout(SS.FRAGMENT, { texture: { sampleType: 'depth', multisampled: AA > 1 } }), mVol = mod(W_VOL.replace('DEPTHTEX', AA > 1 ? 'texture_depth_multisampled_2d' : 'texture_depth_2d'));
const pVol = await device.createRenderPipelineAsync({ layout: plOf(bgl0, bgl1, bglV), vertex: { module: mVol }, fragment: { module: mVol, targets: [{ format: HDR }] } });
const bMV = buf(new Uint32Array(mV), BU.VERTEX), bMI = buf(new Uint32Array(mI), BU.INDEX), nMI = mI.length, bPV = buf(new Uint32Array(pV), BU.VERTEX), bPI = buf(new Uint32Array(pI), BU.INDEX);
const gi = new Uint32Array(128 * 128 * 6); for (let i = 0; i < 16384; i++) gi.set([0, 2, 1, 1, 2, 3].map((k) => i * 4 + k), i * 6); const bGI = buf(gi, BU.INDEX), LEVELS = 5;

// ---------------------------------------------------------------- the picture's own textures, at the resolution of the moment
let W = 0, H = 0, T = {}, scale = 1;
function resize() {
  const dpr = min(devicePixelRatio || 1, 2), cw = max(1, round(innerWidth * dpr)), ch = max(1, round(innerHeight * dpr)), k = min(1, sqrt(QS.px / (cw * ch))) * scale;
  const w = max(16, round(cw * k / 8) * 8), h = max(16, round(ch * k / 8) * 8); if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }
  if (w === W && h === H) return; W = w; H = h; for (const t of T.all || []) t.destroy();
  const RT = TU.RENDER_ATTACHMENT | TU.TEXTURE_BINDING, c = tex(w, h, HDR, TU.RENDER_ATTACHMENT, { aa: AA }), d = tex(w, h, DEP, RT, { aa: AA }), r = tex(w, h, HDR, RT), v = tex(w / 2, h / 2, HDR, RT), v2 = tex(w / 2, h / 2, HDR, RT), bl = []; for (let i = 0; i < 6; i++) bl.push(tex(max(1, w >> (i + 1)), max(1, h >> (i + 1)), HDR, RT));
  const V = (t) => t.createView(), bv = bl.map(V);
  T = { all: [c, d, r, v, v2, ...bl], c: V(c), d: V(d), r: V(r), v: V(v), v2: V(v2), gv: group(bglV, V(d)), gBlur: pgroup(V(v)), down: bv.map((x, i) => [x, i ? pDown : pDown0, pgroup(i ? bv[i - 1] : V(r))]), up: bv.slice(0, -1).map((x, i) => [x, pUp, pgroup(bv[i + 1]), 'load']).reverse(), gFinal: pgroup(V(r), bv[0], V(v2)) };
}

// ---------------------------------------------------------------- the light: from a misty morning to night, as the megaliths wake
// [how far, sun's bearing, its height (degrees), its light, the zenith, the horizon, mist, exposure, night, clouds]
const DAY = [
  [0, 62, 13, [4.1, 2.9, 1.85], [.19, .30, .47], [.56, .55, .53], .00060, .95, 0, .0],
  [.3, 98, 31, [4.6, 4.1, 3.4], [.15, .29, .55], [.46, .55, .64], .00030, .74, 0, .03],
  [.58, 160, 22, [4.9, 3.7, 2.4], [.16, .27, .48], [.56, .54, .50], .00038, .78, 0, .06],
  [.80, 205, 7.5, [5.0, 2.15, .80], [.15, .19, .36], [.66, .37, .24], .00055, .92, 0, .03],
  [.90, 214, 2.5, [2.2, .60, .20], [.06, .08, .19], [.36, .20, .20], .0007, 1.45, .25, .0],
  [.94, 216, 2, [0, 0, 0], [.022, .034, .085], [.10, .075, .115], .0007, 2.3, .7, -.03],
  [.9401, 90, 34, [0, 0, 0], [.022, .034, .085], [.10, .075, .115], .0007, 2.3, .7, -.03],
  [1, 104, 38, [.34, .46, .68], [.0065, .013, .034], [.026, .040, .070], .0006, 2.0, 1, -.09],
];
const lerp = (a, b, t) => (Array.isArray(a) ? a.map((x, i) => mix(x, b[i], t)) : mix(a, b, t));
const dayAt = (t) => { let i = 0; while (i < DAY.length - 2 && t > DAY[i + 1][0]) i++; const a = DAY[i], b = DAY[i + 1], f = clamp((t - a[0]) / (b[0] - a[0]), 0, 1); return a.map((x, j) => lerp(x, b[j], f)); };

// ---------------------------------------------------------------- the player
const P = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, yaw: 0, pit: 0, up: false, glide: 0, land: 0, bob: 0, eye: 1.68, stone: false }; // y: the feet
{
  const s = SITES[0], a = atan2(s.hz, s.hx), d = s.r + 330; P.x = wrap(SAVE.x ?? s.x + cos(a) * d); P.z = wrap(SAVE.z ?? s.z + sin(a) * d); P.y = max(hAt(P.x, P.z), SAVE.y ?? -1e9); P.yaw = SAVE.yaw ?? atan2(near(s.x - P.x), -near(s.z - P.z)) - .22; P.pit = .16;
}
let prog = SITES.filter((s) => s.on).length / NMEG, played = SAVE.t || 0, fin = prog >= 1 ? 1 : 0, ended = prog >= 1; SITES.forEach((s) => { s.awake = +s.on; if (ended) s.lift = 1; });
const save = () => { try { localStorage.blackwilds = JSON.stringify({ seed: SEED, awake: SITES.map((s) => +s.on), x: P.x, y: P.y, z: P.z, yaw: P.yaw, t: round(played) }); } catch {} };

// pushes a ball (middle at height o over the feet, radius r) out of the megaliths; true if it now stands on one
function collide(o, r) {
  let stand = false;
  for (let i = 0; i < NMEG; i++) {
    const s = SITES[i], x0 = near(P.x - s.x), z0 = near(P.z - s.z); if (x0 * x0 + z0 * z0 > (s.H * .75 + s.r) ** 2) continue; const oy = s.y + s.lift * LIFT;
    for (let k = 0; k < BLOCKS.length; k++) {
      const b = BLOCKS[k]; if (b.s !== i) continue; const x = near(P.x - s.x), y = P.y + o - oy, z = near(P.z - s.z), R = b.r + r, dx = x - b.c[0], dy = y - b.c[1], dz = z - b.c[2]; if (dx * dx + dy * dy + dz * dz > R * R) continue;
      let m = -1e9, j = 0; for (let q = 0; q < b.pl.length; q += 4) { const d = b.pl[q] * x + b.pl[q + 1] * y + b.pl[q + 2] * z - b.pl[q + 3]; if (d > m) { m = d; j = q; if (m > r) break; } }
      if (m > r) continue; const nx = b.pl[j], ny = b.pl[j + 1], nz = b.pl[j + 2], e = r - m; P.x += nx * e; P.y += ny * e; P.z += nz * e; const v = P.vx * nx + P.vy * ny + P.vz * nz; if (v < 0) { P.vx -= nx * v; P.vy -= ny * v; P.vz -= nz * v; } if (ny > .55) stand = true;
    }
  }
  return stand;
}
const LIFT = 64, K = {}; let mdx = 0, mdy = 0, joyX = 0, joyF = 0, hold = false, jumpT = 0, inAir = 0, stepD = 0, rise0 = 0;
function walk(dt) {
  const f = clamp((K.KeyW || K.ArrowUp ? 1 : 0) - (K.KeyS || K.ArrowDown ? 1 : 0) + joyF, -1, 1), r = clamp((K.KeyD || K.ArrowRight ? 1 : 0) - (K.KeyA || K.ArrowLeft ? 1 : 0) + joyX, -1, 1), l = max(1, hypot(f, r)), sy = sin(P.yaw), cy = cos(P.yaw), jump = K.Space || hold;
  const run = K.ShiftLeft || K.ShiftRight || hypot(joyX, joyF) > .92; jumpT = jump ? jumpT + dt : 0;
  let gx = (sy * f + cy * r) / l, gz = (-cy * f + sy * r) / l; const gliding = !P.up && jump && inAir > .22 && jumpT > .12; P.glide += ((gliding ? 1 : 0) - P.glide) * (1 - exp(-dt * 5));
  let rise = 0, ax = 0, az = 0; for (const s of SITES) if (s.on) { const dx = near(P.x - s.x - s.hx), dz = near(P.z - s.z - s.hz), q = hypot(dx, dz); if (q < 17 && P.y < s.y + s.H + 70) { rise = 1 - sstep(11, 17, q); ax = dx; az = dz; } }
  rise0 = rise;
  if (gliding) { // speed comes from the height given up; looking down goes faster, up slower
    const pt = clamp(P.pit, -1.1, .6), sp = clamp(25 - pt * 32, 13, 58), sink = -(3.6 + max(-pt, 0) * 24 - max(pt, 0) * 3), k = 1 - exp(-dt * 1.7);
    P.vx += (sy * sp + gx * 4 - P.vx) * k; P.vz += (-cy * sp + gz * 4 - P.vz) * k; if (P.vy < sink) P.vy += (sink - P.vy) * (1 - exp(-dt * 4)); else P.vy -= 9 * dt;
    // in the rising air: straight up, held near the middle; walking keys still steer, and lead out of it
    if (rise) { const q = (1 - exp(-dt * 6)) * rise; P.vy += (36 - P.vy) * (1 - exp(-dt * 2.2)) * rise; P.vx += (gx * 11 - ax * .5 * (gx || gz ? 0 : 1) - P.vx) * q; P.vz += (gz * 11 - az * .5 * (gx || gz ? 0 : 1) - P.vz) * q; }
  } else {
    const sp = run ? 13.5 : 5.2, k = 1 - exp(-dt * (P.up ? 10 : 1.6)); P.vx += (gx * sp - P.vx) * k; P.vz += (gz * sp - P.vz) * k; P.vy -= 21 * dt; if (rise && !P.up) P.vy = max(P.vy, -4);
    if (P.up && jump && jumpT <= dt * 1.5) { P.vy = 8.6; P.up = false; if (rise) P.vy = 13; }
  }
  P.vy = max(P.vy, -70);
  const was = P.up, vy0 = P.vy, n = ceil(max(1, hypot(P.vx, P.vy, P.vz) * dt / .3)), h = dt / n; let stand = false;
  for (let i = 0; i < n; i++) { P.x += P.vx * h; P.y += P.vy * h; P.z += P.vz * h; stand = collide(.55, .55) || stand; collide(1.5, .45); }
  const g = hAt(P.x, P.z), on = P.y <= g + (was && P.vy <= 0 ? .35 : 0); P.stone = stand && !on; if (on) { P.y = g; if (P.vy < 0) P.vy = 0; }
  P.up = (on && P.vy <= 0) || (stand && P.vy < 4); if (P.up && !was && vy0 < -5) { P.land = min(.5, -vy0 * .022); SND?.land(-vy0); } inAir = P.up ? 0 : inAir + dt; P.land *= exp(-dt * 7); P.x = wrap(P.x); P.z = wrap(P.z);
  const hs = P.up ? hypot(P.vx, P.vz) : 0; stepD += hs * dt; P.bob += hs * dt; if (stepD > (run ? 2.7 : 1.55)) { stepD = 0; SND?.step(P.stone); }
}

// ---------------------------------------------------------------- one frame's numbers
const WD = [.83, .56]; let time = 0, windX = 0, windZ = 0, exposure = 1, lastNear = -1, fade = 1;
const m4 = (o, r0, r1, r2, r3) => { for (let i = 0; i < 4; i++) { UB[o + i * 4] = r0[i]; UB[o + i * 4 + 1] = r1[i]; UB[o + i * 4 + 2] = r2[i]; UB[o + i * 4 + 3] = r3[i]; } };
const view = { fov: 72 }; let CAM = null; // CAM: {x, y, z, yaw, pit}: a camera of its own, for pictures
function numbers() {
  const c = CAM || P, ex = CAM ? 0 : P.eye - P.land + sin(P.bob * 2.3) * .035 * min(1, hypot(P.vx, P.vz) / 5) * +P.up, cx = c.x, cy = c.y + ex, cz = c.z, sp = hypot(P.vx, P.vz);
  view.fov += ((CAM?.fov || 70 + (P.glide * (rise0 ? 4 : 14) + sstep(6, 14, sp) * 6)) - view.fov) * .06; const f = 1 / tan(view.fov * DEG / 2), as = W / H, cp = cos(c.pit), roll = CAM ? 0 : -P.roll || 0;
  const F = [sin(c.yaw) * cp, sin(c.pit), -cos(c.yaw) * cp], R0 = [cos(c.yaw), 0, sin(c.yaw)], U0 = cross(R0, F), R = R0.map((x, i) => x * cos(roll) + U0[i] * sin(roll)), Up = cross(R, F);
  m4(0, [...R.map((x) => x * f / as), 0], [...Up.map((x) => x * f), 0], [0, 0, 0, .15], [...F, 0]);
  UB.set([...R.map((x) => x * as / f), 0, ...Up.map((x) => x / f), 0, ...F, 0, cx, cy, cz, time], 16);
  const D = dayAt(DBG.day ?? prog), az = D[1] * DEG, el = D[2] * DEG, S = [cos(el) * cos(az), sin(el), cos(el) * sin(az)]; exposure = D[7];
  UB.set([...S, 0, ...D[3], exposure, ...D[4], D[8], ...D[5], D[6], W, H, prog, 1.15 / exposure ** .55, windX, windZ, .75 + .25 * sin(time * .05), 0], 32);
  UB.set([near(P.x - cx), P.y - cy, near(P.z - cz), 0, TALLEST, D[9], fin * sstep(.95, 1, prog), TALLEST * .8], 56);
  // shadow maps: A, all round to 2.6 km; B, to 75 m. Both move in whole texels, so the edges keep still
  const X = norm(cross([0, 1, 0], S)), Y = cross(S, X), C = [cx, cy, cz];
  for (const [o, E, D2, n] of [[64, 2600, 6000, 2048], [80, 75, 900, QS.shB]]) { const t = 2 * E / n, q = (v) => { const a = dot(v, C); return a - floor(a / t) * t; }; m4(o, [...X.map((x) => x / E), q(X) / E], [...Y.map((x) => x / E), q(Y) / E], [...S.map((x) => -x / (2 * D2)), .5], [0, 0, 0, 1]); }
  SITES.forEach((s, i) => { UB.set([s.x, s.z, s.y + s.lift * LIFT, s.r], 96 + i * 4); UB.set([s.hx, s.hz, s.hy, s.awake], 128 + i * 4); });
  Q.writeBuffer(ubo, 0, UB);
  PM.set([exposure, (time * 60) % 1000 | 0, 0, .55, .02, .02, .025, 1 - fade, ...D[3], 0]); Q.writeBuffer(bPM, 0, PM);
}

// ---------------------------------------------------------------- drawing
const qs = hasTS && device.createQuerySet({ type: 'timestamp', count: 2 }), qb = hasTS && device.createBuffer({ size: 16, usage: BU.QUERY_RESOLVE | BU.COPY_SRC }), qr = hasTS && device.createBuffer({ size: 16, usage: BU.COPY_DST | BU.MAP_READ }); let qBusy = false, gpuMs = 0;
const dyn0 = [0];
function render() {
  resize(); numbers(); const enc = device.createCommandEncoder(), ts = hasTS && !qBusy;
  enc.copyBufferToBuffer(bArg0, 0, bArg, 0, NARG * 256);
  let p = enc.beginComputePass(ts ? { timestampWrites: { querySet: qs, beginningOfPassWriteIndex: 0 } } : undefined); p.setBindGroup(0, bg0);
  for (let g = 0; g < 2; g++) { p.setPipeline(g ? cPlants : cGrass); for (const j of JOBS) if (j[3] === !g) { p.setBindGroup(1, j[2], [j[0]]); p.dispatchWorkgroups(j[1], j[1]); } }
  p.setPipeline(cClamp); p.setBindGroup(0, bgC); p.dispatchWorkgroups(NARG); p.end();
  // the shadows
  for (const [view, far] of [[vShA, 1], [vShB, 0]]) {
    p = enc.beginRenderPass({ colorAttachments: [], depthStencilAttachment: { view, depthLoadOp: 'clear', depthStoreOp: 'store', depthClearValue: 1 } }); p.setBindGroup(0, bg0);
    p.setPipeline(far ? sMegaA : sMegaB); p.setVertexBuffer(0, bMV); p.setIndexBuffer(bMI, 'uint32'); p.drawIndexed(nMI);
    if (far) { p.setPipeline(sGround); p.setIndexBuffer(bGI, 'uint32'); p.drawIndexed(98304, 4, 0, 0, 1); } else plants(p, sPlant, 1);
    p.end();
  }
  pass(enc, vEnv0, pEnv, bg0); for (const s of envMips) pass(enc, ...s);
  // the scene
  p = enc.beginRenderPass({ colorAttachments: [{ view: T.c, resolveTarget: T.r, loadOp: 'clear', storeOp: 'discard', clearValue: clear0 }], depthStencilAttachment: { view: T.d, depthLoadOp: 'clear', depthStoreOp: 'store', depthClearValue: 0 } });
  p.setBindGroup(0, bg0); p.setBindGroup(1, bg1);
  p.setPipeline(pMega); p.setVertexBuffer(0, bMV); p.setIndexBuffer(bMI, 'uint32'); p.drawIndexed(nMI);
  plants(p, pPlant, 2);
  [pB0, pB1, pB2].forEach((q, i) => { p.setPipeline(q); p.setBindGroup(2, bgBlade, [align(GCAP * 32) * i]); p.drawIndirect(bArg, i * 256); });
  p.setPipeline(pGround); p.setIndexBuffer(bGI, 'uint32'); p.drawIndexed(98304, LEVELS);
  p.setPipeline(pBird); p.draw(9, 72); p.setPipeline(pSky); p.draw(3);
  p.setPipeline(pBeam); p.draw(4, NMEG); p.setPipeline(pRise); p.draw(4, 260 * NMEG); p.setPipeline(pSeed); p.draw(4, 900); p.end();
  // the mist's light, the glow, the picture
  p = enc.beginRenderPass({ colorAttachments: [{ view: T.v, loadOp: 'clear', storeOp: 'store', clearValue: clear0 }] }); p.setPipeline(pVol); p.setBindGroup(0, bg0); p.setBindGroup(1, bg1); p.setBindGroup(2, T.gv); p.draw(3); p.end();
  pass(enc, T.v2, pBlur, T.gBlur); for (const s of T.down) pass(enc, ...s); for (const s of T.up) pass(enc, ...s);
  p = enc.beginRenderPass({ colorAttachments: [{ view: ctx.getCurrentTexture().createView(), loadOp: 'clear', storeOp: 'store', clearValue: clear0 }], ...(ts && { timestampWrites: { querySet: qs, endOfPassWriteIndex: 1 } }) }); p.setPipeline(pFinal); p.setBindGroup(0, T.gFinal); p.draw(3); p.end();
  if (ts) { enc.resolveQuerySet(qs, 0, 2, qb, 0); enc.copyBufferToBuffer(qb, 0, qr, 0, 16); }
  Q.submit([enc.finish()]);
  if (ts) { qBusy = true; qr.mapAsync(GPUMapMode.READ).then(() => { const t = new BigUint64Array(qr.getMappedRange()), d = Number(t[1] - t[0]) / 1e6; qr.unmap(); if (d > 0 && d < 1e3) gpuMs += (d - gpuMs) * (gpuMs ? .1 : 1); qBusy = false; }).catch(() => 0); }
}
function plants(p, pipe, g) { p.setPipeline(pipe); p.setVertexBuffer(0, bPV); p.setIndexBuffer(bPI, 'uint32'); for (let i = 0; i < NK; i++) { p.setBindGroup(g, bgPlant[i], dyn0); p.drawIndexedIndirect(bArg, (3 + i) * 256); } }

// ---------------------------------------------------------------- the game
const LINES = ['第一道光。遠處有什麼聽見了。', '風裡多了一個音。', '草往它們的方向倒。', '天色晚了，它們卻越來越醒。', '影子不再是它們的了。', '只剩最後一座。', ''];
const told = $('n'), ask = $('p'); let toldT = 0, askT = '';
const tell = (h, t, s = 5) => { told.children[0].textContent = h; told.children[1].textContent = t; told.className = 'on'; toldT = s; };
const asks = (t) => { if (t !== askT) { askT = t; if (t) ask.innerHTML = t; ask.className = t ? 'on' : ''; } };
function wake(i) {
  const s = SITES[i]; if (s.on) return; s.on = true; const n = SITES.filter((q) => q.on).length; SND?.wake(i);
  tell(s.name, n < NMEG ? LINES[n - 1] : '全都醒了。抬頭看。', 6); if (n === 1) setTimeout(() => tell('上升的氣流', '走進光柱跳起來，按住空白鍵，風會把你帶到頂端', 8), 7500);
  if (n === NMEG) { ended = true; setTimeout(() => { SND?.last(); tell('荒野醒了', `${NMEG} 座巨構 · ${floor(played / 60)} 分 ${floor(played % 60)} 秒`, 12); }, 9000); } save();
}
// the compass
const comp = $('k'), marks = [['北', 0], ['東', PI / 2], ['南', PI], ['西', -PI / 2]].map(([t, a]) => { const e = document.createElement('i'); e.textContent = t; comp.append(e); return { e, a }; }).concat(SITES.map((s) => { const e = document.createElement('i'); e.className = 'm'; e.append(document.createElement('b')); comp.append(e); return { e, s, k: -1 }; }));
function compass() {
  const w = comp.clientWidth / 2; for (const m of marks) {
    let a = m.a; if (m.s) { const dx = near(m.s.x - P.x), dz = near(m.s.z - P.z), d = hypot(dx, dz), k = round(d / 10); a = atan2(dx, -dz); if (k !== m.k) { m.k = k; m.e.firstChild.textContent = d < 1000 ? k * 10 : (d / 1000).toFixed(1) + 'k'; } m.e.classList.toggle('a', m.s.on); }
    a -= P.yaw; a -= round(a / TAU) * TAU; m.e.style.transform = `translateX(${a / 1.15 * w}px)`; m.e.style.visibility = abs(a) < 1.2 ? 'visible' : 'hidden'; m.px = abs(a) < 1.2 ? a / 1.15 * w : 1e4 + marks.indexOf(m) * 100;
  }
  // of two distances that would overlap, the nearer megalith's shows
  for (const m of marks) if (m.s) m.e.firstChild.style.visibility = marks.some((o) => o.s && o !== m && abs(o.px - m.px) < 30 && (o.k < m.k || (o.k === m.k && o.a < m.a))) ? 'hidden' : 'inherit';
}
let menu = true, saveT = 0;
function game(dt) {
  played += dt; toldT -= dt; if (toldT < 0 && told.className) told.className = '';
  const eyeY = P.y + 1.6; let q = '', nr = 0, close = -1;
  SITES.forEach((s, i) => {
    const d = hypot(near(P.x - s.x), near(P.z - s.z)), h = hypot(near(P.x - s.x - s.hx), eyeY - s.hy - 2, near(P.z - s.z - s.hz)); nr = max(nr, (1 - sstep(s.r, s.r + 260, d)) * (s.on ? .5 : 1)); if (d < s.r + 130) close = i;
    if (!s.on && h < 6) { q = touchy ? '' : '<kbd>E</kbd> 喚醒'; if (K.KeyE || touchy) wake(i); } else if (s.on && s.awake > .5 && P.up && h < 14 && P.y < s.hy + 12) q = touchy ? '' : '<kbd>空白</kbd> 跳起後按住，乘風上升';
  });
  if (close >= 0 && close !== lastNear && toldT < 0) tell(SITES[close].name, SITES[close].on ? '它醒著' : `高 ${round(SITES[close].H / 10) * 10} 公尺 · 沉睡中`, 4); if (close >= 0 || nr === 0) lastNear = close;
  asks(q); compass(); SND?.tick(.5 + .5 * sin(time * .31) * sin(time * .13), hypot(P.vx, P.vy, P.vz), P.y - hAt(P.x, P.z), nr, SITES, !P.up);
  if ((saveT += dt) > 5) { saveT = 0; if (P.up) save(); }
}
// what changes by itself, menu or not
function world(dt) {
  time += dt; windX = wrap(windX + WD[0] * dt * 9); windZ = wrap(windZ + WD[1] * dt * 9);
  let n = 0; for (const s of SITES) { if (s.on) { n++; s.awake = min(1, s.awake + dt / 11); } if (ended && n) s.lift += ((SITES.every((q) => q.awake > .8) ? 1 : 0) - s.lift) * (1 - exp(-dt * .12)); }
  const to = n / NMEG; prog += clamp(to - prog, -dt * .012, dt * .012); fin += ((ended && prog > .97 ? 1 : 0) - fin) * (1 - exp(-dt * .25)); fade = min(1, fade + dt * .7);
}
let last = 0, accT = 0, accN = 0, hud = false, bad = 0, good = 0;
function look(dt) { const k = 1 - exp(-dt * 32); lookX += mdx; lookY += mdy; mdx = mdy = 0; const a = lookX * k, b = lookY * k; lookX -= a; lookY -= b; P.yaw += a * .0021; P.pit = clamp(P.pit - b * .0021, -1.5, 1.5); P.roll = (P.roll || 0) + (clamp(a * .012, -.35, .35) * P.glide - (P.roll || 0)) * (1 - exp(-dt * 3)); }
let lookX = 0, lookY = 0;
const DBG = { hold: false };
function tick(dt) { world(dt); if (!menu) { look(dt); walk(dt); game(dt); } render(); }
function frame(now) {
  requestAnimationFrame(frame); if (dead || DBG.hold) return; const ms = now - last; last = now; if (ms > 0 && ms < 400) { accT += ms; accN++; }
  tick(min(ms / 1000, .05));
  if (accT > 700) { // fewer pixels when it is slow, more again when there is room
    const a = accT / accN, g = gpuMs; if (hud) $('i').textContent = `${(1000 / a).toFixed(0)} fps · GPU ${g.toFixed(1)} ms · ${W}×${H} · 荒野 ${SEED}`; accT = accN = 0;
    if (g ? g > 14.2 : a > 19) { good = 0; if (++bad > 1 && scale > .5) { scale = max(.5, scale * (g ? clamp(sqrt(12.5 / g), .8, .97) : .9)); bad = 0; } } else { bad = 0; if (scale < 1 && (g ? g < 10 : a < 17.2) && ++good > (g ? 2 : 8)) { scale = min(1, scale * 1.06); good = 0; } }
  }
}

// ---------------------------------------------------------------- keys, mouse, fingers, menu
const story = () => { const n = SITES.filter((s) => s.on).length; $('a').textContent = n === NMEG ? '它們都醒了。這片荒野隨你走。' : n ? `${NMEG} 座黑色巨構，已經醒了 ${n} 座。` : `草原上立著 ${NMEG} 座黑色巨構，沒有人知道是誰留下的。走到每一座前面，喚醒它。`; $('d').textContent = played > 5 ? '繼續' : '走進荒野'; };
const ui = (m) => { if (dead) return; menu = m; body.classList.remove('l', 'm', 'g'); body.classList.add(m ? 'm' : 'g'); for (const k in K) K[k] = 0; joyX = joyF = 0; hold = false; if (m) { story(); asks(''); } };
const lock = () => { const p = canvas.requestPointerLock?.({ unadjustedMovement: true }); p?.catch?.(() => canvas.requestPointerLock()?.catch?.(() => 0)); };
const start = () => { sound(); SND?.mute(muted); ui(false); canvas.focus(); if (!touchy) lock(); if (played < 1) tell('黑色荒野', '走向最近的那一座', 6); };
$('d').onclick = start; $('o').onclick = () => ui(true); $('z').textContent = SEED;
$('w').onclick = () => { try { delete localStorage.blackwilds; } catch {} location.search = '?seed=' + floor(Math.random() * 1e6); };
[...$('q').children].forEach((b, i) => { if (i === LV) b.className = 'on'; b.onclick = () => { save(); localStorage.blackwildsQ = i; location.reload(); }; });
document.addEventListener('pointerlockchange', () => { if (!document.pointerLockElement && !menu && !touchy) { ui(true); save(); } });
canvas.addEventListener('click', () => { if (!menu && !touchy && document.pointerLockElement !== canvas) lock(); });
addEventListener('mousemove', (e) => { if (document.pointerLockElement === canvas && !menu) { mdx += e.movementX; mdy += e.movementY; } });
addEventListener('keydown', (e) => {
  if (e.code === 'KeyM' && !e.repeat) { muted = !muted; SND?.mute(muted); } if (e.code === 'KeyH' && !e.repeat) { hud = !hud; $('i').textContent = ''; }
  if (menu) return; if (e.code === 'Escape') { ui(true); save(); return; } K[e.code] = 1; if (/^(Space|Arrow|Key[WASDE]$|Tab)/.test(e.code)) e.preventDefault();
});
addEventListener('keyup', (e) => { K[e.code] = 0; }); addEventListener('blur', () => { for (const k in K) K[k] = 0; }); addEventListener('pagehide', () => { if (played > 1) save(); });
// fingers: the left half of the screen walks, the right half looks
const fing = new Map(); const tEv = (e) => {
  e.preventDefault(); for (const t of e.changedTouches) {
    if (e.type === 'touchstart') fing.set(t.identifier, { x: t.clientX, y: t.clientY, x0: t.clientX, y0: t.clientY, l: t.clientX < innerWidth * .45 }); const f = fing.get(t.identifier); if (!f) continue;
    if (e.type === 'touchmove') { if (f.l) { joyX = clamp((t.clientX - f.x0) / 60, -1, 1); joyF = clamp((f.y0 - t.clientY) / 60, -1, 1); } else { mdx += (t.clientX - f.x) * 2.4; mdy += (t.clientY - f.y) * 2.4; } f.x = t.clientX; f.y = t.clientY; }
    if (e.type === 'touchend' || e.type === 'touchcancel') { if (f.l) joyX = joyF = 0; fing.delete(t.identifier); }
  }
}; for (const n of ['touchstart', 'touchmove', 'touchend', 'touchcancel']) canvas.addEventListener(n, tEv, { passive: false });
$('t').addEventListener('touchstart', (e) => { e.preventDefault(); hold = true; }, { passive: false }); $('t').addEventListener('touchend', () => { hold = false; });

await say('等天亮…', .9); fade = 0; render(); await Q.onSubmittedWorkDone(); story(); ui(true); requestAnimationFrame((t) => { last = t; requestAnimationFrame(frame); });
// for the console and for tests: wilds.cam = {x, y, z, yaw, pit} looks from there, wilds.day = 0 … 1 sets the light
window.wilds = { P, SITES, BLOCKS, K, DBG, hAt, near, wake, tick, start, ui, save, get cam() { return CAM; }, set cam(c) { CAM = c; }, set day(d) { DBG.day = d; }, set prog(v) { prog = v; }, set fin(v) { fin = v; }, get info() { return { gpuMs, W, H, scale, prog, menu, seed: SEED, tris: nMI / 3, blocks: BLOCKS.length }; }, async counts() { const r = device.createBuffer({ size: NARG * 256, usage: BU.COPY_DST | BU.MAP_READ }), e = device.createCommandEncoder(); e.copyBufferToBuffer(bArg, 0, r, 0, NARG * 256); Q.submit([e.finish()]); await r.mapAsync(1); const a = new Uint32Array(r.getMappedRange()); return Array.from({ length: NARG }, (_, i) => a[i * 64 + 1]); } };
