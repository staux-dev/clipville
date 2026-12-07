// Gera a placa da recepção do mapa com o nome "Clipville": habblaud/assets/signage.png (64x16) e signage@4x.png.
// A montagem (build.sh) copia as duas por cima das do Habblaud, em client/public/assets/brand/.
// É a mesma chapa azul-marinho da placa do Habblaud (scripts/assets/pixelart.py, função signage), com o logo
// "Clipville" da opção A: as linhas abaixo são as mesmas de WORDMARK_ROWS (ui/icons.ts, no remendo).
// Uso: node clipville/placa.mjs
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';

const ROWS = [
  '.ccc..cc...c...............t..tt..tt.......',
  'csssc.sc...s...............s..st..st.......',
  'c...s..c..cc..cccc..t...t.tt...t...t...ttt.',
  'c......c..sc..csssc.t...t.st...t...t..tssst',
  'c......c...c..c...c.t...t..t...t...t..ttttt',
  'c...c..c...c..c...c.st.ts..t...t...t..tssss',
  'scccs.ccc.ccc.ccccs..sts..ttt.ttt.ttt.stttt',
  '.sss..sss.sss.csss....s...sss.sss.sss..ssss',
  '..............c............................',
  '..............s............................',
];
const INK = { c: '#f4f1ea', t: '#fac665', s: '#151c33' };

const W = 64;
const H = 16;
const rgba = (hex) => [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16), 255];
const px = Array.from({ length: H }, () => Array.from({ length: W }, () => [0, 0, 0, 0]));

// chapa com bisel e cantos arredondados
for (let y = 0; y < H; y++) {
  for (let x = 0; x < W; x++) {
    const edgeX = x === 0 || x === W - 1;
    const edgeY = y === 0 || y === H - 1;
    if (edgeX && edgeY) continue;
    px[y][x] = rgba(edgeX || edgeY ? '#1c2541' : y === 1 ? '#3a4a70' : y === H - 2 ? '#222b47' : '#2a3656');
  }
}
// parafusos
for (const sx of [3, W - 4]) {
  px[7][sx] = rgba('#c9d3e3');
  px[8][sx] = rgba('#7d8aa3');
}
// o nome, centralizado
const tx = Math.floor((W - ROWS[0].length) / 2);
const ty = 3;
ROWS.forEach((row, gy) => {
  [...row].forEach((ch, gx) => {
    if (INK[ch]) px[ty + gy][tx + gx] = rgba(INK[ch]);
  });
});

// PNG (RGBA, 8 bits), sem dependência
const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const out = Buffer.alloc(8 + data.length + 4);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE(crc(body), 8 + data.length);
  return out;
}
function png(scale) {
  const w = W * scale;
  const h = H * scale;
  const raw = Buffer.alloc(h * (1 + w * 4));
  for (let y = 0; y < h; y++) {
    const line = y * (1 + w * 4);
    for (let x = 0; x < w; x++) raw.set(px[Math.floor(y / scale)][Math.floor(x / scale)], line + 1 + x * 4);
  }
  const head = Buffer.alloc(13);
  head.writeUInt32BE(w, 0);
  head.writeUInt32BE(h, 4);
  head.set([8, 6, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

const dir = join(dirname(fileURLToPath(import.meta.url)), 'habblaud', 'assets');
mkdirSync(dir, { recursive: true });
writeFileSync(join(dir, 'signage.png'), png(1));
writeFileSync(join(dir, 'signage@4x.png'), png(4));
console.log(`placa gravada em ${dir}`);
