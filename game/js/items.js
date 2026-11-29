// RPG item system: rarities, slots, bases, affixes, generation, aggregation.
import { RNG } from './rng.js';

export const RARITIES = [
  { id: 'common',    name: 'Обычный',     color: '#c2c8d4', hex: 0xc2c8d4, weight: 46,   affixes: 0, mult: 1.00, beam: 0.35 },
  { id: 'uncommon',  name: 'Необычный',   color: '#57d96b', hex: 0x57d96b, weight: 25,   affixes: 1, mult: 1.18, beam: 0.55 },
  { id: 'rare',      name: 'Редкий',      color: '#3f9cff', hex: 0x3f9cff, weight: 14,   affixes: 2, mult: 1.40, beam: 0.75 },
  { id: 'epic',      name: 'Эпический',   color: '#b45cff', hex: 0xb45cff, weight: 7,    affixes: 3, mult: 1.68, beam: 1.00 },
  { id: 'legendary', name: 'Легендарный', color: '#ffa02e', hex: 0xffa02e, weight: 2.6,  affixes: 4, mult: 2.05, beam: 1.35 },
  { id: 'mythic',    name: 'Мифический',  color: '#ff2f5e', hex: 0xff2f5e, weight: 0.7,  affixes: 5, mult: 2.55, beam: 1.75 }
];

export const SLOT_ORDER = ['weapon', 'offhand', 'helmet', 'chest', 'legs', 'boots', 'gloves', 'ring1', 'ring2', 'amulet', 'artifact'];

export const SLOT_META = {
  weapon:   { name: 'Оружие',    icon: '⚔️', type: 'weapon' },
  offhand:  { name: 'Щит',       icon: '🛡️', type: 'offhand' },
  helmet:   { name: 'Шлем',      icon: '⛑️', type: 'helmet' },
  chest:    { name: 'Броня',     icon: '🧥', type: 'chest' },
  legs:     { name: 'Штаны',     icon: '👖', type: 'legs' },
  boots:    { name: 'Сапоги',    icon: '🥾', type: 'boots' },
  gloves:   { name: 'Перчатки',  icon: '🧤', type: 'gloves' },
  ring1:    { name: 'Кольцо',    icon: '💍', type: 'ring' },
  ring2:    { name: 'Кольцо',    icon: '💍', type: 'ring' },
  amulet:   { name: 'Амулет',    icon: '📿', type: 'amulet' },
  artifact: { name: 'Артефакт',  icon: '🔮', type: 'artifact' }
};

export const WEAPON_KINDS = {
  sword:  { label: 'Клинок',  dmg: 1.00, spd: 1.55, range: 3.6, arc: 105, hits: 1 },
  axe:    { label: 'Топор',   dmg: 1.50, spd: 1.00, range: 3.4, arc: 155, hits: 1 },
  hammer: { label: 'Молот',   dmg: 2.05, spd: 0.70, range: 3.2, arc: 360, hits: 1, slam: true },
  spear:  { label: 'Копьё',   dmg: 1.30, spd: 1.20, range: 4.9, arc: 32,  hits: 1 },
  scythe: { label: 'Серп',    dmg: 1.22, spd: 0.95, range: 3.3, arc: 360, hits: 1 },
  bow:    { label: 'Лук',     dmg: 1.00, spd: 1.45, range: 12,  arc: 0,   hits: 1, proj: 'arrow', pspeed: 30 },
  staff:  { label: 'Посох',   dmg: 1.60, spd: 0.85, range: 11,  arc: 0,   hits: 1, proj: 'orb', pspeed: 16, homing: true, aoe: 2.4 },
  dagger: { label: 'Кинжал',  dmg: 0.62, spd: 2.30, range: 2.9, arc: 80,  hits: 2 }
};

const BASES = {
  weapon: [
    { name: 'Клинок', g: 'm', kind: 'sword' },
    { name: 'Топор', g: 'm', kind: 'axe' },
    { name: 'Молот', g: 'm', kind: 'hammer' },
    { name: 'Копьё', g: 'n', kind: 'spear' },
    { name: 'Серп', g: 'm', kind: 'scythe' },
    { name: 'Лук', g: 'm', kind: 'bow' },
    { name: 'Посох', g: 'm', kind: 'staff' },
    { name: 'Кинжал', g: 'm', kind: 'dagger' }
  ],
  offhand: [
    { name: 'Круглый щит', g: 'm', armor: 1.30 },
    { name: 'Башенный щит', g: 'm', armor: 1.85 },
    { name: 'Рунный щит', g: 'm', armor: 1.55 },
    { name: 'Щит-череп', g: 'm', armor: 1.45 }
  ],
  helmet: [
    { name: 'Капюшон', g: 'm', armor: 0.75 },
    { name: 'Шлем', g: 'm', armor: 1.05 },
    { name: 'Корона', g: 'f', armor: 0.85 },
    { name: 'Маска', g: 'f', armor: 0.80 }
  ],
  chest: [
    { name: 'Кираса', g: 'f', armor: 1.60 },
    { name: 'Кольчуга', g: 'f', armor: 1.45 },
    { name: 'Мантия', g: 'f', armor: 1.15 },
    { name: 'Панцирь', g: 'm', armor: 1.75 }
  ],
  legs: [
    { name: 'Поножи', g: 'p', armor: 1.05 },
    { name: 'Штаны', g: 'p', armor: 0.95 },
    { name: 'Набедренники', g: 'p', armor: 1.15 }
  ],
  boots: [
    { name: 'Сапоги', g: 'p', armor: 0.60 },
    { name: 'Ботинки', g: 'p', armor: 0.50 },
    { name: 'Обмотки', g: 'p', armor: 0.40 }
  ],
  gloves: [
    { name: 'Перчатки', g: 'p', armor: 0.50 },
    { name: 'Рукавицы', g: 'p', armor: 0.60 },
    { name: 'Наручи', g: 'p', armor: 0.70 }
  ],
  ring: [
    { name: 'Кольцо', g: 'n', armor: 0 },
    { name: 'Перстень', g: 'm', armor: 0 },
    { name: 'Печатка', g: 'f', armor: 0 }
  ],
  amulet: [
    { name: 'Амулет', g: 'm', armor: 0 },
    { name: 'Ожерелье', g: 'n', armor: 0 },
    { name: 'Талисман', g: 'm', armor: 0 }
  ],
  artifact: [
    { name: 'Реликвия', g: 'f', armor: 0 },
    { name: 'Идол', g: 'm', armor: 0 },
    { name: 'Сердце бездны', g: 'n', armor: 0 },
    { name: 'Око луны', g: 'n', armor: 0 }
  ]
};

// [m, f, n, p]
const PREFIXES = {
  common: [],
  uncommon: [
    ['Закалённый', 'Закалённая', 'Закалённое', 'Закалённые'],
    ['Крепкий', 'Крепкая', 'Крепкое', 'Крепкие'],
    ['Отточенный', 'Отточенная', 'Отточенное', 'Отточенные'],
    ['Тяжёлый', 'Тяжёлая', 'Тяжёлое', 'Тяжёлые']
  ],
  rare: [
    ['Рунный', 'Рунная', 'Рунное', 'Рунные'],
    ['Лунный', 'Лунная', 'Лунное', 'Лунные'],
    ['Кровавый', 'Кровавая', 'Кровавое', 'Кровавые'],
    ['Стальной', 'Стальная', 'Стальное', 'Стальные'],
    ['Серебряный', 'Серебряная', 'Серебряное', 'Серебряные']
  ],
  epic: [
    ['Проклятый', 'Проклятая', 'Проклятое', 'Проклятые'],
    ['Древний', 'Древняя', 'Древнее', 'Древние'],
    ['Призрачный', 'Призрачная', 'Призрачное', 'Призрачные'],
    ['Костяной', 'Костяная', 'Костяное', 'Костяные']
  ],
  legendary: [
    ['Багровый', 'Багровая', 'Багровое', 'Багровые'],
    ['Королевский', 'Королевская', 'Королевское', 'Королевские'],
    ['Драконий', 'Драконья', 'Драконье', 'Драконьи']
  ],
  mythic: [
    ['Божественный', 'Божественная', 'Божественное', 'Божественные'],
    ['Забвенный', 'Забвенная', 'Забвенное', 'Забвенные'],
    ['Мифический', 'Мифическая', 'Мифическое', 'Мифические']
  ]
};

const SUFFIXES = [
  'Павшего Короля', 'Кровавой Луны', 'Бездны', 'Первого Убийцы',
  'Старого Бога', 'Тихой Смерти', 'Пепельного Трона', 'Последней Ночи'
];

const AFFIXES = [
  { key: 'dmgPct',   label: 'к урону',              min: 0.04,  max: 0.09, per: 0.0035, pct: true,  w: 100 },
  { key: 'atkSpeed', label: 'к скорости атаки',     min: 0.03,  max: 0.07, per: 0.0022, pct: true,  w: 90 },
  { key: 'maxHp',    label: 'к здоровью',           min: 12,    max: 26,   per: 3.4,    pct: false, w: 95 },
  { key: 'armor',    label: 'к броне',              min: 4,     max: 9,    per: 1.15,   pct: false, w: 85 },
  { key: 'movePct',  label: 'к скорости',           min: 0.02,  max: 0.05, per: 0.0009, pct: true,  w: 55 },
  { key: 'crit',     label: 'шанс крита',           min: 0.015, max: 0.04, per: 0.0007, pct: true,  w: 70 },
  { key: 'critDmg',  label: 'к крит. урону',        min: 0.08,  max: 0.20, per: 0.006,  pct: true,  w: 60 },
  { key: 'pickup',   label: 'к радиусу подбора',    min: 0.4,   max: 1.0,  per: 0.035,  pct: false, w: 45 },
  { key: 'xpGain',   label: 'к опыту',              min: 0.05,  max: 0.11, per: 0.0025, pct: true,  w: 50 },
  { key: 'regen',    label: 'HP/сек',               min: 0.2,   max: 0.6,  per: 0.022,  pct: false, w: 55 },
  { key: 'luck',     label: 'к удаче',              min: 5,     max: 12,   per: 0.45,   pct: false, w: 40 }
];

const rng = new RNG(Date.now() ^ 0x9e3779b9);
let uidCounter = 1;

export function rollRarity(luck = 0) {
  const list = RARITIES.map((r, i) => ({ r, i }));
  return rng.weighted(list, ({ r, i }) => r.weight * (i === 0 ? 1 : 1 + luck * 0.022 * i)).r;
}

export function rollSlotType() {
  const types = ['weapon', 'offhand', 'helmet', 'chest', 'legs', 'boots', 'gloves', 'ring', 'amulet', 'artifact'];
  return rng.pick(types);
}

function rollAffix(ilvl, rarityMult) {
  const a = rng.weighted(AFFIXES, (x) => x.w);
  let v = rng.range(a.min, a.max) + a.per * (ilvl - 1);
  v *= 0.85 + 0.15 * rarityMult;
  if (a.pct) v = Math.round(v * 1000) / 1000;
  else v = Math.round(v * 10) / 10;
  return { key: a.key, value: v, label: a.label, pct: a.pct };
}

export function affixText(af) {
  const pct = af.pct ? Math.round(af.value * 100) : af.value;
  if (af.key === 'crit') return `+${pct}% шанс крита`;
  if (af.key === 'critDmg') return `+${pct}% крит. урон`;
  if (af.key === 'xpGain') return `+${pct}% к опыту`;
  if (af.key === 'movePct') return `+${pct}% к скорости`;
  if (af.key === 'atkSpeed') return `+${pct}% к скорости атаки`;
  if (af.key === 'dmgPct') return `+${pct}% к урону`;
  if (af.key === 'maxHp') return `+${Math.round(af.value)} к здоровью`;
  if (af.key === 'armor') return `+${Math.round(af.value)} к броне`;
  if (af.key === 'pickup') return `+${af.value.toFixed(1)} к радиусу подбора`;
  if (af.key === 'regen') return `+${af.value.toFixed(1)} HP/сек`;
  if (af.key === 'luck') return `+${Math.round(af.value)} к удаче`;
  return `+${af.value} ${af.label}`;
}

export function generateItem(ilvl, luck = 0, forceSlotType = null, forceRarity = null) {
  const type = forceSlotType || rollSlotType();
  const rarity = forceRarity || rollRarity(luck);
  const rIdx = RARITIES.indexOf(rarity);
  const bases = BASES[type];
  const base = rng.pick(bases);

  const item = {
    uid: uidCounter++,
    type,
    slot: type === 'ring' ? (rng.chance(0.5) ? 'ring1' : 'ring2') : type,
    baseName: base.name,
    gender: base.g,
    rarityId: rarity.id,
    rarityIdx: rIdx,
    rarityName: rarity.name,
    color: rarity.color,
    ilvl,
    kind: base.kind || null,
    dmg: 0,
    armor: 0,
    affixes: [],
    power: 0
  };

  if (type === 'weapon') {
    const kind = WEAPON_KINDS[base.kind];
    item.dmg = Math.round(11 * kind.dmg * (1 + (ilvl - 1) * 0.155) * rarity.mult);
  } else {
    const armorBase = base.armor || 0;
    item.armor = Math.round(armorBase * 9 * (1 + (ilvl - 1) * 0.14) * rarity.mult);
    if (type === 'ring' || type === 'amulet' || type === 'artifact') {
      // jewelry implicit: small bonus
      const implicitPool = ['maxHp', 'crit', 'dmgPct', 'movePct', 'regen'];
      const k = rng.pick(implicitPool);
      if (k === 'maxHp') item.armor = 0, item.implicitHp = Math.round(8 * (1 + (ilvl - 1) * 0.2) * rarity.mult);
      else if (k === 'crit') item.implicitCrit = Math.round(0.01 * (1 + (ilvl - 1) * 0.05) * rarity.mult * 1000) / 1000;
      else if (k === 'dmgPct') item.implicitDmg = Math.round(0.03 * rarity.mult * 1000) / 1000;
      else if (k === 'movePct') item.implicitMove = Math.round(0.015 * rarity.mult * 1000) / 1000;
      else item.implicitRegen = Math.round(0.15 * rarity.mult * 10) / 10;
    }
  }

  // affixes
  const used = new Set();
  const n = rarity.affixes;
  for (let i = 0; i < n; i++) {
    let af = null, guard = 0;
    do {
      af = rollAffix(ilvl, rarity.mult);
      guard++;
    } while (used.has(af.key) && guard < 30);
    used.add(af.key);
    item.affixes.push(af);
  }

  // name
  const prefixList = PREFIXES[rarity.id] || [];
  let name = base.name;
  if (prefixList.length) {
    const p = rng.pick(prefixList);
    const gi = base.g === 'm' ? 0 : base.g === 'f' ? 1 : base.g === 'n' ? 2 : 3;
    name = p[gi] + ' ' + name.toLowerCase();
    name = name.charAt(0).toUpperCase() + name.slice(1);
  }
  if (rIdx >= 4 && rng.chance(0.75)) {
    name += ' ' + rng.pick(SUFFIXES);
  }
  item.name = name;

  item.power = itemPower(item);
  return item;
}

export function itemPower(item) {
  let p = 0;
  if (item.dmg) p += item.dmg * 3.2;
  if (item.armor) p += item.armor * 2.0;
  if (item.implicitHp) p += item.implicitHp * 0.9;
  if (item.implicitCrit) p += item.implicitCrit * 260;
  if (item.implicitDmg) p += item.implicitDmg * 420;
  if (item.implicitMove) p += item.implicitMove * 300;
  if (item.implicitRegen) p += item.implicitRegen * 40;
  for (const af of item.affixes) {
    switch (af.key) {
      case 'dmgPct': p += af.value * 420; break;
      case 'atkSpeed': p += af.value * 480; break;
      case 'maxHp': p += af.value * 0.9; break;
      case 'armor': p += af.value * 2.0; break;
      case 'movePct': p += af.value * 300; break;
      case 'crit': p += af.value * 300; break;
      case 'critDmg': p += af.value * 55; break;
      case 'pickup': p += af.value * 14; break;
      case 'xpGain': p += af.value * 120; break;
      case 'regen': p += af.value * 40; break;
      case 'luck': p += af.value * 3.2; break;
    }
  }
  return Math.round(p);
}

export function emptyStats() {
  return {
    dmgPct: 0, atkSpeed: 0, maxHp: 0, armor: 0, movePct: 0,
    crit: 0, critDmg: 0, pickup: 0, xpGain: 0, regen: 0, luck: 0
  };
}

export function aggregate(equipment) {
  const s = emptyStats();
  for (const slot of SLOT_ORDER) {
    const it = equipment[slot];
    if (!it) continue;
    if (it.armor) s.armor += it.armor;
    if (it.implicitHp) s.maxHp += it.implicitHp;
    if (it.implicitCrit) s.crit += it.implicitCrit;
    if (it.implicitDmg) s.dmgPct += it.implicitDmg;
    if (it.implicitMove) s.movePct += it.implicitMove;
    if (it.implicitRegen) s.regen += it.implicitRegen;
    for (const af of it.affixes) {
      if (s[af.key] === undefined) continue;
      s[af.key] += af.value;
    }
  }
  return s;
}

export function implicitText(item) {
  const out = [];
  if (item.dmg) {
    const k = WEAPON_KINDS[item.kind];
    out.push(`<div class="tt-implicit">${item.dmg} урона <span style="opacity:.45">· ${k.spd.toFixed(2)} атак/сек</span></div>`);
  }
  if (item.armor) out.push(`<div class="tt-implicit">+${item.armor} к броне</div>`);
  if (item.implicitHp) out.push(`<div class="tt-implicit">+${item.implicitHp} к здоровью</div>`);
  if (item.implicitCrit) out.push(`<div class="tt-implicit">+${Math.round(item.implicitCrit * 100)}% шанс крита</div>`);
  if (item.implicitDmg) out.push(`<div class="tt-implicit">+${Math.round(item.implicitDmg * 100)}% к урону</div>`);
  if (item.implicitMove) out.push(`<div class="tt-implicit">+${Math.round(item.implicitMove * 100)}% к скорости</div>`);
  if (item.implicitRegen) out.push(`<div class="tt-implicit">+${item.implicitRegen} HP/сек</div>`);
  return out.join('');
}

export function itemTooltipHTML(item, compareItem) {
  const meta = SLOT_META[item.slot];
  let html = `<div class="tt-name" style="color:${item.color}">${item.name}</div>`;
  html += `<div class="tt-slot">${item.rarityName} · ${meta.name}</div>`;
  html += `<div class="tt-power">Сила: ${item.power}</div>`;
  html += implicitText(item);
  if (item.affixes.length) {
    html += '<div class="tt-sep"></div>';
    for (const af of item.affixes) html += `<div class="tt-affix">${affixText(af)}</div>`;
  }
  if (compareItem) {
    const d = item.power - compareItem.power;
    const cls = d > 0 ? 'up' : d < 0 ? 'down' : '';
    const sign = d > 0 ? '+' : '';
    html += `<div class="tt-cmp">Надето: ${compareItem.name} (${compareItem.power})<br>Разница силы: <span class="${cls}">${sign}${d}</span></div>`;
  }
  return html;
}

export function startingWeapon() {
  const w = generateItem(1, 0, 'weapon', RARITIES[0]);
  w.name = 'Ржавый клинок';
  w.kind = 'sword';
  w.dmg = 14;
  w.power = itemPower(w);
  return w;
}
