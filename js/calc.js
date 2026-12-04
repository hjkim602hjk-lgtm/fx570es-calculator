/* 계산기 상태 기계: 계산 화면, 메뉴, 프롬프트, 오류, 설정 */
(function (FX) {
  'use strict';

  const { T, ANS_CONTINUE } = FX.tokens;
  const { CalcError } = FX;
  const X = FX.cx;
  const P = FX.parser;
  const EV = FX.evaluator;
  const { renderRow, esc } = FX.render;

  const LINE_ALT = {
    frac: '⌟', mixed: '⌟', sqrt: '√(', cbrt: '∛(', pow: '^(', root: 'ˣ√(', logab: 'log(',
    tenpow: '10^(', epow: 'e^(', abs: 'Abs(', int: '∫(', deriv: 'd/dx(', sum: 'Σ(',
  };
  // fx-570ES / fx-570ES PLUS 변수: A, B, C, D, E, F, X, Y 와 독립 메모리 M (총 9개)
  const VAR_IDS = ['A', 'B', 'C_', 'D', 'E_', 'F', 'X', 'Y', 'M'];
  const VAR_ID_OF = { A: 'A', B: 'B', C: 'C_', D: 'D', E: 'E_', F: 'F', X: 'X', Y: 'Y', M: 'M' };
  const MODE_NAMES = { COMP: 'COMP', CMPLX: 'CMPLX', STAT: 'STAT', BASE: 'BASE-N', EQN: 'EQN', MATRIX: 'MATRIX', TABLE: 'TABLE', VECTOR: 'VECTOR' };
  const BASE_LABEL = { 10: 'Dec', 16: 'Hex', 2: 'Bin', 8: 'Oct' };
  const MAX_HISTORY = 30;
  const LINEAR_MODES = ['STAT', 'BASE', 'MATRIX', 'VECTOR'];
  const HISTORY_MODES = ['COMP', 'CMPLX', 'BASE'];
  const HYP_SCREENS = ['edit', 'tablef', 'tableg', 'grid', 'prompt'];

  /** 매뉴얼: 60분법 값끼리의 ± , 60분법 값과 수의 ×÷ 결과는 60분법으로 표시 */
  const DMS_KINDS = ['digit', 'dot', 'dms', 'op', 'neg', 'lp', 'rp'];
  const DMS_OPS = ['+', '−', '×', '÷'];
  function isDmsExpr(expr) {
    if (!expr.includes('°dms')) return false;
    return expr.every((x) => typeof x === 'string' && T[x] && DMS_KINDS.includes(T[x].k)
      && (T[x].k !== 'op' || DMS_OPS.includes(x)));
  }

  /** 수식에 분수·소수점이 있는지 (중첩 템플릿 포함) */
  function scanNumberKinds(row, acc = { frac: false, dot: false }) {
    return row.reduce((a, x) => {
      if (typeof x === 'object') {
        const inner = x.r.reduce((b, r) => scanNumberKinds(r, b), a);
        return { ...inner, frac: inner.frac || x.t === 'frac' || x.t === 'mixed' };
      }
      return { frac: a.frac || x === '⌟', dot: a.dot || x === '.' };
    }, acc);
  }

  const defaultSetup = () => ({
    math: true, mathOut: true, angle: 'deg', fmt: { mode: 'norm', n: 1, comma: false },
    mixed: false, polar: false, freq: false, tableG: false, contrast: 5,
  });

  const zeroVars = () => VAR_IDS.reduce((o, id) => ({ ...o, [T[id].d]: X.ZERO }), {});

  class Calc {
    constructor() {
      this.ed = new FX.Editor();
      this.on = true;
      this.listeners = [];
      this.resetAll();
    }

    /* ---------- 초기화 ---------- */
    resetAll() {
      this.setup = defaultSetup();
      this.clearMemory();
      this.stat = { type: '1var', rows: [] };
      this.mats = {};
      this.vcts = {};
      this.history = [];
      this.eqn = null;
      this.table = null;
      this.enterMode('COMP');
    }

    clearMemory() {
      this.vars = zeroVars();
      this.ans = X.ZERO;
      this.preAns = X.ZERO;
    }

    /** 자연표시 입력 여부: STAT·BASE-N·MATRIX·VECTOR 모드는 MthIO 설정이어도 선형 입력 (매뉴얼) */
    mathIn() {
      return this.setup.math && !LINEAR_MODES.includes(this.mode);
    }

    /** 자연표시 출력 여부: MthIO-MathO 에서만 자연표시 출력, MthIO-LineO 는 선형 출력 */
    mathIO() {
      return this.mathIn() && this.setup.mathOut !== false;
    }

    ctx(extra) {
      return {
        angle: this.setup.angle,
        complex: this.mode === 'CMPLX',
        base: this.mode === 'BASE' ? this.base : null,
        vars: this.vars,
        ans: this.ans,
        preAns: this.preAns,
        stat: { ...this.stat, freq: this.setup.freq },
        mats: this.mats,
        vcts: this.vcts,
        fmt: this.setup.fmt,
        ...(extra || {}),
      };
    }

    enterMode(mode) {
      // 매뉴얼: CMPLX 결과의 허수부는 다른 모드로 바꾸면 Ans·PreAns 에서 지워진다
      if (this.mode === 'CMPLX' && mode !== 'CMPLX') {
        if (this.ans && this.ans.im) this.ans = X.C(this.ans.re, 0);
        if (this.preAns && this.preAns.im) this.preAns = X.C(this.preAns.re, 0);
      }
      this.mode = mode;
      this.history = [];
      this.base = 10;
      this.shift = false;
      this.alpha = false;
      this.hyp = false;
      this.stoWait = null;
      this.ed.math = this.mathIn();
      this.ed.clear();
      this.histIdx = null;
      if (mode === 'EQN') return this.eqnTypeMenu();
      if (mode === 'TABLE') return this.tableStart();
      if (mode === 'STAT') return this.statTypeMenu();
      this.toEdit();
      // 매뉴얼: MATRIX·VECTOR 모드에 들어가면 Matrix?/Vector? 선택 화면이 바로 나온다 (AC → 계산 화면)
      if (mode === 'MATRIX') return this.matSelectMenu();
      if (mode === 'VECTOR') return this.vctSelectMenu();
      return undefined;
    }

    toEdit() {
      this.scr = { type: 'edit', showResult: false };
    }

    /* ---------- 키 입력 ---------- */
    press(key) {
      if (!this.on) {
        if (key === 'ON') this.powerOn();
        return;
      }
      if (key === 'SHIFT') { this.shift = !this.shift; this.alpha = false; return; }
      if (key === 'ALPHA') { this.alpha = !this.alpha; this.shift = false; return; }
      const layer = this.shift ? 's' : this.alpha ? 'a' : 'n';
      this.shift = false;
      this.alpha = false;
      if (key === 'ON') { this.powerOn(); return; }
      const act = FX.keys.resolve(key, layer, this.mode);
      if (!act) return;
      if (act === 'cmd:off') { this.on = false; this.clearHistory(); return; }
      try {
        this.dispatch(act, key);
      } catch (e) {
        if (!(e instanceof CalcError)) throw e;
        this.showError(e.kind);
      }
    }

    /** 매뉴얼: 약 6분 동안 조작이 없으면 자동으로 꺼진다 (변수·Ans 는 유지) */
    autoPowerOff() {
      if (!this.on) return;
      this.on = false;
      this.shift = false;
      this.alpha = false;
      this.stoWait = null;
      this.clearHistory();
    }

    powerOn() {
      this.on = true;
      this.clearHistory();
      this.shift = false;
      this.alpha = false;
      this.hyp = false;
      this.stoWait = null;
      if (this.scr.type === 'edit' || this.scr.type === 'error' || this.scr.type === 'off') {
        this.ed.clear();
        this.toEdit();
      } else if (this.scr.back) {
        this.scr.back();
      } else {
        this.enterMode(this.mode);
      }
    }

    dispatch(act, key) {
      // 어느 화면에서나 통하는 명령
      if (act === 'cmd:mode') return this.modeMenu();
      if (act === 'cmd:setup') return this.setupMenu();
      if (act === 'cmd:clr') return this.clrMenu();
      // 매뉴얼: hyp 키는 쌍곡선 함수 메뉴를 연다 (STO/RCL 대기 중에는 변수 C)
      if (act === 'cmd:hyp' && !this.stoWait && HYP_SCREENS.includes(this.scr.type)) return this.hypMenu();
      const h = this[`key_${this.scr.type}`];
      if (h) h.call(this, act, key);
    }

    /* 동작 → 토큰 입력 (hyp, 템플릿 처리 포함) */
    tokenFromAct(act) {
      if (act.startsWith('trig:')) {
        const name = act.slice(5);
        const inv = name.endsWith('⁻¹');
        const base = inv ? name.slice(0, -2) : name;
        const id = this.hyp ? `${base}h${inv ? '⁻¹' : ''}(` : `${name}(`;
        this.hyp = false;
        return { tok: id };
      }
      if (act.startsWith('var:')) return { tok: act.slice(4) };
      if (act.startsWith('tok:')) return { tok: act.slice(4) };
      if (act.startsWith('tpl:')) {
        const t = act.slice(4);
        return this.ed.math ? { tpl: t } : { tok: LINE_ALT[t] };
      }
      return null;
    }

    insertInto(ed, act) {
      const r = this.tokenFromAct(act);
      if (!r) return false;
      if (r.tpl) ed.insertTemplate(r.tpl);
      else ed.insert(r.tok);
      return true;
    }

    /* ---------- 계산 화면 ---------- */
    key_edit(act, key) {
      const s = this.scr;
      const ed = this.ed;
      if (this.stoWait) return this.handleStoRcl(act);
      if (act !== 'cmd:eq') s.pending = null;
      switch (act) {
        case 'cmd:eq': return this.doEquals();
        case 'cmd:ac':
          // 매뉴얼 Replay: 결과 화면에서 AC 후 ◀/▶ 로 직전 수식을 다시 편집할 수 있다
          this.acRecall = s.showResult && s.expr ? s.expr : null;
          ed.clear(); this.hyp = false; this.histIdx = null; this.toEdit(); return undefined;
        case 'cmd:del': this.beginEdit('keep'); ed.del(); return undefined;
        case 'cmd:ins': this.beginEdit('keep'); ed.toggleIns(); return undefined;
        case 'cmd:left':
          if (s.showResult) return this.beginEdit('end');
          if (this.recallAfterAc(false)) return undefined;
          ed.left(); return undefined;
        case 'cmd:right':
          if (s.showResult) return this.beginEdit('start');
          if (this.recallAfterAc(true)) return undefined;
          ed.right(); return undefined;
        case 'cmd:up': case 'cmd:down':
          if (!s.showResult && !ed.isEmpty() && ed.vertical(act === 'cmd:up' ? 'up' : 'down')) return undefined;
          if (s.showResult && s.pair && act === 'cmd:down') return undefined;
          return this.replay(act === 'cmd:up' ? -1 : 1);
        case 'cmd:hyp': this.hyp = !this.hyp; return undefined;
        case 'cmd:calc': return this.startCalc();
        case 'cmd:solve': return this.startSolve();
        case 'cmd:sto': this.stoWait = 'STO'; return undefined;
        case 'cmd:rcl': this.stoWait = 'RCL'; return undefined;
        case 'cmd:mplus': case 'cmd:mminus': return this.memoryAdd(act === 'cmd:mplus' ? 1 : -1);
        case 'cmd:eqdec': return this.equalsDecimal();
        case 'cmd:sd': return this.toggleView('sd');
        case 'cmd:mixtoggle': return this.toggleView('mixed');
        case 'cmd:eng': return this.toggleView('eng');
        case 'cmd:engback': return this.toggleView('engback');
        case 'cmd:dms':
          if (s.showResult) return this.toggleView('dms');
          this.beginEdit('new', '°dms'); ed.insert('°dms'); return undefined;
        case 'cmd:dmsback': if (s.showResult) return this.toggleView('undms'); return undefined;
        case 'cmd:fact': if (s.showResult) return this.toggleView('fact'); return undefined;
        case 'cmd:drg': return this.drgMenu();
        // 매뉴얼: 과학 상수·단위 변환은 BASE-N 모드에서 쓸 수 없다
        case 'cmd:const':
          if (this.mode === 'BASE') return undefined;
          return this.numberPrompt('CONST', (n) => this.insertToken(`k${n}`));
        case 'cmd:conv':
          if (this.mode === 'BASE') return undefined;
          return this.numberPrompt('CONV', (n) => this.insertToken(`cv${n}`));
        case 'cmd:statmenu': if (this.mode === 'STAT') this.statMenu(); return undefined;
        case 'cmd:cmplxmenu': if (this.mode === 'CMPLX') this.cmplxMenu(); return undefined;
        case 'cmd:basemenu': if (this.mode === 'BASE') this.baseMenu(); return undefined;
        case 'cmd:matrix': if (this.mode === 'MATRIX') this.matrixMenu(); return undefined;
        case 'cmd:vector': if (this.mode === 'VECTOR') this.vectorMenu(); return undefined;
        default: break;
      }
      if (act.startsWith('cmd:base:')) return this.setBase(Number(act.slice(9)));
      const r = this.tokenFromAct(act);
      if (!r) return undefined;
      this.beginEdit('new', r.tpl ? `node:${r.tpl}` : r.tok);
      if (r.tpl) ed.insertTemplate(r.tpl); else ed.insert(r.tok);
      return undefined;
    }

    insertToken(id) {
      const s = this.scr;
      if (s.type === 'grid') {
        if (!s.input) { s.input = new FX.Editor(); s.input.math = this.mathIn(); }
        s.input.insert(id);
        return;
      }
      if (s.type === 'prompt') { s.ed.insert(id); return; }
      if (s.type === 'tablef' || s.type === 'tableg') { this.ed.insert(id); return; }
      this.toEditKeep();
      this.beginEdit('new', id);
      this.ed.insert(id);
    }

    toEditKeep() {
      if (this.scr.type !== 'edit') this.scr = this.scr.editScr || { type: 'edit', showResult: false };
    }

    /**
     * 결과 표시 상태에서 편집을 시작
     * how: 'new' (새 식, 필요시 Ans 접두), 'keep'/'end'/'start' (기존 식 편집)
     */
    beginEdit(how, firstTok) {
      const s = this.scr;
      this.histIdx = null;
      if (!s.showResult) return;
      if (how === 'new') {
        this.ed.clear();
        if (firstTok && ANS_CONTINUE.has(firstTok)) {
          const lastKind = s.value && EV.unwrap(s.value);
          if (lastKind && lastKind.k === 'mat') this.ed.insert('MatAns');
          else if (lastKind && lastKind.k === 'vct') this.ed.insert('VctAns');
          else this.ed.insert('Ans');
        }
      } else {
        this.ed.load(s.expr || [], how === 'start');
      }
      this.scr = { type: 'edit', showResult: false };
    }

    recallAfterAc(atStart) {
      const expr = this.acRecall;
      this.acRecall = null;
      if (!expr || !this.ed.isEmpty()) return false;
      this.ed.load(expr, atStart);
      return true;
    }

    replay(dir) {
      if (!this.history.length) return;
      const s = this.scr;
      if (!s.showResult && !this.ed.isEmpty()) return;
      let idx = this.histIdx;
      if (idx === null) idx = s.showResult ? this.history.length - 1 : this.history.length;
      idx += dir;
      if (idx < 0 || idx >= this.history.length) return;
      this.histIdx = idx;
      const h = this.history[idx];
      this.scr = { ...h.scr, histNav: true };
      this.ed.load(h.scr.expr || []);
    }

    setBase(b) {
      if (this.scr.showResult) {
        const html = `<span class="tk">${FX.fmt.baseString(EV.real(this.scr.value), b)}</span>`;
        this.base = b;
        this.scr = { ...this.scr, html };
        return;
      }
      this.base = b;
    }

    /* ---------- '=' 처리 ---------- */
    doEquals() {
      const s = this.scr;
      if (s.pending) {
        if (s.pending.kind === 'calc') return this.runCalcStep(s.pending.expr, s.pending.asts, s.pending.i);
        return this.runStatement(s.pending.expr, s.pending.stmts, s.pending.i);
      }
      if (s.showResult && s.calcInfo) return this.startCalc(s.calcInfo.expr);
      if (s.showResult && s.solveInfo) return this.startSolve(s.solveInfo.expr);
      const expr = s.showResult ? s.expr : this.ed.snapshot();
      if (!expr || !expr.length) return undefined;
      const stmts = P.splitTop(expr, ':');
      return this.runStatement(expr, stmts, 0);
    }

    runStatement(expr, stmts, i) {
      const ctx = this.ctx();
      let ast;
      try {
        ast = P.parseStatement(stmts[i], ctx);
      } catch (e) {
        this.errExpr = expr;
        throw e;
      }
      let value;
      try {
        value = EV.run(ast, ctx);
      } catch (e) {
        this.errExpr = expr;
        throw e;
      }
      this.storeResult(value);
      const more = i + 1 < stmts.length;
      this.showResult(expr, value, more ? { expr, stmts, i: i + 1 } : null);
      if (!more) this.pushHistory();
      return undefined;
    }

    storeResult(value) {
      const v = EV.unwrap(value);
      if (value && value.k === 'pair') {
        this.vars = { ...this.vars, X: value.a, Y: value.b };
        this.preAns = this.ans;
        this.ans = value.a;
        return;
      }
      if (v && v.k === 'mat') { this.mats = { ...this.mats, MatAns: v }; return; }
      if (v && v.k === 'vct') { this.vcts = { ...this.vcts, VctAns: v }; return; }
      this.preAns = this.ans;
      this.ans = v;
    }

    /** 매뉴얼: 전원 OFF/ON, 모드·입출력 형식 변경, 초기화 때 계산 기록이 지워진다 */
    clearHistory() {
      this.history = [];
      this.histIdx = null;
    }

    pushHistory() {
      // 계산 기록은 COMP·CMPLX·BASE-N 모드에서만 (매뉴얼)
      if (this.scr.type !== 'edit' || !HISTORY_MODES.includes(this.mode)) { this.histIdx = null; return; }
      this.history = [...this.history, { scr: { ...this.scr, pending: null } }].slice(-MAX_HISTORY);
      this.histIdx = null;
    }

    showResult(expr, value, pending, extra) {
      const v = EV.unwrap(value);
      if (v && (v.k === 'mat' || v.k === 'vct')) {
        this.ed.load(expr);
        return this.showMatAns(v, expr, pending);
      }
      const dms = isDmsExpr(expr) && v && v.k !== 'pair' && v.im === 0;
      // 매뉴얼: 분수와 소수가 섞인 계산은 소수로, LineIO 에서 분수 계산은 분수(⌟)로 표시
      const kinds = scanNumberKinds(expr || []);
      const math = this.mathIO();
      const view = {
        decimal: math && kinds.frac && kinds.dot, dms, eng: null,
        exact: !math && kinds.frac && !kinds.dot, mixed: null,
      };
      this.ed.load(expr);
      this.scr = {
        type: 'edit', showResult: true, expr, value, view, pending,
        pair: value && value.k === 'pair',
        html: this.formatValue(value, view, expr),
        ...(extra || {}),
      };
      return undefined;
    }

    /** SHIFT = : 자연표시에서 결과를 처음부터 소수로 (매뉴얼 "Toggling Calculation Results") */
    equalsDecimal() {
      this.doEquals();
      const s = this.scr;
      if (s.type !== 'edit' || !s.showResult || s.pending || !this.mathIO()) return undefined;
      const view = { ...s.view, decimal: true, noSurd: true };
      this.scr = { ...s, view, html: this.formatValue(s.value, view, s.expr) };
      return undefined;
    }

    isApprox(expr) {
      const walk = (row) => row.some((x) => (typeof x === 'object'
        ? (x.t === 'int' || x.t === 'deriv' || x.r.some(walk))
        : (x === '∫(' || x === 'd/dx(' || x === 'Ran#' || x === 'RanInt#(')));
      return walk(expr || []);
    }

    fmtOpts(view, expr) {
      return {
        math: this.mathIO(),
        fmt: this.setup.fmt,
        view,
        mixed: view.mixed === null || view.mixed === undefined ? this.setup.mixed : view.mixed,
        approx: this.isApprox(expr),
        ctx: this.ctx(),
        // √ 형태는 √·x²·x³·x⁻¹ 사칙연산, 삼각함수 등에서만, SHIFT = 결과에서는 S⇔D 로도 나오지 않음 (매뉴얼)
        noSurd: !!view.noSurd || !FX.surd.allowsSurd(expr || []),
      };
    }

    rowHtml(row) {
      return renderRow(row, { literal: true, math: true, top: true });
    }

    formatValue(value, view, expr) {
      const opt = this.fmtOpts(view, expr);
      if (value && value.k === 'pair') {
        const [n1, n2] = value.names;
        const a = this.rowHtml(FX.fmt.realRow(value.a.re, opt));
        const b = this.rowHtml(FX.fmt.realRow(value.b.re, opt));
        return `<div class="pair"><span>${n1}=${a}</span><span>${n2}=${b}</span></div>`;
      }
      if (this.mode === 'BASE') {
        return `<span class="tk">${FX.fmt.baseString(EV.real(value), this.base)}</span>`;
      }
      if (value && value.k === 'cdisp') return this.complexHtml(value.v, opt, value.form === 'polar');
      const z = EV.scalar(value);
      if (this.mode === 'CMPLX') return this.complexHtml(z, opt, this.setup.polar);
      const hint = opt.math && !opt.noSurd && expr && expr.length ? FX.surd.evaluateRow(expr, opt.ctx) : null;
      const outOfRange = !!(hint && hint.decimal);
      const surdHint = outOfRange ? null : hint;
      return this.rowHtml(FX.fmt.realRow(z.re, { ...opt, surdHint, noSurd: opt.noSurd || outOfRange }));
    }

    /** 복소수 결과. LineIO 에서는 a 와 bi (또는 r 과 ∠θ) 를 두 줄로 (매뉴얼) */
    complexHtml(z, opt, polar) {
      const o = { ...opt, polar };
      const twoParts = polar ? (z.re !== 0 || z.im !== 0) : (z.re !== 0 && z.im !== 0);
      if (opt.math || !twoParts) return this.rowHtml(FX.fmt.complexRow(z, o));
      const real = (x) => this.rowHtml(FX.fmt.realRow(x, { ...opt, single: true }));
      if (polar) {
        const r = Math.hypot(z.re, z.im);
        const th = EV.fromRad(Math.atan2(z.im, z.re), { ctx: opt.ctx });
        return `<div class="pair"><span>${real(r)}</span><span><span class="tk">∠</span>${real(th)}</span></div>`;
      }
      const sign = z.im < 0 ? '-' : '+';
      const im = Math.abs(z.im) === 1 ? '' : real(Math.abs(z.im));
      return `<div class="pair"><span>${real(z.re)}</span><span><span class="tk">${sign}</span>${im}<span class="tk">i</span></span></div>`;
    }

    toggleView(kind) {
      const s = this.scr;
      if (!s.showResult) {
        if (this.ed.isEmpty()) return undefined;
        this.doEquals();
        if (this.scr.type !== 'edit' || !this.scr.showResult) return undefined;
        return this.toggleView(kind);
      }
      if (this.mode === 'BASE') return undefined;
      if (s.pair) {
        if (s.solveInfo) return undefined;
        if (kind !== 'sd' && kind !== 'dms' && kind !== 'undms') return undefined;
      }
      const v = { ...s.view };
      if (kind === 'fact') {
        if (v.dms) {
          v.dms = false; v.decimal = true; v.exact = false; v.fact = false;
        } else if (this.mode === 'COMP' && !s.pair) {
          const z = EV.scalar(s.value);
          if (z.im === 0 && FX.fmt.factorize(z.re)) {
            v.fact = !v.fact; v.dms = false; v.eng = null;
          }
        }
      } else if (kind === 'sd') {
        if (this.mathIO()) v.decimal = !v.decimal; else v.exact = !v.exact;
        v.dms = false; v.eng = null; v.fact = false;
      } else if (kind === 'mixed') {
        const cur = v.mixed === null ? this.setup.mixed : v.mixed;
        v.mixed = !cur;
        v.decimal = false; v.exact = true; v.fact = false;
      } else if (kind === 'eng') {
        v.eng = v.eng === null ? 0 : v.eng - 1; v.dms = false; v.fact = false;
      } else if (kind === 'engback') {
        v.eng = v.eng === null ? 1 : v.eng + 1; v.dms = false; v.fact = false;
      } else if (kind === 'dms') {
        // 60분법 → 10진 변환은 소수로 (매뉴얼: 2°15'18" → 2.255)
        v.dms = !v.dms; v.eng = null; v.fact = false;
        if (!v.dms) { v.decimal = true; v.exact = false; }
      } else if (kind === 'undms') {
        v.dms = false; v.decimal = true; v.exact = false; v.fact = false;
      }
      this.scr = { ...s, view: v, html: this.formatValue(s.value, v, s.expr) };
      return undefined;
    }

    /* ---------- STO / RCL / M+ ---------- */
    handleStoRcl(act) {
      const kind = this.stoWait;
      this.stoWait = null;
      const varTok = this.varFromAct(act);
      if (!varTok) return;
      const name = T[varTok].d;
      if (kind === 'RCL') {
        const prev = this.scr;
        this.scr = { type: 'rcl', name, value: this.vars[name], back: () => { this.scr = prev; }, prev };
        return;
      }
      let value;
      let expr;
      if (!this.scr.showResult && !this.ed.isEmpty()) {
        expr = this.ed.snapshot();
        value = EV.unwrap(EV.run(P.parseStatement(expr, this.ctx()), this.ctx()));
        this.preAns = this.ans;
        this.ans = value;
      } else {
        expr = ['Ans'];
        value = this.ans;
      }
      EV.scalar(value);
      this.vars = { ...this.vars, [name]: value };
      this.showResult(expr, value, null, { stoLabel: `→${name}` });
    }

    varFromAct(act) {
      if (act.startsWith('var:')) return act.slice(4);
      const map = { 'tok:neg': 'A', 'cmd:dms': 'B', 'cmd:hyp': 'C_', 'trig:sin': 'D',
        'trig:cos': 'E_', 'trig:tan': 'F',
        'tok:)': 'X', 'cmd:sd': 'Y', 'cmd:mplus': 'M',
        'tok:hA': 'A', 'tok:hB': 'B', 'tok:hC': 'C_', 'tok:hD': 'D', 'tok:hE': 'E_', 'tok:hF': 'F' };
      return map[act] || null;
    }

    key_rcl() { this.scr.back(); }

    memoryAdd(sign) {
      let value;
      let expr;
      if (!this.scr.showResult && !this.ed.isEmpty()) {
        expr = this.ed.snapshot();
        value = EV.unwrap(EV.run(P.parseStatement(expr, this.ctx()), this.ctx()));
        this.preAns = this.ans;
        this.ans = value;
      } else {
        expr = this.scr.showResult ? this.scr.expr : ['Ans'];
        value = this.scr.showResult ? EV.unwrap(this.scr.value) : this.ans;
      }
      const z = EV.scalar(value);
      const m = this.vars.M;
      const nm = sign > 0 ? X.add(m, z) : X.sub(m, z);
      this.vars = { ...this.vars, M: this.mode === 'BASE' ? X.C(Math.trunc(nm.re), 0) : nm };
      this.showResult(expr, value, null, { stoLabel: sign > 0 ? 'M+' : 'M−' });
    }

    /* ---------- 프롬프트 ---------- */
    valuePrompt(label, current, onValue, onCancel) {
      const ed = new FX.Editor();
      ed.math = this.mathIn();
      const prev = this.scr;
      this.scr = {
        type: 'prompt', label, current, ed, onValue, onCancel,
        back: () => { this.scr = prev; },
      };
    }

    key_prompt(act) {
      const s = this.scr;
      const ed = s.ed;
      switch (act) {
        case 'cmd:eq': {
          if (ed.isEmpty()) { s.onValue(undefined); return; }
          const v = EV.unwrap(EV.run(P.parseStatement(ed.snapshot(), this.ctx()), this.ctx()));
          s.onValue(EV.scalar(v));
          return;
        }
        case 'cmd:ac':
          if (!ed.isEmpty()) { ed.clear(); return; }
          if (s.onCancel) s.onCancel(); else s.back();
          return;
        case 'cmd:del': ed.del(); return;
        case 'cmd:left': ed.left(); return;
        case 'cmd:right': ed.right(); return;
        case 'cmd:up': ed.vertical('up'); return;
        case 'cmd:down': ed.vertical('down'); return;
        case 'cmd:hyp': this.hyp = !this.hyp; return;
        case 'cmd:dms': ed.insert('°dms'); return;
        case 'cmd:drg': this.drgMenu(); return;
        case 'cmd:const': if (this.mode !== 'BASE') this.numberPrompt('CONST', (n) => this.insertToken(`k${n}`)); return;
        case 'cmd:conv': if (this.mode !== 'BASE') this.numberPrompt('CONV', (n) => this.insertToken(`cv${n}`)); return;
        default: this.insertInto(ed, act);
      }
    }

    /** 숫자 선택 프롬프트 (CONST/CONV 번호, Fix/Sci/Norm 자릿수) */
    numberPrompt(title, onPick, opts) {
      const prev = this.scr;
      const o = opts || {};
      this.scr = {
        type: 'numprompt', title, digits: '', width: o.width || 2, min: o.min === undefined ? 1 : o.min,
        max: o.max || 40, hint: o.hint || 'Number 01~40?', onPick,
        back: () => { this.scr = prev; }, prev,
      };
    }

    key_numprompt(act) {
      const s = this.scr;
      if (act === 'cmd:ac') { s.back(); return; }
      if (act === 'cmd:del') { s.digits = s.digits.slice(0, -1); return; }
      const m = /^tok:(\d)$/.exec(act);
      if (m && s.digits.length < s.width) s.digits += m[1];
      const done = s.digits.length === s.width || (act === 'cmd:eq' && s.digits.length);
      if (!done) return;
      const n = Number(s.digits);
      if (n < s.min || n > s.max) { s.digits = ''; return; }
      s.back();
      s.onPick(n);
    }

    /* ---------- 오류 ---------- */
    showError(kind) {
      const prev = this.scr;
      const expr = this.errExpr || (prev.type === 'edit' ? (prev.showResult ? prev.expr : this.ed.snapshot()) : null);
      this.errExpr = null;
      this.hyp = false;
      const toEdit = !!expr && (prev.type === 'edit' || prev.type === 'error' || prev.type === 'prompt');
      this.scr = {
        type: 'error', kind, expr, prev, toEdit,
        back: () => {
          if (toEdit) {
            this.ed.load(expr);
            this.scr = { type: 'edit', showResult: false };
          } else {
            this.scr = prev;
          }
        },
      };
    }

    key_error(act) {
      const s = this.scr;
      if (act === 'cmd:left' || act === 'cmd:right') { s.back(); return; }
      if (act === 'cmd:ac') {
        if (s.toEdit) { this.ed.clear(); this.toEdit(); return; }
        s.back();
      }
    }

    /** 계산 콜백에서 오류가 나면 원래 식으로 돌아가도록 표시 */
    guard(expr, fn) {
      try {
        fn();
      } catch (e) {
        this.errExpr = expr;
        throw e;
      }
    }

    /* ---------- 표시 ---------- */
    indicators() {
      const s = this.setup;
      const ind = {
        S: this.shift, A: this.alpha, M: this.vars.M && (this.vars.M.re !== 0 || this.vars.M.im !== 0),
        STO: this.stoWait === 'STO', RCL: this.stoWait === 'RCL',
        STAT: this.mode === 'STAT', CMPLX: this.mode === 'CMPLX', MAT: this.mode === 'MATRIX', VCT: this.mode === 'VECTOR',
        D: s.angle === 'deg', R: s.angle === 'rad', G: s.angle === 'gra',
        FIX: s.fmt.mode === 'fix', SCI: s.fmt.mode === 'sci', Math: this.mathIO(),
        up: false, down: false, Disp: false, hyp: this.hyp,
      };
      const scr = this.scr;
      if (scr.type === 'grid' && scr.pending) ind.Disp = true;
      if (scr.type === 'menu') { ind.up = scr.page > 0; ind.down = scr.page < scr.pages.length - 1; }
      if (scr.type === 'edit' && scr.showResult) {
        ind.Disp = !!scr.pending;
        ind.up = this.history.length > 0;
      }
      if (this.viewIndicators) Object.assign(ind, this.viewIndicators());
      return ind;
    }

    view() {
      if (!this.on) return { off: true };
      const fn = this[`view_${this.scr.type}`];
      return { ind: this.indicators(), html: fn ? fn.call(this) : '', contrast: this.setup.contrast };
    }

    edHtml(ed, cursor) {
      return ed.html(cursor, { comma: this.setup.fmt.comma });
    }

    /** LCD 터치/클릭으로 커서 위치 직접 이동 */
    placeCursor(pathStr, idx) {
      if (!this.on) return false;
      const s = this.scr;
      if (s.type === 'edit') {
        if (s.showResult) this.beginEdit('end');
        return this.ed.setCursorPath(pathStr, idx);
      }
      if (s.type === 'tablef' || s.type === 'tableg') {
        return this.ed.setCursorPath(pathStr, idx);
      }
      if (s.type === 'prompt') {
        return s.ed.setCursorPath(pathStr, idx);
      }
      if (s.type === 'grid' && s.input) {
        return s.input.setCursorPath(pathStr, idx);
      }
      return false;
    }

    view_edit() {
      const s = this.scr;
      const baseTag = this.mode === 'BASE' ? `<span class="base-tag">${BASE_LABEL[this.base]}</span>` : '';
      const inCls = `ln-in${this.ed.math ? ' math' : ''}`;
      if (!s.showResult) {
        return `<div class="${inCls}">${this.edHtml(this.ed, true)}</div><div class="ln-out">${baseTag}</div>`;
      }
      const sto = s.stoLabel ? `<span class="tk">${esc(s.stoLabel)}</span>` : '';
      return `<div class="${inCls}">${this.edHtml(this.ed, false)}${sto}</div><div class="ln-out">${baseTag}${s.html}</div>`;
    }

    view_rcl() {
      const s = this.scr;
      return `<div class="ln-in"><span class="tk">${s.name}=</span></div><div class="ln-out">${this.formatValue(s.value, {}, [])}</div>`;
    }

    view_prompt() {
      const s = this.scr;
      const cur = s.current ? this.formatValue(s.current, { decimal: true }, []) : '';
      return `<div class="ln-label">${esc(s.label)}</div><div class="ln-in${s.ed.math ? ' math' : ''}">${this.edHtml(s.ed, true)}</div><div class="ln-out">${s.ed.isEmpty() ? cur : ''}</div>`;
    }

    view_numprompt() {
      const s = this.scr;
      return `<div class="ln-label">${esc(s.title)}</div><div class="ln-label">${esc(s.hint)}</div><div class="ln-in">${esc(s.digits)}<span class="cur"></span></div>`;
    }

    view_error() {
      return `<div class="err"><div class="err-title">${esc(this.scr.kind)}</div><div>[AC] :Cancel</div><div>[◀][▶]:Goto</div></div>`;
    }

  }

  FX.Calc = Calc;
  FX.calcConst = { VAR_ID_OF, BASE_LABEL, MODE_NAMES, defaultSetup };
})(globalThis.FX = globalThis.FX || {});
