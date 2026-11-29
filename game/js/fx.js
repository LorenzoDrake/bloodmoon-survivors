// Visual effects: GPU particles, damage numbers, shockwaves, item beams, decals.
import * as THREE from 'three';

export function makeGlowTexture(size = 128) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.25, 'rgba(255,255,255,0.75)');
  g.addColorStop(0.55, 'rgba(255,255,255,0.22)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export const GLOW_TEX = makeGlowTexture(128);

export function makeBeamTexture() {
  const W = 64, H = 256;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, W, H);
  // v=0 (bottom of the cylinder) is bright, fades out towards the top
  const g = ctx.createLinearGradient(0, H, 0, 0);
  g.addColorStop(0, 'rgba(255,255,255,0.85)');
  g.addColorStop(0.18, 'rgba(255,255,255,0.42)');
  g.addColorStop(0.55, 'rgba(255,255,255,0.14)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  // soften the left/right edges so the tube has no hard silhouette
  const hg = ctx.createLinearGradient(0, 0, W, 0);
  hg.addColorStop(0, 'rgba(0,0,0,0.9)');
  hg.addColorStop(0.5, 'rgba(0,0,0,0)');
  hg.addColorStop(1, 'rgba(0,0,0,0.9)');
  ctx.globalCompositeOperation = 'destination-out';
  ctx.fillStyle = hg;
  ctx.fillRect(0, 0, W, H);
  ctx.globalCompositeOperation = 'source-over';

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  return tex;
}

export const BEAM_TEX = makeBeamTexture();

const PARTICLE_VS = /* glsl */`
  attribute float size;
  attribute float alpha;
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    vColor = color;
    vAlpha = alpha;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = size * (320.0 / max(0.001, -mv.z));
    gl_Position = projectionMatrix * mv;
  }
`;

const PARTICLE_FS = /* glsl */`
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    vec2 d = gl_PointCoord - vec2(0.5);
    float r = length(d);
    if (r > 0.5) discard;
    float a = smoothstep(0.5, 0.05, r);
    gl_FragColor = vec4(vColor, a * vAlpha);
  }
`;

export class Particles {
  constructor(scene, max = 1600) {
    this.max = max;
    this.pos = new Float32Array(max * 3);
    this.col = new Float32Array(max * 3);
    this.size = new Float32Array(max);
    this.alpha = new Float32Array(max);
    this.vel = new Float32Array(max * 3);
    this.life = new Float32Array(max);
    this.maxLife = new Float32Array(max);
    this.grav = new Float32Array(max);
    this.drag = new Float32Array(max);
    this.free = [];
    for (let i = max - 1; i >= 0; i--) this.free.push(i);

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    geo.setAttribute('size', new THREE.BufferAttribute(this.size, 1));
    geo.setAttribute('alpha', new THREE.BufferAttribute(this.alpha, 1));
    geo.setDrawRange(0, max);

    const mat = new THREE.ShaderMaterial({
      vertexShader: PARTICLE_VS,
      fragmentShader: PARTICLE_FS,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexColors: true
    });

    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
    scene.add(this.points);
    this.geo = geo;
    this._c = new THREE.Color();
  }

  spawn(x, y, z, vx, vy, vz, color, size, life, gravity = 0, drag = 1.6) {
    const i = this.free.pop();
    if (i === undefined) return;
    const i3 = i * 3;
    this.pos[i3] = x; this.pos[i3 + 1] = y; this.pos[i3 + 2] = z;
    this.vel[i3] = vx; this.vel[i3 + 1] = vy; this.vel[i3 + 2] = vz;
    this._c.set(color);
    this.col[i3] = this._c.r; this.col[i3 + 1] = this._c.g; this.col[i3 + 2] = this._c.b;
    this.size[i] = size;
    this.life[i] = life;
    this.maxLife[i] = life;
    this.alpha[i] = 1;
    this.grav[i] = gravity;
    this.drag[i] = drag;
  }

  burst(x, y, z, color, count, speed = 4, opts = {}) {
    const size = opts.size ?? 0.5;
    const life = opts.life ?? 0.6;
    const gravity = opts.gravity ?? -4;
    const up = opts.up ?? 1.4;
    const spread = opts.spread ?? 1;
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = speed * (0.35 + Math.random() * 0.9);
      this.spawn(
        x, y, z,
        Math.cos(a) * s * spread, (Math.random() * up) + (opts.upBase ?? 0.4), Math.sin(a) * s * spread,
        color, size * (0.6 + Math.random() * 0.9), life * (0.7 + Math.random() * 0.7), gravity, opts.drag ?? 1.4
      );
    }
  }

  trail(x, y, z, color, size, life = 0.35) {
    this.spawn(x + (Math.random() - 0.5) * 0.2, y, z + (Math.random() - 0.5) * 0.2,
      (Math.random() - 0.5) * 0.8, Math.random() * 0.8, (Math.random() - 0.5) * 0.8,
      color, size, life, 0, 2.4);
  }

  update(dt) {
    const { pos, vel, life, maxLife, alpha, size, grav, drag } = this;
    for (let i = 0; i < this.max; i++) {
      if (life[i] <= 0) continue;
      life[i] -= dt;
      if (life[i] <= 0) {
        alpha[i] = 0;
        size[i] = 0;
        this.free.push(i);
        continue;
      }
      const i3 = i * 3;
      const d = 1 - Math.min(0.95, drag[i] * dt);
      vel[i3] *= d;
      vel[i3 + 2] *= d;
      vel[i3 + 1] = vel[i3 + 1] * d + grav[i] * dt;
      pos[i3] += vel[i3] * dt;
      pos[i3 + 1] += vel[i3 + 1] * dt;
      pos[i3 + 2] += vel[i3 + 2] * dt;
      if (pos[i3 + 1] < 0.05) {
        pos[i3 + 1] = 0.05;
        vel[i3 + 1] *= -0.35;
      }
      const t = life[i] / maxLife[i];
      alpha[i] = t * t;
    }
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.color.needsUpdate = true;
    this.geo.attributes.size.needsUpdate = true;
    this.geo.attributes.alpha.needsUpdate = true;
  }
}

/* ---------------- damage numbers ---------------- */
export class DamageNumbers {
  constructor(scene, count = 48) {
    this.pool = [];
    this.scene = scene;
    for (let i = 0; i < count; i++) {
      const canvas = document.createElement('canvas');
      canvas.width = 256;
      canvas.height = 128;
      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false });
      const sprite = new THREE.Sprite(mat);
      sprite.visible = false;
      sprite.renderOrder = 20;
      scene.add(sprite);
      this.pool.push({ canvas, ctx: canvas.getContext('2d'), tex, sprite, life: 0, maxLife: 1, vy: 0, active: false });
    }
    this.cursor = 0;
  }

  show(x, y, z, text, color = '#fff', crit = false) {
    const n = this.pool[this.cursor];
    this.cursor = (this.cursor + 1) % this.pool.length;

    const ctx = n.ctx;
    ctx.clearRect(0, 0, 256, 128);
    ctx.font = crit ? 'bold 74px Georgia, serif' : 'bold 58px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = crit ? 9 : 7;
    ctx.strokeStyle = 'rgba(0,0,0,0.85)';
    ctx.strokeText(text, 128, 66);
    ctx.fillStyle = color;
    ctx.fillText(text, 128, 66);
    n.tex.needsUpdate = true;

    n.sprite.visible = true;
    n.sprite.position.set(x + (Math.random() - 0.5) * 0.5, y, z + (Math.random() - 0.5) * 0.5);
    const s = crit ? 2.2 : 1.6;
    n.sprite.scale.set(s * 2, s, 1);
    n.sprite.material.opacity = 1;
    n.life = crit ? 1.0 : 0.75;
    n.maxLife = n.life;
    n.vy = crit ? 5.2 : 4.2;
    n.active = true;
    n.sprite.material.color.set('#ffffff');
  }

  update(dt) {
    for (const n of this.pool) {
      if (!n.active) continue;
      n.life -= dt;
      if (n.life <= 0) {
        n.active = false;
        n.sprite.visible = false;
        continue;
      }
      const t = n.life / n.maxLife;
      n.sprite.position.y += n.vy * dt;
      n.vy *= 1 - 2.6 * dt;
      n.sprite.material.opacity = Math.min(1, t * 1.8);
      const sc = 1 + (1 - t) * 0.35;
      const base = n.maxLife > 0.9 ? 2.2 : 1.6;
      n.sprite.scale.set(base * 2 * sc, base * sc, 1);
    }
  }
}

/* ---------------- shockwave rings ---------------- */
export class Rings {
  constructor(scene, count = 16) {
    this.pool = [];
    const geo = new THREE.RingGeometry(0.86, 1.0, 48, 1);
    geo.rotateX(-Math.PI / 2);
    for (let i = 0; i < count; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xffffff, transparent: true, opacity: 0, side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending, depthWrite: false
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.visible = false;
      mesh.renderOrder = 6;
      scene.add(mesh);
      this.pool.push({ mesh, life: 0, maxLife: 1, from: 0, to: 1 });
    }
    this.cursor = 0;
  }

  spawn(x, y, z, color, from = 0.4, to = 3.0, life = 0.45, opacity = 0.9) {
    const r = this.pool[this.cursor];
    this.cursor = (this.cursor + 1) % this.pool.length;
    r.mesh.visible = true;
    r.mesh.position.set(x, y, z);
    r.mesh.material.color.set(color);
    r.mesh.material.opacity = opacity;
    r.mesh.scale.setScalar(from);
    r.life = life; r.maxLife = life; r.from = from; r.to = to;
    r.mesh.rotation.y = Math.random() * Math.PI;
  }

  update(dt) {
    for (const r of this.pool) {
      if (!r.mesh.visible) continue;
      r.life -= dt;
      if (r.life <= 0) { r.mesh.visible = false; continue; }
      const t = 1 - r.life / r.maxLife;
      const s = r.from + (r.to - r.from) * (1 - Math.pow(1 - t, 2.2));
      r.mesh.scale.setScalar(s);
      r.mesh.material.opacity = (1 - t) * (1 - t) * 0.95;
    }
  }
}

/* ---------------- slash arcs ---------------- */
export class Slashes {
  constructor(scene, count = 14) {
    this.pool = [];
    for (let i = 0; i < count; i++) {
      const geo = new THREE.RingGeometry(0.9, 1.0, 44, 1, 0, Math.PI * 0.9);
      geo.rotateX(-Math.PI / 2);
      const mat = new THREE.MeshBasicMaterial({
        color: 0xffffff, transparent: true, opacity: 0, side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending, depthWrite: false
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.visible = false;
      mesh.renderOrder = 7;
      scene.add(mesh);
      this.pool.push({ mesh, life: 0, maxLife: 1, baseScale: 1 });
    }
    this.cursor = 0;
  }

  spawn(x, z, angle, radius, arcDeg, color, life = 0.22) {
    const s = this.pool[this.cursor];
    this.cursor = (this.cursor + 1) % this.pool.length;
    const mesh = s.mesh;
    mesh.visible = true;
    mesh.position.set(x, 0.6, z);
    mesh.rotation.y = -angle - Math.PI / 2 + (Math.PI * 0.9 - (arcDeg * Math.PI / 180)) * 0.5;
    const squash = Math.max(0.22, Math.min(1, arcDeg / 162));
    s.squash = squash;
    mesh.scale.set(radius, 1, radius * squash);
    mesh.material.color.set(color);
    mesh.material.opacity = 0.3;
    s.life = life; s.maxLife = life; s.baseScale = radius;
  }

  update(dt) {
    for (const s of this.pool) {
      if (!s.mesh.visible) continue;
      s.life -= dt;
      if (s.life <= 0) { s.mesh.visible = false; continue; }
      const t = 1 - s.life / s.maxLife;
      s.mesh.material.opacity = (1 - t) * (1 - t) * 0.5;
      const k = 1 + t * 0.18;
      s.mesh.scale.set(s.baseScale * k, 1, s.baseScale * (s.squash || 1) * k);
      s.mesh.position.y = 0.6 + t * 0.25;
    }
  }
}

/* ---------------- blood decals ---------------- */
export class Decals {
  constructor(scene, count = 110) {
    const geo = new THREE.CircleGeometry(1, 10);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({
      color: 0x4a0a10, transparent: true, opacity: 0.55, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2
    });
    this.mesh = new THREE.InstancedMesh(geo, mat, count);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.renderOrder = 1;
    this.mesh.frustumCulled = false;
    this.count = count;
    this.cursor = 0;
    this.dummy = new THREE.Object3D();
    for (let i = 0; i < count; i++) {
      this.dummy.position.set(0, -50, 0);
      this.dummy.scale.setScalar(0.001);
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this.dummy.matrix);
    }
    scene.add(this.mesh);
  }

  spawn(x, z, size = 1) {
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % this.count;
    this.dummy.position.set(x, 0.02, z);
    this.dummy.rotation.set(0, Math.random() * Math.PI, 0);
    this.dummy.scale.set(size * (0.35 + Math.random() * 0.4), 1, size * (0.35 + Math.random() * 0.4));
    this.dummy.updateMatrix();
    this.mesh.setMatrixAt(i, this.dummy.matrix);
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

/* ---------------- item drop beacon ---------------- */
export class ItemBeacon {
  constructor(scene) {
    this.group = new THREE.Group();
    scene.add(this.group);
    this.group.visible = false;

    // vertical light column
    const beamGeo = new THREE.CylinderGeometry(0.35, 0.55, 9, 12, 1, true);
    beamGeo.translate(0, 4.5, 0);
    this.beamMat = new THREE.MeshBasicMaterial({
      color: 0xffffff, transparent: true, opacity: 0.22, side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending, depthWrite: false
    });
    this.beam = new THREE.Mesh(beamGeo, this.beamMat);
    this.group.add(this.beam);

    const haloMat = new THREE.SpriteMaterial({
      map: GLOW_TEX, color: 0xffffff, transparent: true, opacity: 0.8,
      blending: THREE.AdditiveBlending, depthWrite: false
    });
    this.halo = new THREE.Sprite(haloMat);
    this.halo.scale.set(3.4, 3.4, 1);
    this.halo.position.y = 0.9;
    this.group.add(this.halo);

    const gemMat = new THREE.MeshStandardMaterial({
      color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 1.6, roughness: 0.25, metalness: 0.6
    });
    this.gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.38, 0), gemMat);
    this.gem.position.y = 0.9;
    this.group.add(this.gem);

    this.ringGeo = new THREE.RingGeometry(0.6, 0.75, 40);
    this.ringGeo.rotateX(-Math.PI / 2);
    this.ringMat = new THREE.MeshBasicMaterial({
      color: 0xffffff, transparent: true, opacity: 0.55, side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending, depthWrite: false
    });
    this.ring = new THREE.Mesh(this.ringGeo, this.ringMat);
    this.ring.position.y = 0.05;
    this.group.add(this.ring);

    this.light = new THREE.PointLight(0xffffff, 2.2, 7, 2);
    this.light.position.y = 1.2;
    this.group.add(this.light);

    this.t = 0;
  }

  show(x, z, colorHex, beamScale = 1) {
    this.group.visible = true;
    this.group.position.set(x, 0, z);
    const c = new THREE.Color(colorHex);
    this.beamMat.color.copy(c);
    this.beamMat.opacity = 0.16 * beamScale + 0.1;
    this.halo.material.color.copy(c);
    this.gem.material.color.copy(c);
    this.gem.material.emissive.copy(c);
    this.ringMat.color.copy(c);
    this.light.color.copy(c);
    this.light.intensity = 1.4 + beamScale;
    this.t = 0;
  }

  update(dt) {
    if (!this.group.visible) return;
    this.t += dt;
    this.gem.rotation.y += dt * 1.6;
    this.gem.position.y = 0.9 + Math.sin(this.t * 2.2) * 0.16;
    const p = 1 + Math.sin(this.t * 3.0) * 0.12;
    this.halo.scale.set(3.4 * p, 3.4 * p, 1);
    this.beamMat.opacity = this.beamMat.opacity * 0.9 + (0.16 + Math.sin(this.t * 2.4) * 0.05) * 0.1;
    this.ring.scale.setScalar(1 + Math.sin(this.t * 1.6) * 0.06);
  }

  hide() { this.group.visible = false; }
}
