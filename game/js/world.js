// World: procedural ground, blood moon sky, ambient props and embers.
import * as THREE from 'three';
import { GLOW_TEX } from './fx.js';

function makeGroundTexture() {
  const S = 512;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#2b2536';
  ctx.fillRect(0, 0, S, S);

  // seamless helper: draw every stamp at 9 wrapped positions
  const wrap = (fn) => {
    for (let ox = -1; ox <= 1; ox++) {
      for (let oy = -1; oy <= 1; oy++) fn(ox * S, oy * S);
    }
  };

  // large soft patches for tonal variation
  for (let i = 0; i < 70; i++) {
    const x = Math.random() * S;
    const y = Math.random() * S;
    const r = 26 + Math.random() * 80;
    const dark = Math.random() > 0.45;
    wrap((dx, dy) => {
      const g = ctx.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, r);
      g.addColorStop(0, dark ? 'rgba(12,9,18,0.20)' : 'rgba(96,84,110,0.12)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x + dx, y + dy, r, 0, Math.PI * 2);
      ctx.fill();
    });
  }

  // fine dirt grain
  for (let i = 0; i < 24000; i++) {
    const x = Math.random() * S;
    const y = Math.random() * S;
    const v = Math.random();
    const a = 0.04 + Math.random() * 0.08;
    ctx.fillStyle = v > 0.5 ? `rgba(122,110,136,${a})` : `rgba(8,6,12,${a})`;
    ctx.fillRect(x, y, 1 + Math.random() * 2, 1 + Math.random() * 2);
  }

  // pebbles
  for (let i = 0; i < 200; i++) {
    const x = Math.random() * S;
    const y = Math.random() * S;
    const r = 0.7 + Math.random() * 1.9;
    const rot = Math.random() * 3;
    ctx.fillStyle = `rgba(${90 + Math.random() * 40 | 0},${80 + Math.random() * 35 | 0},${100 + Math.random() * 40 | 0},${0.12 + Math.random() * 0.18})`;
    wrap((dx, dy) => {
      ctx.beginPath();
      ctx.ellipse(x + dx, y + dy, r, r * 0.7, rot, 0, Math.PI * 2);
      ctx.fill();
    });
  }

  // faint cracks (low contrast so tiling stays invisible)
  ctx.strokeStyle = 'rgba(6,4,10,0.16)';
  for (let i = 0; i < 14; i++) {
    ctx.beginPath();
    let x = Math.random() * S;
    let y = Math.random() * S;
    ctx.lineWidth = 0.5 + Math.random() * 0.7;
    ctx.moveTo(x, y);
    for (let s2 = 0; s2 < 5; s2++) {
      x += (Math.random() - 0.5) * 34;
      y += (Math.random() - 0.5) * 34;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function makeEnvTexture() {
  const W = 512, H = 256;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d');

  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#1a2340');
  g.addColorStop(0.42, '#2a1c33');
  g.addColorStop(0.52, '#5a1c26');
  g.addColorStop(0.68, '#241020');
  g.addColorStop(1, '#0e0a12');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  // blood moon glow on the horizon
  const mg = ctx.createRadialGradient(W * 0.72, H * 0.44, 0, W * 0.72, H * 0.44, 90);
  mg.addColorStop(0, 'rgba(255,90,60,0.95)');
  mg.addColorStop(0.25, 'rgba(220,50,45,0.5)');
  mg.addColorStop(1, 'rgba(120,20,30,0)');
  ctx.fillStyle = mg;
  ctx.fillRect(0, 0, W, H);

  // cool counter-glow
  const cg = ctx.createRadialGradient(W * 0.15, H * 0.5, 0, W * 0.15, H * 0.5, 120);
  cg.addColorStop(0, 'rgba(70,110,200,0.45)');
  cg.addColorStop(1, 'rgba(20,30,70,0)');
  ctx.fillStyle = cg;
  ctx.fillRect(0, 0, W, H);

  const tex = new THREE.CanvasTexture(c);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class World {
  constructor(scene, renderer) {
    this.scene = scene;
    this.renderer = renderer;
    this.props = [];
    this.time = 0;

    scene.background = new THREE.Color(0x0d0a16);
    scene.fog = new THREE.FogExp2(0x1a1322, 0.016);

    // image-based lighting so metals and armour actually read
    try {
      const pmrem = new THREE.PMREMGenerator(renderer);
      pmrem.compileEquirectangularShader();
      const envTex = makeEnvTexture();
      scene.environment = pmrem.fromEquirectangular(envTex).texture;
      scene.environmentIntensity = 0.85;
      envTex.dispose();
      pmrem.dispose();
    } catch (err) {
      console.warn('env map failed', err);
    }

    // ---- lights ----
    const hemi = new THREE.HemisphereLight(0x7488b4, 0x2e1c28, 1.25);
    scene.add(hemi);

    this.moonDir = new THREE.Vector3(0.18, 0.5, -1).normalize();
    const moonLight = new THREE.DirectionalLight(0xffd8c8, 1.45);
    moonLight.position.set(16, 28, 20);
    scene.add(moonLight);

    const rim = new THREE.DirectionalLight(0x5a7bff, 1.15);
    rim.position.set(-16, 12, -20);
    scene.add(rim);

    // ---- ground ----
    const groundTex = makeGroundTexture();
    groundTex.repeat.set(52, 52);
    this.groundMat = new THREE.MeshStandardMaterial({
      map: groundTex, color: 0xffffff, roughness: 0.95, metalness: 0.02
    });
    const groundGeo = new THREE.PlaneGeometry(420, 420);
    groundGeo.rotateX(-Math.PI / 2);
    this.ground = new THREE.Mesh(groundGeo, this.groundMat);
    this.ground.position.y = 0;
    scene.add(this.ground);

    // ---- sky ----
    this.stars = this._makeStars();
    scene.add(this.stars);

    this.moonGroup = new THREE.Group();
    scene.add(this.moonGroup);

    const moonMat = new THREE.MeshBasicMaterial({ color: 0xff3a2e });
    this.moon = new THREE.Mesh(new THREE.SphereGeometry(16, 32, 24), moonMat);
    this.moonGroup.add(this.moon);

    const halo = new THREE.Sprite(new THREE.SpriteMaterial({
      map: GLOW_TEX, color: 0xff2a20, transparent: true, opacity: 0.55,
      blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false
    }));
    halo.scale.set(150, 150, 1);
    this.moonGroup.add(halo);

    const halo2 = new THREE.Sprite(new THREE.SpriteMaterial({
      map: GLOW_TEX, color: 0x8a1a2a, transparent: true, opacity: 0.35,
      blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false
    }));
    halo2.scale.set(280, 280, 1);
    this.moonGroup.add(halo2);

    // ---- props ----
    this._initPropGeos();
    for (let i = 0; i < 72; i++) {
      const p = this._makeProp();
      this._placeProp(p, true);
      this.props.push(p);
      scene.add(p);
    }

    // ---- embers ----
    this.embers = this._makeEmbers();
    scene.add(this.embers);

    this._v = new THREE.Vector3();
  }

  _makeStars() {
    const n = 700;
    const pos = new Float32Array(n * 3);
    const col = new Float32Array(n * 3);
    const c = new THREE.Color();
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const el = 0.06 + Math.random() * 1.35;
      const r = 320;
      pos[i * 3] = Math.cos(a) * Math.cos(el) * r;
      pos[i * 3 + 1] = Math.sin(el) * r;
      pos[i * 3 + 2] = Math.sin(a) * Math.cos(el) * r;
      const t = Math.random();
      c.setHSL(0.58 + Math.random() * 0.08, 0.35, 0.55 + t * 0.4);
      col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const mat = new THREE.PointsMaterial({
      size: 2.2, sizeAttenuation: false, vertexColors: true,
      transparent: true, opacity: 0.85, depthWrite: false, fog: false
    });
    return new THREE.Points(geo, mat);
  }

  _makeEmbers() {
    const n = 220;
    const pos = new Float32Array(n * 3);
    this.emberSeed = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 60;
      pos[i * 3 + 1] = Math.random() * 14;
      pos[i * 3 + 2] = (Math.random() - 0.5) * 60;
      this.emberSeed[i] = Math.random();
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({
      color: 0xff7a3a, size: 0.11, transparent: true, opacity: 0.75,
      blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true
    });
    const pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false;
    this.emberVel = new Float32Array(n);
    for (let i = 0; i < n; i++) this.emberVel[i] = 0.25 + Math.random() * 0.75;
    return pts;
  }

  _initPropGeos() {
    const rockMat = new THREE.MeshStandardMaterial({ color: 0x3a3642, roughness: 0.95, flatShading: true });
    const stoneMat = new THREE.MeshStandardMaterial({ color: 0x4a4652, roughness: 0.9, flatShading: true });
    const darkStone = new THREE.MeshStandardMaterial({ color: 0x2a2731, roughness: 0.95, flatShading: true });
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x241a18, roughness: 1, flatShading: true });

    this.geos = {
      rock: new THREE.IcosahedronGeometry(1, 0),
      rockSmall: new THREE.IcosahedronGeometry(0.55, 0),
      grave: new THREE.BoxGeometry(0.72, 1.25, 0.16),
      graveTop: new THREE.CylinderGeometry(0.36, 0.36, 0.16, 10, 1, false, 0, Math.PI),
      pillar: new THREE.CylinderGeometry(0.32, 0.4, 2.6, 8),
      tree: new THREE.CylinderGeometry(0.1, 0.3, 3.4, 6),
      branch: new THREE.CylinderGeometry(0.05, 0.13, 1.4, 5),
      crossA: new THREE.BoxGeometry(0.14, 1.5, 0.14),
      crossB: new THREE.BoxGeometry(0.85, 0.14, 0.14)
    };
    this.mats = { rockMat, stoneMat, darkStone, woodMat };
  }

  _makeProp() {
    const g = new THREE.Group();
    const kind = Math.floor(Math.random() * 6);
    const { rockMat, stoneMat, darkStone, woodMat } = this.mats;
    const G = this.geos;

    if (kind === 0) {
      const m = new THREE.Mesh(G.rock, rockMat);
      m.scale.set(1, 0.7, 1);
      m.rotation.set(Math.random(), Math.random() * 6, Math.random());
      g.add(m);
    } else if (kind === 1) {
      const m = new THREE.Mesh(G.rockSmall, darkStone);
      m.rotation.set(Math.random(), Math.random() * 6, Math.random());
      g.add(m);
      const m2 = new THREE.Mesh(G.rockSmall, rockMat);
      m2.position.set(0.6, -0.1, 0.3);
      m2.scale.setScalar(0.6);
      g.add(m2);
    } else if (kind === 2) {
      const body = new THREE.Mesh(G.grave, stoneMat);
      body.position.y = 0.62;
      g.add(body);
      const top = new THREE.Mesh(G.graveTop, stoneMat);
      top.position.y = 1.25;
      g.add(top);
    } else if (kind === 3) {
      const trunk = new THREE.Mesh(G.tree, woodMat);
      trunk.position.y = 1.7;
      trunk.rotation.z = (Math.random() - 0.5) * 0.12;
      g.add(trunk);
      for (let i = 0; i < 3; i++) {
        const b = new THREE.Mesh(G.branch, woodMat);
        b.position.set(0, 1.6 + i * 0.5, 0);
        b.rotation.set((Math.random() - 0.5) * 1.6, Math.random() * 6, 0.6 + Math.random() * 0.6);
        b.translateY(0.5);
        g.add(b);
      }
    } else if (kind === 4) {
      const p = new THREE.Mesh(G.pillar, stoneMat);
      p.position.y = 1.3;
      p.rotation.z = (Math.random() - 0.5) * 0.18;
      p.scale.y = 0.6 + Math.random() * 0.7;
      g.add(p);
    } else {
      const a = new THREE.Mesh(G.crossA, darkStone);
      a.position.y = 0.75;
      g.add(a);
      const b = new THREE.Mesh(G.crossB, darkStone);
      b.position.y = 1.05;
      g.add(b);
    }

    g.rotation.y = Math.random() * Math.PI * 2;
    return g;
  }

  _placeProp(p, initial = false) {
    const dist = initial ? 6 + Math.random() * 34 : 26 + Math.random() * 12;
    const a = Math.random() * Math.PI * 2;
    p.position.set(Math.cos(a) * dist, 0, Math.sin(a) * dist);
    p.rotation.y = Math.random() * Math.PI * 2;
    p.scale.setScalar(0.85 + Math.random() * 0.6);
  }

  update(dt, playerPos, camera) {
    this.time += dt;

    // ground follows player (snapped so the texture doesn't swim)
    const gx = Math.round(playerPos.x / 16) * 16;
    const gz = Math.round(playerPos.z / 16) * 16;
    this.ground.position.x = gx;
    this.ground.position.z = gz;

    // stars + moon follow camera
    this.stars.position.copy(camera.position);
    this.stars.rotation.y += dt * 0.004;
    this.moonGroup.position.copy(camera.position).addScaledVector(this.moonDir, 300);
    this.moonGroup.position.y += 40;

    // recycle distant props
    for (const p of this.props) {
      const dx = p.position.x - playerPos.x;
      const dz = p.position.z - playerPos.z;
      if (dx * dx + dz * dz > 52 * 52) {
        this._placeProp(p);
        p.position.x += playerPos.x;
        p.position.z += playerPos.z;
      }
    }

    // embers drift around the player
    const ep = this.embers.geometry.attributes.position;
    const arr = ep.array;
    for (let i = 0; i < this.emberSeed.length; i++) {
      const i3 = i * 3;
      arr[i3 + 1] += this.emberVel[i] * dt;
      arr[i3] += Math.sin(this.time * 0.8 + this.emberSeed[i] * 10) * dt * 0.35;
      if (arr[i3 + 1] > 15) {
        arr[i3 + 1] = -1;
        arr[i3] = (Math.random() - 0.5) * 46;
        arr[i3 + 2] = (Math.random() - 0.5) * 46;
      }
    }
    this.embers.position.x = playerPos.x;
    this.embers.position.z = playerPos.z;
    ep.needsUpdate = true;
  }
}
