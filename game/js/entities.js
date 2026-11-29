// Entities: player, enemies, projectiles, xp orbs, item drops.
import * as THREE from 'three';
import { GLOW_TEX, BEAM_TEX } from './fx.js';
import { clamp, damp } from './rng.js';

/* =====================================================================
   VERTEX-COLOURED GEOMETRY BUILDER (for monsters)
   Several primitives are baked into one geometry with per-vertex colors,
   so an animated body part costs a single draw call.
   ===================================================================== */
function mirrorX(g) {
  const p = g.attributes.position.array;
  const n = g.attributes.normal.array;
  for (let i = 0; i < p.length; i += 9) {
    for (let k = 0; k < 3; k++) {
      const a1 = p[i + 3 + k], a2 = p[i + 6 + k];
      p[i + 3 + k] = a2; p[i + 6 + k] = a1;
      const b1 = n[i + 3 + k], b2 = n[i + 6 + k];
      n[i + 3 + k] = b2; n[i + 6 + k] = b1;
    }
    for (let v = 0; v < 3; v++) { p[i + v * 3] = -p[i + v * 3]; n[i + v * 3] = -n[i + v * 3]; }
  }
  g.attributes.position.needsUpdate = true;
  g.attributes.normal.needsUpdate = true;
  return g;
}

function tatter(g, amt) {
  // ragged hem: jitter the bottom ring of a cone, consistent per column
  const p = g.attributes.position;
  let minY = Infinity;
  for (let i = 0; i < p.count; i++) minY = Math.min(minY, p.getY(i));
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    if (y > minY + 0.35) continue;
    const a = Math.atan2(p.getZ(i), p.getX(i));
    const k = (Math.sin(a * 7.3) * 0.6 + Math.sin(a * 3.1) * 0.4) * 0.5 + 0.5;
    const f = 1 - (y - minY) / 0.35;
    p.setY(i, y + k * amt * f);
  }
  g.computeVertexNormals();
  return g;
}

function mergeParts(list) {
  const prepared = [];
  let n = 0;
  for (const it of list) {
    const src = it.g;
    const g = src.index ? src.toNonIndexed() : src.clone();
    if (it.s) g.scale(it.s[0], it.s[1], it.s[2]);
    if (it.rx) g.rotateX(it.rx);
    if (it.ry) g.rotateY(it.ry);
    if (it.rz) g.rotateZ(it.rz);
    if (it.mirror) mirrorX(g);
    if (it.p) g.translate(it.p[0], it.p[1], it.p[2]);
    src.dispose();
    n += g.attributes.position.count;
    prepared.push({ g, c: new THREE.Color(it.c) });
  }
  const pos = new Float32Array(n * 3);
  const nor = new Float32Array(n * 3);
  const col = new Float32Array(n * 3);
  let o = 0;
  for (const { g, c } of prepared) {
    const cnt = g.attributes.position.count;
    pos.set(g.attributes.position.array, o);
    nor.set(g.attributes.normal.array, o);
    const v0 = o / 3;
    for (let i = 0; i < cnt; i++) {
      col[(v0 + i) * 3] = c.r;
      col[(v0 + i) * 3 + 1] = c.g;
      col[(v0 + i) * 3 + 2] = c.b;
    }
    o += cnt * 3;
    g.dispose();
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return geo;
}

const Sph = (r, w = 8, h = 6) => new THREE.SphereGeometry(r, w, h);
const Box = (x, y, z) => new THREE.BoxGeometry(x, y, z);
const Cyl = (rt, rb, h, seg = 7) => new THREE.CylinderGeometry(rt, rb, h, seg);
const Cone = (r, h, seg = 6) => new THREE.ConeGeometry(r, h, seg);

const BONE = 0xe6d9b8;
const MOUTH = 0x2a060c;

/* ---------------- monster definitions (all face +z) ---------------- */
const MONSTER_DEFS = {
  // Hunched undead: long clawed arms, snapping jaw, lolling head
  ghoul: {
    body: [
      { g: Box(0.36, 0.22, 0.24), p: [0, 0.74, -0.06], rx: 0.35, c: 0x33282a },
      { g: Sph(1, 8, 6), s: [0.31, 0.3, 0.21], p: [0, 1.03, 0.1], rx: 0.5, c: 0x8f9c74 },
      { g: Sph(0.2), s: [1.25, 1, 0.8], p: [0, 0.86, 0.22], c: 0xaab08a },
      { g: Box(0.42, 0.028, 0.02), p: [0, 0.95, 0.3], rx: 0.5, c: 0xd4cba8 },
      { g: Box(0.4, 0.028, 0.02), p: [0, 1.03, 0.27], rx: 0.5, c: 0xd4cba8 },
      { g: Box(0.36, 0.028, 0.02), p: [0, 1.11, 0.24], rx: 0.5, c: 0xd4cba8 },
      { g: Box(0.035, 0.26, 0.02), p: [0, 1.03, 0.29], rx: 0.5, c: 0x55663f },
      { g: Cyl(0.08, 0.095, 0.24), p: [0, 1.27, 0.27], rx: 0.8, c: 0x8f9c74 },
      { g: Sph(0.055, 6, 5), p: [0, 1.3, -0.1], c: 0x55663f },
      { g: Sph(0.055, 6, 5), p: [0, 1.2, -0.1], c: 0x55663f },
      { g: Sph(0.055, 6, 5), p: [0, 1.1, -0.07], c: 0x55663f },
      { g: Sph(0.055, 6, 5), p: [0, 1.0, -0.02], c: 0x55663f },
      { g: Sph(0.12, 6, 5), s: [1, 0.6, 1.3], p: [-0.19, 1.22, 0.0], c: 0x6a7a50 },
      { g: Sph(0.12, 6, 5), s: [1, 0.6, 1.3], p: [0.19, 1.22, 0.0], c: 0x6a7a50 }
    ],
    head: {
      pos: [0, 1.38, 0.4], rest: [-0.32, 0, 0],
      list: [
        { g: Sph(0.2, 8, 6), s: [1, 0.9, 1.1], p: [0, 0.02, 0.02], c: 0x9aa880 },
        { g: Box(0.3, 0.06, 0.14), p: [0, 0.08, 0.15], c: 0x4f5e3a },
        { g: Box(0.2, 0.09, 0.26), p: [0, -0.13, 0.08], c: 0x7a8a62 },
        { g: Box(0.17, 0.05, 0.2), p: [0, -0.075, 0.1], c: MOUTH },
        { g: Cone(0.035, 0.14, 5), p: [-0.2, 0.04, 0.0], rz: 0.5, c: 0x9aa880 },
        { g: Cone(0.035, 0.14, 5), p: [0.2, 0.04, 0.0], rz: -0.5, c: 0x9aa880 },
        { g: Cone(0.028, 0.1, 4), p: [-0.07, -0.07, 0.2], rx: Math.PI, c: BONE },
        { g: Cone(0.028, 0.1, 4), p: [0.07, -0.07, 0.2], rx: Math.PI, c: BONE },
        { g: Box(0.03, 0.05, 0.02), p: [-0.03, -0.09, 0.205], c: BONE },
        { g: Box(0.03, 0.05, 0.02), p: [0.03, -0.09, 0.205], c: BONE }
      ],
      eyes: [{ g: Sph(0.05, 6, 5), p: [-0.085, 0.03, 0.165] }, { g: Sph(0.05, 6, 5), p: [0.085, 0.03, 0.165] }]
    },
    limbs: [
      { name: 'armL', pos: [-0.29, 1.2, 0.16], rest: [0.6, 0, 0.14], list: [
        { g: Cyl(0.07, 0.065, 0.44), p: [0, -0.22, 0], c: 0x8f9c74 },
        { g: Cyl(0.06, 0.055, 0.46), p: [0, -0.66, 0], c: 0x6a7a50 },
        { g: Sph(0.075, 6, 5), p: [0, -0.9, 0.01], c: 0x8f9c74 },
        { g: Cone(0.025, 0.16, 4), p: [-0.05, -1.0, 0.04], rx: Math.PI, c: BONE },
        { g: Cone(0.025, 0.17, 4), p: [0, -1.01, 0.05], rx: Math.PI, c: BONE },
        { g: Cone(0.025, 0.16, 4), p: [0.05, -1.0, 0.04], rx: Math.PI, c: BONE }
      ] },
      { name: 'armR', mirror: 'armL' },
      { name: 'legL', pos: [-0.14, 0.67, -0.03], rest: [0, 0, 0], list: [
        { g: Cyl(0.09, 0.08, 0.32), p: [0, -0.16, 0], c: 0x5a4a3a },
        { g: Cyl(0.075, 0.065, 0.32), p: [0, -0.48, 0], c: 0x8f9c74 },
        { g: Box(0.16, 0.09, 0.3), p: [0, -0.625, 0.06], c: 0x6a7a50 }
      ] },
      { name: 'legR', mirror: 'legL' }
    ],
    h: 1.5, gait: 'biped', animSpeed: 9.5
  },

  // Hellhound: low quadruped with back spines and a long tail
  runner: {
    body: [
      { g: Sph(1, 9, 7), s: [0.3, 0.3, 0.62], p: [0, 0.66, -0.05], c: 0x9a4f22 },
      { g: Sph(1, 8, 6), s: [0.29, 0.31, 0.3], p: [0, 0.68, 0.38], c: 0x9a4f22 },
      { g: Sph(1, 8, 6), s: [0.28, 0.29, 0.32], p: [0, 0.64, -0.5], c: 0x8a4520 },
      { g: Sph(1, 8, 6), s: [0.24, 0.12, 0.5], p: [0, 0.44, 0], c: 0x5a2c12 },
      { g: Cone(0.055, 0.24, 5), p: [0, 0.98, 0.3], rx: -0.5, c: 0x2a1208 },
      { g: Cone(0.055, 0.26, 5), p: [0, 0.99, 0.12], rx: -0.5, c: 0x2a1208 },
      { g: Cone(0.055, 0.27, 5), p: [0, 0.99, -0.06], rx: -0.5, c: 0x2a1208 },
      { g: Cone(0.055, 0.25, 5), p: [0, 0.97, -0.24], rx: -0.5, c: 0x2a1208 },
      { g: Cone(0.05, 0.22, 5), p: [0, 0.94, -0.42], rx: -0.5, c: 0x2a1208 },
      { g: Cone(0.07, 0.75, 6), p: [0, 0.86, -1.0], rx: -0.9, c: 0x7a3a1a },
      { g: Cone(0.045, 0.2, 5), p: [0, 1.06, -1.22], rx: -1.1, c: 0x2a1208 }
    ],
    head: {
      pos: [0, 0.84, 0.64],
      list: [
        { g: Sph(1, 8, 6), s: [0.17, 0.16, 0.2], p: [0, 0.02, 0.02], c: 0x9a4f22 },
        { g: Box(0.16, 0.13, 0.3), p: [0, -0.04, 0.22], c: 0x4a2410 },
        { g: Box(0.09, 0.06, 0.06), p: [0, 0.01, 0.36], c: 0x120604 },
        { g: Box(0.14, 0.06, 0.28), p: [0, -0.135, 0.2], c: 0x5a2a1a },
        { g: Box(0.12, 0.05, 0.2), p: [0, -0.09, 0.2], c: MOUTH },
        { g: Cone(0.04, 0.14, 4), p: [-0.06, -0.08, 0.34], rx: Math.PI, c: BONE },
        { g: Cone(0.04, 0.14, 4), p: [0.06, -0.08, 0.34], rx: Math.PI, c: BONE },
        { g: Box(0.025, 0.05, 0.02), p: [-0.03, -0.08, 0.35], c: BONE },
        { g: Box(0.025, 0.05, 0.02), p: [0.03, -0.08, 0.35], c: BONE },
        { g: Cone(0.05, 0.17, 4), p: [-0.11, 0.17, -0.04], rz: 0.35, c: 0x2a1208 },
        { g: Cone(0.05, 0.17, 4), p: [0.11, 0.17, -0.04], rz: -0.35, c: 0x2a1208 },
        { g: Cone(0.04, 0.12, 4), p: [0, 0.15, -0.1], c: 0x2a1208 }
      ],
      eyes: [{ g: Sph(0.045, 6, 5), p: [-0.085, 0.045, 0.15] }, { g: Sph(0.045, 6, 5), p: [0.085, 0.045, 0.15] }]
    },
    limbs: [
      { name: 'legFL', pos: [-0.2, 0.63, 0.4], list: [
        { g: Cyl(0.07, 0.055, 0.32), p: [0, -0.16, 0], c: 0x9a4f22 },
        { g: Cyl(0.05, 0.045, 0.3), p: [0, -0.47, 0], c: 0x4a2410 },
        { g: Box(0.12, 0.07, 0.17), p: [0, -0.6, 0.04], c: 0x2a1208 }
      ] },
      { name: 'legFR', mirror: 'legFL' },
      { name: 'legBL', pos: [-0.21, 0.62, -0.52], list: [
        { g: Sph(1, 7, 5), s: [0.1, 0.17, 0.17], p: [0, -0.1, 0], c: 0x9a4f22 },
        { g: Cyl(0.055, 0.045, 0.32), p: [0, -0.45, 0], c: 0x4a2410 },
        { g: Box(0.12, 0.07, 0.17), p: [0, -0.59, 0.04], c: 0x2a1208 }
      ] },
      { name: 'legBR', mirror: 'legBL' }
    ],
    h: 1.15, gait: 'quad', animSpeed: 15
  },

  // Wraith: floating tattered robe, hollow hood, reaching claws
  shade: {
    body: [
      { g: tatter(Cone(0.54, 1.5, 10, 3, true), 0.38), p: [0, 0.95, 0], c: 0x2b2044 },
      { g: Sph(1, 8, 6), s: [0.4, 0.2, 0.34], p: [0, 1.42, 0], c: 0x3c2d62 },
      { g: Sph(1, 9, 7), s: [0.3, 0.325, 0.32], p: [0, 1.62, -0.02], c: 0x231a3a },
      { g: Sph(0.19, 8, 6), p: [0, 1.6, 0.16], c: 0x030208 },
      { g: Cone(0.05, 0.3, 4), p: [0, 1.92, -0.12], rx: -0.4, c: 0x1a1230 },
      { g: Cone(0.04, 0.2, 4), p: [-0.22, 1.82, -0.16], rx: -0.4, rz: 0.4, c: 0x1a1230 },
      { g: Cone(0.04, 0.2, 4), p: [0.22, 1.82, -0.16], rx: -0.4, rz: -0.4, c: 0x1a1230 }
    ],
    eyes: [{ g: Sph(0.05, 6, 5), p: [-0.085, 1.63, 0.33] }, { g: Sph(0.05, 6, 5), p: [0.085, 1.63, 0.33] }],
    limbs: [
      { name: 'armL', pos: [-0.28, 1.38, 0.06], rest: [-0.95, 0, 0.18], list: [
        { g: Cyl(0.048, 0.042, 0.42), p: [0, -0.21, 0], c: 0x3c2d62 },
        { g: Cyl(0.038, 0.034, 0.44), p: [0, -0.64, 0], c: 0x1c1430 },
        { g: Sph(0.06, 6, 5), p: [0, -0.88, 0.01], c: 0x120d20 },
        { g: Cone(0.02, 0.2, 4), p: [-0.04, -1.0, 0.03], rx: Math.PI, c: BONE },
        { g: Cone(0.02, 0.22, 4), p: [0, -1.01, 0.04], rx: Math.PI, c: BONE },
        { g: Cone(0.02, 0.2, 4), p: [0.04, -1.0, 0.03], rx: Math.PI, c: BONE }
      ] },
      { name: 'armR', mirror: 'armL' }
    ],
    h: 2.0, gait: 'float', animSpeed: 2
  },

  // Ogre: barrel torso, tiny head, huge fists with bone knuckles, tusks
  brute: {
    body: [
      { g: Sph(1, 10, 8), s: [0.66, 0.62, 0.52], p: [0, 1.1, 0], c: 0xa23c34 },
      { g: Sph(1, 9, 7), s: [0.5, 0.46, 0.42], p: [0, 0.86, 0.22], c: 0xc8886a },
      { g: Sph(1, 8, 6), s: [0.5, 0.36, 0.4], p: [0, 1.42, -0.18], c: 0x8a2e2a },
      { g: Sph(0.27, 8, 6), s: [1, 0.8, 1], p: [-0.56, 1.46, 0], c: 0x8a2e2a },
      { g: Sph(0.27, 8, 6), s: [1, 0.8, 1], p: [0.56, 1.46, 0], c: 0x8a2e2a },
      { g: Box(0.13, 1.0, 0.06), p: [0, 1.12, 0.46], rz: 0.55, c: 0x3a2418 },
      { g: Box(0.5, 0.34, 0.42), p: [0, 0.5, 0], c: 0x4a3220 },
      { g: Box(0.035, 0.22, 0.03), p: [-0.09, 0.88, 0.6], rz: 0.45, c: 0x6a1c1c },
      { g: Box(0.035, 0.22, 0.03), p: [0.0, 0.84, 0.615], rz: 0.45, c: 0x6a1c1c },
      { g: Box(0.035, 0.22, 0.03), p: [0.09, 0.8, 0.6], rz: 0.45, c: 0x6a1c1c },
      { g: Sph(0.06, 5, 4), p: [-0.3, 1.5, -0.42], c: 0xe6d9b8 },
      { g: Sph(0.06, 5, 4), p: [0.3, 1.5, -0.42], c: 0xe6d9b8 }
    ],
    head: {
      pos: [0, 1.8, 0.22],
      list: [
        { g: Sph(1, 8, 6), s: [0.26, 0.24, 0.26], p: [0, 0.02, 0], c: 0xa23c34 },
        { g: Box(0.36, 0.08, 0.16), p: [0, 0.08, 0.17], c: 0x6a1c1c },
        { g: Box(0.34, 0.14, 0.32), p: [0, -0.14, 0.1], c: 0x92342e },
        { g: Box(0.26, 0.06, 0.12), p: [0, -0.075, 0.24], c: MOUTH },
        { g: Cone(0.045, 0.2, 5), p: [-0.15, -0.1, 0.26], rz: 0.25, c: BONE },
        { g: Cone(0.045, 0.2, 5), p: [0.15, -0.1, 0.26], rz: -0.25, c: BONE },
        { g: Box(0.03, 0.05, 0.02), p: [-0.06, -0.08, 0.31], c: BONE },
        { g: Box(0.03, 0.05, 0.02), p: [0.02, -0.08, 0.31], c: BONE },
        { g: Cone(0.045, 0.16, 4), p: [-0.27, 0.04, -0.02], rz: 0.7, c: 0x92342e },
        { g: Cone(0.045, 0.16, 4), p: [0.27, 0.04, -0.02], rz: -0.7, c: 0x92342e },
        { g: Cone(0.05, 0.16, 5), p: [0, 0.27, -0.06], c: 0x2a1208 }
      ],
      eyes: [{ g: Sph(0.042, 6, 5), p: [-0.1, 0.025, 0.22] }, { g: Sph(0.042, 6, 5), p: [0.1, 0.025, 0.22] }]
    },
    limbs: [
      { name: 'armL', pos: [-0.72, 1.42, 0.04], rest: [0.3, 0, -0.16], list: [
        { g: Cyl(0.17, 0.16, 0.5), p: [0, -0.25, 0], c: 0xa23c34 },
        { g: Cyl(0.155, 0.14, 0.5), p: [0, -0.74, 0], c: 0x8a2e2a },
        { g: Sph(1, 8, 6), s: [0.22, 0.2, 0.22], p: [0, -1.04, 0.01], c: 0x92342e },
        { g: Cone(0.035, 0.11, 4), p: [-0.09, -1.02, 0.2], rx: Math.PI / 2, c: BONE },
        { g: Cone(0.035, 0.11, 4), p: [0, -1.04, 0.22], rx: Math.PI / 2, c: BONE },
        { g: Cone(0.035, 0.11, 4), p: [0.09, -1.02, 0.2], rx: Math.PI / 2, c: BONE }
      ] },
      { name: 'armR', mirror: 'armL' },
      { name: 'legL', pos: [-0.28, 1.07, 0], rest: [0, 0, 0], list: [
        { g: Cyl(0.21, 0.18, 0.5), p: [0, -0.25, 0], c: 0x8a2e2a },
        { g: Cyl(0.17, 0.15, 0.46), p: [0, -0.72, 0], c: 0xa23c34 },
        { g: Box(0.3, 0.14, 0.42), p: [0, -1.0, 0.06], c: 0x3a2418 }
      ] },
      { name: 'legR', mirror: 'legL' }
    ],
    h: 2.1, gait: 'heavy', animSpeed: 6.5, k: 1.25
  },

  // Plague toad: bloated body, three glowing eyes, spit sacs on the back
  spitter: {
    body: [
      { g: Sph(1, 10, 8), s: [0.52, 0.42, 0.5], p: [0, 0.6, 0], c: 0x4a8f7a },
      { g: Sph(1, 8, 6), s: [0.4, 0.3, 0.36], p: [0, 0.45, 0.22], c: 0xbad8a8 },
      { g: Sph(1, 9, 7), s: [0.36, 0.24, 0.34], p: [0, 0.86, 0.34], c: 0x4a8f7a },
      { g: Box(0.5, 0.08, 0.14), p: [0, 0.78, 0.6], c: MOUTH },
      { g: Sph(1, 7, 5), s: [0.22, 0.14, 0.16], p: [0, 0.7, 0.56], c: 0x9fe0b0 },
      { g: Sph(0.17, 7, 5), p: [0, 1.0, -0.14], c: 0x8ff0a8 },
      { g: Sph(0.13, 7, 5), p: [-0.2, 0.92, -0.08], c: 0x8ff0a8 },
      { g: Sph(0.13, 7, 5), p: [0.2, 0.92, -0.08], c: 0x8ff0a8 },
      { g: Sph(0.035, 5, 4), p: [-0.3, 0.82, -0.3], c: 0x2a5a4a },
      { g: Sph(0.035, 5, 4), p: [0.3, 0.82, -0.3], c: 0x2a5a4a },
      { g: Sph(0.035, 5, 4), p: [0.15, 0.95, -0.42], c: 0x2a5a4a },
      { g: Sph(0.035, 5, 4), p: [-0.15, 0.95, -0.42], c: 0x2a5a4a },
      { g: Sph(0.035, 5, 4), p: [0.42, 0.6, -0.3], c: 0x2a5a4a },
      { g: Sph(0.035, 5, 4), p: [-0.42, 0.6, -0.3], c: 0x2a5a4a }
    ],
    eyes: [
      { g: Sph(0.062, 6, 5), p: [-0.15, 1.02, 0.44] }, { g: Sph(0.062, 6, 5), p: [0.15, 1.02, 0.44] },
      { g: Sph(0.045, 6, 5), p: [0, 1.08, 0.26] }
    ],
    limbs: [
      { name: 'legL', pos: [-0.36, 0.35, 0], rest: [0, -0.25, 0], list: [
        { g: Cyl(0.11, 0.1, 0.26), p: [0, -0.13, 0], c: 0x3f7a68 },
        { g: Box(0.24, 0.07, 0.3), p: [0, -0.29, 0.07], c: 0x35685a }
      ] },
      { name: 'legR', mirror: 'legL' }
    ],
    h: 1.25, gait: 'waddle', animSpeed: 9
  }
};

const MODELS = {};
function buildModel(key) {
  const def = MONSTER_DEFS[key];
  const geos = {}, pos = {}, rest = {};
  const put = (name, list, p, r) => {
    geos[name] = mergeParts(list);
    if (p) pos[name] = p;
    if (r) rest[name] = r;
  };
  put('body', def.body);
  if (def.head) {
    put('head', def.head.list, def.head.pos, def.head.rest);
    put('eyes', def.head.eyes, def.head.pos);
  } else if (def.eyes) {
    put('eyes', def.eyes);
  }
  if (def.k) for (const g of Object.values(geos)) g.scale(def.k, def.k, def.k);
  for (const l of def.limbs || []) {
    if (l.mirror) {
      geos[l.name] = mirrorX(geos[l.mirror].clone());
    } else {
      put(l.name, l.list, l.pos, l.rest);
    }
    if (l.mirror) {
      pos[l.name] = [-pos[l.mirror][0], pos[l.mirror][1], pos[l.mirror][2]];
      const r = rest[l.mirror];
      if (r) rest[l.name] = [r[0], -r[1], -r[2]];
    }
  }
  return { geos, pos, rest, def };
}
function getModel(key) {
  if (!MODELS[key]) MODELS[key] = buildModel(key);
  return MODELS[key];
}

/* =====================================================================
   PLAYER  — a human hunter: face, hair, tunic, cape, sword
   ===================================================================== */
export class Player {
  constructor(scene) {
    this.group = new THREE.Group();
    scene.add(this.group);

    this.pos = new THREE.Vector3(0, 0, 0);
    this.vel = new THREE.Vector3();
    this.facing = 0;
    this.radius = 0.42;
    this.bob = 0;
    this.dashTime = 0;
    this.dashCd = 0;
    this.dashDir = new THREE.Vector3(0, 0, 1);
    this.invuln = 0;
    this.attackAnim = 0;

    const skin = new THREE.MeshStandardMaterial({ color: 0xe6b592, roughness: 0.85 });
    const hair = new THREE.MeshStandardMaterial({ color: 0x3e2416, roughness: 0.9 });
    const tunic = new THREE.MeshStandardMaterial({ color: 0xa3212e, roughness: 0.95 });
    const leather = new THREE.MeshStandardMaterial({ color: 0x4a2e1a, roughness: 0.8 });
    const pants = new THREE.MeshStandardMaterial({ color: 0x3d3644, roughness: 0.95 });
    const steel = new THREE.MeshStandardMaterial({ color: 0xd2d9e6, roughness: 0.3, metalness: 0.7 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x1c1410, roughness: 0.7 });
    const lip = new THREE.MeshStandardMaterial({ color: 0x9a6656, roughness: 0.9 });
    this.cloakMat = new THREE.MeshStandardMaterial({ color: 0x7a1a22, roughness: 0.95, side: THREE.DoubleSide });

    const M = (geo, mat, x = 0, y = 0, z = 0) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      return m;
    };

    // shadow
    const shGeo = new THREE.CircleGeometry(0.42, 16);
    shGeo.rotateX(-Math.PI / 2);
    const shMat = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.32, depthWrite: false });
    this.shadow = new THREE.Mesh(shGeo, shMat);
    this.shadow.position.y = 0.02;
    this.group.add(this.shadow);

    // legs (pivot at the hip)
    const makeLeg = (x) => {
      const g = new THREE.Group();
      g.position.set(x, 0.86, 0);
      g.add(M(new THREE.CylinderGeometry(0.095, 0.085, 0.44, 8), pants, 0, -0.17, 0));
      g.add(M(new THREE.CylinderGeometry(0.082, 0.075, 0.34, 8), pants, 0, -0.55, 0));
      g.add(M(new THREE.CylinderGeometry(0.098, 0.095, 0.14, 8), leather, 0, -0.72, 0));
      g.add(M(new THREE.BoxGeometry(0.17, 0.12, 0.28), leather, 0, -0.8, 0.045));
      return g;
    };
    this.legL = makeLeg(-0.12);
    this.legR = makeLeg(0.12);
    this.group.add(this.legL, this.legR);

    // torso
    this.torso = new THREE.Group();
    this.torso.position.set(0, 0.86, 0);
    this.group.add(this.torso);
    this.torso.add(M(new THREE.CylinderGeometry(0.2, 0.21, 0.16, 10), pants, 0, 0.06, 0));
    this.torso.add(M(new THREE.CylinderGeometry(0.215, 0.22, 0.07, 10), leather, 0, 0.15, 0));
    this.torso.add(M(new THREE.BoxGeometry(0.07, 0.05, 0.03), steel, 0, 0.15, 0.22));
    this.torso.add(M(new THREE.CylinderGeometry(0.25, 0.2, 0.46, 10), tunic, 0, 0.41, 0));
    const strap = M(new THREE.BoxGeometry(0.07, 0.5, 0.03), leather, -0.04, 0.4, 0.205);
    strap.rotation.z = 0.45;
    this.torso.add(strap);
    this.torso.add(M(new THREE.CylinderGeometry(0.065, 0.07, 0.14, 8), skin, 0, 0.7, 0));
    const plate = new THREE.MeshStandardMaterial({ color: 0x7f8a9a, roughness: 0.55, metalness: 0.5 });
    const padGeo = new THREE.SphereGeometry(0.125, 10, 8);
    const padL = M(padGeo, plate, -0.27, 0.61, 0);
    padL.scale.set(1.15, 0.72, 1.15);
    const padR = M(padGeo, plate, 0.27, 0.61, 0);
    padR.scale.set(1.15, 0.72, 1.15);
    this.torso.add(padL, padR);

    // arms (pivot at the shoulder, forearm bends at the elbow)
    const makeArm = (side) => {
      const g = new THREE.Group();
      g.position.set(side * 0.27, 0.58, 0);
      g.add(M(new THREE.CylinderGeometry(0.07, 0.062, 0.3, 8), tunic, 0, -0.15, 0));
      const fore = new THREE.Group();
      fore.position.set(0, -0.3, 0);
      fore.add(M(new THREE.CylinderGeometry(0.062, 0.056, 0.3, 8), leather, 0, -0.15, 0));
      fore.add(M(new THREE.SphereGeometry(0.07, 8, 6), skin, 0, -0.34, 0));
      g.add(fore);
      g.fore = fore;
      return g;
    };
    this.armL = makeArm(-1);
    this.armR = makeArm(1);
    this.torso.add(this.armL, this.armR);

    // head
    this.head = new THREE.Group();
    this.head.position.set(0, 0.93, 0);
    this.head.scale.setScalar(1.1);
    this.torso.add(this.head);
    const skull = M(new THREE.SphereGeometry(0.165, 14, 10), skin);
    skull.scale.set(0.95, 1.06, 1);
    this.head.add(skull);
    this.head.add(M(new THREE.SphereGeometry(0.173, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.36), hair, 0, 0.012, -0.01));
    this.head.add(M(new THREE.SphereGeometry(0.173, 14, 8, Math.PI, Math.PI, 0, Math.PI * 0.62), hair, 0, 0.012, -0.01));
    const earGeo = new THREE.SphereGeometry(0.03, 6, 5);
    this.head.add(M(earGeo, skin, -0.158, 0, 0.005), M(earGeo, skin, 0.158, 0, 0.005));
    const eyeGeo = new THREE.SphereGeometry(0.022, 6, 5);
    this.head.add(M(eyeGeo, dark, -0.06, 0.02, 0.148), M(eyeGeo, dark, 0.06, 0.02, 0.148));
    const browGeo = new THREE.BoxGeometry(0.056, 0.016, 0.02);
    this.head.add(M(browGeo, hair, -0.06, 0.065, 0.152), M(browGeo, hair, 0.06, 0.065, 0.152));
    const nose = M(new THREE.ConeGeometry(0.02, 0.055, 5), skin, 0, -0.012, 0.168);
    nose.rotation.x = Math.PI / 2;
    this.head.add(nose);
    this.head.add(M(new THREE.BoxGeometry(0.062, 0.012, 0.012), lip, 0, -0.075, 0.176));
    const stubble = M(new THREE.SphereGeometry(0.169, 10, 6, 0, Math.PI * 2, Math.PI * 0.62, Math.PI * 0.38), hair, 0, 0, 0.012);
    stubble.material = new THREE.MeshStandardMaterial({ color: 0x5a4030, roughness: 1 });
    this.head.add(stubble);

    // cape hanging from the shoulders
    this.cloak = M(new THREE.CylinderGeometry(0.27, 0.36, 0.88, 8, 1, true, Math.PI * 0.5 + 0.3, Math.PI - 0.6), this.cloakMat, 0, 0.12, -0.03);
    this.cloak.rotation.x = 0.1;
    this.torso.add(this.cloak);
    this.torso.add(M(new THREE.SphereGeometry(0.035, 6, 5), steel, -0.12, 0.56, 0.2));
    this.torso.add(M(new THREE.SphereGeometry(0.035, 6, 5), steel, 0.12, 0.56, 0.2));

    // sword (pivot in front-right, blade up)
    this.weaponPivot = new THREE.Group();
    this.weaponPivot.position.set(0.3, 0.27, 0.44);
    this.torso.add(this.weaponPivot);
    this.blade = M(new THREE.BoxGeometry(0.07, 0.8, 0.035), steel, 0, 0.5, 0);
    this.weaponPivot.add(this.blade);
    this.weaponPivot.add(M(new THREE.BoxGeometry(0.26, 0.06, 0.07), leather, 0, 0.08, 0));
    this.weaponPivot.add(M(new THREE.CylinderGeometry(0.032, 0.032, 0.2, 6), leather, 0, -0.04, 0));
    this.weaponPivot.add(M(new THREE.SphereGeometry(0.045, 6, 5), steel, 0, -0.15, 0));

    // ground marker so the hero never gets lost in a horde
    const mkGeo = new THREE.RingGeometry(0.66, 0.8, 36);
    mkGeo.rotateX(-Math.PI / 2);
    this.markerMat = new THREE.MeshBasicMaterial({
      color: 0xffc06a, transparent: true, opacity: 0.45,
      blending: THREE.AdditiveBlending, depthWrite: false
    });
    this.marker = new THREE.Mesh(mkGeo, this.markerMat);
    this.marker.position.y = 0.04;
    this.marker.renderOrder = 4;
    this.group.add(this.marker);

    // local light
    this.light = new THREE.PointLight(0xffb08a, 1.25, 9, 2);
    this.light.position.set(0, 2.7, 0.9);
    this.group.add(this.light);

    this.group.scale.setScalar(1.15);
  }

  reset() {
    this.pos.set(0, 0, 0);
    this.vel.set(0, 0, 0);
    this.dashTime = 0;
    this.dashCd = 0;
    this.invuln = 0;
    this.group.position.copy(this.pos);
    this.group.visible = true;
  }

  update(dt, input, stats, time) {
    // dash
    this.dashCd = Math.max(0, this.dashCd - dt);
    this.invuln = Math.max(0, this.invuln - dt);
    if (this.dashTime > 0) this.dashTime = Math.max(0, this.dashTime - dt);

    const speed = stats.moveSpeed;
    const ix = input.x;
    const iz = input.z;
    const len = Math.hypot(ix, iz);

    if (this.dashTime <= 0) {
      const tx = len > 0 ? (ix / len) * speed : 0;
      const tz = len > 0 ? (iz / len) * speed : 0;
      this.vel.x = damp(this.vel.x, tx, 16, dt);
      this.vel.z = damp(this.vel.z, tz, 16, dt);
    } else {
      this.vel.x = this.dashDir.x * speed * 3.4;
      this.vel.z = this.dashDir.z * speed * 3.4;
    }

    this.pos.x += this.vel.x * dt;
    this.pos.z += this.vel.z * dt;
    this.group.position.set(this.pos.x, 0, this.pos.z);

    // facing
    if (len > 0.01 && this.dashTime <= 0) {
      const target = Math.atan2(ix, iz);
      let d = target - this.facing;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      this.facing += d * Math.min(1, dt * 16);
    }
    this.group.rotation.y = this.facing;

    // walk cycle
    const moving = len > 0.01 || this.dashTime > 0;
    const dashing = this.dashTime > 0;
    this.bob += dt * (moving ? 11 : 2.2);
    const sw = Math.sin(this.bob) * (moving ? 1 : 0.08);
    this.legL.rotation.x = sw * (dashing ? 0.8 : 0.62);
    this.legR.rotation.x = -sw * (dashing ? 0.8 : 0.62);
    // arms counter-swing against the legs on the same side (left arm follows right leg)
    this.armL.rotation.x = -sw * 0.5;
    this.armL.rotation.z = 0.1;
    this.armL.fore.rotation.x = -0.25 - Math.max(0, sw) * 0.35;
    this.armR.rotation.z = -0.12;
    this.cloak.rotation.x = 0.1 + (dashing ? 0.85 : moving ? 0.32 : 0) + Math.sin(this.bob * 0.5) * 0.05;
        this.torso.rotation.x = damp(this.torso.rotation.x, dashing ? 0.4 : moving ? 0.09 : 0, 10, dt);
    this.torso.rotation.z = -sw * 0.025;
    this.head.rotation.x = -this.torso.rotation.x * 0.8;
    this.head.rotation.y = moving ? 0 : Math.sin(time * 0.7) * 0.12;
    this.torso.position.y = 0.86 + (moving ? Math.abs(Math.sin(this.bob)) * 0.03 : Math.sin(time * 2) * 0.008);

    // attack animation
    const swing = Math.sin((1 - this.attackAnim) * Math.PI) * 1.9;
    if (this.attackAnim > 0) {
      this.attackAnim = Math.max(0, this.attackAnim - dt * 3.4);
      this.weaponPivot.rotation.z = -0.5 - swing;
      this.weaponPivot.rotation.x = Math.sin((1 - this.attackAnim) * Math.PI * 2) * 0.35;
      this.armR.rotation.x = -0.55 - swing * 0.45;
      this.armR.fore.rotation.x = -0.75 + swing * 0.3;
    } else {
      this.weaponPivot.rotation.z = damp(this.weaponPivot.rotation.z, -0.35, 8, dt);
      this.weaponPivot.rotation.x = damp(this.weaponPivot.rotation.x, 0.15, 8, dt);
      this.armR.rotation.x = damp(this.armR.rotation.x, -0.55 + sw * 0.1, 8, dt);
      this.armR.fore.rotation.x = damp(this.armR.fore.rotation.x, -0.75, 8, dt);
    }

    // marker pulse
    this.markerMat.opacity = 0.3 + Math.abs(Math.sin(time * 2.2)) * 0.22;
    this.marker.rotation.y += dt * 0.6;

    // brief invulnerability flash (never hides the hero)
    const flashing = this.invuln > 0;
    this.cloakMat.emissive.setHex(flashing ? 0x882030 : 0x000000);
    this.cloakMat.emissiveIntensity = flashing ? 1.4 : 0;
  }

  tryDash(input) {
    if (this.dashCd > 0 || this.dashTime > 0) return false;
    const len = Math.hypot(input.x, input.z);
    if (len < 0.01) return false;
    this.dashDir.set(input.x / len, 0, input.z / len);
    this.dashTime = 0.16;
    this.dashCd = 2.6;
    this.invuln = 0.32;
    return true;
  }
}

/* =====================================================================
   ENEMIES
   ===================================================================== */
export const ENEMY_TYPES = {
  ghoul:   { hp: 22, speed: 3.2,  dmg: 5,  r: 0.55, xp: 3,  color: 0xb06060, name: 'Гуль',     eye: 0xffc830 },
  runner:  { hp: 15, speed: 5.2,  dmg: 4,  r: 0.44, xp: 3,  color: 0xd08a48, name: 'Бегун',    eye: 0xff8a1e },
  shade:   { hp: 38, speed: 3.9,  dmg: 9,  r: 0.6,  xp: 5,  color: 0x7a68c8, name: 'Тень',     eye: 0xa86cff },
  brute:   { hp: 98, speed: 2.55, dmg: 15, r: 1.02, xp: 11, color: 0xa83a3a, name: 'Громила',  eye: 0xff3a18 },
  spitter: { hp: 46, speed: 2.95, dmg: 7,  r: 0.58, xp: 9,  color: 0x46a890, name: 'Плевун',   eye: 0x9cff2a, ranged: true }
};

const _white = new THREE.Color(0xffffff);

export class Enemy {
  constructor(scene, index) {
    this.index = index;
    this.active = false;
    this.group = new THREE.Group();
    this.group.visible = false;
    scene.add(this.group);

    // one material per enemy: all body parts share it (hit flash is a single write)
    this.mat = new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true, flatShading: true, emissive: 0x000000 });
    this.eyeMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.model = null;
    this.parts = null;
    this.modelKey = null;
    this.baseScale = 1;

    this.aura = new THREE.Sprite(new THREE.SpriteMaterial({
      map: GLOW_TEX, color: 0xff3020, transparent: true, opacity: 0.5,
      blending: THREE.AdditiveBlending, depthWrite: false
    }));
    this.aura.visible = false;
    this.aura.scale.set(3.2, 3.2, 1);
    this.aura.position.y = 0.6;
    this.group.add(this.aura);

    // health bar (elites / bosses)
    this.hpBar = new THREE.Group();
    this.hpBar.visible = false;
    const bgGeo = new THREE.PlaneGeometry(1.4, 0.14);
    const bg = new THREE.Mesh(bgGeo, new THREE.MeshBasicMaterial({ color: 0x120608, transparent: true, opacity: 0.85, depthWrite: false }));
    this.hpBar.add(bg);
    const fillGeo = new THREE.PlaneGeometry(1.36, 0.09);
    fillGeo.translate(0.68, 0, 0.001);
    this.hpFill = new THREE.Mesh(fillGeo, new THREE.MeshBasicMaterial({ color: 0xff3546, depthWrite: false }));
    this.hpFill.position.x = -0.68;
    this.hpBar.add(this.hpFill);
    this.hpBar.position.y = 2.1;
    this.group.add(this.hpBar);

    this.pos = new THREE.Vector3();
    this.vel = new THREE.Vector3();
    this.hp = 0;
    this.maxHp = 1;
    this.radius = 0.5;
    this.speed = 1;
    this.dmg = 1;
    this.xp = 1;
    this.typeKey = null;
    this.elite = false;
    this.boss = false;
    this.flash = 0;
    this.atkCd = 0;
    this.stun = 0;
    this.rangedCd = 1.5;
    this.baseEmissive = new THREE.Color(0x000000);
    this.phase = Math.random() * 6.28;
    this.walk = Math.random() * 6.28;
    this.dead = false;
  }

  setModel(key) {
    if (this.modelKey === key) return;
    this.modelKey = key;
    if (this.model) this.group.remove(this.model);
    const tpl = getModel(key);
    const m = new THREE.Group();
    const parts = {};
    for (const name of Object.keys(tpl.geos)) {
      const isEye = name === 'eyes';
      const mesh = new THREE.Mesh(tpl.geos[name], isEye ? this.eyeMat : this.mat);
      const p = tpl.pos[name];
      if (p) mesh.position.set(p[0], p[1], p[2]);
      const r = tpl.rest[name];
      if (r) mesh.rotation.set(r[0], r[1], r[2]);
      mesh.frustumCulled = true;
      m.add(mesh);
      parts[name] = mesh;
    }
    this.model = m;
    this.parts = parts;
    this.group.add(m);
  }

  spawn(x, z, typeKey, hpMul, dmgMul, elite = false, boss = false) {
    const t = ENEMY_TYPES[typeKey];
    this.typeKey = typeKey;
    this.elite = elite;
    this.boss = boss;
    this.active = true;
    this.dead = false;
    this.group.visible = true;

    this.setModel(typeKey);
    const scale = (elite ? 1.5 : 1) * (boss ? 2.1 : 1);
    this.baseScale = scale;
    this.radius = t.r * (elite ? 1.4 : 1) * (boss ? 1.9 : 1);
    this.maxHp = t.hp * hpMul * (elite ? 7 : 1) * (boss ? 26 : 1);
    this.hp = this.maxHp;
    this.speed = t.speed * (elite ? 0.92 : 1) * (boss ? 0.72 : 1) * (0.92 + Math.random() * 0.16);
    this.dmg = t.dmg * dmgMul * (elite ? 1.5 : 1) * (boss ? 2.2 : 1);
    this.xp = t.xp * (elite ? 8 : 1) * (boss ? 40 : 1);

    // body brightness: elites and bosses are darker, lit from inside by their own colour
    this.mat.color.setScalar(boss ? 0.62 : elite ? 0.72 : 0.9);
    this.baseEmissive.setHex(t.color).multiplyScalar(boss ? 0.42 : elite ? 0.3 : 0.1);
    this.mat.emissive.copy(this.baseEmissive);
    this.eyeMat.color.setHex(boss ? 0xff2030 : elite ? 0xffb030 : t.eye).multiplyScalar(1.15);
    this.flash = 0;

    this.aura.visible = elite || boss;
    if (elite || boss) {
      this.aura.material.color.setHex(boss ? 0xff1020 : 0xff5522);
      this.aura.scale.setScalar((elite ? 4.2 : 6.5));
      this.aura.position.y = t.h * scale * 0.5;
      this.hpBar.visible = true;
      this.hpBar.scale.setScalar(boss ? 1.6 : 1);
      this.hpBar.position.y = t.h * scale + 0.4;
    } else {
      this.hpBar.visible = false;
    }

    this.pos.set(x, 0, z);
    this.group.position.copy(this.pos);
    this.vel.set(0, 0, 0);
    this.atkCd = 0.4;
    this.stun = 0;
    this.rangedCd = 1.2 + Math.random();
    this.phase = Math.random() * 6.28;
    this.walk = Math.random() * 6.28;
    this.model.rotation.set(0, Math.random() * 6.28, 0);
    this.model.position.y = 0;
    this.model.scale.setScalar(scale);
  }

  update(dt, player, enemies, camera, time) {
    if (!this.active) return;

    this.stun = Math.max(0, this.stun - dt);
    this.atkCd = Math.max(0, this.atkCd - dt);

    const dx = player.pos.x - this.pos.x;
    const dz = player.pos.z - this.pos.z;
    const dist = Math.hypot(dx, dz) || 0.0001;

    const t = ENEMY_TYPES[this.typeKey];
    let moveSpeed = this.speed;
    if (this.stun > 0) moveSpeed *= 0.15;

    // ranged behaviour: keep distance
    let dirX = dx / dist;
    let dirZ = dz / dist;
    if (t.ranged) {
      const ideal = 7.5;
      if (dist < ideal - 1.2) { dirX = -dirX; dirZ = -dirZ; }
      else if (dist < ideal + 1.2) { dirX *= 0.12; dirZ *= 0.12; }
    }

    // separation (cheap, only a subset of neighbours)
    let sx = 0, sz = 0;
    const n = enemies.length;
    const start = this.index % 3;
    for (let i = start; i < n; i += 3) {
      if (i === this.index) continue;
      const o = enemies[i];
      if (!o.active) continue;
      const ox = this.pos.x - o.pos.x;
      const oz = this.pos.z - o.pos.z;
      const d2 = ox * ox + oz * oz;
      const minD = this.radius + o.radius;
      if (d2 < minD * minD && d2 > 0.0001) {
        const d = Math.sqrt(d2);
        const push = (minD - d) / minD;
        sx += (ox / d) * push;
        sz += (oz / d) * push;
      }
    }

    this.vel.x = dirX * moveSpeed + sx * moveSpeed * 1.6;
    this.vel.z = dirZ * moveSpeed + sz * moveSpeed * 1.6;

    // stop when touching the player
    const stopDist = this.radius + player.radius;
    if (dist < stopDist) {
      this.vel.x *= 0.15;
      this.vel.z *= 0.15;
    }

    this.pos.x += this.vel.x * dt;
    this.pos.z += this.vel.z * dt;
    this.group.position.set(this.pos.x, 0, this.pos.z);

    // face the player
    const targetRot = Math.atan2(dx, dz);
    this.model.rotation.y = damp(this.model.rotation.y, targetRot, 7, dt);

    // gait
    this.animate(dt, time, t);

    // hit flash + squash
    if (this.flash > 0) {
      this.flash = Math.max(0, this.flash - dt * 5);
      this.mat.emissive.copy(this.baseEmissive).lerp(_white, this.flash);
    }
    const f = this.flash;
    this.model.scale.set(this.baseScale * (1 + f * 0.16), this.baseScale * (1 - f * 0.1), this.baseScale * (1 + f * 0.16));

    // aura pulse
    if (this.aura.visible) {
      this.aura.material.opacity = 0.35 + Math.sin(time * 3 + this.phase) * 0.12;
    }

    // health bar billboard
    if (this.hpBar.visible) {
      const ratio = clamp(this.hp / this.maxHp, 0, 1);
      this.hpFill.scale.x = Math.max(0.001, ratio);
      this.hpBar.quaternion.copy(this.group.quaternion).invert().multiply(camera.quaternion);
    }
  }

  animate(dt, time, t) {
    const p = this.parts;
    if (!p) return;
    const def = MODELS[this.typeKey].def;
    const moving = Math.hypot(this.vel.x, this.vel.z) > 0.35;
    const rate = def.animSpeed * (this.boss ? 0.55 : this.elite ? 0.8 : 1);
    this.walk += dt * (moving ? rate : 1.4);
    const w = this.walk;
    const a = moving ? 1 : 0.1;
    const s = Math.sin(w);
    const rest = (name, i) => (MODELS[this.typeKey].rest[name] || [0, 0, 0])[i];
    const y0 = def.gait === 'float' ? 0.24 : 0;

    switch (def.gait) {
      case 'biped':
        p.legL.rotation.x = s * 0.78 * a;
        p.legR.rotation.x = -s * 0.78 * a;
        p.armL.rotation.x = rest('armL', 0) - s * 0.5 * a;
        p.armR.rotation.x = rest('armR', 0) + s * 0.5 * a;
        p.body.rotation.z = s * 0.07 * a;
        p.body.rotation.x = Math.sin(w * 2) * 0.04 * a;
        p.head.rotation.z = Math.sin(w * 0.5 + this.phase) * 0.2;
        p.head.rotation.x = rest('head', 0) + Math.sin(time * 2.3 + this.phase) * 0.09;
        p.head.rotation.y = Math.sin(w * 0.37) * 0.12;
        break;
      case 'quad':
        p.legFL.rotation.x = s * 0.85 * a;
        p.legBR.rotation.x = s * 0.85 * a;
        p.legFR.rotation.x = -s * 0.85 * a;
        p.legBL.rotation.x = -s * 0.85 * a;
        p.body.rotation.x = Math.sin(w * 2) * 0.05 * a;
        p.body.rotation.z = s * 0.04 * a;
        p.head.rotation.x = Math.sin(w * 2 + 0.6) * 0.09 * a + Math.sin(time * 3 + this.phase) * 0.03;
        p.head.rotation.z = s * 0.05 * a;
        break;
      case 'float':
        p.body.rotation.x = Math.sin(time * 1.3 + this.phase) * 0.05;
        p.body.rotation.z = Math.sin(time * 1.7 + this.phase) * 0.05;
        p.body.scale.y = 1 + Math.sin(time * 2.2 + this.phase) * 0.03;
        p.armL.rotation.x = rest('armL', 0) + Math.sin(time * 2.6 + this.phase) * 0.22;
        p.armR.rotation.x = rest('armR', 0) + Math.sin(time * 2.6 + this.phase + 1.4) * 0.22;
        p.armL.rotation.z = rest('armL', 2) + Math.sin(time * 1.9 + this.phase) * 0.12;
        p.armR.rotation.z = rest('armR', 2) - Math.sin(time * 1.9 + this.phase + 0.8) * 0.12;
        break;
      case 'heavy':
        p.legL.rotation.x = s * 0.5 * a;
        p.legR.rotation.x = -s * 0.5 * a;
        p.armL.rotation.x = rest('armL', 0) - s * 0.4 * a;
        p.armR.rotation.x = rest('armR', 0) + s * 0.4 * a;
        p.body.rotation.z = s * 0.09 * a;
        p.body.rotation.x = Math.sin(w * 2) * 0.035 * a;
        p.head.rotation.z = -s * 0.07 * a;
        p.head.rotation.x = Math.sin(time * 1.6 + this.phase) * 0.05;
        break;
      default: // waddle
        p.legL.rotation.x = s * 0.55 * a;
        p.legR.rotation.x = -s * 0.55 * a;
        p.body.rotation.z = s * 0.13 * a;
        p.body.rotation.x = Math.sin(w * 2) * 0.05 * a;
        break;
    }
    const bob = def.gait === 'float' ? Math.sin(time * 2 + this.phase) * 0.07 : Math.abs(Math.cos(w)) * (def.gait === 'heavy' ? 0.07 : 0.045) * a;
    this.model.position.y = y0 + bob;
  }

  damage(amount) {
    this.hp -= amount;
    this.flash = 1;
    return this.hp <= 0;
  }

  kill() {
    this.active = false;
    this.group.visible = false;
    this.hpBar.visible = false;
  }
}

/* =====================================================================
   PROJECTILES
   ===================================================================== */
export class Projectiles {
  constructor(scene, count = 90) {
    this.pool = [];
    this.scene = scene;
    for (let i = 0; i < count; i++) {
      const g = new THREE.Group();
      g.visible = false;
      scene.add(g);

      const arrowMat = new THREE.MeshBasicMaterial({ color: 0xffe0a0 });
      const arrow = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.07, 0.7), arrowMat);
      g.add(arrow);

      const orbMat = new THREE.MeshBasicMaterial({ color: 0x8ad0ff });
      const orb = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 8), orbMat);
      orb.visible = false;
      g.add(orb);

      const glow = new THREE.Sprite(new THREE.SpriteMaterial({
        map: GLOW_TEX, color: 0xffffff, transparent: true, opacity: 0.85,
        blending: THREE.AdditiveBlending, depthWrite: false
      }));
      glow.scale.set(1.1, 1.1, 1);
      g.add(glow);

      this.pool.push({
        group: g, arrow, orb, glow, arrowMat, orbMat,
        active: false, pos: new THREE.Vector3(), vel: new THREE.Vector3(),
        life: 0, dmg: 0, pierce: 0, hit: new Set(), radius: 0.35,
        homing: false, aoe: 0, kind: 'arrow', owner: 'player', spin: 0
      });
    }
    this.cursor = 0;
  }

  spawn(opts) {
    const p = this.pool[this.cursor];
    this.cursor = (this.cursor + 1) % this.pool.length;
    p.active = true;
    p.group.visible = true;
    p.pos.copy(opts.pos);
    p.vel.copy(opts.vel);
    p.life = opts.life ?? 2.5;
    p.dmg = opts.dmg ?? 10;
    p.pierce = opts.pierce ?? 0;
    p.hit.clear();
    p.radius = opts.radius ?? 0.35;
    p.homing = !!opts.homing;
    p.aoe = opts.aoe ?? 0;
    p.kind = opts.kind ?? 'arrow';
    p.owner = opts.owner ?? 'player';
    p.spin = 0;
    p.group.position.copy(p.pos);

    if (p.kind === 'orb') {
      p.arrow.visible = false;
      p.orb.visible = true;
      p.orb.scale.setScalar(1);
      p.orbMat.color.set(opts.color ?? 0x8ad0ff);
      p.glow.material.color.set(opts.color ?? 0x8ad0ff);
      p.glow.scale.set(1.6, 1.6, 1);
    } else if (p.kind === 'enemy') {
      p.arrow.visible = false;
      p.orb.visible = true;
      p.orb.scale.setScalar(0.8);
      p.orbMat.color.set(0x7dff9a);
      p.glow.material.color.set(0x4aff7a);
      p.glow.scale.set(1.3, 1.3, 1);
    } else {
      p.arrow.visible = true;
      p.orb.visible = false;
      p.orb.scale.setScalar(1);
      p.arrowMat.color.set(opts.color ?? 0xffe0a0);
      p.glow.material.color.set(opts.color ?? 0xffd08a);
      p.glow.scale.set(0.9, 0.9, 1);
      p.group.rotation.y = Math.atan2(p.vel.x, p.vel.z);
    }
    return p;
  }

  update(dt, particles, color) {
    for (const p of this.pool) {
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) { p.active = false; p.group.visible = false; continue; }
      p.pos.addScaledVector(p.vel, dt);
      p.group.position.copy(p.pos);
      if (p.kind === 'arrow') {
        p.group.rotation.y = Math.atan2(p.vel.x, p.vel.z);
      } else {
        p.orb.rotation.y += dt * 8;
      }
      if (particles && Math.random() < 0.7) {
        particles.trail(p.pos.x, p.pos.y, p.pos.z, color ?? 0xffd08a, 0.22, 0.25);
      }
    }
  }

  release(p) {
    p.active = false;
    p.group.visible = false;
  }
}

/* =====================================================================
   XP ORBS
   ===================================================================== */
export class Orbs {
  constructor(scene, count = 240) {
    this.pool = [];
    this.geo = new THREE.OctahedronGeometry(0.17, 0);
    for (let i = 0; i < count; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: 0x66ccff });
      const mesh = new THREE.Mesh(this.geo, mat);
      mesh.visible = false;
      scene.add(mesh);
      this.pool.push({ mesh, mat, active: false, pos: new THREE.Vector3(), vel: new THREE.Vector3(), value: 1, t: Math.random() * 6, magnet: false });
    }
    this.cursor = 0;
  }

  spawn(x, z, value) {
    const o = this.pool[this.cursor];
    this.cursor = (this.cursor + 1) % this.pool.length;
    o.active = true;
    o.mesh.visible = true;
    o.pos.set(x, 0.45, z);
    o.vel.set((Math.random() - 0.5) * 3.2, 2.2 + Math.random() * 2.2, (Math.random() - 0.5) * 3.2);
    o.value = value;
    o.magnet = false;
    o.t = Math.random() * 6;
    if (value >= 20) { o.mat.color.set(0xffc447); o.mesh.scale.setScalar(1.5); }
    else if (value >= 5) { o.mat.color.set(0xc07bff); o.mesh.scale.setScalar(1.15); }
    else { o.mat.color.set(0x66ccff); o.mesh.scale.setScalar(1); }
    o.mesh.position.copy(o.pos);
  }

  update(dt, player, pickupRadius, onCollect) {
    for (const o of this.pool) {
      if (!o.active) continue;
      o.t += dt;
      const dx = player.pos.x - o.pos.x;
      const dz = player.pos.z - o.pos.z;
      const d2 = dx * dx + dz * dz;
      const d = Math.sqrt(d2) || 0.001;

      if (!o.magnet && d < pickupRadius) o.magnet = true;

      if (o.magnet) {
        const pull = 26 + Math.max(0, 8 - d) * 8;
        o.vel.x = (dx / d) * pull;
        o.vel.z = (dz / d) * pull;
        o.vel.y += 6 * dt;
        o.pos.y = Math.max(0.4, o.pos.y - dt * 2);
      } else {
        o.vel.y -= 16 * dt;
        o.vel.x *= 1 - 2.2 * dt;
        o.vel.z *= 1 - 2.2 * dt;
        if (o.pos.y < 0.45) { o.pos.y = 0.45; o.vel.y = Math.abs(o.vel.y) * 0.35; }
      }

      o.pos.x += o.vel.x * dt;
      o.pos.z += o.vel.z * dt;
      if (!o.magnet) o.pos.y += o.vel.y * dt;

      o.mesh.position.set(o.pos.x, o.pos.y + Math.sin(o.t * 4) * 0.08, o.pos.z);
      o.mesh.rotation.y += dt * 2.4;
      o.mesh.rotation.x += dt * 1.2;

      if (d < 0.7) {
        o.active = false;
        o.mesh.visible = false;
        onCollect(o.value);
      }
    }
  }

  clear() {
    for (const o of this.pool) { o.active = false; o.mesh.visible = false; }
  }
}

/* =====================================================================
   ITEM DROPS
   ===================================================================== */
export class Drops {
  constructor(scene, count = 24) {
    this.pool = [];
    this.scene = scene;
    const beamGeo = new THREE.CylinderGeometry(0.26, 0.5, 6.5, 14, 1, true);
    beamGeo.translate(0, 3.25, 0);
    const ringGeo = new THREE.RingGeometry(0.55, 0.7, 32);
    ringGeo.rotateX(-Math.PI / 2);

    for (let i = 0; i < count; i++) {
      const group = new THREE.Group();
      group.visible = false;
      scene.add(group);

      const beamMat = new THREE.MeshBasicMaterial({
        map: BEAM_TEX, color: 0xffffff, transparent: true, opacity: 0.9, side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending, depthWrite: false
      });
      const beam = new THREE.Mesh(beamGeo, beamMat);
      group.add(beam);

      const haloMat = new THREE.SpriteMaterial({
        map: GLOW_TEX, color: 0xffffff, transparent: true, opacity: 0.85,
        blending: THREE.AdditiveBlending, depthWrite: false
      });
      const halo = new THREE.Sprite(haloMat);
      halo.scale.set(2.6, 2.6, 1);
      halo.position.y = 0.95;
      group.add(halo);

      const gemMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
      const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.34, 0), gemMat);
      gem.position.y = 0.95;
      group.add(gem);

      const ringMat = new THREE.MeshBasicMaterial({
        color: 0xffffff, transparent: true, opacity: 0.5, side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending, depthWrite: false
      });
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.position.y = 0.04;
      group.add(ring);

      this.pool.push({
        group, beam, beamMat, halo, haloMat, gem, gemMat, ring, ringMat,
        active: false, item: null, pos: new THREE.Vector3(), t: 0, potion: false
      });
    }
    this.cursor = 0;
  }

  spawn(x, z, item, rarityHex) {
    const d = this.pool[this.cursor];
    this.cursor = (this.cursor + 1) % this.pool.length;
    d.active = true;
    d.potion = false;
    d.item = item;
    d.group.visible = true;
    d.pos.set(x, 0, z);
    d.group.position.copy(d.pos);
    d.t = 0;
    const c = new THREE.Color(rarityHex);
    d.beamMat.color.copy(c);
    d.haloMat.color.copy(c);
    d.gemMat.color.copy(c).lerp(new THREE.Color(0xffffff), 0.35);
    d.ringMat.color.copy(c);
    const intensity = item.rarityIdx >= 4 ? 1.6 : item.rarityIdx >= 2 ? 1.2 : 0.9;
    d.beamMat.opacity = 0.55 + intensity * 0.25;
    d.baseScale = 2.2 + intensity * 0.9;
    d.baseBeam = 0.55 + intensity * 0.25;
    d.halo.scale.setScalar(d.baseScale);
    d.gem.scale.setScalar(1 + item.rarityIdx * 0.08);
  }

  spawnPotion(x, z) {
    const d = this.pool[this.cursor];
    this.cursor = (this.cursor + 1) % this.pool.length;
    d.active = true;
    d.potion = true;
    d.item = null;
    d.group.visible = true;
    d.pos.set(x, 0, z);
    d.group.position.copy(d.pos);
    d.t = 0;
    const c = new THREE.Color(0xff3b5c);
    d.beamMat.color.copy(c);
    d.haloMat.color.copy(c);
    d.gemMat.color.copy(c);
    d.ringMat.color.copy(c);
    d.beamMat.opacity = 0.7;
    d.baseScale = 2.4;
    d.baseBeam = 0.7;
    d.halo.scale.setScalar(2.4);
    d.gem.scale.setScalar(1.1);
  }

  update(dt, player, onPickup, onPotion) {
    for (const d of this.pool) {
      if (!d.active) continue;
      d.t += dt;
      d.gem.rotation.y += dt * 1.5;
      d.gem.position.y = 0.95 + Math.sin(d.t * 2.4) * 0.14;
      const p = 1 + Math.sin(d.t * 3.1) * 0.1;
      d.halo.scale.setScalar((d.baseScale || 2.4) * p);
      d.ring.scale.setScalar(1 + Math.sin(d.t * 1.9) * 0.07);
      d.beamMat.opacity = (d.baseBeam || 0.7) * (0.82 + Math.abs(Math.sin(d.t * 2.2)) * 0.18);

      const dx = player.pos.x - d.pos.x;
      const dz = player.pos.z - d.pos.z;
      if (dx * dx + dz * dz < 2.0 * 2.0) {
        d.active = false;
        d.group.visible = false;
        if (d.potion) onPotion();
        else onPickup(d.item, d.pos);
      }
    }
  }

  clear() {
    for (const d of this.pool) { d.active = false; d.group.visible = false; }
  }
}
