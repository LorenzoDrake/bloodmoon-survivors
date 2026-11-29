// UI layer: HUD, inventory paper-doll, tooltips, level-up cards, screens.
import { SLOT_META, SLOT_ORDER, itemTooltipHTML } from './items.js';
import { fmtTime } from './rng.js';

const PAPERDOLL_LAYOUT = [
  'helmet', 'amulet', 'weapon', 'offhand',
  'chest', 'artifact', 'gloves', 'ring1',
  'legs', 'boots', 'ring2', null
];

const $ = (id) => document.getElementById(id);

export class UI {
  constructor() {
    this.game = null;
    this.el = {
      hud: $('hud'),
      hpFill: $('hp-fill'),
      shieldFill: $('shield-fill'),
      hpText: $('hp-text'),
      xpFill: $('xp-fill'),
      xpText: $('xp-text'),
      level: $('hud-level'),
      timer: $('hud-timer'),
      kills: $('hud-kills'),
      wave: $('hud-wave'),
      dashCool: $('dash-cool'),
      vignette: $('fx-vignette'),
      title: $('screen-title'),
      levelup: $('screen-levelup'),
      levelupCards: $('levelup-cards'),
      levelupNum: $('levelup-num'),
      inventory: $('screen-inventory'),
      paperdoll: $('paperdoll'),
      invGrid: $('inv-grid'),
      invCount: $('inv-count'),
      stats: $('stats-panel'),
      pause: $('screen-pause'),
      pauseStats: $('pause-stats'),
      dead: $('screen-dead'),
      deadStats: $('dead-stats'),
      tooltip: $('tooltip'),
      toasts: $('toasts')
    };
    this.tooltipItem = null;
    this.tooltipCompare = null;
    this._lastHp = -1;
    this._lastMaxHp = -1;
    this._lastXp = -1;
    this._lastLevel = -1;
    this._vignetteTimer = 0;
  }

  setGame(game) {
    this.game = game;
    this._bind();
  }

  _bind() {
    $('btn-start').addEventListener('click', () => this.game.startRun());
    $('btn-resume').addEventListener('click', () => this.game.resume());
    $('btn-restart').addEventListener('click', () => this.game.startRun());
    $('btn-again').addEventListener('click', () => this.game.startRun());
    $('inv-close').addEventListener('click', () => this.game.toggleInventory(false));

    this.el.tooltip.addEventListener('mousemove', (e) => this._moveTooltip(e.clientX, e.clientY));
    window.addEventListener('mousemove', (e) => {
      if (this.tooltipItem) this._moveTooltip(e.clientX, e.clientY);
    });
  }

  /* ---------------- screens ---------------- */
  show(name) {
    this.el.title.classList.toggle('hidden', name !== 'title');
    this.el.levelup.classList.toggle('hidden', name !== 'levelup');
    this.el.inventory.classList.toggle('hidden', name !== 'inventory');
    this.el.pause.classList.toggle('hidden', name !== 'pause');
    this.el.dead.classList.toggle('hidden', name !== 'dead');
    this.el.hud.classList.toggle('hidden', !(name === 'game' || name === 'levelup' || name === 'inventory' || name === 'pause'));
  }

  /* ---------------- hud ---------------- */
  updateHUD(s) {
    const hpPct = Math.max(0, Math.min(1, s.hp / s.maxHp)) * 100;
    if (Math.abs(this._lastHp - hpPct) > 0.2 || this._lastMaxHp !== s.maxHp) {
      this.el.hpFill.style.width = hpPct + '%';
      this.el.hpText.textContent = `${Math.ceil(Math.max(0, s.hp))} / ${Math.round(s.maxHp)}`;
      this._lastHp = hpPct;
      this._lastMaxHp = s.maxHp;
    }
    if (s.shield > 0) {
      this.el.shieldFill.style.width = Math.min(100, (s.shield / s.maxHp) * 100) + '%';
    } else {
      this.el.shieldFill.style.width = '0%';
    }

    const xpPct = Math.max(0, Math.min(1, s.xp / s.xpNext)) * 100;
    if (Math.abs(this._lastXp - xpPct) > 0.2) {
      this.el.xpFill.style.width = xpPct + '%';
      this.el.xpText.textContent = `${Math.floor(s.xp)} / ${Math.round(s.xpNext)}`;
      this._lastXp = xpPct;
    }
    if (this._lastLevel !== s.level) {
      this.el.level.textContent = s.level;
      this._lastLevel = s.level;
    }
    this.el.timer.textContent = fmtTime(s.time);
    this.el.kills.textContent = s.kills;
    this.el.wave.textContent = `волна ${1 + Math.floor(s.time / 45)}`;
    this.el.dashCool.style.width = (s.dashCd / 2.6) * 100 + '%';
  }

  flashPickup(color = 'rgba(255,200,110,0.30)') {
    const el = document.getElementById('fx-flash');
    if (!el) return;
    el.style.background = `radial-gradient(ellipse at center, ${color}, transparent 72%)`;
    el.style.transition = 'opacity 0.05s ease';
    el.style.opacity = '1';
    clearTimeout(this._flashT);
    this._flashT = setTimeout(() => {
      el.style.transition = 'opacity 0.55s ease';
      el.style.opacity = '0';
    }, 70);
  }

  flashDamage() {
    this.el.vignette.style.opacity = '0.85';
    clearTimeout(this._vigT);
    this._vigT = setTimeout(() => { this.el.vignette.style.opacity = '0'; }, 90);
  }

  /* ---------------- inventory ---------------- */
  renderInventory() {
    const g = this.game;
    const eq = g.equipment;

    this.el.paperdoll.innerHTML = '';
    for (const slotId of PAPERDOLL_LAYOUT) {
      if (!slotId) {
        const spacer = document.createElement('div');
        spacer.className = 'slot';
        spacer.style.opacity = '0.25';
        spacer.style.pointerEvents = 'none';
        this.el.paperdoll.appendChild(spacer);
        continue;
      }
      const meta = SLOT_META[slotId];
      const item = eq[slotId];
      const div = document.createElement('div');
      div.className = 'slot' + (item ? ' filled r-' + item.rarityId : '');
      div.dataset.slot = slotId;
      div.innerHTML = `
        <span class="slot-icon">${meta.icon}</span>
        <span class="slot-name">${meta.name}</span>
        ${item ? '' : '<span class="slot-empty-mark"></span>'}
      `;
      if (item) {
        div.addEventListener('mouseenter', (e) => this.showTooltip(item, null, e.clientX, e.clientY));
        div.addEventListener('mouseleave', () => this.hideTooltip());
        div.addEventListener('click', () => { g.unequip(slotId); this.renderInventory(); });
      }
      this.el.paperdoll.appendChild(div);
    }

    this.el.invGrid.innerHTML = '';
    const items = g.inventory.slice().sort((a, b) => b.power - a.power);
    this.el.invCount.textContent = items.length;
    for (const item of items) {
      const div = document.createElement('div');
      div.className = 'item r-' + item.rarityId;
      div.innerHTML = `<span class="item-icon">${SLOT_META[item.slot].icon}</span><span class="item-power">${item.power}</span>`;
      const equipped = g.equipment[item.slot] || (item.type === 'ring' ? (g.equipment.ring1 || g.equipment.ring2) : null);
      div.addEventListener('mouseenter', (e) => this.showTooltip(item, g.compareTarget(item), e.clientX, e.clientY));
      div.addEventListener('mouseleave', () => this.hideTooltip());
      div.addEventListener('click', () => { g.equip(item); this.renderInventory(); });
      div.addEventListener('contextmenu', (e) => { e.preventDefault(); g.discard(item); this.renderInventory(); });
      void equipped;
      this.el.invGrid.appendChild(div);
    }

    this.renderStats();
  }

  renderStats() {
    const s = this.game.derived;
    const rows = [
      ['Урон', Math.round(s.damage)],
      ['Атак/сек', s.attackSpeed.toFixed(2)],
      ['Здоровье', `${Math.ceil(this.game.hp)} / ${Math.round(s.maxHp)}`],
      ['Броня', `${Math.round(s.armor)} (${Math.round(s.armorReduction * 100)}%)`],
      ['Крит', `${Math.round(s.crit * 100)}% / ${Math.round(s.critDmg * 100)}%`],
      ['Скорость', s.moveSpeed.toFixed(1)],
      ['Реген', `${s.regen.toFixed(1)}/с`],
      ['Подбор', s.pickup.toFixed(1)],
      ['Удача', Math.round(s.luck)],
      ['Опыт', `+${Math.round((s.xpMul - 1) * 100)}%`]
    ];
    this.el.stats.innerHTML = rows
      .map(([k, v]) => `<div class="stat-row"><span class="k">${k}</span><span class="v">${v}</span></div>`)
      .join('');
  }

  showTooltip(item, compareItem, x, y) {
    this.tooltipItem = item;
    this.el.tooltip.innerHTML = itemTooltipHTML(item, compareItem);
    this.el.tooltip.classList.remove('hidden');
    this._moveTooltip(x, y);
  }

  _moveTooltip(x, y) {
    const tt = this.el.tooltip;
    const w = tt.offsetWidth || 268;
    const h = tt.offsetHeight || 200;
    let px = x + 18;
    let py = y + 16;
    if (px + w > window.innerWidth - 12) px = x - w - 18;
    if (py + h > window.innerHeight - 12) py = Math.max(12, window.innerHeight - h - 12);
    tt.style.left = px + 'px';
    tt.style.top = py + 'px';
  }

  hideTooltip() {
    this.tooltipItem = null;
    this.el.tooltip.classList.add('hidden');
  }

  /* ---------------- level up ---------------- */
  showLevelUp(level, cards, onPick) {
    this.el.levelupNum.textContent = level;
    this.el.levelupCards.innerHTML = '';
    cards.forEach((c, i) => {
      const div = document.createElement('div');
      div.className = 'card';
      div.innerHTML = `
        <span class="card-key">${i + 1}</span>
        <div class="card-icon">${c.icon}</div>
        <div class="card-name">${c.name}</div>
        <div class="card-desc">${c.desc}</div>
        <div class="card-stack">${c.stack}/${c.maxStack}</div>
      `;
      div.addEventListener('click', () => onPick(c));
      div.addEventListener('mouseenter', () => this.game.audio.ui());
      this.el.levelupCards.appendChild(div);
    });
    this.show('levelup');
  }

  /* ---------------- toasts ---------------- */
  toast(text, color = '#e8e2d6', big = false) {
    const div = document.createElement('div');
    div.className = 'toast';
    div.style.color = color;
    div.style.borderColor = color + '55';
    div.style.fontSize = big ? '14px' : '12px';
    div.style.textShadow = `0 0 12px ${color}66`;
    div.textContent = text;
    this.el.toasts.appendChild(div);
    setTimeout(() => div.remove(), 2800);
    while (this.el.toasts.children.length > 5) this.el.toasts.firstChild.remove();
  }

  /* ---------------- end screens ---------------- */
  showDead(stats) {
    this.el.deadStats.innerHTML = stats
      .map(([k, v]) => `<span class="k">${k}</span><span class="v">${v}</span>`)
      .join('');
    this.show('dead');
  }

  showPause(stats) {
    this.el.pauseStats.innerHTML = stats
      .map(([k, v]) => `<span class="k">${k}</span><span class="v">${v}</span>`)
      .join('');
    this.show('pause');
  }
}

export { SLOT_ORDER };
