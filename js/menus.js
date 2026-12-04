/* 메뉴 화면: MODE, SETUP, CLR, DRG, CMPLX, BASE 메뉴와 확인·명암 화면 */
(function (FX) {
  'use strict';

  const { esc } = FX.render;
  const { MODE_NAMES, defaultSetup } = FX.calcConst;
  const proto = FX.Calc.prototype;

  /* ---------- 메뉴 ---------- */
  proto.menu = function menu(title, pages, opts) {
    const prev = this.scr;
    const o = opts || {};
    this.scr = {
      type: 'menu', title, pages, page: 0, cols: o.cols || 2,
      back: o.back || (() => { this.scr = prev; }), prev,
    };
  };

  proto.key_menu = function keyMenu(act) {
    const s = this.scr;
    if (act === 'cmd:ac') { s.back(); return; }
    if (act === 'cmd:down' && s.page < s.pages.length - 1) { s.page++; return; }
    if (act === 'cmd:up' && s.page > 0) { s.page--; return; }
    const m = /^tok:(\d)$/.exec(act);
    if (!m) return;
    const item = s.pages[s.page][Number(m[1]) - 1];
    if (!item) return;
    item.act();
  };

  proto.modeMenu = function modeMenu() {
    const items = ['COMP', 'CMPLX', 'STAT', 'BASE', 'EQN', 'MATRIX', 'TABLE', 'VECTOR']
      .map((m) => ({ label: MODE_NAMES[m], act: () => this.enterMode(m) }));
    this.menu(null, [items]);
  };

  proto.setupMenu = function setupMenu() {
    const prev = this.scr;
    const back = () => { this.scr = prev; };
    const done = () => this.afterSetup(back);
    const set = (patch) => () => { this.setup = { ...this.setup, ...patch }; done(); };
    const setFmt = (mode, lo, hi) => () => this.numberPrompt(`${mode === 'fix' ? 'Fix' : mode === 'sci' ? 'Sci' : 'Norm'}`, (n) => {
      this.setup = { ...this.setup, fmt: { ...this.setup.fmt, mode, n } };
      done();
    }, { width: 1, min: lo, max: hi, hint: `${lo}~${hi}?` });
    const sub = (title, items) => () => this.menu(title, [items], { cols: 1 });
    const p1 = [
      { label: 'MthIO', act: sub('Result Format?', [
        { label: 'MathO', act: set({ math: true, mathOut: true }) },
        { label: 'LineO', act: set({ math: true, mathOut: false }) },
      ]) },
      { label: 'LineIO', act: set({ math: false, mathOut: false }) },
      { label: 'Deg', act: set({ angle: 'deg' }) },
      { label: 'Rad', act: set({ angle: 'rad' }) },
      { label: 'Gra', act: set({ angle: 'gra' }) },
      { label: 'Fix', act: setFmt('fix', 0, 9) },
      { label: 'Sci', act: setFmt('sci', 0, 9) },
      { label: 'Norm', act: setFmt('norm', 1, 2) },
    ];
    const p2 = [
      { label: 'ab/c', act: set({ mixed: true }) },
      { label: 'd/c', act: set({ mixed: false }) },
      { label: 'CMPLX', act: sub('CMPLX', [{ label: 'a+bi', act: set({ polar: false }) }, { label: 'r∠θ', act: set({ polar: true }) }]) },
      { label: 'STAT', act: sub('Frequency?', [{ label: 'ON', act: set({ freq: true }) }, { label: 'OFF', act: set({ freq: false }) }]) },
      { label: 'TABLE', act: sub('TABLE', [{ label: 'f(x)', act: set({ tableG: false }) }, { label: 'f(x),g(x)', act: set({ tableG: true }) }]) },
      { label: 'Disp', act: sub('Disp', [{ label: 'Dot', act: () => { this.setup = { ...this.setup, fmt: { ...this.setup.fmt, comma: false } }; done(); } },
        { label: 'Comma', act: () => { this.setup = { ...this.setup, fmt: { ...this.setup.fmt, comma: true } }; done(); } }]) },
      { label: '◀CONT▶', act: () => { this.scr = { type: 'contrast', back }; } },
    ];
    this.menu(null, [p1, p2], { back });
  };

  proto.afterSetup = function afterSetup(back) {
    const math = this.mathIn();
    const changed = math !== this.ed.math;
    this.ed.math = math;
    back();
    if (changed) {
      this.ed.clear();
      this.clearHistory();
      if (this.scr.type === 'edit') this.toEdit();
      return;
    }
    if (this.scr.type === 'grid') {
      const cols = this.scr.g.cols().length;
      this.scr.cur = { ...this.scr.cur, c: Math.min(this.scr.cur.c, cols - 1) };
      return;
    }
    if (this.scr.showResult && !this.scr.solveInfo) {
      this.scr = { ...this.scr, html: this.formatValue(this.scr.value, this.scr.view, this.scr.expr) };
    }
  };

  proto.key_contrast = function keyContrast(act) {
    const c = this.setup.contrast;
    if (act === 'cmd:left') this.setup = { ...this.setup, contrast: Math.max(0, c - 1) };
    else if (act === 'cmd:right') this.setup = { ...this.setup, contrast: Math.min(10, c + 1) };
    else if (act === 'cmd:ac' || act === 'cmd:eq') this.scr.back();
  };

  proto.clrMenu = function clrMenu() {
    const prev = this.scr;
    const back = () => { this.scr = prev; };
    const restart = () => this.enterMode(this.mode);
    const resume = () => { this.ed.clear(); if (prev.type === 'edit' || prev.type === 'error') this.toEdit(); else this.scr = prev; };
    const confirm = (q, fn, after) => () => { this.scr = { type: 'confirm', q, fn, after, back }; };
    this.menu('CLR', [[
      { label: 'Setup', act: confirm('Reset Setup?', () => { this.setup = defaultSetup(); this.ed.math = this.mathIn(); }, restart) },
      { label: 'Memory', act: confirm('Clear Memory?', () => this.clearMemory(), resume) },
      { label: 'All', act: confirm('Reset All?', () => this.resetAll(), () => this.toEdit()) },
    ]], { cols: 1, back });
  };

  proto.key_confirm = function keyConfirm(act) {
    if (act === 'cmd:eq') { const s = this.scr; s.fn(); this.scr = { type: 'done', after: s.after }; return; }
    if (act === 'cmd:ac') this.scr.back();
  };

  proto.key_done = function keyDone() { this.scr.after(); };

  /** hyp 메뉴: 고른 함수는 기존 삼각함수 입력 경로(hyp 플래그)로 들어간다 */
  proto.hypMenu = function hypMenu() {
    const prev = this.scr;
    const pick = (trig) => () => { this.scr = prev; this.hyp = true; this.dispatch(`trig:${trig}`); };
    this.menu(null, [[
      { label: 'sinh', act: pick('sin') }, { label: 'cosh', act: pick('cos') },
      { label: 'tanh', act: pick('tan') }, { label: 'sinh⁻¹', act: pick('sin⁻¹') },
      { label: 'cosh⁻¹', act: pick('cos⁻¹') }, { label: 'tanh⁻¹', act: pick('tan⁻¹') },
    ]], { back: () => { this.scr = prev; } });
  };

  proto.drgMenu = function drgMenu() {
    this.menu(null, [[
      { label: '°', act: () => { this.scr.back(); this.insertToken('°u'); } },
      { label: 'ʳ', act: () => { this.scr.back(); this.insertToken('ʳ'); } },
      { label: 'ᵍ', act: () => { this.scr.back(); this.insertToken('ᵍ'); } },
    ]], { cols: 3 });
  };

  proto.cmplxMenu = function cmplxMenu() {
    const ins = (id) => () => { this.scr.back(); this.insertToken(id); };
    this.menu(null, [[
      { label: 'arg', act: ins('arg(') }, { label: 'Conjg', act: ins('Conjg(') },
      { label: '▶r∠θ', act: ins('▶r∠θ') }, { label: '▶a+bi', act: ins('▶a+bi') },
    ]]);
  };

  proto.baseMenu = function baseMenu() {
    const ins = (id) => () => { this.scr.back(); this.insertToken(id); };
    this.menu(null, [[
      { label: 'and', act: ins('and') }, { label: 'or', act: ins('or') },
      { label: 'xor', act: ins('xor') }, { label: 'xnor', act: ins('xnor') },
      { label: 'Not(', act: ins('Not(') }, { label: 'Neg(', act: ins('Neg(') },
    ], [
      { label: 'd', act: ins('pd') }, { label: 'h', act: ins('ph') },
      { label: 'b', act: ins('pb') }, { label: 'o', act: ins('po') },
    ]]);
  };

  proto.view_menu = function viewMenu() {
    const s = this.scr;
    const items = s.pages[s.page].map((it, i) => `<span class="mi" data-mi="${i + 1}">${i + 1}:${esc(it.label)}</span>`).join('');
    const title = s.title ? `<div class="menu-title">${esc(s.title)}</div>` : '';
    return `${title}<div class="menu cols${s.cols}">${items}</div>`;
  };

  proto.view_confirm = function viewConfirm() {
    return `<div class="err"><div class="err-title">${esc(this.scr.q)}</div><div>[=] :Yes</div><div>[AC]:Cancel</div></div>`;
  };

  proto.view_done = function viewDone() {
    return `<div class="err"><div class="err-title">Done</div><div>Press [AC] Key</div></div>`;
  };

  proto.view_contrast = function viewContrast() {
    const c = this.setup.contrast;
    return `<div class="ln-label">CONTRAST</div><div class="ln-label">LIGHT ${'▮'.repeat(c)}${'▯'.repeat(10 - c)} DARK</div><div class="ln-label">  [◀]      [▶]</div>`;
  };
})(globalThis.FX = globalThis.FX || {});
