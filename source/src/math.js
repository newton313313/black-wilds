// ============================================================================
// math, and the visit's seed
// ============================================================================
const { sin, cos, tan, sqrt, min, max, abs, floor, PI, pow, atan2, hypot, exp, round, ceil, sign } = Math;
const TAU = PI * 2, DEG = PI / 180;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x), mix = (a, b, t) => a + (b - a) * t;
const sstep = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
// the wilderness wraps round every WP metres in x and z; near(d) is the shortest way there
const WP = 8192, wrap = (x) => x - floor(x / WP) * WP, near = (d) => d - round(d / WP) * WP;

// what is kept between visits: {seed, awake: [0|1 …], x, z, yaw, t}
let SAVE = {};
try { SAVE = JSON.parse(localStorage.blackwilds || '{}'); } catch {}
// ?seed=N gives wilderness N; else the one begun last time, or a new one
const askS = /[?&]seed=(\d+)/.exec(location.search)?.[1];
const SEED = +(askS ?? SAVE.seed ?? floor(Math.random() * 1e6)) | 0;
if (SAVE.seed !== SEED) SAVE = { seed: SEED };
let _s = SEED;
const rseed = (k) => { _s = (Math.imul(SEED + 1, 0x9E3779B1) + Math.imul(k, 7919)) | 0; };
const rnd = () => { _s = (_s + 0x6D2B79F5) | 0; let t = Math.imul(_s ^ (_s >>> 15), 1 | _s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const rr = (a, b) => a + (b - a) * rnd(), ri = (a, b) => floor(rr(a, b + 1)), pick = (a) => a[floor(rnd() * a.length)];

const norm = (v) => { const l = hypot(...v) || 1; return v.map((x) => x / l); };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
// a rotation as its three axes [X, Y, Z]: yaw about y, then lean by `a` toward the heading `h`
const rotY = (y) => [[cos(y), 0, -sin(y)], [0, 1, 0], [sin(y), 0, cos(y)]];
const turn = (v, k, a) => { const c = cos(a), s = sin(a), d = dot(k, v) * (1 - c), x = cross(k, v); return v.map((q, i) => q * c + x[i] * s + k[i] * d); };
const lean = (R, h, a) => { const k = [sin(h), 0, -cos(h)]; return R.map((v) => turn(v, k, -a)); };
const at = (R, o, x, y, z) => [0, 1, 2].map((i) => o[i] + R[0][i] * x + R[1][i] * y + R[2][i] * z);
