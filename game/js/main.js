// Bloodmoon Survivors — main game module
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

import { RNG, clamp, damp, TAU, fmtTime } from './rng.js';
import { Audio } from './audio.js';
import { Particles, DamageNumbers, Rings, Slashes, Decals } from './fx.js';
import { World } from './world.js';
import { Player, Enemy, ENEMY_TYPES, Projectiles, Orbs, Drops } from './entities.js';
import {
  generateItem, aggregate, RARITIES, SLOT_ORDER, SLOT_META, WEAPON_KINDS,
  startingWeapon, itemPower, rollRarity, itemTooltipHTML
} from './items.js';
import { UI } from './ui.js';

const UPGRADES = [
  { id: 'rage', name: 'Ярость крови', icon: '🩸', max: 10, desc: '+12% урона', apply: (g) => { g.upg.dmgPct += 0.12; } },
  { id: 'haste', name: 'Быстрые руки', icon: '⚡', max: 8, desc: '+10% скорости атаки', apply: (g) => { g.upg.atkSpeed += 0.10; } },
  { id: 'vitality', name: 'Живучесть', icon: '❤️', max: 10, desc: '+22 к макс. здоровью', apply: (g) => { g.upg.maxHp += 22; g.hp += 22; } },
  { id: 'agility', name: 'Ловкость', icon: '🌀', max: 6, desc: '+6% скорости движения', apply: (g) => { g.upg.movePct += 0.06; } },
  { id: 'stone', name: 'Каменная кожа', icon: '🪨', max: 10, desc: '+9 брони', apply: (g) => { g.upg.armor += 9; } },
  { id: 'precision', name: 'Точность', icon: '🎯', max: 8, desc: '+4% шанса крита', apply: (g) => { g.upg.crit += 0.04; } },
  { id: 'cruelty', name: 'Жестокость', icon: '💀', max: 8, desc: '+25% крит. урона', apply: (g) => { g.upg.critDmg += 0.25; } },
  { id: 'magnet', name: 'Магнетизм', icon: '🧲', max: 5, desc: '+1.3 к радиусу подбора', apply: (g) => { g.upg.pickup += 1.3; } },
  { id: 'wisdom', name: 'Мудрость', icon: '📖', max: 6, desc: '+15% получаемого опыта', apply: (g) => { g.upg.xpGain += 0.15; } },
  { id: 'regen', name: 'Регенерация', icon: '🌿', max: 6, desc: '+0.8 HP в секунду', apply: (g) => { g.upg.regen += 0.8; } },
  { id: 'luck', name: 'Удача', icon: '🍀', max: 6, desc: '+14 удачи — лучше добыча', apply: (g) => { g.upg.luck += 14; } },
  { id: 'vortex', name: 'Вихрь', icon: '🌪️', max: 3, desc: '+1 дополнительный удар', apply: (g) => { g.upg.extraHits += 1; } },
  { id: 'leech', name: 'Кровопийца', icon: '🦇', max: 4, desc: '+3% вампиризма', apply: (g) => { g.upg.lifesteal += 0.03; } },
  { id: 'ward', name: 'Щит крови', icon: '🔷', max: 3, desc: '+30 щита, восстанавливается', apply: (g) => { g.upg.shieldMax += 30; g.shield = g.derived.shieldMax; } }
];

class Input {
  constructor() {
    this.keys = new Set();
    this.x = 0;
    this.z = 0;
    this._pressed = new Set();
    window.addEventListener('keydown', (e) => {
      if (['Tab', 'Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
      if (!this.keys.has(e.code)) this._pressed.add(e.code);
      this.keys.add(e.code);
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());
  }
  pressed(code) {
    if (this._pressed.has(code)) { this._pressed.delete(code); return true; }
    return false;
  }
  clearPressed() { this._pressed.clear(); }
  update() {
    let x = 0, z = 0;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) z -= 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) z += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) x -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) x += 1;
    const l = Math.hypot(x, z);
    this.x = l > 0 ? x / l : 0;
    this.z = l > 0 ? z / l : 0;
  }
}

class Game {
  constructor() {
    this.canvas = document.getElementById('scene');
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas, antialias: true, powerPreference: 'high-performance'
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.6));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.42;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(52, window.innerWidth / window.innerHeight, 0.5, 900);
    this.camera.position.set(0, 18, 12);
    this.camTarget = new THREE.Vector3();

    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(
      new THREE.Vector2(window.innerWidth, window.innerHeight), 0.62, 0.5, 0.85
    );
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());

    this.audio = new Audio();
    this.ui = new UI();
    this.ui.setGame(this);
    this.input = new Input();

    this.world = new World(this.scene, this.renderer);
    this.particles = new Particles(this.scene, 1600);
    this.numbers = new DamageNumbers(this.scene, 44);
    this.rings = new Rings(this.scene, 20);
    this.slashes = new Slashes(this.scene, 16);
    this.decals = new Decals(this.scene, 120);

    this.player = new Player(this.scene);
    this.enemies = [];
    for (let i = 0; i < 260; i++) this.enemies.push(new Enemy(this.scene, i));
    this.projectiles = new Projectiles(this.scene, 90);
    this.orbs = new Orbs(this.scene, 240);
    this.drops = new Drops(this.scene, 22);

    this.state = 'menu';
    this.time = 0;
    this.kills = 0;
    this.level = 1;
    this.xp = 0;
    this.xpNext = 8;
    this.hp = 150;
    this.shield = 0;
    this.inventory = [];
    this.equipment = {};
    this.upg = {};
    this.upgStacks = {};
    this.pendingLevelUps = 0;
    this.attackCd = 0;
    this.spawnAcc = 0;
    this.eliteTimer = 26;
    this.bossTimer = 150;
    this.waveTimer = 45;
    this.wave = 1;
    this.shakeAmt = 0;
    this.shakeT = 0;
    this.lastCombat = 0;
    this.delayed = [];
    this.levelCards = null;
    this.runStats = { itemsFound: 0, bestItem: null };

    this.derived = { maxHp: 150, damage: 12, attackSpeed: 1.5, moveSpeed: 5.9, armor: 0, armorReduction: 0, crit: 0.05, critDmg: 1.5, pickup: 3, regen: 0.3, xpMul: 1, luck: 0, range: 3.6, kind: WEAPON_KINDS.sword, shieldMax: 0, lifesteal: 0, extraHits: 0 };
    this.equipment = { weapon: startingWeapon() };
    this.resetUpgrades();
    this.computeDerived();
    this.hp = this.derived.maxHp;

    this.ui.show('title');
    this._bindKeys();
    window.addEventListener('resize', () => this.onResize());

    this.last = performance.now();
    this.clock = 0;
    this._loop = this._loop.bind(this);
    requestAnimationFrame(this._loop);

    if (new URLSearchParams(location.search).get('auto') === '1') {
      this.autopilot = new URLSearchParams(location.search).has('autopilot');
      setTimeout(() => this.startRun(), 300);
    }
    window.__game = this;
    this._dbg = { generateItem, RARITIES, itemPower };
  }

  resetUpgrades() {
    this.upg = {
      dmgPct: 0, atkSpeed: 0, maxHp: 0, movePct: 0, armor: 0,
      crit: 0, critDmg: 0, pickup: 0, xpGain: 0, regen: 0, luck: 0,
      extraHits: 0, lifesteal: 0, shieldMax: 0
    };
    this.upgStacks = {};
  }

  _bindKeys() {
    window.addEventListener('keydown', (e) => {
      if (e.code === 'KeyM') {
        this.audio.init();
        this.audio.setMuted(!this.audio.muted);
        this.ui.toast(this.audio.muted ? 'Звук выключен' : 'Звук включён', '#c2c8d4');
      }
      if (e.code === 'KeyI' || e.code === 'Tab') {
        if (this.state === 'playing' || this.state === 'inventory') this.toggleInventory();
      }
      if (e.code === 'Escape') {
        if (this.state === 'inventory') this.toggleInventory(false);
        else if (this.state === 'playing') this.pause();
        else if (this.state === 'paused') this.resume();
      }
      if (this.state === 'levelup' && this.levelCards) {
        if (e.code === 'Digit1') this.pickUpgrade(this.levelCards[0]);
        if (e.code === 'Digit2') this.pickUpgrade(this.levelCards[1]);
        if (e.code === 'Digit3') this.pickUpgrade(this.levelCards[2]);
      }
    });
  }

  onResize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.composer.setSize(w, h);
  }

  /* ================= run lifecycle ================= */
  startRun() {
    this.audio.init();
    this.time = 0;
    this.kills = 0;
    this.level = 1;
    this.xp = 0;
    this.xpNext = 8;
    this.pendingLevelUps = 0;
    this.attackCd = 0;
    this.spawnAcc = 0;
    this.eliteTimer = 26;
    this.bossTimer = 150;
    this.waveTimer = 45;
    this.wave = 1;
    this.shakeAmt = 0;
    this.delayed.length = 0;
    this.inventory = [];
    this.equipment = { weapon: startingWeapon() };
    this.resetUpgrades();
    this.computeDerived();
    this.hp = this.derived.maxHp;
    this.shield = 0;
    this.runStats = { itemsFound: 0, bestItem: null };

    for (const e of this.enemies) { e.active = false; e.group.visible = false; }
    this.projectiles.pool.forEach((p) => { p.active = false; p.group.visible = false; });
    this.orbs.clear();
    this.drops.clear();
    this.player.reset();
    this.player.facing = 0;

    this.camera.position.set(0, 18, 12);
    this.camTarget.set(0, 0, 0);
    this.state = 'playing';
    this.ui.show('game');
    this.ui.renderInventory();
    this.ui.toast('Кровавая луна взошла. Выживай.', '#ff5563', true);
    this.audio.startAmbience();
    this.last = performance.now();
  }

  pause() {
    if (this.state !== 'playing') return;
    this.state = 'paused';
    this.ui.showPause(this.statsRows());
    this.ui.hideTooltip();
  }

  resume() {
    if (this.state !== 'paused') return;
    this.state = 'playing';
    this.ui.show('game');
    this.last = performance.now();
  }

  toggleInventory(force) {
    const open = force === undefined ? this.state !== 'inventory' : force;
    if (open) {
      this.state = 'inventory';
      this.ui.renderInventory();
      this.ui.show('inventory');
      this.audio.ui();
    } else {
      this.state = 'playing';
      this.ui.show('game');
      this.ui.hideTooltip();
      this.last = performance.now();
    }
  }

  die() {
    this.state = 'dead';
    this.audio.death();
    this.audio.stopAmbience();
    this.ui.showDead(this.statsRows());
    this.player.group.visible = true;
  }

  statsRows() {
    return [
      ['Время', fmtTime(this.time)],
      ['Уровень', this.level],
      ['Убито', this.kills],
      ['Найдено предметов', this.runStats.itemsFound],
      ['Лучшая находка', this.runStats.bestItem ? this.runStats.bestItem.name : '—']
    ];
  }

  /* ================= stats ================= */
  computeDerived() {
    const b = aggregate(this.equipment);
    const u = this.upg;
    const w = this.equipment.weapon;
    const kind = WEAPON_KINDS[w ? w.kind : 'sword'] || WEAPON_KINDS.sword;

    const maxHp = 150 + b.maxHp + u.maxHp;
    const armor = b.armor + u.armor;
    const armorReduction = Math.min(0.72, armor / (armor + 60 + this.level * 4));
    const dmgPct = b.dmgPct + u.dmgPct;
    const atkPct = b.atkSpeed + u.atkSpeed;
    const crit = clamp(0.05 + b.crit + u.crit, 0, 0.85);
    const critDmg = 1.5 + b.critDmg + u.critDmg;
    const moveSpeed = 5.9 * (1 + b.movePct + u.movePct);
    const pickup = 3.0 + b.pickup + u.pickup;
    const regen = 0.3 + b.regen + u.regen;
    const xpMul = 1 + b.xpGain + u.xpGain;
    const luck = b.luck + u.luck;
    const damage = (w ? w.dmg : 6) * (1 + dmgPct);
    const attackSpeed = kind.spd * (1 + atkPct);

    const prevMax = this.derived ? this.derived.maxHp : maxHp;
    this.derived = {
      maxHp, armor, armorReduction, crit, critDmg, moveSpeed, pickup, regen, xpMul, luck,
      damage, attackSpeed, kind,
      range: kind.range, arc: kind.arc, proj: kind.proj || null,
      shieldMax: u.shieldMax, lifesteal: u.lifesteal, extraHits: u.extraHits
    };
    if (maxHp > prevMax) this.hp += maxHp - prevMax;
    this.hp = Math.min(this.hp, maxHp);
  }

  /* ================= items ================= */
  compareTarget(item) {
    if (item.type === 'ring') {
      const a = this.equipment.ring1;
      const c = this.equipment.ring2;
      if (!a) return c;
      if (!c) return a;
      return a.power <= c.power ? a : c;
    }
    return this.equipment[item.slot] || null;
  }

  equip(item) {
    let slot = item.slot;
    if (item.type === 'ring') {
      if (this.equipment[slot]) {
        const other = slot === 'ring1' ? 'ring2' : 'ring1';
        if (!this.equipment[other]) slot = other;
        else {
          const cur = this.equipment[slot];
          const alt = this.equipment[other];
          if (alt.power < cur.power) slot = other;
        }
      }
      item.slot = slot;
    }
    const prev = this.equipment[slot];
    this.equipment[slot] = item;
    const idx = this.inventory.indexOf(item);
    if (idx >= 0) this.inventory.splice(idx, 1);
    if (prev) this.inventory.push(prev);
    this.computeDerived();
    this.audio.ui();
    this.ui.renderStats();
  }

  unequip(slot) {
    const it = this.equipment[slot];
    if (!it) return;
    if (slot === 'weapon') {
      this.ui.toast('Нельзя остаться без оружия', '#ff6b6b');
      return;
    }
    this.equipment[slot] = null;
    this.inventory.push(it);
    this.computeDerived();
    this.audio.ui();
    this.ui.renderStats();
  }

  discard(item) {
    const idx = this.inventory.indexOf(item);
    if (idx >= 0) this.inventory.splice(idx, 1);
    this.ui.toast('Предмет выброшен', '#8b8b96');
  }

  pickupItem(item, pos) {
    this.runStats.itemsFound++;
    if (!this.runStats.bestItem || item.power > this.runStats.bestItem.power) this.runStats.bestItem = item;
    this.inventory.push(item);
    const r = RARITIES[item.rarityIdx];
    this.ui.toast(`${item.name} · ${r.name}`, r.color, item.rarityIdx >= 4);
    this.audio.pickup(item.rarityIdx);
    this.particles.burst(pos.x, 1.0, pos.z, r.hex, 26, 6, { size: 0.6, life: 0.9, gravity: -3, up: 3 });
    this.rings.spawn(pos.x, 0.2, pos.z, r.hex, 0.3, 2.6, 0.5);
    if (item.rarityIdx >= 4) {
      this.shake(0.28);
      const hex = item.rarityIdx >= 5 ? 'rgba(255,60,90,0.34)' : 'rgba(255,190,80,0.3)';
      this.ui.flashPickup(hex);
      this.rings.spawn(pos.x, 0.15, pos.z, r.hex, 0.4, 5.5, 0.7, 1);
    }
  }

  /* ================= level up ================= */
  gainXp(amount) {
    this.xp += amount * this.derived.xpMul;
    let leveled = false;
    while (this.xp >= this.xpNext) {
      this.xp -= this.xpNext;
      this.level++;
      this.xpNext = Math.round(6 + this.level * 4.6 + Math.pow(this.level, 1.5));
      this.pendingLevelUps++;
      leveled = true;
    }
    if (leveled) this.computeDerived();
    if (this.pendingLevelUps > 0 && this.state === 'playing') this.openLevelUp();
  }

  openLevelUp() {
    const available = UPGRADES.filter((u) => (this.upgStacks[u.id] || 0) < u.max);
    const pool = available.length >= 3 ? available.slice() : UPGRADES.slice();
    const shuffled = pool.sort(() => Math.random() - 0.5);
    const picks = [];
    const usedIds = new Set();
    for (let i = 0; i < shuffled.length && picks.length < 3; i++) {
      const u = shuffled[i];
      if (usedIds.has(u.id)) continue;
      usedIds.add(u.id);
      picks.push({
        ...u,
        stack: (this.upgStacks[u.id] || 0) + 1,
        maxStack: u.max
      });
    }
    while (picks.length < 3) picks.push(picks[picks.length - 1]);
    this.levelCards = picks;
    this.state = 'levelup';
    this.audio.levelup();
    this.rings.spawn(this.player.pos.x, 0.1, this.player.pos.z, 0xffc447, 0.6, 4.5, 0.8);
    this.ui.showLevelUp(this.level, picks, (card) => this.pickUpgrade(card));
    if (this.autopilot) setTimeout(() => this.pickUpgrade(picks[0]), 250);
  }

  pickUpgrade(card) {
    if (this.state !== 'levelup') return;
    this.upgStacks[card.id] = (this.upgStacks[card.id] || 0) + 1;
    card.apply(this);
    this.computeDerived();
    this.audio.ui();
    this.ui.toast(`Благословение: ${card.name}`, '#d8b45a');
    this.pendingLevelUps = Math.max(0, this.pendingLevelUps - 1);
    if (this.pendingLevelUps > 0) {
      this.openLevelUp();
    } else {
      this.state = 'playing';
      this.ui.show('game');
      this.ui.renderStats();
      this.last = performance.now();
    }
  }

  /* ================= combat ================= */
  nearestEnemy(x, z, maxDist) {
    let best = null;
    let bestD = maxDist * maxDist;
    for (const e of this.enemies) {
      if (!e.active) continue;
      const dx = e.pos.x - x;
      const dz = e.pos.z - z;
      const d = dx * dx + dz * dz;
      if (d < bestD) { bestD = d; best = e; }
    }
    return best;
  }

  enemyAt(x, z, radius) {
    let best = null;
    let bestD = radius * radius;
    for (const e of this.enemies) {
      if (!e.active) continue;
      const dx = e.pos.x - x;
      const dz = e.pos.z - z;
      const rr = radius + e.radius;
      const d = dx * dx + dz * dz;
      if (d < rr * rr && d < bestD) { bestD = d; best = e; }
    }
    return best;
  }

  shake(amount) {
    this.shakeAmt = Math.max(this.shakeAmt, amount);
  }

  tryAttack() {
    if (this.attackCd > 0) return;
    const d = this.derived;
    const kind = d.kind;
    const range = d.range;
    const target = this.nearestEnemy(this.player.pos.x, this.player.pos.z, range * 1.15);
    if (!target) return;

    this.attackCd = 1 / Math.max(0.2, d.attackSpeed);
    this.player.attackAnim = 1;
    this.audio.swing(kind.dmg > 1.4);

    const px = this.player.pos.x;
    const pz = this.player.pos.z;
    const angle = Math.atan2(target.pos.x - px, target.pos.z - pz);
    this.player.facing = angle;

    if (d.proj) {
      const count = 1 + (d.extraHits > 0 && d.proj === 'arrow' ? d.extraHits : 0);
      for (let i = 0; i < count; i++) {
        const spread = (i - (count - 1) / 2) * 0.14;
        const a = angle + spread;
        const speed = kind.pspeed || 26;
        this.projectiles.spawn({
          pos: new THREE.Vector3(px + Math.sin(a) * 0.5, 1.05, pz + Math.cos(a) * 0.5),
          vel: new THREE.Vector3(Math.sin(a) * speed, 0, Math.cos(a) * speed),
          dmg: d.damage,
          pierce: d.proj === 'arrow' ? 1 : 0,
          life: 2.2,
          kind: d.proj,
          homing: !!kind.homing,
          aoe: kind.aoe || 0,
          color: d.proj === 'arrow' ? 0xffd08a : 0x8ad0ff,
          radius: d.proj === 'arrow' ? 0.3 : 0.45
        });
      }
    } else {
      this.meleeStrike(angle, 1);
      if (d.extraHits > 0) {
        for (let i = 1; i <= d.extraHits; i++) {
          this.delayed.push({ t: 0.12 * i, fn: () => this.meleeStrike(angle, 0.75) });
        }
      }
    }
  }

  meleeStrike(angle, mult) {
    const d = this.derived;
    const px = this.player.pos.x;
    const pz = this.player.pos.z;
    const arc = (d.arc * Math.PI) / 180;
    const color = d.kind === 'hammer' ? 0xffb04a : d.kind === 'scythe' ? 0xb45cff : 0xffe0b0;

    this.slashes.spawn(px, pz, angle, d.range * 0.92, d.arc, color, 0.24);
    if (d.arc >= 300) {
      this.rings.spawn(px, 0.35, pz, color, 0.4, d.range * 1.05, 0.35);
      this.shake(0.12);
    }

    let hits = 0;
    for (const e of this.enemies) {
      if (!e.active) continue;
      const dx = e.pos.x - px;
      const dz = e.pos.z - pz;
      const dist = Math.hypot(dx, dz);
      if (dist > d.range + e.radius) continue;
      if (d.arc < 360) {
        let a = Math.atan2(dx, dz) - angle;
        while (a > Math.PI) a -= TAU;
        while (a < -Math.PI) a += TAU;
        if (Math.abs(a) > arc / 2) continue;
      }
      this.hitEnemy(e, d.damage * mult);
      hits++;
      if (hits > 26) break;
    }
    if (hits > 0) this.audio.hit(false);
  }

  hitEnemy(enemy, baseDmg) {
    const d = this.derived;
    const crit = Math.random() < d.crit;
    const dmg = baseDmg * (crit ? d.critDmg : 1) * (0.92 + Math.random() * 0.16);
    const dead = enemy.damage(dmg);

    this.numbers.show(
      enemy.pos.x, 1.4 + enemy.radius * 0.8, enemy.pos.z,
      String(Math.round(dmg)), crit ? '#ffd23f' : '#ffe9d6', crit
    );
    this.particles.burst(enemy.pos.x, 1.0 + enemy.radius * 0.5, enemy.pos.z,
      crit ? 0xffc447 : 0xff6a4a, crit ? 12 : 6, 4.5, { size: 0.35, life: 0.4, gravity: -6, up: 2 });
    if (crit) this.audio.hit(true);

    if (d.lifesteal > 0) {
      this.hp = Math.min(d.maxHp, this.hp + dmg * d.lifesteal);
    }
    if (dead) this.onEnemyKilled(enemy);
  }

  onEnemyKilled(enemy) {
    this.kills++;
    const t = ENEMY_TYPES[enemy.typeKey];
    this.audio.kill();

    this.particles.burst(enemy.pos.x, 0.9, enemy.pos.z, t.color, enemy.elite ? 26 : 12, 5, { size: 0.45, life: 0.7, gravity: -7, up: 3 });
    this.decals.spawn(enemy.pos.x, enemy.pos.z, enemy.elite ? 1.6 : 0.9);
    if (enemy.elite || enemy.boss) {
      this.rings.spawn(enemy.pos.x, 0.3, enemy.pos.z, enemy.boss ? 0xff1020 : 0xff5522, 0.5, 6, 0.6);
      this.shake(enemy.boss ? 0.6 : 0.3);
    }

    // xp
    const orbCount = enemy.boss ? 6 : enemy.elite ? 3 : 1;
    const per = Math.max(1, Math.round(enemy.xp / orbCount));
    for (let i = 0; i < orbCount; i++) {
      this.orbs.spawn(enemy.pos.x + (Math.random() - 0.5) * 0.8, enemy.pos.z + (Math.random() - 0.5) * 0.8, per);
    }

    // loot
    const luck = this.derived.luck;
    let chance = 0.042 + luck * 0.0006;
    if (enemy.elite) chance = 1;
    if (enemy.boss) chance = 1;
    if (Math.random() < chance) {
      const ilvl = Math.max(1, Math.round(this.level * 0.85 + this.time / 30));
      const item = generateItem(ilvl, luck);
      this.drops.spawn(enemy.pos.x, enemy.pos.z, item, RARITIES[item.rarityIdx].hex);
      if (enemy.boss) {
        for (let i = 0; i < 2; i++) {
          const extra = generateItem(ilvl + 2, luck + 25);
          this.drops.spawn(enemy.pos.x + (Math.random() - 0.5) * 3, enemy.pos.z + (Math.random() - 0.5) * 3, extra, RARITIES[extra.rarityIdx].hex);
        }
      }
    }
    if (Math.random() < 0.016) this.drops.spawnPotion(enemy.pos.x, enemy.pos.z);

    enemy.kill();
  }

  damagePlayer(amount) {
    if (this.state !== 'playing') return;
    if (this.player.invuln > 0) return;
    const d = this.derived;
    let dmg = amount * (1 - d.armorReduction);
    if (this.shield > 0) {
      const absorbed = Math.min(this.shield, dmg);
      this.shield -= absorbed;
      dmg -= absorbed;
      this.particles.burst(this.player.pos.x, 1.2, this.player.pos.z, 0x6fc8ff, 8, 4, { size: 0.4, life: 0.4 });
    }
    this.hp -= dmg;
    this.player.invuln = 0.35;
    this.lastCombat = this.time;
    this.ui.flashDamage();
    this.audio.hurt();
    this.shake(0.35);
    if (this.hp <= 0) {
      this.hp = 0;
      this.die();
    }
  }

  /* ================= spawning ================= */
  spawnEnemy(typeKey, elite = false, boss = false, atAngle = null, atDist = null) {
    const e = this.enemies.find((x) => !x.active);
    if (!e) return null;
    const minutes = this.time / 60;
    const hpMul = 1 + 0.85 * minutes + 0.09 * minutes * minutes;
    const dmgMul = 1 + 0.28 * minutes;
    const a = atAngle !== null ? atAngle : Math.random() * TAU;
    const dist = atDist !== null ? atDist : 26 + Math.random() * 9;
    const x = this.player.pos.x + Math.cos(a) * dist;
    const z = this.player.pos.z + Math.sin(a) * dist;
    e.spawn(x, z, typeKey, hpMul, dmgMul, elite, boss);
    return e;
  }

  pickEnemyType() {
    const t = this.time;
    const list = [{ k: 'ghoul', w: 100 }];
    if (t > 25) list.push({ k: 'runner', w: 55 + Math.min(60, t * 0.25) });
    if (t > 80) list.push({ k: 'shade', w: 45 + Math.min(50, t * 0.15) });
    if (t > 140) list.push({ k: 'brute', w: 26 + Math.min(40, t * 0.08) });
    if (t > 200) list.push({ k: 'spitter', w: 30 + Math.min(30, t * 0.06) });
    let total = 0;
    for (const it of list) total += it.w;
    let r = Math.random() * total;
    for (const it of list) {
      r -= it.w;
      if (r <= 0) return it.k;
    }
    return 'ghoul';
  }

  updateSpawning(dt) {
    const minutes = this.time / 60;
    const rate = 0.8 + minutes * 0.92;
    const maxAlive = Math.min(250, 40 + minutes * 24);
    let alive = 0;
    for (const e of this.enemies) if (e.active) alive++;

    this.spawnAcc += rate * dt;
    while (this.spawnAcc >= 1) {
      this.spawnAcc -= 1;
      if (alive >= maxAlive) break;
      this.spawnEnemy(this.pickEnemyType());
      alive++;
    }

    // elites
    this.eliteTimer -= dt;
    if (this.eliteTimer <= 0) {
      this.eliteTimer = Math.max(18, 40 - minutes * 1.2);
      const e = this.spawnEnemy(this.pickEnemyType(), true);
      if (e) this.ui.toast('Элита приближается', '#ff7a3a');
    }

    // bosses
    this.bossTimer -= dt;
    if (this.bossTimer <= 0) {
      this.bossTimer = 210;
      const e = this.spawnEnemy(Math.random() < 0.5 ? 'brute' : 'shade', false, true);
      if (e) {
        this.ui.toast('ПОРОЖДЕНИЕ ЛУНЫ', '#ff2f5e', true);
        this.shake(0.5);
      }
    }

    // waves
    this.waveTimer -= dt;
    if (this.waveTimer <= 0) {
      this.waveTimer = 45;
      this.wave++;
      const count = 8 + this.wave * 3;
      const base = Math.random() * TAU;
      for (let i = 0; i < count; i++) {
        const a = base + (i / count) * TAU * 0.5;
        this.spawnEnemy(this.pickEnemyType(), false, false, a, 22 + Math.random() * 4);
      }
      this.ui.toast(`Волна ${this.wave}`, '#ff9a3a', true);
      this.audio.levelup();
    }
  }

  /* ================= update ================= */
  update(dt) {
    this.time += dt;
    this.input.update();

    // dash
    if (this.input.pressed('Space') || this.input.keys.has('ShiftLeft') || this.input.keys.has('ShiftRight')) {
      if (this.player.tryDash({ x: this.input.x, z: this.input.z })) {
        this.audio.dash();
        this.rings.spawn(this.player.pos.x, 0.5, this.player.pos.z, 0x6fc8ff, 0.4, 2.2, 0.35);
      }
    }

    if (this.autopilot) {
      this._autoT = (this._autoT || 0) - dt;
      if (this._autoT <= 0) {
        this._autoT = 1.6 + Math.random() * 2.2;
        const a = Math.random() * TAU;
        this._autoDir = { x: Math.cos(a), z: Math.sin(a) };
      }
      this.input.x = this._autoDir.x;
      this.input.z = this._autoDir.z;
    }

    this.player.update(dt, { x: this.input.x, z: this.input.z }, this.derived, this.clock);

    // regen
    if (this.derived.regen > 0) this.hp = Math.min(this.derived.maxHp, this.hp + this.derived.regen * dt);
    // shield regen
    if (this.derived.shieldMax > 0 && this.time - this.lastCombat > 4) {
      this.shield = Math.min(this.derived.shieldMax, this.shield + 6 * dt);
    }

    // attacks
    this.attackCd -= dt;
    this.tryAttack();

    // delayed strikes
    for (let i = this.delayed.length - 1; i >= 0; i--) {
      this.delayed[i].t -= dt;
      if (this.delayed[i].t <= 0) {
        const fn = this.delayed[i].fn;
        this.delayed.splice(i, 1);
        fn();
      }
    }

    // enemies
    for (const e of this.enemies) {
      if (!e.active) continue;
      e.update(dt, this.player, this.enemies, this.camera, this.clock);

      const dx = this.player.pos.x - e.pos.x;
      const dz = this.player.pos.z - e.pos.z;
      const dist = Math.hypot(dx, dz);

      // recycle enemies left far behind
      if (dist > 78) { e.kill(); continue; }

      if (dist < e.radius + this.player.radius + 0.18 && e.atkCd <= 0) {
        e.atkCd = 0.85;
        this.damagePlayer(e.dmg);
      }

      // ranged attack
      const t = ENEMY_TYPES[e.typeKey];
      if (t.ranged) {
        e.rangedCd -= dt;
        if (e.rangedCd <= 0 && dist < 11 && dist > 2) {
          e.rangedCd = 2.6 + Math.random();
          const a = Math.atan2(dx, dz);
          this.projectiles.spawn({
            pos: new THREE.Vector3(e.pos.x + Math.sin(a) * 0.6, 0.9, e.pos.z + Math.cos(a) * 0.6),
            vel: new THREE.Vector3(Math.sin(a) * 11, 0, Math.cos(a) * 11),
            dmg: e.dmg * 0.8, life: 3, kind: 'enemy', owner: 'enemy', radius: 0.4
          });
        }
      }
    }

    this.updateProjectiles(dt);
    this.orbs.update(dt, this.player, this.derived.pickup, (v) => {
      this.gainXp(v);
      this.audio.xp();
    });
    this.drops.update(dt, this.player,
      (item, pos) => this.pickupItem(item, pos),
      () => {
        this.hp = Math.min(this.derived.maxHp, this.hp + this.derived.maxHp * 0.3);
        this.ui.toast('Зелье: +30% здоровья', '#ff5b7a');
        this.audio.pickup(2);
        this.rings.spawn(this.player.pos.x, 0.3, this.player.pos.z, 0xff3b5c, 0.4, 2.4, 0.45);
      }
    );

    this.updateSpawning(dt);
    this.particles.update(dt);
    this.numbers.update(dt);
    this.rings.update(dt);
    this.slashes.update(dt);

    // camera
    this.updateCamera(dt);
    this.world.update(dt, this.player.pos, this.camera);

    this.ui.updateHUD({
      hp: this.hp, maxHp: this.derived.maxHp, shield: this.shield,
      xp: this.xp, xpNext: this.xpNext, level: this.level,
      time: this.time, kills: this.kills, dashCd: this.player.dashCd
    });
    this.input.clearPressed();
  }

  updateProjectiles(dt) {
    this.projectiles.update(dt, this.particles, 0xffd08a);

    for (const p of this.projectiles.pool) {
      if (!p.active) continue;

      // homing
      if (p.homing && p.owner === 'player') {
        const target = this.nearestEnemy(p.pos.x, p.pos.z, 14);
        if (target) {
          const a = Math.atan2(target.pos.x - p.pos.x, target.pos.z - p.pos.z);
          const speed = p.vel.length();
          const ca = Math.atan2(p.vel.x, p.vel.z);
          let d = a - ca;
          while (d > Math.PI) d -= TAU;
          while (d < -Math.PI) d += TAU;
          const na = ca + clamp(d, -6 * dt, 6 * dt);
          p.vel.set(Math.sin(na) * speed, 0, Math.cos(na) * speed);
        }
      }

      if (p.owner === 'enemy') {
        const dx = p.pos.x - this.player.pos.x;
        const dz = p.pos.z - this.player.pos.z;
        if (dx * dx + dz * dz < 0.75) {
          this.damagePlayer(p.dmg);
          this.particles.burst(p.pos.x, 1, p.pos.z, 0x7dff9a, 8, 4, { size: 0.35, life: 0.4 });
          this.projectiles.release(p);
        }
        continue;
      }

      for (const e of this.enemies) {
        if (!e.active) continue;
        if (p.hit.has(e.index)) continue;
        const dx = e.pos.x - p.pos.x;
        const dz = e.pos.z - p.pos.z;
        const rr = e.radius + p.radius;
        if (dx * dx + dz * dz < rr * rr) {
          p.hit.add(e.index);
          this.hitEnemy(e, p.dmg);
          if (p.aoe > 0) {
            this.rings.spawn(p.pos.x, 0.4, p.pos.z, 0x8ad0ff, 0.3, p.aoe * 2, 0.35);
            this.particles.burst(p.pos.x, 0.8, p.pos.z, 0x8ad0ff, 16, 6, { size: 0.5, life: 0.5 });
            for (const o of this.enemies) {
              if (!o.active || o === e) continue;
              const ox = o.pos.x - p.pos.x;
              const oz = o.pos.z - p.pos.z;
              if (ox * ox + oz * oz < p.aoe * p.aoe) this.hitEnemy(o, p.dmg * 0.7);
            }
            this.projectiles.release(p);
            break;
          }
          if (p.pierce <= 0) {
            this.projectiles.release(p);
            break;
          }
          p.pierce--;
        }
      }
    }
  }

  updateCamera(dt) {
    const px = this.player.pos.x;
    const pz = this.player.pos.z;
    const targetX = px;
    const targetZ = pz + 1.2;

    this.camTarget.x = damp(this.camTarget.x, targetX, 7, dt);
    this.camTarget.z = damp(this.camTarget.z, targetZ, 7, dt);

    if (this.shakeAmt > 0) {
      this.shakeAmt = Math.max(0, this.shakeAmt - dt * 2.2);
      this.shakeT += dt * 40;
    }
    const sx = Math.sin(this.shakeT) * this.shakeAmt * 0.9;
    const sy = Math.cos(this.shakeT * 1.3) * this.shakeAmt * 0.7;

    this.camera.position.x = this.camTarget.x + sx;
    this.camera.position.y = 18 + sy;
    this.camera.position.z = this.camTarget.z + 12;
    this.camera.lookAt(this.camTarget.x, 1.1, this.camTarget.z - 1.5);
  }

  updateMenu(dt) {
    this.clock += dt;
    const a = this.clock * 0.08;
    this.camera.position.set(Math.sin(a) * 9, 8.5, Math.cos(a) * 9 + 3);
    this.camera.lookAt(0, 1.3, 0);
    this.player.update(dt, { x: 0, z: 0 }, this.derived, this.clock);
    this.world.update(dt, this.player.pos, this.camera);
    this.particles.update(dt);
    this.rings.update(dt);
    this.numbers.update(dt);
  }

  _loop(now) {
    requestAnimationFrame(this._loop);
    let dt = (now - this.last) / 1000;
    this.last = now;
    if (!isFinite(dt)) dt = 0;
    dt = clamp(dt, 0, 0.05);
    this.clock += dt;

    if (this.state === 'playing') {
      this.update(dt);
    } else if (this.state === 'menu') {
      this.updateMenu(dt);
    } else {
      // frozen world, but keep gentle ambience alive
      this.particles.update(dt * 0.35);
      this.world.update(dt * 0.2, this.player.pos, this.camera);
      if (this.state === 'dead') this.updateCamera(dt);
    }

    this.composer.render();
  }
}

window.addEventListener('error', (e) => {
  console.error(e.error || e.message);
  const d = document.createElement('div');
  d.style.cssText = 'position:fixed;left:0;bottom:0;right:0;padding:12px;background:#300;color:#f88;font:12px monospace;z-index:999;white-space:pre-wrap';
  d.textContent = 'Ошибка: ' + (e.message || e.error);
  document.body.appendChild(d);
});

new Game();
