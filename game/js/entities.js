// Entities: player, enemies, projectiles, xp orbs, item drops.
import * as THREE from 'three';
import { GLOW_TEX, BEAM_TEX } from './fx.js';
import { clamp, damp } from './rng.js';

/* =====================================================================
   PLAYER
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

    const armorMat = new THREE.MeshStandardMaterial({ color: 0x6a6078, roughness: 0.42, metalness: 0.55, flatShading: true });
    const clothMat = new THREE.MeshStandardMaterial({ color: 0x8a1a24, roughness: 0.95, flatShading: true, emissive: 0x000000 });
    const skinMat = new THREE.MeshStandardMaterial({ color: 0x6a5a68, roughness: 0.9, flatShading: true });
    const steelMat = new THREE.MeshStandardMaterial({ color: 0xc8d0e0, roughness: 0.22, metalness: 0.9, flatShading: true });
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0xff2b3a });

    // shadow
    const shGeo = new THREE.CircleGeometry(0.42, 16);
    shGeo.rotateX(-Math.PI / 2);
    const shMat = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.32, depthWrite: false });
    this.shadow = new THREE.Mesh(shGeo, shMat);
    this.shadow.position.y = 0.02;
    this.group.add(this.shadow);

    // legs
    this.legL = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.55, 0.18), armorMat);
    this.legL.position.set(-0.14, 0.3, 0);
    this.group.add(this.legL);
    this.legR = this.legL.clone();
    this.legR.position.x = 0.14;
    this.group.add(this.legR);

    // torso
    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.3, 0.62, 8), armorMat);
    torso.position.y = 0.85;
    this.group.add(torso);

    // cloak
    const cloakGeo = new THREE.ConeGeometry(0.42, 1.0, 8, 1, true);
    this.cloakMat = clothMat;
    this.cloak = new THREE.Mesh(cloakGeo, clothMat);
    this.cloak.position.set(0, 0.75, -0.04);
    this.cloak.scale.set(1, 1, 0.85);
    this.group.add(this.cloak);

    // shoulders
    const shL = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 6), armorMat);
    shL.position.set(-0.3, 1.1, 0);
    this.group.add(shL);
    const shR = shL.clone();
    shR.position.x = 0.3;
    this.group.add(shR);

    // head + hood
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.19, 10, 8), skinMat);
    head.position.y = 1.3;
    this.group.add(head);
    const hood = new THREE.Mesh(new THREE.ConeGeometry(0.27, 0.42, 8), clothMat);
    hood.position.y = 1.44;
    this.group.add(hood);

    // eyes
    const eL = new THREE.Mesh(new THREE.SphereGeometry(0.035, 6, 5), eyeMat);
    eL.position.set(-0.07, 1.31, 0.17);
    this.group.add(eL);
    const eR = eL.clone();
    eR.position.x = 0.07;
    this.group.add(eR);

    // weapon pivot
    this.weaponPivot = new THREE.Group();
    this.weaponPivot.position.set(0.3, 0.95, 0.05);
    this.group.add(this.weaponPivot);

    this.blade = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.95, 0.035), steelMat);
    this.blade.position.y = 0.55;
    this.weaponPivot.add(this.blade);
    const guard = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.06, 0.07), armorMat);
    this.weaponPivot.add(guard);
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.22, 6), clothMat);
    grip.position.y = -0.13;
    this.weaponPivot.add(grip);

    // ground marker so the hero never gets lost in a horde
    const mkGeo = new THREE.RingGeometry(0.62, 0.8, 36);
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

    this.group.scale.setScalar(1.35);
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

    // walk bob
    const moving = len > 0.01 || this.dashTime > 0;
    this.bob += dt * (moving ? 12 : 4);
    const bobAmt = moving ? 0.05 : 0.015;
    this.group.position.y = Math.sin(this.bob) * bobAmt;
    this.legL.rotation.x = Math.sin(this.bob) * (moving ? 0.55 : 0.05);
    this.legR.rotation.x = -Math.sin(this.bob) * (moving ? 0.55 : 0.05);
    this.cloak.rotation.x = -0.08 - (moving ? 0.12 : 0) + Math.sin(this.bob * 0.5) * 0.04;

    // attack animation
    if (this.attackAnim > 0) {
      this.attackAnim = Math.max(0, this.attackAnim - dt * 3.4);
      const t = 1 - this.attackAnim;
      const swing = Math.sin(t * Math.PI) * 1.9;
      this.weaponPivot.rotation.z = -0.5 - swing;
      this.weaponPivot.rotation.x = Math.sin(t * Math.PI * 2) * 0.35;
    } else {
      this.weaponPivot.rotation.z = damp(this.weaponPivot.rotation.z, -0.35, 8, dt);
      this.weaponPivot.rotation.x = damp(this.weaponPivot.rotation.x, 0.15, 8, dt);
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
  ghoul:   { hp: 22, speed: 3.2, dmg: 5,  r: 0.55, xp: 3,  color: 0xb06060, geo: 'ico',   name: 'Гуль' },
  runner:  { hp: 15, speed: 5.2, dmg: 4,  r: 0.44, xp: 3,  color: 0xd08a48, geo: 'cone',  name: 'Бегун' },
  shade:   { hp: 38, speed: 3.9, dmg: 9,  r: 0.6,  xp: 5,  color: 0x7a68c8, geo: 'oct',   name: 'Тень' },
  brute:   { hp: 98, speed: 2.55, dmg: 15, r: 1.02, xp: 11, color: 0xa83a3a, geo: 'dodec', name: 'Громила' },
  spitter: { hp: 46, speed: 2.95, dmg: 7,  r: 0.58, xp: 9,  color: 0x46a890, geo: 'tetra', name: 'Плевун', ranged: true }
};

const GEO_CACHE = {};
function getGeo(kind) {
  if (GEO_CACHE[kind]) return GEO_CACHE[kind];
  let g;
  if (kind === 'ico') { g = new THREE.IcosahedronGeometry(1, 0); g.translate(0, 0.92, 0); }
  else if (kind === 'cone') { g = new THREE.ConeGeometry(0.75, 1.7, 6); g.translate(0, 0.85, 0); }
  else if (kind === 'oct') { g = new THREE.OctahedronGeometry(1, 0); g.translate(0, 0.95, 0); }
  else if (kind === 'dodec') { g = new THREE.DodecahedronGeometry(1, 0); g.translate(0, 0.95, 0); }
  else { g = new THREE.TetrahedronGeometry(1.15, 0); g.translate(0, 1.0, 0); }
  GEO_CACHE[kind] = g;
  return g;
}

export class Enemy {
  constructor(scene, index) {
    this.index = index;
    this.active = false;
    this.group = new THREE.Group();
    this.group.visible = false;
    scene.add(this.group);

    this.mat = new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0x000000, emissiveIntensity: 1, flatShading: true });
    this.mesh = new THREE.Mesh(getGeo('ico'), this.mat);
    this.group.add(this.mesh);

    // single glowing eye so creatures read as creatures at a distance
    this.eyeMat = new THREE.MeshBasicMaterial({ color: 0xff2b3a });
    this.eye = new THREE.Mesh(new THREE.SphereGeometry(0.2, 8, 6), this.eyeMat);
    this.eye.position.set(0, 1.32, 0.6);
    this.mesh.add(this.eye);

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
    this.typeKey = 'ghoul';
    this.elite = false;
    this.boss = false;
    this.flash = 0;
    this.atkCd = 0;
    this.stun = 0;
    this.rangedCd = 1.5;
    this.baseEmissive = new THREE.Color(0x000000);
    this.spin = Math.random() * 6.28;
    this.dead = false;
  }

  spawn(x, z, typeKey, hpMul, dmgMul, elite = false, boss = false) {
    const t = ENEMY_TYPES[typeKey];
    this.typeKey = typeKey;
    this.elite = elite;
    this.boss = boss;
    this.active = true;
    this.dead = false;
    this.group.visible = true;

    const scale = (elite ? 1.55 : 1) * (boss ? 2.2 : 1);
    this.radius = t.r * (elite ? 1.4 : 1) * (boss ? 1.9 : 1);
    this.maxHp = t.hp * hpMul * (elite ? 7 : 1) * (boss ? 26 : 1);
    this.hp = this.maxHp;
    this.speed = t.speed * (elite ? 0.92 : 1) * (boss ? 0.72 : 1) * (0.92 + Math.random() * 0.16);
    this.dmg = t.dmg * dmgMul * (elite ? 1.5 : 1) * (boss ? 2.2 : 1);
    this.xp = t.xp * (elite ? 8 : 1) * (boss ? 40 : 1);

    this.mesh.geometry = getGeo(t.geo);
    this.mesh.scale.setScalar(t.r * scale);
    this.mat.color.setHex(t.color).multiplyScalar(elite || boss ? 0.48 : 0.33);
    this.baseEmissive.setHex(t.color).multiplyScalar(elite || boss ? 0.5 : 0.16);
    this.eye.scale.setScalar(1 / (t.r * scale));
    this.eyeMat.color.setHex(boss ? 0xff1020 : elite ? 0xffa030 : 0xff3346);
    this.mat.emissive.copy(this.baseEmissive);
    this.flash = 0;

    this.aura.visible = elite || boss;
    if (elite || boss) {
      this.aura.material.color.setHex(boss ? 0xff1020 : 0xff5522);
      this.aura.scale.setScalar((elite ? 4.2 : 6.5));
      this.hpBar.visible = true;
      this.hpBar.scale.setScalar(boss ? 1.6 : 1);
      this.hpBar.position.y = t.r * scale * 2.2 + 0.55;
    } else {
      this.hpBar.visible = false;
    }

    this.pos.set(x, 0, z);
    this.group.position.copy(this.pos);
    this.vel.set(0, 0, 0);
    this.atkCd = 0.4;
    this.stun = 0;
    this.rangedCd = 1.2 + Math.random();
    this.spin = Math.random() * 6.28;
    this.mesh.rotation.set(0, Math.random() * 6.28, 0);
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

    // look at player
    const targetRot = Math.atan2(dx, dz);
    this.mesh.rotation.y = damp(this.mesh.rotation.y, targetRot, 6, dt);
    this.spin += dt * (this.elite ? 1.2 : 0.8);
    this.mesh.rotation.z = Math.sin(this.spin) * 0.12;
    this.group.position.y = Math.abs(Math.sin(this.spin * 1.6)) * (this.elite ? 0.18 : 0.08);

    // flash decay
    if (this.flash > 0) {
      this.flash = Math.max(0, this.flash - dt * 5);
      this.mat.emissive.copy(this.baseEmissive).lerp(new THREE.Color(0xffffff), this.flash);
    }

    // aura pulse
    if (this.aura.visible) {
      this.aura.material.opacity = 0.35 + Math.sin(time * 3 + this.spin) * 0.12;
      this.mesh.rotation.y += dt * 0.4;
    }

    // health bar billboard
    if (this.hpBar.visible) {
      const ratio = clamp(this.hp / this.maxHp, 0, 1);
      this.hpFill.scale.x = Math.max(0.001, ratio);
      this.hpBar.quaternion.copy(this.group.quaternion).invert().multiply(camera.quaternion);
    }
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
