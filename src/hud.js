// Minimal specimen HUD: name, stage label that "decodes" in, a scrubbable build bar, and the index.
const GLYPHS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789/<>#*+=-';

export class HUD {
  constructor(species, { onSelect, onScrub }) {
    this.species = species;
    this.$ = (id) => document.getElementById(id);
    this.title = this.$('h-title');
    this.sub = this.$('h-sub');
    this.stageNum = this.$('h-stage-num');
    this.stageText = this.$('h-stage-text');
    this.fill = this.$('h-fill');
    this.head = this.$('h-head');
    this.ticks = this.$('h-ticks');
    this.meta = this.$('h-meta');
    this.bar = this.$('h-bar');
    this.nav = this.$('h-nav');
    this.stageIdx = -1;
    this.decode = null;
    this.flashMsg = null;
    this.flashUntil = 0;

    species.forEach((s, i) => {
      const b = document.createElement('button');
      b.innerHTML = `<span class="name">${s.common}</span><span class="n">${String(i + 1).padStart(2, '0')}</span><span class="dot"></span>`;
      b.style.setProperty('--c', s.accent);
      b.title = `${s.name} — ${s.common}`;
      b.addEventListener('click', () => onSelect(i));
      this.nav.appendChild(b);
    });

    const scrub = (e, phase) => {
      const r = this.bar.getBoundingClientRect();
      onScrub(Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), phase);
    };
    this.bar.addEventListener('pointerdown', (e) => { this.bar.setPointerCapture(e.pointerId); this.dragging = true; scrub(e, 'start'); });
    this.bar.addEventListener('pointermove', (e) => { if (this.dragging) scrub(e, 'move'); });
    const up = (e) => { if (!this.dragging) return; this.dragging = false; scrub(e, 'end'); };
    this.bar.addEventListener('pointerup', up);
    this.bar.addEventListener('pointercancel', up);
  }

  setSpecimen(def, i, verts) {
    this.def = def;
    this.verts = verts;
    this.title.textContent = def.name;
    this.sub.innerHTML = `${def.common} · ${def.family} · specimen <b>${String(i + 1).padStart(2, '0')}</b> / ${String(this.species.length).padStart(2, '0')}`;
    this.ticks.innerHTML = def.stages.slice(1).map(([t]) => `<i style="left:${(t / def.duration) * 100}%"></i>`).join('');
    this.stageIdx = -1;
    this.select(i);
  }

  select(i) {
    [...this.nav.children].forEach((b, k) => b.classList.toggle('on', k === i));
  }

  flash(msg) {
    this.flashMsg = msg;
    this.flashUntil = performance.now() + 1400;
  }

  update(t, def, fps, playing) {
    const k = Math.min(1, t / def.duration);
    this.fill.style.width = `${k * 100}%`;
    this.head.style.left = `${k * 100}%`;

    let si = 0;
    for (let i = 0; i < def.stages.length; i++) if (t >= def.stages[i][0]) si = i;
    if (si !== this.stageIdx) {
      this.stageIdx = si;
      this.stageNum.textContent = `STAGE ${String(si + 1).padStart(2, '0')}`;
      this.decode = { text: def.stages[si][1], start: performance.now() };
    }
    if (this.decode) {
      const { text, start } = this.decode;
      const el = (performance.now() - start) / 1000;
      const shown = Math.floor(el * 55);
      let out = '';
      for (let i = 0; i < text.length; i++) {
        if (i < shown - 6 || text[i] === ' ') out += text[i];
        else if (i < shown) out += GLYPHS[(Math.random() * GLYPHS.length) | 0];
      }
      this.stageText.textContent = out;
      if (shown - 6 > text.length) { this.stageText.textContent = text; this.decode = null; }
    }

    const now = performance.now();
    if (!this._metaAt || now - this._metaAt > 120) {
      this._metaAt = now;
      const status = now < this.flashUntil ? this.flashMsg : playing ? (k < 1 ? 'compiling' : 'alive') : 'paused';
      this.meta.textContent = `t ${t.toFixed(2).padStart(5, '0')}s · ${this.verts.toLocaleString('en-US')} verts · ${Math.round(fps)} fps · ${status}`;
    }
  }
}
