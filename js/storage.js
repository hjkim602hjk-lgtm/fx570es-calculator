/* 설정·메모리 저장/복원: SETUP, 명암, 모드, 변수 A–F·X·Y·M, Ans (실물처럼 꺼도 유지) */
(function (FX) {
  'use strict';

  const KEY = 'fx570es.state.v1';
  const MODES = ['COMP', 'CMPLX', 'STAT', 'BASE', 'EQN', 'MATRIX', 'TABLE', 'VECTOR'];
  const ANGLES = ['deg', 'rad', 'gra'];
  const FMT_MODES = ['norm', 'fix', 'sci'];

  const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
  const isBool = (v) => typeof v === 'boolean';
  const intIn = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;

  const cxToPlain = (z) => (z && isNum(z.re) && isNum(z.im) ? { re: z.re, im: z.im } : null);
  const plainToCx = (p) => (p && isNum(p.re) && isNum(p.im) ? FX.cx.C(p.re, p.im) : null);

  /** 계산기 상태 → 저장용 평범한 객체 */
  function snapshot(calc) {
    const vars = Object.keys(calc.vars).reduce((o, k) => {
      const v = cxToPlain(calc.vars[k]);
      return v ? { ...o, [k]: v } : o;
    }, {});
    return { setup: calc.setup, mode: calc.mode, vars, ans: cxToPlain(calc.ans), preAns: cxToPlain(calc.preAns) };
  }

  /** 저장된 SETUP 검증: 형식이 맞는 항목만 기본값 위에 덮어씀 */
  function cleanSetup(base, s) {
    if (!s || typeof s !== 'object') return base;
    const f = s.fmt || {};
    const fmt = {
      mode: FMT_MODES.includes(f.mode) ? f.mode : base.fmt.mode,
      n: intIn(f.n, 0, 10) ? f.n : base.fmt.n,
      comma: isBool(f.comma) ? f.comma : base.fmt.comma,
    };
    return {
      ...base,
      math: isBool(s.math) ? s.math : base.math,
      mathOut: isBool(s.mathOut) ? s.mathOut : base.mathOut,
      angle: ANGLES.includes(s.angle) ? s.angle : base.angle,
      mixed: isBool(s.mixed) ? s.mixed : base.mixed,
      polar: isBool(s.polar) ? s.polar : base.polar,
      freq: isBool(s.freq) ? s.freq : base.freq,
      tableG: isBool(s.tableG) ? s.tableG : base.tableG,
      contrast: intIn(s.contrast, 0, 10) ? s.contrast : base.contrast,
      fmt,
    };
  }

  /** 저장된 객체를 계산기에 적용 (잘못된 값은 무시) */
  function restore(calc, data) {
    if (!data || typeof data !== 'object') return false;
    calc.setup = cleanSetup(calc.setup, data.setup);
    const vars = data.vars && typeof data.vars === 'object' ? data.vars : {};
    calc.vars = Object.keys(calc.vars).reduce((o, k) => {
      const v = plainToCx(vars[k]);
      return { ...o, [k]: v || calc.vars[k] };
    }, {});
    calc.ans = plainToCx(data.ans) || calc.ans;
    calc.preAns = plainToCx(data.preAns) || calc.preAns;
    calc.enterMode(MODES.includes(data.mode) ? data.mode : 'COMP');
    return true;
  }

  function storageArea() {
    try {
      return globalThis.localStorage || null;
    } catch (e) {
      return null; // 저장소 접근이 막힌 환경 (사생활 보호 모드 등)
    }
  }

  function load(calc) {
    const area = storageArea();
    if (!area) return false;
    try {
      const raw = area.getItem(KEY);
      return raw ? restore(calc, JSON.parse(raw)) : false;
    } catch (e) {
      area.removeItem(KEY); // 손상된 저장값은 버리고 기본값으로 시작
      return false;
    }
  }

  function save(calc) {
    const area = storageArea();
    if (!area) return false;
    try {
      area.setItem(KEY, JSON.stringify(snapshot(calc)));
      return true;
    } catch (e) {
      return false; // 용량 초과 등: 계산은 계속되어야 하므로 저장만 건너뜀
    }
  }

  FX.storage = { KEY, snapshot, restore, load, save };
})(globalThis.FX = globalThis.FX || {});
