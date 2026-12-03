/* AST 평가기: 스칼라(복소수)/행렬/벡터, 미적분, 진법 연산 */
(function (FX) {
  'use strict';

  const { ERR, fail } = FX;
  const X = FX.cx;
  const L = FX.linalg;
  const S = FX.stats;
  const { Cx, C } = X;

  const FULL_TURN = { deg: 360, rad: 2 * Math.PI, gra: 400 };
  const MAX_EVALS = 400000;

  const isScalar = (v) => v instanceof Cx;
  const unwrap = (v) => (v && v.k === 'pair' ? v.a : v && v.k === 'cdisp' ? v.v : v);

  function scalar(v) {
    const u = unwrap(v);
    if (!isScalar(u)) fail(ERR.MATH);
    return u;
  }

  function real(v) {
    const z = scalar(v);
    if (z.im !== 0) fail(ERR.MATH);
    return z.re;
  }

  const R = (x) => C(x, 0);

  /* ---------- 진법 ---------- */
  function baseWrap(x, env) {
    if (!Number.isFinite(x)) fail(ERR.MATH);
    const n = Math.trunc(x);
    const lo = env.ctx.base === 2 ? -32768 : -2147483648;
    const hi = env.ctx.base === 2 ? 32767 : 2147483647;
    if (n < lo || n > hi) fail(ERR.MATH);
    return R(n);
  }
  function bitFix(n, env) {
    if (env.ctx.base === 2) {
      const m = n & 0xFFFF;
      return R(m >= 32768 ? m - 65536 : m);
    }
    return R(n | 0);
  }

  /* ---------- 각도 ---------- */
  function turns(x, env) { return x / FULL_TURN[env.ctx.angle]; }
  function fromRad(r, env) { return r * FULL_TURN[env.ctx.angle] / (2 * Math.PI); }
  function toRad(x, env) { return x * 2 * Math.PI / FULL_TURN[env.ctx.angle]; }

  function trig(f, x, env) {
    if (Math.abs(x) >= 1e10) fail(ERR.MATH);
    const { s, c } = X.sinCosTurn(turns(x, env));
    if (f === 'sin(') return R(s);
    if (f === 'cos(') return R(c);
    if (c === 0) fail(ERR.MATH);
    return R(s / c);
  }

  function invTrig(f, x, env) {
    if ((f === 'sin⁻¹(' || f === 'cos⁻¹(') && Math.abs(x) > 1) fail(ERR.MATH);
    const r = f === 'sin⁻¹(' ? Math.asin(x) : f === 'cos⁻¹(' ? Math.acos(x) : Math.atan(x);
    return R(fromRad(r, env));
  }

  /* ---------- 산술 디스패치 ---------- */
  function add(a, b, env, sign) {
    const A = unwrap(a); const B = unwrap(b);
    if (isScalar(A) && isScalar(B)) {
      const r = sign > 0 ? X.add(A, B) : X.sub(A, B);
      return env.ctx.base ? baseWrap(r.re, env) : checkReal(r, env);
    }
    const f = sign > 0 ? X.add : X.sub;
    if (L.isMat(A) && L.isMat(B)) return L.zipMat(A, B, f);
    if (L.isVct(A) && L.isVct(B)) return L.zipVct(A, B, f);
    return fail(ERR.MATH);
  }

  function mul(a, b, env) {
    const A = unwrap(a); const B = unwrap(b);
    if (isScalar(A) && isScalar(B)) {
      const r = X.mul(A, B);
      return env.ctx.base ? baseWrap(r.re, env) : r;
    }
    if (isScalar(A) && L.isMat(B)) return L.mapMat(B, (z) => X.mul(A, z));
    if (L.isMat(A) && isScalar(B)) return L.mapMat(A, (z) => X.mul(z, B));
    if (L.isMat(A) && L.isMat(B)) return L.matMul(A, B);
    if (isScalar(A) && L.isVct(B)) return L.vct(B.v.map((z) => X.mul(A, z)));
    if (L.isVct(A) && isScalar(B)) return L.vct(A.v.map((z) => X.mul(z, B)));
    if (L.isVct(A) && L.isVct(B)) return L.cross(A, B);
    if (L.isMat(A) && L.isVct(B)) {
      const col = L.mat(B.v.map((z) => [z]));
      const r = L.matMul(A, col);
      return L.vct(r.m.map((row) => row[0]));
    }
    return fail(ERR.MATH);
  }

  function divide(a, b, env) {
    const A = unwrap(a); const B = scalar(b);
    if (isScalar(A)) {
      if (env.ctx.base) {
        if (B.re === 0) fail(ERR.MATH);
        return baseWrap(A.re / B.re, env);
      }
      return X.div(A, B);
    }
    if (L.isMat(A)) return L.mapMat(A, (z) => X.div(z, B));
    if (L.isVct(A)) return L.vct(A.v.map((z) => X.div(z, B)));
    return fail(ERR.MATH);
  }

  function checkReal(z, env) {
    if (!env.ctx.complex && z.im !== 0) fail(ERR.MATH);
    return z;
  }

  function power(a, b, env) {
    const A = unwrap(a);
    if (L.isMat(A)) {
      const n = real(b);
      if (!Number.isInteger(n)) fail(ERR.MATH);
      return L.matPow(A, n);
    }
    const r = X.pow(scalar(A), scalar(b), env.ctx.complex);
    return checkReal(r, env);
  }

  /** 매뉴얼: ^, √, ∛, ˣ√ 는 CMPLX 모드에서 복소수 인수를 받지 않는다 (x², x³, x⁻¹ 만 허용) */
  function realArg(v) {
    const A = unwrap(v);
    if (A && A.k === undefined && A.im !== undefined && A.im !== 0) fail(ERR.MATH);
    return v;
  }

  function factorial(n) {
    if (!Number.isInteger(n) || n < 0 || n > 69) fail(ERR.MATH);
    let r = 1;
    for (let k = 2; k <= n; k++) r *= k;
    return r;
  }

  function perm(n, r, comb) {
    if (!Number.isInteger(n) || !Number.isInteger(r) || n < 0 || r < 0 || r > n || n >= 1e10) fail(ERR.MATH);
    const k = comb ? Math.min(r, n - r) : r;
    let v = 1;
    for (let i = 0; i < k; i++) {
      v = comb ? v * (n - i) / (i + 1) : v * (n - i);
      if (!Number.isFinite(v) || v >= 1e100) fail(ERR.MATH);
    }
    return comb ? Math.round(v) : v;
  }

  function polar(r, theta, env) {
    const { s, c } = X.sinCosTurn(turns(theta, env));
    return C(r * c, r * s);
  }

  function binary(op, a, b, env) {
    switch (op) {
      case '+': return add(a, b, env, 1);
      case '−': return add(a, b, env, -1);
      case '×': case '×i': return mul(a, b, env);
      case '÷': case 'frac': return divide(a, b, env);
      case '•': {
        const A = unwrap(a); const B = unwrap(b);
        if (!L.isVct(A) || !L.isVct(B)) fail(ERR.MATH);
        return L.dot(A, B);
      }
      case '∠': return polar(real(a), real(b), env);
      case 'P': return R(perm(real(a), real(b), false));
      case 'C': return R(perm(real(a), real(b), true));
      case 'and': return bitFix(real(a) & real(b), env);
      case 'or': return bitFix(real(a) | real(b), env);
      case 'xor': return bitFix(real(a) ^ real(b), env);
      case 'xnor': return bitFix(~(real(a) ^ real(b)), env);
      default: return fail(ERR.SYNTAX);
    }
  }

  function negate(v, env) {
    const A = unwrap(v);
    if (isScalar(A)) return env.ctx.base ? baseWrap(-A.re, env) : X.neg(A);
    if (L.isMat(A)) return L.mapMat(A, X.neg);
    if (L.isVct(A)) return L.vct(A.v.map(X.neg));
    return fail(ERR.MATH);
  }

  function conv(idx, v) {
    return R(FX.data.CONVERSIONS[idx].fn(real(v)));
  }

  function postfix(op, v, env) {
    const tok = FX.tokens.T[op];
    if (tok && tok.conv !== undefined) return conv(tok.conv, v);
    switch (op) {
      case '²': return power(v, R(2), env);
      case '³': return power(v, R(3), env);
      case '⁻¹': {
        const A = unwrap(v);
        if (L.isMat(A)) return L.inverse(A);
        return X.div(X.ONE, scalar(A));
      }
      case '!': return R(factorial(real(v)));
      case '%': return R(real(v) / 100);
      case '°u': return R(real(v) * FULL_TURN[env.ctx.angle] / 360);
      case 'ʳ': return R(real(v) * FULL_TURN[env.ctx.angle] / (2 * Math.PI));
      case 'ᵍ': return R(real(v) * FULL_TURN[env.ctx.angle] / 400);
      case 'x̂': return R(S.estimateX(env.ctx.stat, real(v), 1));
      case 'x̂₁': return R(S.estimateX(env.ctx.stat, real(v), 1));
      case 'x̂₂': return R(S.estimateX(env.ctx.stat, real(v), 2));
      case 'ŷ': return R(S.estimateY(env.ctx.stat, real(v)));
      case '▶t': {
        const sd = S.statVar(env.ctx.stat, 'xσn');
        if (sd === 0) fail(ERR.MATH);
        return R((real(v) - S.statVar(env.ctx.stat, 'x̄')) / sd);
      }
      case '▶r∠θ': return { k: 'cdisp', v: scalar(v), form: 'polar' };
      case '▶a+bi': return { k: 'cdisp', v: scalar(v), form: 'rect' };
      default: return fail(ERR.SYNTAX);
    }
  }

  /* ---------- 미적분 ---------- */
  function makeFn(ast, env) {
    return (x) => {
      env.count = (env.count || 0) + 1;
      if (env.count > MAX_EVALS) fail(ERR.TIME);
      const local = { ...env.local, X: R(x) };
      return real(evaluate(ast, { ...env, local }));
    };
  }

  /** 이중지수(tanh-sinh) 적분 */
  function integrate(f, a, b, tol) {
    if (a === b) return 0;
    if (a > b) return -integrate(f, b, a, tol);
    const half = (b - a) / 2;
    const mid = (a + b) / 2;
    const eps = tol || 1e-10;
    let h = 0.5;
    let prev = null;
    const point = (t) => {
      const u = Math.PI / 2 * Math.sinh(t);
      const d = 2 / (Math.exp(2 * Math.abs(u)) + 1);
      if (d === 0) return 0;
      const w = Math.PI / 2 * Math.cosh(t) / (Math.cosh(u) ** 2);
      if (!Number.isFinite(w) || w === 0) return 0;
      const x = u >= 0 ? b - half * d : a + half * d;
      if (x <= a || x >= b) return 0;
      return w * f(x);
    };
    let sum = point(0);
    for (let k = 1; k * h <= 3.2; k++) sum += point(k * h) + point(-k * h);
    let est = sum * h * half;
    for (let level = 0; level < 9; level++) {
      h /= 2;
      let add = 0;
      for (let k = 1; k * h <= 3.2; k += 2) add += point(k * h) + point(-k * h);
      sum += add;
      prev = est;
      est = sum * h * half;
      if (level >= 2 && Math.abs(est - prev) <= eps * Math.max(1, Math.abs(est))) return est;
    }
    return est;
  }

  function derivative(f, a, tol) {
    const step = (h) => (8 * (f(a + h) - f(a - h)) - (f(a + 2 * h) - f(a - 2 * h))) / (12 * h);
    const h = (tol ? Math.min(1e-2, Math.max(1e-5, Math.sqrt(tol))) : 1e-3) * Math.max(1, Math.abs(a));
    const d1 = step(h);
    const d2 = step(h / 2);
    return (64 * d2 - d1) / 63;
  }

  function sigma(f, a, b) {
    if (!Number.isInteger(a) || !Number.isInteger(b) || b < a) fail(ERR.MATH);
    if (b - a > 1e6) fail(ERR.TIME);
    let s = 0;
    for (let k = a; k <= b; k++) s += f(k);
    return s;
  }

  /* ---------- 함수 호출 ---------- */
  const HYP = {
    'sinh(': Math.sinh, 'cosh(': Math.cosh, 'tanh(': Math.tanh, 'sinh⁻¹(': Math.asinh,
  };

  function call(f, args, env) {
    const argc = (n) => { if (args.length !== n) fail(ERR.SYNTAX); };
    const ev = (i) => evaluate(args[i], env);
    const rv = (i) => real(ev(i));
    if (env.ctx.base && !['Not(', 'Neg(', 'Abs('].includes(f)) fail(ERR.SYNTAX);
    switch (f) {
      case 'sin(': case 'cos(': case 'tan(': argc(1); return trig(f, rv(0), env);
      case 'sin⁻¹(': case 'cos⁻¹(': case 'tan⁻¹(': argc(1); return invTrig(f, rv(0), env);
      case 'sinh(': case 'cosh(': case 'tanh(': case 'sinh⁻¹(': argc(1); return R(HYP[f](rv(0)));
      case 'cosh⁻¹(': { argc(1); const x = rv(0); if (x < 1) fail(ERR.MATH); return R(Math.acosh(x)); }
      case 'tanh⁻¹(': { argc(1); const x = rv(0); if (Math.abs(x) >= 1) fail(ERR.MATH); return R(Math.atanh(x)); }
      case 'log(': {
        if (args.length === 1) return X.div(X.ln(scalar(ev(0)), env.ctx.complex), R(Math.LN10));
        argc(2);
        const base = rv(0); const x = rv(1);
        if (base <= 0 || base === 1 || x <= 0) fail(ERR.MATH);
        return R(Math.log(x) / Math.log(base));
      }
      case 'ln(': argc(1); return X.ln(scalar(ev(0)), env.ctx.complex);
      case '√(': argc(1); return X.sqrt(scalar(realArg(ev(0))), env.ctx.complex);
      case '∛(': argc(1); return R(Math.cbrt(rv(0)));
      case '10^(': argc(1); return power(R(10), ev(0), env);
      case 'e^(': argc(1); return X.exp(scalar(ev(0)));
      case 'Abs(': {
        argc(1);
        const v = unwrap(ev(0));
        if (L.isVct(v)) return R(L.norm(v));
        if (L.isMat(v)) return L.mapMat(v, (z) => R(X.abs(z)));
        return env.ctx.base ? baseWrap(Math.abs(v.re), env) : R(X.abs(scalar(v)));
      }
      case 'Pol(': {
        argc(2);
        const x = rv(0); const y = rv(1);
        if (x === 0 && y === 0) fail(ERR.MATH);
        return { k: 'pair', a: R(Math.hypot(x, y)), b: R(fromRad(Math.atan2(y, x), env)), names: ['r', 'θ'] };
      }
      case 'Rec(': {
        argc(2);
        const z = polar(rv(0), rv(1), env);
        return { k: 'pair', a: R(z.re), b: R(z.im), names: ['X', 'Y'] };
      }
      case 'Rnd(': argc(1); return R(FX.fmt.roundDisplay(rv(0), env.ctx.fmt));
      case 'RanInt#(': {
        argc(2);
        const a = rv(0); const b = rv(1);
        if (!Number.isInteger(a) || !Number.isInteger(b) || a > b) fail(ERR.MATH);
        if (Math.abs(a) >= 1e10 || Math.abs(b) >= 1e10 || b - a >= 1e10) fail(ERR.MATH);
        return R(a + Math.floor(Math.random() * (b - a + 1)));
      }
      case 'det(': { argc(1); const m = unwrap(ev(0)); if (!L.isMat(m)) fail(ERR.MATH); return L.det(m); }
      case 'Trn(': { argc(1); const m = unwrap(ev(0)); if (!L.isMat(m)) fail(ERR.MATH); return L.transpose(m); }
      case 'arg(': {
        argc(1);
        const z = scalar(ev(0));
        if (z.re === 0 && z.im === 0) fail(ERR.MATH);
        return R(fromRad(X.arg(z), env));
      }
      case 'Conjg(': argc(1); return X.conj(scalar(ev(0)));
      case 'P(': argc(1); return R(S.normCdf(rv(0)));
      case 'Q(': argc(1); return R(Math.abs(S.normCdf(rv(0)) - 0.5));
      case 'R(': argc(1); return R(1 - S.normCdf(rv(0)));
      case '∫(': {
        if (args.length < 3 || args.length > 4) fail(ERR.SYNTAX);
        const tol = args[3] ? rv(3) : undefined;
        return R(integrate(makeFn(args[0], env), rv(1), rv(2), tol));
      }
      case 'd/dx(': {
        if (args.length < 2 || args.length > 3) fail(ERR.SYNTAX);
        const tol = args[2] ? rv(2) : undefined;
        return R(derivative(makeFn(args[0], env), rv(1), tol));
      }
      case 'Σ(': argc(3); return R(sigma(makeFn(args[0], env), rv(1), rv(2)));
      case 'Not(': argc(1); return bitFix(~rv(0), env);
      case 'Neg(': argc(1); return baseWrap(-rv(0), env);
      default: return fail(ERR.SYNTAX);
    }
  }

  function constant(n, env) {
    const c = env.ctx;
    switch (n) {
      case 'π': return R(Math.PI);
      case 'ℯ': return R(Math.E);
      case 'i': if (!c.complex) fail(ERR.SYNTAX); return X.I;
      case 'Ans': return c.ans === undefined ? X.ZERO : c.ans;
      case 'PreAns': return c.preAns === undefined ? X.ZERO : c.preAns;
      case 'Ran#': return R(Math.floor(Math.random() * 1000) / 1000);
      default: return fail(ERR.SYNTAX);
    }
  }

  function getVar(n, env) {
    if (env.local && env.local[n] !== undefined) return env.local[n];
    const v = env.ctx.vars[n];
    return v === undefined ? X.ZERO : v;
  }

  function getStore(kind, n, env) {
    const store = kind === 'mat' ? env.ctx.mats : env.ctx.vcts;
    const v = store && store[n];
    if (!v) fail(ERR.DIM);
    return v;
  }

  function evaluate(ast, env) {
    switch (ast.k) {
      case 'num': return R(ast.v);
      case 'var': return getVar(ast.n, env);
      case 'const': return constant(ast.n, env);
      case 'stat': return R(S.statVar(env.ctx.stat, ast.n));
      case 'mat': return getStore('mat', ast.n, env);
      case 'vct': return getStore('vct', ast.n, env);
      case 'neg': return negate(evaluate(ast.a, env), env);
      case 'bin': return binary(ast.op, evaluate(ast.a, env), evaluate(ast.b, env), env);
      case 'post': return postfix(ast.op, evaluate(ast.a, env), env);
      case 'pow': return power(realArg(evaluate(ast.a, env)), realArg(evaluate(ast.b, env)), env);
      case 'root': {
        const n = real(evaluate(ast.n, env));
        if (n === 0) fail(ERR.MATH);
        return power(realArg(evaluate(ast.x, env)), R(1 / n), env);
      }
      case 'call': return call(ast.f, ast.args, env);
      case 'mixed': {
        if (ast.d === 0) fail(ERR.MATH);
        const s = ast.w < 0 ? -1 : 1;
        return R(ast.w + s * ast.n / ast.d);
      }
      case 'mixedT': {
        const w = real(evaluate(ast.w, env));
        const fr = real(divide(evaluate(ast.n, env), evaluate(ast.d, env), env));
        return R(w < 0 ? w - fr : w + fr);
      }
      case 'eq': return fail(ERR.SYNTAX);
      default: return fail(ERR.SYNTAX);
    }
  }

  /** 최상위 평가: 결과 검사 포함 */
  function run(ast, ctx, local) {
    const env = { ctx, local: local || {}, count: 0 };
    const v = evaluate(ast, env);
    const u = unwrap(v);
    if (isScalar(u)) {
      checkReal(u, env);
      if (ctx.base) return baseWrap(u.re, env);
    }
    return v;
  }

  FX.evaluator = {
    run, evaluate, makeFn, integrate, derivative, unwrap, scalar, real, isScalar,
    toRad, fromRad, FULL_TURN,
  };
})(globalThis.FX = globalThis.FX || {});
