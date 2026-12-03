/* 복소수 연산 및 계산기 오류 타입 */
(function (FX) {
  'use strict';

  const ERR = Object.freeze({
    MATH: 'Math ERROR',
    SYNTAX: 'Syntax ERROR',
    STACK: 'Stack ERROR',
    ARG: 'Argument ERROR',
    DIM: 'Dimension ERROR',
    SOLVE: "Can't Solve",
    VARIABLE: 'Variable ERROR',
    TIME: 'Time Out',
  });

  class CalcError extends Error {
    constructor(kind) {
      super(kind);
      this.kind = kind;
    }
  }

  const fail = (kind) => { throw new CalcError(kind); };

  class Cx {
    constructor(re, im) {
      this.re = re;
      this.im = im || 0;
      Object.freeze(this);
    }
    get isReal() { return this.im === 0; }
  }

  const MAX_ABS = 1e100;

  /** 결과 정리: 매우 작은 성분 제거, 범위 검사 */
  function C(re, im) {
    let r = re;
    let i = im || 0;
    if (!Number.isFinite(r) || !Number.isFinite(i)) fail(ERR.MATH);
    const m = Math.max(Math.abs(r), Math.abs(i));
    if (m >= MAX_ABS) fail(ERR.MATH);
    if (m > 0) {
      if (Math.abs(r) < m * 1e-14) r = 0;
      if (Math.abs(i) < m * 1e-14) i = 0;
    }
    if (Math.abs(r) < 1e-99) r = 0;
    if (Math.abs(i) < 1e-99) i = 0;
    if (Object.is(r, -0)) r = 0;
    if (Object.is(i, -0)) i = 0;
    return new Cx(r, i);
  }

  const ZERO = new Cx(0, 0);
  const ONE = new Cx(1, 0);
  const I = new Cx(0, 1);

  const add = (a, b) => C(a.re + b.re, a.im + b.im);
  const sub = (a, b) => C(a.re - b.re, a.im - b.im);
  const mul = (a, b) => (a.im === 0 && b.im === 0)
    ? C(a.re * b.re, 0)
    : C(a.re * b.re - a.im * b.im, a.re * b.im + a.im * b.re);

  function div(a, b) {
    if (b.re === 0 && b.im === 0) fail(ERR.MATH);
    if (a.im === 0 && b.im === 0) return C(a.re / b.re, 0);
    const d = b.re * b.re + b.im * b.im;
    return C((a.re * b.re + a.im * b.im) / d, (a.im * b.re - a.re * b.im) / d);
  }

  const neg = (a) => C(-a.re, -a.im);
  const abs = (a) => Math.hypot(a.re, a.im);
  const arg = (a) => Math.atan2(a.im, a.re);
  const conj = (a) => C(a.re, -a.im);

  function exp(a) {
    const m = Math.exp(a.re);
    if (a.im === 0) return C(m, 0);
    return C(m * Math.cos(a.im), m * Math.sin(a.im));
  }

  function ln(a, allowComplex) {
    if (a.re === 0 && a.im === 0) fail(ERR.MATH);
    if (a.im === 0 && a.re > 0) return C(Math.log(a.re), 0);
    if (!allowComplex) fail(ERR.MATH);
    return C(Math.log(abs(a)), arg(a));
  }

  function sqrt(a, allowComplex) {
    if (a.im === 0) {
      if (a.re >= 0) return C(Math.sqrt(a.re), 0);
      if (!allowComplex) fail(ERR.MATH);
      return C(0, Math.sqrt(-a.re));
    }
    const r = abs(a);
    const re = Math.sqrt((r + a.re) / 2);
    const im = Math.sign(a.im) * Math.sqrt((r - a.re) / 2);
    return C(re, im);
  }

  /** 실수 p/q 근사 (홀수 분모 판정용) */
  function smallRational(x, maxDen) {
    for (let q = 1; q <= maxDen; q++) {
      const p = Math.round(x * q);
      if (Math.abs(p / q - x) < 1e-12 * Math.max(1, Math.abs(x))) return { p, q };
    }
    return null;
  }

  function powInt(a, n) {
    let result = ONE;
    let base = a;
    let k = Math.abs(n);
    while (k > 0) {
      if (k & 1) result = mul(result, base);
      base = mul(base, base);
      k = Math.floor(k / 2);
    }
    return n < 0 ? div(ONE, result) : result;
  }

  function pow(a, b, allowComplex) {
    const aZero = a.re === 0 && a.im === 0;
    if (aZero) {
      if (b.im === 0 && b.re > 0) return ZERO;
      fail(ERR.MATH);
    }
    if (b.im === 0 && Number.isInteger(b.re) && Math.abs(b.re) <= 1024 && a.im !== 0) {
      return powInt(a, b.re);
    }
    if (a.im === 0 && b.im === 0) {
      if (a.re > 0) return C(Math.pow(a.re, b.re), 0);
      if (Number.isInteger(b.re)) return C(Math.pow(a.re, b.re), 0);
      const r = smallRational(b.re, 99);
      if (r && r.q % 2 === 1) {
        const mag = Math.pow(-a.re, b.re);
        return C(r.p % 2 === 0 ? mag : -mag, 0);
      }
      if (!allowComplex) fail(ERR.MATH);
    }
    if (!allowComplex) fail(ERR.MATH);
    return exp(mul(b, ln(a, true)));
  }

  /** 각도: 한 바퀴 비율 기반으로 정확한 사분면 값을 돌려준다 */
  function sinCosTurn(t) {
    const q = t * 4;
    const rq = Math.round(q);
    if (Math.abs(q - rq) < 1e-12) {
      const k = ((rq % 4) + 4) % 4;
      return { s: [0, 1, 0, -1][k], c: [1, 0, -1, 0][k] };
    }
    const f = t - Math.floor(t);
    const ang = 2 * Math.PI * f;
    return { s: Math.sin(ang), c: Math.cos(ang) };
  }

  FX.ERR = ERR;
  FX.CalcError = CalcError;
  FX.fail = fail;
  FX.cx = {
    Cx, C, ZERO, ONE, I, add, sub, mul, div, neg, abs, arg, conj,
    exp, ln, sqrt, pow, powInt, sinCosTurn, smallRational,
  };
})(globalThis.FX = globalThis.FX || {});
