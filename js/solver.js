/* SOLVE(뉴턴법) 및 EQN 방정식 풀이 */
(function (FX) {
  'use strict';

  const { ERR, fail, CalcError } = FX;
  const X = FX.cx;
  const EV = FX.evaluator;

  function safe(f, x) {
    try {
      const v = f(x);
      return Number.isFinite(v) ? v : null;
    } catch (e) {
      if (e instanceof CalcError && e.kind === ERR.TIME) throw e;
      return null;
    }
  }

  /** 정해진 반복 횟수 (실물: 이 횟수 안에 못 찾으면 "Continue: [=]" 확인) */
  const SOLVE_ITERATIONS = 150;

  /** 뉴턴법 한 번: { status: 'ok'|'limit'|'fail', x } */
  function newtonRun(f, x0, maxIter) {
    const it = { left: maxIter };
    const x = newton(f, x0, it);
    if (x !== null) return { status: 'ok', x };
    return it.limitX !== undefined ? { status: 'limit', x: it.limitX } : { status: 'fail', x: x0 };
  }

  function newton(f, x0, iter) {
    let x = x0;
    let fx = safe(f, x);
    if (fx === null) return null;
    const maxIter = iter ? iter.left : 200;
    for (let it = 0; it < maxIter; it++) {
      if (fx === 0) return x;
      const h = 1e-7 * Math.max(1, Math.abs(x));
      const f1 = safe(f, x + h);
      const f2 = safe(f, x - h);
      let d = null;
      if (f1 !== null && f2 !== null) d = (f1 - f2) / (2 * h);
      else if (f1 !== null) d = (f1 - fx) / h;
      else if (f2 !== null) d = (fx - f2) / h;
      if (!d || !Number.isFinite(d)) return Math.abs(fx) < 1e-12 ? x : null;
      const step = fx / d;
      let lam = 1;
      let nx = x;
      let nf = null;
      for (let k = 0; k < 40; k++) {
        nx = x - lam * step;
        nf = safe(f, nx);
        if (nf !== null && Math.abs(nf) < Math.abs(fx)) break;
        lam /= 2;
      }
      if (nf === null || Math.abs(nf) >= Math.abs(fx)) {
        return Math.abs(fx) < 1e-9 * Math.max(1, Math.abs(x)) ? x : null;
      }
      if (Math.abs(nx - x) <= 1e-15 * Math.max(1, Math.abs(x))) return nx;
      x = nx;
      fx = nf;
    }
    if (Math.abs(fx) < 1e-9) return x;
    if (iter) iter.limitX = x; // 반복 한도 도달: 아직 줄어드는 중이므로 이어서 계산 가능
    return null;
  }

  /** lhs = rhs 를 name 에 대해 풀이 */
  /**
   * lhs = rhs 를 name 에 대해 풀이.
   * 반환: { x, lr } 해, 또는 { cont: true, x } — 반복 한도에 걸려 "Continue: [=]" 로 이어서 풀 수 있음
   * opts.resume: 이어서 계산 (다른 시작값은 시도하지 않음), opts.maxIter: 반복 한도
   */
  function solve(lhs, rhs, name, x0, ctx, opts) {
    const o = opts || {};
    const maxIter = o.maxIter || SOLVE_ITERATIONS;
    const env = { ctx, count: 0 };
    const f = (x) => {
      const local = { [name]: X.C(x, 0) };
      const e = { ...env, local };
      const r = EV.real(EV.evaluate(lhs, e)) - EV.real(EV.evaluate(rhs, e));
      env.count = e.count;
      return r;
    };
    const done = (r) => {
      const lr = safe(f, r);
      return { x: r, lr: lr === null ? 0 : (Math.abs(lr) < 1e-13 ? 0 : lr) };
    };
    const first = newtonRun(f, x0, maxIter);
    if (first.status === 'ok') return done(first.x);
    if (first.status === 'limit') return { cont: true, x: first.x };
    if (o.resume) return fail(ERR.SOLVE);
    const starts = [0, 1, -1, 10, -10, 100, -100, 1000, -1000, 0.5, -0.5];
    for (const s of starts) {
      const r = newtonRun(f, s, maxIter);
      if (r.status === 'ok') return done(r.x);
    }
    return fail(ERR.SOLVE);
  }

  /* ---------- EQN ---------- */
  function rank(m, eps) {
    const a = m.map((r) => r.slice());
    let rk = 0;
    const cols = a[0].length;
    for (let c = 0; c < cols && rk < a.length; c++) {
      let p = rk;
      for (let r = rk + 1; r < a.length; r++) if (Math.abs(a[r][c]) > Math.abs(a[p][c])) p = r;
      if (Math.abs(a[p][c]) < eps) continue;
      [a[p], a[rk]] = [a[rk], a[p]];
      for (let r = 0; r < a.length; r++) {
        if (r === rk) continue;
        const f = a[r][c] / a[rk][c];
        for (let k = c; k < cols; k++) a[r][k] -= f * a[rk][k];
      }
      rk++;
    }
    return rk;
  }

  /** 연립일차방정식 (n×(n+1) 첨가행렬) */
  function linear(aug) {
    const n = aug.length;
    const A = aug.map((r) => r.slice(0, n));
    const scale = Math.max(1, ...aug.flat().map(Math.abs));
    const eps = 1e-12 * scale;
    const rA = rank(A, eps);
    if (rA < n) {
      const rAug = rank(aug, eps);
      return { msg: rAug > rA ? 'No Solution' : 'Infinite Sol' };
    }
    const m = aug.map((r) => r.slice());
    for (let i = 0; i < n; i++) {
      let p = i;
      for (let r = i + 1; r < n; r++) if (Math.abs(m[r][i]) > Math.abs(m[p][i])) p = r;
      [m[p], m[i]] = [m[i], m[p]];
      for (let r = 0; r < n; r++) {
        if (r === i) continue;
        const f = m[r][i] / m[i][i];
        for (let k = i; k <= n; k++) m[r][k] -= f * m[i][k];
      }
    }
    const names = ['X', 'Y', 'Z'];
    return { list: m.map((r, i) => ({ label: `${names[i]}=`, value: X.C(r[n] / r[i], 0) })) };
  }

  function quadratic(a, b, c) {
    if (a === 0) fail(ERR.MATH);
    const d = b * b - 4 * a * c;
    const scale = Math.max(b * b, Math.abs(4 * a * c), 1e-300);
    if (Math.abs(d) <= 1e-14 * scale) return { list: [{ label: 'X=', value: X.C(-b / (2 * a), 0) }] };
    if (d > 0) {
      const s = Math.sqrt(d);
      const q = -(b + (b >= 0 ? s : -s)) / 2;
      const r1 = q / a;
      const r2 = q !== 0 ? c / q : -r1;
      const [hi, lo] = r1 > r2 ? [r1, r2] : [r2, r1];
      const [x1, x2] = a > 0 ? [hi, lo] : [lo, hi];
      return { list: [{ label: 'X1=', value: X.C(x1, 0) }, { label: 'X2=', value: X.C(x2, 0) }] };
    }
    const re = -b / (2 * a);
    const im = Math.sqrt(-d) / (2 * Math.abs(a));
    return { list: [{ label: 'X1=', value: X.C(re, im) }, { label: 'X2=', value: X.C(re, -im) }] };
  }

  function polish(a, b, c, d, x) {
    let r = x;
    for (let i = 0; i < 6; i++) {
      const f = ((a * r + b) * r + c) * r + d;
      const df = (3 * a * r + 2 * b) * r + c;
      if (Math.abs(df) < 1e-12) break;
      const step = f / df;
      if (!Number.isFinite(step) || Math.abs(step) > Math.max(1, Math.abs(r))) break;
      r -= step;
    }
    return r;
  }

  function cubic(a, b, c, d) {
    if (a === 0) fail(ERR.MATH);
    const B = b / a; const Cc = c / a; const D = d / a;
    const p = Cc - B * B / 3;
    const q = 2 * B ** 3 / 27 - B * Cc / 3 + D;
    const shift = -B / 3;
    const disc = (q / 2) ** 2 + (p / 3) ** 3;
    const scale = Math.max(1e-300, (q / 2) ** 2, Math.abs((p / 3) ** 3));
    let roots;
    if (Math.abs(disc) <= 1e-12 * scale) {
      const u = Math.cbrt(-q / 2);
      roots = [2 * u + shift, -u + shift].map((r) => X.C(polish(a, b, c, d, r), 0));
    } else if (disc > 0) {
      const s = Math.sqrt(disc);
      const u = Math.cbrt(-q / 2 + s);
      const v = Math.cbrt(-q / 2 - s);
      const r1 = polish(a, b, c, d, u + v + shift);
      // 나머지 이차식: x² + (B + r1)x + (Cc + (B + r1) r1)
      const bb = B + r1;
      const cc = Cc + bb * r1;
      const re = -bb / 2;
      const im = Math.sqrt(Math.max(0, cc - re * re));
      roots = [X.C(r1, 0), X.C(re, im), X.C(re, -im)];
    } else {
      const m = 2 * Math.sqrt(-p / 3);
      const th = Math.acos(Math.max(-1, Math.min(1, 3 * q / (p * m)))) / 3;
      roots = [0, 1, 2].map((k) => polish(a, b, c, d, m * Math.cos(th - 2 * Math.PI * k / 3) + shift))
        .sort((x, y) => y - x).map((r) => X.C(r, 0));
    }
    const uniq = [];
    roots.forEach((z) => {
      if (!uniq.some((u) => Math.abs(u.re - z.re) <= 1e-9 * Math.max(1, Math.abs(z.re)) && Math.abs(u.im - z.im) <= 1e-9)) uniq.push(z);
    });
    if (uniq.length === 1) return { list: [{ label: 'X=', value: uniq[0] }] };
    return { list: uniq.map((z, i) => ({ label: `X${i + 1}=`, value: z })) };
  }

  FX.solver = { solve, linear, quadratic, cubic, newton };
})(globalThis.FX = globalThis.FX || {});
