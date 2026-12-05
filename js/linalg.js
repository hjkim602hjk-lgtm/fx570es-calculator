/* 행렬·벡터·통계 계산 */
(function (FX) {
  'use strict';

  const { ERR, fail } = FX;
  const X = FX.cx;

  const mat = (m) => Object.freeze({ k: 'mat', m: m.map((r) => Object.freeze(r.slice())) });
  const vct = (v) => Object.freeze({ k: 'vct', v: Object.freeze(v.slice()) });
  const isMat = (v) => !!v && v.k === 'mat';
  const isVct = (v) => !!v && v.k === 'vct';
  const dims = (a) => [a.m.length, a.m[0].length];

  const mapMat = (a, f) => mat(a.m.map((r) => r.map(f)));
  const zipMat = (a, b, f) => {
    const [r1, c1] = dims(a);
    const [r2, c2] = dims(b);
    if (r1 !== r2 || c1 !== c2) fail(ERR.DIM);
    return mat(a.m.map((r, i) => r.map((x, j) => f(x, b.m[i][j]))));
  };

  function matMul(a, b) {
    const [r1, c1] = dims(a);
    const [r2, c2] = dims(b);
    if (c1 !== r2) fail(ERR.DIM);
    const out = [];
    for (let i = 0; i < r1; i++) {
      const row = [];
      for (let j = 0; j < c2; j++) {
        let s = X.ZERO;
        for (let k = 0; k < c1; k++) s = X.add(s, X.mul(a.m[i][k], b.m[k][j]));
        row.push(s);
      }
      out.push(row);
    }
    return mat(out);
  }

  const toNums = (a) => a.m.map((r) => r.map((z) => z.re));
  const fromNums = (m) => mat(m.map((r) => r.map((x) => X.C(x, 0))));

  function det(a) {
    const [r, c] = dims(a);
    if (r !== c) fail(ERR.DIM);
    const m = toNums(a);
    let d = 1;
    for (let i = 0; i < r; i++) {
      let p = i;
      for (let k = i + 1; k < r; k++) if (Math.abs(m[k][i]) > Math.abs(m[p][i])) p = k;
      if (m[p][i] === 0) return X.ZERO;
      if (p !== i) { [m[p], m[i]] = [m[i], m[p]]; d = -d; }
      d *= m[i][i];
      for (let k = i + 1; k < r; k++) {
        const f = m[k][i] / m[i][i];
        for (let j = i; j < r; j++) m[k][j] -= f * m[i][j];
      }
    }
    return X.C(d, 0);
  }

  function inverse(a) {
    const [r, c] = dims(a);
    if (r !== c) fail(ERR.DIM);
    const m = toNums(a).map((row, i) => [...row, ...row.map((_, j) => (i === j ? 1 : 0))]);
    for (let i = 0; i < r; i++) {
      let p = i;
      for (let k = i + 1; k < r; k++) if (Math.abs(m[k][i]) > Math.abs(m[p][i])) p = k;
      if (Math.abs(m[p][i]) < 1e-14) fail(ERR.MATH);
      [m[p], m[i]] = [m[i], m[p]];
      const pv = m[i][i];
      for (let j = 0; j < 2 * r; j++) m[i][j] /= pv;
      for (let k = 0; k < r; k++) {
        if (k === i) continue;
        const f = m[k][i];
        for (let j = 0; j < 2 * r; j++) m[k][j] -= f * m[i][j];
      }
    }
    const out = m.map((row) => row.slice(r));
    const maxAbs = Math.max(0, ...out.flat().map(Math.abs));
    const eps = maxAbs * 1e-12;
    return fromNums(out.map((row) => row.map((x) => (Math.abs(x) <= eps ? 0 : x))));
  }

  const transpose = (a) => mat(a.m[0].map((_, j) => a.m.map((row) => row[j])));

  function matPow(a, n) {
    const [r, c] = dims(a);
    if (r !== c) fail(ERR.DIM);
    if (n < 0) return matPow(inverse(a), -n);
    let res = mat(a.m.map((row, i) => row.map((_, j) => X.C(i === j ? 1 : 0, 0))));
    for (let k = 0; k < n; k++) res = matMul(res, a);
    return res;
  }

  function zipVct(a, b, f) {
    if (a.v.length !== b.v.length) fail(ERR.DIM);
    return vct(a.v.map((x, i) => f(x, b.v[i])));
  }

  function dot(a, b) {
    if (a.v.length !== b.v.length) fail(ERR.DIM);
    return a.v.reduce((s, x, i) => X.add(s, X.mul(x, b.v[i])), X.ZERO);
  }

  function cross(a, b) {
    if (a.v.length !== b.v.length) fail(ERR.DIM);
    const p = a.v.length === 2 ? [...a.v, X.ZERO] : a.v;
    const q = b.v.length === 2 ? [...b.v, X.ZERO] : b.v;
    const c = (i, j) => X.sub(X.mul(p[i], q[j]), X.mul(p[j], q[i]));
    return vct([c(1, 2), c(2, 0), c(0, 1)]);
  }

  const norm = (a) => Math.sqrt(a.v.reduce((s, z) => s + z.re * z.re, 0));

  /* ---------------- 통계 ---------------- */

  const TRANSFORM = {
    lin: { tx: (x) => x, ty: (y) => y },
    quad: { tx: (x) => x, ty: (y) => y },
    log: { tx: (x) => logOrFail(x), ty: (y) => y },
    exp: { tx: (x) => x, ty: (y) => logOrFail(y) },
    abx: { tx: (x) => x, ty: (y) => logOrFail(y) },
    pow: { tx: (x) => logOrFail(x), ty: (y) => logOrFail(y) },
    inv: { tx: (x) => { if (x === 0) fail(ERR.MATH); return 1 / x; }, ty: (y) => y },
  };

  function logOrFail(v) { if (v <= 0) fail(ERR.MATH); return Math.log(v); }

  function rows(stat) {
    const list = stat.rows.filter((r) => r && r.x !== undefined);
    return list.map((r) => ({ x: r.x, y: r.y || 0, f: stat.freq ? (r.f === undefined ? 1 : r.f) : 1 }));
  }

  function sums(stat) {
    const s = { n: 0, sx: 0, sx2: 0, sx3: 0, sx4: 0, sy: 0, sy2: 0, sxy: 0, sx2y: 0,
      minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity };
    rows(stat).forEach(({ x, y, f }) => {
      if (f < 0) fail(ERR.MATH);
      if (f === 0) return;
      s.n += f; s.sx += f * x; s.sx2 += f * x * x; s.sx3 += f * x ** 3; s.sx4 += f * x ** 4;
      s.sy += f * y; s.sy2 += f * y * y; s.sxy += f * x * y; s.sx2y += f * x * x * y;
      s.minX = Math.min(s.minX, x); s.maxX = Math.max(s.maxX, x);
      s.minY = Math.min(s.minY, y); s.maxY = Math.max(s.maxY, y);
    });
    return s;
  }

  function linearFit(stat, tx, ty) {
    let n = 0; let sx = 0; let sy = 0; let sxx = 0; let syy = 0; let sxy = 0;
    rows(stat).forEach(({ x, y, f }) => {
      if (f === 0) return;
      const X1 = tx(x); const Y1 = ty(y);
      n += f; sx += f * X1; sy += f * Y1; sxx += f * X1 * X1; syy += f * Y1 * Y1; sxy += f * X1 * Y1;
    });
    if (n < 1) fail(ERR.MATH);
    const den = n * sxx - sx * sx;
    if (den === 0) fail(ERR.MATH);
    const b = (n * sxy - sx * sy) / den;
    const a = (sy - b * sx) / n;
    const rd = Math.sqrt(den * (n * syy - sy * sy));
    const r = rd === 0 ? fail(ERR.MATH) : (n * sxy - sx * sy) / rd;
    return { a, b, r };
  }

  function quadFit(stat) {
    const s = sums(stat);
    const sxx = s.sx2 - s.sx * s.sx / s.n;
    const sxy = s.sxy - s.sx * s.sy / s.n;
    const sxx2 = s.sx3 - s.sx * s.sx2 / s.n;
    const sx2x2 = s.sx4 - s.sx2 * s.sx2 / s.n;
    const sx2y = s.sx2y - s.sx2 * s.sy / s.n;
    const den = sxx * sx2x2 - sxx2 * sxx2;
    if (den === 0 || s.n < 1) fail(ERR.MATH);
    const B = (sxy * sx2x2 - sx2y * sxx2) / den;
    const Cc = (sx2y * sxx - sxy * sxx2) / den;
    const A = s.sy / s.n - B * s.sx / s.n - Cc * s.sx2 / s.n;
    return { a: A, b: B, c: Cc };
  }

  function regression(stat) {
    const t = stat.type;
    if (t === '1var') fail(ERR.SYNTAX);
    if (t === 'quad') return { ...quadFit(stat), r: NaN };
    const tr = TRANSFORM[t];
    const fit = linearFit(stat, tr.tx, tr.ty);
    switch (t) {
      case 'exp': return { a: Math.exp(fit.a), b: fit.b, r: fit.r };
      case 'abx': return { a: Math.exp(fit.a), b: Math.exp(fit.b), r: fit.r };
      case 'pow': return { a: Math.exp(fit.a), b: fit.b, r: fit.r };
      default: return fit;
    }
  }

  function estimateY(stat, x) {
    const g = regression(stat);
    switch (stat.type) {
      case 'lin': return g.a + g.b * x;
      case 'quad': return g.a + g.b * x + g.c * x * x;
      case 'log': return g.a + g.b * logOrFail(x);
      case 'exp': return g.a * Math.exp(g.b * x);
      case 'abx': return g.a * Math.pow(g.b, x);
      case 'pow': return g.a * Math.pow(x, g.b);
      case 'inv': if (x === 0) fail(ERR.MATH); return g.a + g.b / x;
      default: return fail(ERR.SYNTAX);
    }
  }

  function estimateX(stat, y, which) {
    const g = regression(stat);
    const chk = (v) => (Number.isFinite(v) ? v : fail(ERR.MATH));
    switch (stat.type) {
      case 'lin': return chk((y - g.a) / g.b);
      case 'quad': {
        const disc = g.b * g.b - 4 * g.c * (g.a - y);
        if (disc < 0 || g.c === 0) fail(ERR.MATH);
        const s = Math.sqrt(disc);
        return which === 2 ? (-g.b - s) / (2 * g.c) : (-g.b + s) / (2 * g.c);
      }
      case 'log': return chk(Math.exp((y - g.a) / g.b));
      case 'exp': return chk(Math.log(y / g.a) / g.b);
      case 'abx': return chk(Math.log(y / g.a) / Math.log(g.b));
      case 'pow': return chk(Math.pow(y / g.a, 1 / g.b));
      case 'inv': return chk(g.b / (y - g.a));
      default: return fail(ERR.SYNTAX);
    }
  }

  function statVar(stat, id) {
    const s = sums(stat);
    const need = (v) => (Number.isFinite(v) ? v : fail(ERR.MATH));
    const mean = (sum) => (s.n === 0 ? fail(ERR.MATH) : sum / s.n);
    const pop = (sum, sum2) => Math.sqrt(Math.max(0, sum2 / s.n - (sum / s.n) ** 2));
    const smp = (sum, sum2) => (s.n <= 1 ? fail(ERR.MATH) : Math.sqrt(Math.max(0, (sum2 - sum * sum / s.n) / (s.n - 1))));
    switch (id) {
      case 'n': return s.n;
      case 'x̄': return mean(s.sx);
      case 'ȳ': return mean(s.sy);
      case 'xσn': mean(s.sx); return pop(s.sx, s.sx2);
      case 'yσn': mean(s.sy); return pop(s.sy, s.sy2);
      case 'xsn': return smp(s.sx, s.sx2);
      case 'ysn': return smp(s.sy, s.sy2);
      case 'Σx': return s.sx;
      case 'Σx²': return s.sx2;
      case 'Σx³': return s.sx3;
      case 'Σx⁴': return s.sx4;
      case 'Σy': return s.sy;
      case 'Σy²': return s.sy2;
      case 'Σxy': return s.sxy;
      case 'Σx²y': return s.sx2y;
      case 'minX': return need(s.minX);
      case 'maxX': return need(s.maxX);
      case 'minY': return need(s.minY);
      case 'maxY': return need(s.maxY);
      case 'rA': return regression(stat).a;
      case 'rB': return regression(stat).b;
      case 'rC': if (stat.type !== 'quad') fail(ERR.SYNTAX); return regression(stat).c;
      case 'rr': if (stat.type === 'quad') fail(ERR.SYNTAX); return need(regression(stat).r);
      default: return fail(ERR.SYNTAX);
    }
  }

  /** 표준정규분포 누적 Φ(t) */
  function normCdf(t) {
    if (t < -9) return 0;
    if (t > 9) return 1;
    if (Math.abs(t) > 5) {
      // 연분수 꼬리 근사
      const x = Math.abs(t);
      let cf = 0;
      for (let k = 60; k >= 1; k--) cf = k / (x + cf);
      const tail = Math.exp(-x * x / 2) / Math.sqrt(2 * Math.PI) / (x + cf);
      return t > 0 ? 1 - tail : tail;
    }
    let term = t;
    let sum = t;
    for (let k = 1; k < 200; k++) {
      term *= (t * t) / (2 * k + 1);
      sum += term;
      if (Math.abs(term) < 1e-17 * Math.abs(sum)) break;
    }
    return 0.5 + sum * Math.exp(-t * t / 2) / Math.sqrt(2 * Math.PI);
  }

  FX.linalg = {
    mat, vct, isMat, isVct, dims, mapMat, zipMat, matMul, det, inverse, transpose, matPow,
    zipVct, dot, cross, norm,
  };
  FX.stats = { sums, regression, estimateX, estimateY, statVar, normCdf, rows };
})(globalThis.FX = globalThis.FX || {});
