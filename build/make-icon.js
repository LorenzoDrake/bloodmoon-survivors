// Generates build/icon.ico (256x256, PNG payload) with zero dependencies.
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

const S = 256;      // final size
const SS = 4;       // supersampling
const W = S * SS;

function lerp(a, b, t) { return a + (b - a) * t; }
function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }

function makePixels() {
  const buf = new Float32Array(W * W * 4); // rgba 0..1

  const cx = W * 0.5;
  const cy = W * 0.47;
  const moonR = W * 0.335;

  // sword silhouette geometry (in normalized 0..1 space)
  const bladeTop = 0.20, bladeBot = 0.74;
  const guardY = 0.745, guardH = 0.035;

  for (let y = 0; y < W; y++) {
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4;
      const u = x / W;
      const v = y / W;

      // background: deep night with soft vignette
      const dxb = u - 0.5, dyb = v - 0.5;
      const db = Math.sqrt(dxb * dxb + dyb * dyb) / 0.72;
      const vig = clamp01(1 - db * db * 1.15);
      let r = 0.055 * vig + 0.012;
      let g = 0.035 * vig + 0.008;
      let b = 0.075 * vig + 0.016;
      let a = 1;

      // rounded square mask
      const rx = Math.abs(u - 0.5), ry = Math.abs(v - 0.5);
      const rad = 0.20;
      const qx = Math.max(rx - (0.5 - rad), 0);
      const qy = Math.max(ry - (0.5 - rad), 0);
      const corner = Math.sqrt(qx * qx + qy * qy);
      const mask = clamp01((rad - corner) * W * 0.5);

      // blood moon
      const dxm = x - cx, dym = y - cy;
      const dm = Math.sqrt(dxm * dxm + dym * dym) / moonR;
      if (dm < 1.6) {
        const core = clamp01(1 - dm);
        const glow = Math.pow(clamp01(1 - dm / 1.6), 3.2);
        const moonBody = clamp01((1 - dm) * W * 0.06);
        const mr = lerp(1.0, 0.55, Math.pow(dm, 1.5));
        const mg = lerp(0.32, 0.06, Math.pow(dm, 1.1));
        const mb = lerp(0.24, 0.10, Math.pow(dm, 1.1));
        // maria texture
        const n = 0.90 + 0.10 * Math.cos(dm * 7.5 + 0.8) * Math.pow(dm, 0.6);
        r = lerp(r, mr * n, moonBody);
        g = lerp(g, mg * n, moonBody);
        b = lerp(b, mb * n, moonBody);
        // outer glow
        r += 0.55 * glow;
        g += 0.06 * glow;
        b += 0.07 * glow;
        void core;
      }

      // sword: dark steel blade with bone edge highlight
      const bw = 0.052; // half width of blade
      const taper = 0.0;
      const inBlade = v > bladeTop && v < bladeBot && Math.abs(u - 0.5) < bw * (1 - taper * (v - bladeTop));
      const tipV = bladeBot;
      const inTip = v >= tipV && v < tipV + 0.09 && Math.abs(u - 0.5) < bw * (1 - (v - tipV) / 0.09);
      const inGuard = v >= guardY - guardH && v < guardY + guardH && Math.abs(u - 0.5) < 0.175;
      const inGrip = v >= guardY + guardH && v < 0.90 && Math.abs(u - 0.5) < 0.026;
      const inPommel = v >= 0.895 && v < 0.945 && Math.abs(u - 0.5) < 0.042;

      if (inBlade || inTip || inGuard || inGrip || inPommel) {
        const edge = Math.abs(u - 0.5) / (inGuard ? 0.175 : bw);
        let sr = 0.13, sg = 0.13, sb = 0.16;
        if (inBlade || inTip) {
          // metallic gradient across the blade
          const t = Math.abs(u - 0.5) / bw;
          sr = lerp(0.86, 0.20, Math.pow(t, 1.4));
          sg = lerp(0.88, 0.21, Math.pow(t, 1.4));
          sb = lerp(0.96, 0.26, Math.pow(t, 1.4));
        } else if (inGuard) {
          sr = 0.42; sg = 0.30; sb = 0.16;
        } else {
          sr = 0.26; sg = 0.14; sb = 0.13;
        }
        void edge;
        // soft outline
        r = sr; g = sg; b = sb;
      }

      buf[i] = r * mask;
      buf[i + 1] = g * mask;
      buf[i + 2] = b * mask;
      buf[i + 3] = mask;
    }
  }
  return buf;
}

function downsample(buf) {
  const out = Buffer.alloc(S * S * 4);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const i = ((y * SS + sy) * W + (x * SS + sx)) * 4;
          r += buf[i]; g += buf[i + 1]; b += buf[i + 2]; a += buf[i + 3];
        }
      }
      const n = SS * SS;
      const o = (y * S + x) * 4;
      const alpha = a / n;
      // premultiplied -> straight
      out[o] = Math.round(clamp01(alpha > 0 ? r / n / alpha : 0) * 255);
      out[o + 1] = Math.round(clamp01(alpha > 0 ? g / n / alpha : 0) * 255);
      out[o + 2] = Math.round(clamp01(alpha > 0 ? b / n / alpha : 0) * 255);
      out[o + 3] = Math.round(clamp01(alpha) * 255);
    }
  }
  return out;
}

/* ---------- minimal PNG encoder ---------- */
const CRC_TABLE = (() => {
  const t = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c;
  }
  return t;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const t = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
  return Buffer.concat([len, t, data, crc]);
}

function encodePNG(rgba, w, h) {
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 4 + 1)] = 0;
    rgba.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;   // bit depth
  ihdr[9] = 6;   // colour type RGBA
  ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0))
  ]);
}

function encodeICO(png, size) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(1, 4);

  const entry = Buffer.alloc(16);
  entry[0] = size >= 256 ? 0 : size;
  entry[1] = size >= 256 ? 0 : size;
  entry[2] = 0;
  entry[3] = 0;
  entry.writeUInt16LE(1, 4);
  entry.writeUInt16LE(32, 6);
  entry.writeUInt32LE(png.length, 8);
  entry.writeUInt32LE(22, 12);

  return Buffer.concat([header, entry, png]);
}

const pixels = downsample(makePixels());
const png = encodePNG(pixels, S, S);
const outDir = path.join(__dirname);
fs.writeFileSync(path.join(outDir, 'icon.png'), png);
fs.writeFileSync(path.join(outDir, 'icon.ico'), encodeICO(png, 256));
console.log('icon.png / icon.ico written', png.length, 'bytes');
