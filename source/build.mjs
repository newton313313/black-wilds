// Bundles src/*.js and template.html into the single self-contained ../index.html
//   node build.mjs         minified
//   node build.mjs --dev   ../dev.html, readable
import { readFileSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { transformSync } from 'esbuild';

const here = path.dirname(fileURLToPath(import.meta.url)), dev = process.argv.includes('--dev'), out = dev ? 'dev.html' : 'index.html';
const FILES = ['math.js', 'shaders.js', 'megaliths.js', 'plants.js', 'audio.js', 'main.js']; // concatenated in this order
const { version } = JSON.parse(readFileSync(path.join(here, 'package.json'), 'utf8'));
let js = FILES.map((f) => readFileSync(path.join(here, 'src', f), 'utf8')).join('\n');
let html = readFileSync(path.join(here, 'template.html'), 'utf8');
// everything runs inside one async function; start-up errors are shown on screen
const wrap = (b) => `(async()=>{${b}\n})().catch(e=>{console.error(e);document.body.className='l e';document.getElementById('s').textContent=(e.cause?'':'無法啟動：')+e.message});`;
if (!dev) {
  const minW = (s) => s.replace(/\/\/[^\n]*/g, '').replace(/\s+/g, ' ').replace(/ ?([{}()\[\];,:=+\-*\/<>&|!%@]) ?/g, '$1').trim();
  js = js.replace(/\/\*wgsl\*\/`([^`]*)`/g, (_, w) => '`' + minW(w) + '`');
  js = transformSync(wrap(js), { minify: true, target: 'es2022', charset: 'utf8', legalComments: 'none' }).code.trim();
  html = html.replace(/<style>([^]*?)(?=<\/style>)/, (_, s) => '<style>' + transformSync(s, { loader: 'css', minify: true }).code.trim()).replace(/>\s+</g, '><');
} else js = wrap(js);
html = html.replace('/*VERSION*/', version).replace('/*SCRIPT*/', () => js);
writeFileSync(path.join(here, '..', out), html);
console.log(`${out}: ${(Buffer.byteLength(html) / 1024).toFixed(1)} kB, ${(gzipSync(Buffer.from(html), { level: 9 }).length / 1024).toFixed(1)} kB gzipped`);
