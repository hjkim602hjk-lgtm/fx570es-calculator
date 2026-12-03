/* 결과 서식: Norm/Fix/Sci/ENG, 분수·근호·π 자연표시, 60분법, 진법 */
(function (FX) {
  'use strict';

  const SIG = 10;

  const gcd = (a, b) => { let x = Math.abs(a); let y = Math.abs(b); while (y) [x, y] = [y, x % y]; return x; };
  const digits = (n) => String(Math.abs(Math.round(n))).length;

  function trimZeros(s) {
    if (!s.includes('.')) return s;
    return s.replace(/0+$/, '').replace(/\.$/, '');
  }

  function sciParts(x, sig) {
    const [m, e] = x.toExponential(sig - 1).split('e');
    return { m, e: Number(e) };
  }

  /**
   * 실수를 표시용 가수/지수로 변환
   * @returns {{m: string, e: (number|null)}}
   */
  function formatReal(x, fmt, engShift) {
    const f = fmt || { mode: 'norm', n: 1 };
    if (x === 0 && !engShift) {
      if (f.mode === 'fix') return { m: (0).toFixed(f.n), e: null };
      if (f.mode === 'sci') {
        const sig = f.n === 0 ? SIG : f.n;
        return { m: (0).toFixed(sig - 1), e: 0 };
      }
      return { m: '0', e: null };
    }
    if (engShift !== undefined && engShift !== null) return engFormat(x, f, engShift);
    const ax = Math.abs(x);
    if (f.mode === 'sci') {
      const p = sciParts(x, f.n === 0 ? SIG : f.n);
      return { m: p.m, e: p.e };
    }
    if (f.mode === 'fix') {
      if (ax < 1e10) {
        const s = x.toFixed(f.n);
        const intDigits = s.replace('-', '').split('.')[0].length;
        if (intDigits + f.n <= 14) return { m: s === `-${(0).toFixed(f.n)}` ? s.slice(1) : s, e: null };
      }
      const p = sciParts(x, SIG);
      return { m: trimZeros(p.m), e: p.e };
    }
    const lowLimit = f.n === 2 ? 1e-9 : 1e-2;
    const rounded = Number(x.toPrecision(SIG));
    const ar = Math.abs(rounded);
    if (ar >= 1e10 || ar < lowLimit) {
      const p = sciParts(x, SIG);
      return { m: trimZeros(p.m), e: p.e };
    }
    const intDigits = Math.floor(Math.log10(ar)) + 1;
    const dec = Math.max(0, SIG - intDigits);
    let s = rounded.toFixed(Math.min(dec, 20));
    s = trimZeros(s);
    return { m: s, e: null };
  }

  function engFormat(x, f, shift) {
    if (x === 0) return { m: '0', e: 0 };
    const sig = f.mode === 'sci' && f.n ? f.n : SIG;
    const p = sciParts(x, sig);
    let e3 = Math.floor(p.e / 3) * 3 + shift * 3;
    const mant = x / Math.pow(10, e3);
    let m = Number(mant.toPrecision(sig));
    if (Math.abs(m) >= 1e9 && shift === 0) e3 += 3;
    m = x / Math.pow(10, e3);
    let s = Number(m.toPrecision(sig)).toString();
    if (s.includes('e')) s = m.toFixed(Math.max(0, sig - 1));
    if (f.mode === 'fix') s = m.toFixed(f.n);
    return { m: f.mode === 'norm' ? trimZeros(s) : s, e: e3 };
  }

  function roundDisplay(x, fmt) {
    const p = formatReal(x, fmt, null);
    return Number(p.m) * (p.e === null ? 1 : Math.pow(10, p.e));
  }

  /* ---------- 정확한 형태 판정 ---------- */
  function toFraction(x, maxDigits) {
    const limit = maxDigits || 10;
    if (!Number.isFinite(x)) return null;
    const sign = x < 0 ? -1 : 1;
    const ax = Math.abs(x);
    if (ax >= 1e10) return null;
    let h1 = 1; let h0 = 0; let k1 = 0; let k0 = 1;
    let b = ax;
    for (let i = 0; i < 40; i++) {
      const a = Math.floor(b);
      const h2 = a * h1 + h0; const k2 = a * k1 + k0;
      h0 = h1; h1 = h2; k0 = k1; k1 = k2;
      if (k1 > 1e10) return null;
      if (Math.abs(h1 / k1 - ax) <= 1e-11 * Math.max(ax, 1e-30)) {
        if (digits(h1) + digits(k1) > limit) return null;
        return { p: sign * h1, q: k1 };
      }
      const frac = b - a;
      if (frac < 1e-15) return null;
      b = 1 / frac;
    }
    return null;
  }

  function squareFree(n) {
    let k = 1; let m = n;
    for (let d = 2; d * d <= m; d++) {
      while (m % (d * d) === 0) { m /= d * d; k *= d; }
    }
    return { k, m };
  }

  /* ---------- 두 항 √ 형태: ±a√b/c ± d√e/f (매뉴얼 범위: a,c,d,f < 100, b,e < 1000) ---------- */
  const TERM_MAX = 99;
  const RADICAND_MAX = 999;
  const PAIR_RADICAND_MAX = 50; // √b+√e 탐색 범위 (속도와 오판정 방지)
  const SQUARE_FREE = Array.from({ length: RADICAND_MAX - 1 }, (_, i) => i + 2)
    .filter((n) => squareFree(n).k === 1);
  const PAIR_FREE = [1, ...SQUARE_FREE.filter((n) => n <= PAIR_RADICAND_MAX)];
  const twoTermCache = new Map();
  const CACHE_LIMIT = 64;

  /** 계수 B·√m / D 를 기약 항 { a, m, c } 로 */
  function makeTerm(B, m, D) {
    const g = gcd(Math.abs(B), D);
    return { a: B / g, m, c: D / g };
  }

  const termOk = (t) => Math.abs(t.a) <= TERM_MAX && t.c <= TERM_MAX;

  /** 원래 fx-570ES 표시 순서: 유리수 항이 먼저, √ 항은 √ 안의 수가 큰 것부터 (√2+√3+√8 = √3+3√2) */
  const sortTerms = (terms) => [...terms].sort((x, y) => (x.m === 1 ? -1 : y.m === 1 ? 1 : y.m - x.m));

  /** D·x = B1·√m1 + B2·√m2 인 정수 B1, B2 탐색 (m1 < m2, m1=1 이면 유리수 항) */
  function findPair(y, D, m1, m2, tol) {
    const s1 = Math.sqrt(m1);
    const s2 = Math.sqrt(m2);
    for (let B2 = -TERM_MAX; B2 <= TERM_MAX; B2++) {
      if (B2 === 0) continue;
      const B1 = Math.round((y - B2 * s2) / s1);
      if (B1 === 0 || Math.abs(B1 * s1 + B2 * s2 - y) > tol) continue;
      const t1 = makeTerm(B1, m1, D);
      const t2 = makeTerm(B2, m2, D);
      if (termOk(t1) && termOk(t2)) return { kind: 'surd2', terms: sortTerms([t1, t2]) };
    }
    return null;
  }

  function searchTwoTerm(x) {
    for (let D = 1; D <= TERM_MAX; D++) {
      const y = x * D;
      const tol = 1e-12 * Math.max(1, Math.abs(y));
      for (const m of SQUARE_FREE) {
        const hit = findPair(y, D, 1, m, tol);
        if (hit) return hit;
      }
      for (let i = 1; i < PAIR_FREE.length; i++) {
        for (let j = i + 1; j < PAIR_FREE.length; j++) {
          const hit = findPair(y, D, PAIR_FREE[i], PAIR_FREE[j], tol);
          if (hit) return hit;
        }
      }
    }
    return null;
  }

  /** 1+√2, (1+√5)/2, √2+√3 같은 두 항 결과 (캐시) */
  function twoTermForm(x) {
    if (!Number.isFinite(x) || Math.abs(x) >= 1e6) return null;
    if (twoTermCache.has(x)) return twoTermCache.get(x);
    const res = searchTwoTerm(x);
    if (twoTermCache.size >= CACHE_LIMIT) twoTermCache.delete(twoTermCache.keys().next().value);
    twoTermCache.set(x, res);
    return res;
  }

  /**
   * 기호 계산(FX.surd)이 준 두 항이 값과 일치하면 그 순서 그대로 사용 (√6+2√3).
   * opt.surdHint: [{ p, q, m }] — 계산식에서 얻은 항 목록
   */
  function hintedForm(x, opt) {
    const hint = opt.surdHint;
    if (!opt.math || opt.single || opt.noSurd || !hint || hint.length !== 2) return null;
    const terms = hint.map((t) => ({ a: t.p, m: t.m, c: t.q }));
    if (!terms.every((t) => termOk(t) && t.m <= RADICAND_MAX)) return null;
    const v = terms.reduce((s, t) => s + (t.a / t.c) * Math.sqrt(t.m), 0);
    return Math.abs(v - x) <= 1e-9 * Math.max(1, Math.abs(x)) ? { kind: 'surd2', terms: sortTerms(terms) } : null;
  }

  /** x → { kind:'frac'|'surd'|'pi'|'surd2', ... } 또는 null */
  function exactForm(x, opt) {
    if (x === 0) return { kind: 'frac', p: 0, q: 1 };
    const fr = toFraction(x, 10);
    if (fr) return { kind: 'frac', p: fr.p, q: fr.q };
    const sq = toFraction(x * x, 12);
    if (sq && sq.p > 0) {
      const { k, m } = squareFree(sq.p * sq.q);
      if (m > 1) {
        const g = gcd(k, sq.q);
        const a = k / g; const c = sq.q / g;
        if (a < 100 && c < 100 && m < 1000 && Math.abs(Math.sign(x) * a * Math.sqrt(m) / c - x) <= 1e-10 * Math.abs(x)) {
          return { kind: 'surd', a: Math.sign(x) * a, m, c };
        }
      }
    }
    const pf = toFraction(x / Math.PI, 6);
    if (pf && Math.abs(pf.p) < 1000 && pf.q < 1000) return { kind: 'pi', p: pf.p, q: pf.q };
    if (opt && opt.single) return null;
    return twoTermForm(x);
  }

  /* ---------- 표시 행 생성 (렌더러가 literal 로 그림) ---------- */
  const sciNode = (m, e) => ({ t: 'sci', r: [[m], [String(e)]] });

  function decimalRow(x, fmt, engShift) {
    const p = formatReal(x, fmt, engShift);
    const m = fmt && fmt.comma ? p.m.replace('.', ',') : p.m;
    if (p.e === null) return [m];
    return [sciNode(m, p.e)];
  }

  function fracRow(p, q, mixedPref) {
    const neg = p < 0;
    const ap = Math.abs(p);
    if (q === 1) return [`${neg ? '-' : ''}${ap}`];
    const sign = neg ? ['-'] : [];
    if (mixedPref && ap > q) {
      const w = Math.floor(ap / q);
      return [...sign, { t: 'mixed', r: [[String(w)], [String(ap % q)], [String(q)]] }];
    }
    return [...sign, { t: 'frac', r: [[String(ap)], [String(q)]] }];
  }

  /** 항 하나의 분자 행 (부호 제외): 3√2, √2, 5 */
  function termNumerator(t) {
    const a = Math.abs(t.a);
    if (t.m === 1) return [String(a)];
    return [...(a !== 1 ? [String(a)] : []), { t: 'sqrt', r: [[String(t.m)]] }];
  }

  /** 두 항: 분모가 같으면 (1+√5)/2 처럼 하나의 분수로, 다르면 1/2+√3/3 */
  /** 매뉴얼: √ 형태 결과는 공통분모로 묶는다 (√3/11 + √2/10 = (10√3+11√2)/110) */
  function surd2Row(terms) {
    const [t1, t2] = terms;
    const den = (t1.c / gcd(t1.c, t2.c)) * t2.c;
    const n1 = { ...t1, a: t1.a * (den / t1.c) };
    const n2 = { ...t2, a: t2.a * (den / t2.c) };
    const top = [...(n1.a < 0 ? ['-'] : []), ...termNumerator(n1), n2.a < 0 ? '-' : '+', ...termNumerator(n2)];
    return den === 1 ? top : [{ t: 'frac', r: [top, [String(den)]] }];
  }

  function exactRow(ex, mixedPref) {
    if (ex.kind === 'frac') return fracRow(ex.p, ex.q, mixedPref);
    if (ex.kind === 'surd2') return surd2Row(ex.terms);
    if (ex.kind === 'surd') {
      const neg = ex.a < 0;
      const a = Math.abs(ex.a);
      const top = [...(a !== 1 ? [String(a)] : []), { t: 'sqrt', r: [[String(ex.m)]] }];
      const sign = neg ? ['-'] : [];
      if (ex.c === 1) return [...sign, ...top];
      return [...sign, { t: 'frac', r: [top, [String(ex.c)]] }];
    }
    const neg = ex.p < 0;
    const p = Math.abs(ex.p);
    const top = [...(p !== 1 ? [String(p)] : []), 'π'];
    const sign = neg ? ['-'] : [];
    if (ex.q === 1) return [...sign, ...top];
    return [...sign, { t: 'frac', r: [top, [String(ex.q)]] }];
  }

  function lineFracRow(ex, mixedPref) {
    if (ex.kind !== 'frac' || ex.q === 1) return null;
    const neg = ex.p < 0 ? '-' : '';
    const ap = Math.abs(ex.p);
    if (mixedPref && ap > ex.q) return [`${neg}${Math.floor(ap / ex.q)}⌟${ap % ex.q}⌟${ex.q}`];
    return [`${neg}${ap}⌟${ex.q}`];
  }

  function dmsRow(x) {
    const neg = x < 0;
    let ax = Math.abs(x);
    let d = Math.floor(ax);
    let mRaw = (ax - d) * 60;
    let m = Math.floor(mRaw + 1e-9);
    let s = Number(((mRaw - m) * 60).toFixed(2));
    if (s >= 60) { s -= 60; m += 1; }
    if (m >= 60) { m -= 60; d += 1; }
    if (d >= 1e7) return null;
    ax = `${trimZeros(String(s))}`;
    return [`${neg ? '-' : ''}${d}°${m}'${ax}"`];
  }

  function baseString(n, base) {
    if (!Number.isFinite(n)) FX.fail(FX.ERR.MATH);
    const v = Math.trunc(n);
    if (base === 2) {
      if (v < -32768 || v > 32767) FX.fail(FX.ERR.MATH);
      return (v & 0xFFFF).toString(2).padStart(16, '0');
    }
    if (v < -2147483648 || v > 2147483647) FX.fail(FX.ERR.MATH);
    if (base === 10) return String(v);
    const width = { 16: 8, 8: 11 }[base];
    return (v >>> 0).toString(base).toUpperCase().padStart(width, '0');
  }

  /** 소인수분해 (fx-570ES PLUS FACT: 최대 10자리 양의 정수, 1018081 초과 소인수는 괄호 표기) */
  const FACT_PRIME_LIMIT = 1018081;
  function factorize(n) {
    if (!Number.isInteger(n) || n < 2 || n > 9999999999) return null;
    const factors = [];
    let rem = n;
    let c = 0;
    while (rem % 2 === 0) { rem /= 2; c++; }
    if (c) factors.push({ p: 2, e: c });
    for (let d = 3; d * d <= rem && d <= 1009; d += 2) {
      c = 0;
      while (rem % d === 0) { rem /= d; c++; }
      if (c) factors.push({ p: d, e: c });
    }
    if (rem > 1 && rem <= FACT_PRIME_LIMIT) {
      // 1009 초과의 소인수도 1018081 이하이면 소수이므로 분해 가능, 1009^2 이하라면 이미 소수
      factors.push({ p: rem, e: 1 });
      rem = 1;
    } else if (rem > FACT_PRIME_LIMIT) {
      // 1018081 초과의 남은 수: 1009 이하 인수는 모두 제거된 상태, 추가 분해(<=1018081) 검사
      for (let d = 1011; d * d <= rem && d <= 100000; d += 2) {
        c = 0;
        while (rem % d === 0) { rem /= d; c++; }
        if (c) factors.push({ p: d, e: c });
      }
      if (rem > 1) factors.push(rem > FACT_PRIME_LIMIT ? { p: rem, e: 1, unfactored: true } : { p: rem, e: 1 });
    }
    return factors;
  }

  function factRow(n) {
    const fs = factorize(n);
    if (!fs) return null;
    const row = [];
    fs.forEach((f, idx) => {
      if (idx > 0) row.push('×');
      row.push(f.unfactored ? `(${f.p})` : String(f.p));
      if (f.e > 1) row.push({ t: 'pow', r: [[String(f.e)]] });
    });
    return row;
  }

  /**
   * 실수 결과 표시 행
   * @param {number} x
   * @param {object} opt { math, fmt, view:{decimal, dms, eng, mixed}, approx }
   */
  function realRow(x, opt) {
    const v = opt.view || {};
    if (v.fact) {
      const fr = factRow(x);
      if (fr) return fr;
    }
    if (v.dms) {
      const r = dmsRow(x);
      if (r) return r;
    }
    if (v.eng !== null && v.eng !== undefined) return decimalRow(x, opt.fmt, v.eng);
    const wantExact = opt.math ? !v.decimal : !!v.exact;
    if (wantExact && !opt.approx && opt.fmt.mode === 'norm') {
      const ex = hintedForm(x, opt) || exactForm(x, { single: !opt.math || opt.single });
      const surdBlocked = opt.noSurd && ex && (ex.kind === 'surd' || ex.kind === 'surd2');
      if (ex && !surdBlocked && !(ex.kind === 'frac' && ex.q === 1)) {
        if (opt.math) return exactRow(ex, opt.mixed);
        const lf = lineFracRow(ex, opt.mixed);
        if (lf) return lf;
      }
    }
    return decimalRow(x, opt.fmt, null);
  }

  /** 복소수 결과 표시 행 */
  function complexRow(z, opt) {
    const polar = opt.polar;
    if (polar) {
      if (z.re === 0 && z.im === 0) return realRow(0, opt);
      const r = Math.hypot(z.re, z.im);
      const th = FX.evaluator.fromRad(Math.atan2(z.im, z.re), { ctx: opt.ctx });
      return [...realRow(r, opt), '∠', ...realRow(th, opt)];
    }
    if (z.im === 0) return realRow(z.re, opt);
    const imAbs = Math.abs(z.im);
    // 허수부가 두 항이면 a+1+√2i 처럼 모호해지므로 한 항 형태만 허용
    const imPart = imAbs === 1 ? [] : realRow(imAbs, { ...opt, single: true });
    const sign = z.im < 0 ? '-' : '+';
    if (z.re === 0) return [...(z.im < 0 ? ['-'] : []), ...imPart, 'i'];
    return [...realRow(z.re, opt), sign, ...imPart, 'i'];
  }

  FX.fmt = {
    formatReal, roundDisplay, toFraction, exactForm, realRow, complexRow,
    decimalRow, baseString, dmsRow, trimZeros, gcd, factorize, factRow,
  };
})(globalThis.FX = globalThis.FX || {});
