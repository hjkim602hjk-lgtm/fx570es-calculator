/*
 * √ 형태 결과 판정을 위한 작은 기호 계산기 (원래 fx-570ES 매뉴얼 "√ Form Calculation Range").
 * 값 = 항 목록 [{ p, q, m }] (p/q · √m, m 은 제곱 인수 없는 자연수, 1 이면 유리수 항).
 * - 계산 도중 어느 값이든 √ 항이 있으면서 세 항 이상이거나 계수 범위(a,c,d,f<100, b,e<1000)를
 *   벗어나면 결과는 소수로 표시된다: 150√2÷25, 23×(5−2√3), (1+√2+√3)(1−√2−√3)
 * - 숫자·√·+−×÷·분수·x²·x³·x⁻¹ 만 다루며, 그 밖의 것이 있으면 null (숫자 판정으로 대체)
 */
(function (FX) {
  'use strict';

  const MAX_TERMS = 6;
  const COEF_LIMIT = 100;
  const RADICAND_LIMIT = 1000;
  const OUT_OF_RANGE = { decimal: true };
  const MAX_INT = 1e12;
  const MAX_POW = 8;

  const gcd = (a, b) => { let x = Math.abs(a); let y = Math.abs(b); while (y) [x, y] = [y, x % y]; return x || 1; };

  function squareFree(n) {
    let k = 1; let m = n;
    for (let d = 2; d * d <= m; d++) {
      while (m % (d * d) === 0) { m /= d * d; k *= d; }
    }
    return { k, m };
  }

  /** p/q 기약 + 크기 검사 (너무 크면 기호 계산 포기) */
  function term(p, q, m) {
    if (q === 0) return null;
    const s = q < 0 ? -1 : 1;
    const g = gcd(p, q);
    const t = { p: (s * p) / g, q: Math.abs(q) / g, m };
    if (!Number.isSafeInteger(t.p) || !Number.isSafeInteger(t.q) || Math.abs(t.p) > MAX_INT || t.q > MAX_INT) return null;
    return t;
  }

  /** 같은 √m 끼리 합치며, 처음 나온 순서를 유지 */
  function addTerm(list, t) {
    if (!list || !t) return null;
    const i = list.findIndex((x) => x.m === t.m);
    if (i < 0) return t.p === 0 ? list : [...list, t];
    const sum = term(list[i].p * t.q + t.p * list[i].q, list[i].q * t.q, t.m);
    if (!sum) return null;
    return sum.p === 0 ? list.filter((_, j) => j !== i) : list.map((x, j) => (j === i ? sum : x));
  }

  const add = (a, b) => (a && b ? b.reduce(addTerm, a) : null);
  const neg = (a) => (a ? a.map((t) => ({ ...t, p: -t.p })) : null);

  function mulTerm(x, y) {
    const { k, m } = squareFree(x.m * y.m);
    return term(x.p * y.p * k, x.q * y.q, m);
  }

  function mul(a, b) {
    if (!a || !b) return null;
    let out = [];
    for (const x of a) for (const y of b) out = addTerm(out, mulTerm(x, y));
    return out && out.length <= MAX_TERMS ? out : null;
  }

  /** 분모를 유리화: 한 항이면 √m 을 곱하고, 두 항이면 켤레를 곱한다 */
  function div(a, b) {
    if (!a || !b || b.length === 0 || b.length > 2) return null;
    if (b.length === 2) {
      const conj = [b[0], { ...b[1], p: -b[1].p }];
      return div(mul(a, conj), mul(b, conj));
    }
    const [t] = b;
    if (t.p === 0) return null;
    // 1 / (p/q·√m) = q·√m / (p·m)
    const inv = term(t.q, t.p * t.m, t.m);
    return inv ? mul(a, [inv]) : null;
  }

  function sqrt(a) {
    if (!a || a.length > 1) return null;
    if (a.length === 0) return [];
    const [t] = a;
    if (t.m !== 1 || t.p < 0) return null;
    const { k, m } = squareFree(t.p * t.q); // √(p/q) = √(pq)/q
    const r = term(k, t.q, m);
    return r ? [r] : null;
  }

  function powInt(a, n) {
    if (!a || !Number.isInteger(n) || Math.abs(n) > MAX_POW) return null;
    let r = [{ p: 1, q: 1, m: 1 }];
    for (let i = 0; i < Math.abs(n); i++) r = mul(r, a);
    return n < 0 ? div([{ p: 1, q: 1, m: 1 }], r) : r;
  }

  function fromNumber(v) {
    const fr = FX.fmt.toFraction(v, 12);
    return fr ? [term(fr.p, fr.q, 1)].filter(Boolean) : null;
  }

  const ratValue = (a) => (a && a.length === 1 && a[0].m === 1 ? a[0].p / a[0].q : (a && a.length === 0 ? 0 : null));

  const BIN = { '+': add, '−': (a, b) => add(a, neg(b)), '×': mul, '×i': mul, '÷': div, frac: div };
  const POST = { '²': 2, '³': 3, '⁻¹': -1 };

  /** 매뉴얼 범위 검사: √ 항이 있는 중간값은 두 항 이하, 각 계수 범위 안이어야 한다 */
  function checked(v) {
    if (!v || !v.some((t) => t.m > 1)) return v;
    const bad = v.length > 2 || v.some((t) => Math.abs(t.p) >= COEF_LIMIT || t.q >= COEF_LIMIT || t.m >= RADICAND_LIMIT);
    if (bad) throw OUT_OF_RANGE;
    return v;
  }

  function walk(n) {
    return checked(walkRaw(n));
  }

  function walkRaw(n) {
    if (!n) return null;
    switch (n.k) {
      case 'num': return fromNumber(n.v);
      case 'neg': return neg(walk(n.a));
      case 'bin': return BIN[n.op] ? BIN[n.op](walk(n.a), walk(n.b)) : null;
      case 'post': return POST[n.op] !== undefined ? powInt(walk(n.a), POST[n.op]) : null;
      case 'pow': return powInt(walk(n.a), ratValue(walk(n.b)));
      case 'call': return n.f === '√(' && n.args.length === 1 ? sqrt(walk(n.args[0])) : null;
      case 'mixedT': return add(walk(n.w), div(walk(n.n), walk(n.d)));
      default: return null;
    }
  }

  /**
   * 수식 행 → 항 목록, { decimal: true } (범위 밖 → 소수 표시), 또는 null (해석 불가)
   */
  function evaluateRow(row, ctx) {
    try {
      return walk(FX.parser.parseExprRow(row, ctx));
    } catch (e) {
      if (e === OUT_OF_RANGE) return OUT_OF_RANGE;
      return null; // 기호 계산은 보조 수단이므로 실패하면 숫자 판정에 맡긴다
    }
  }

  /*
   * 매뉴얼: √ 형태 결과가 가능한 계산은 √·x²·x³·x⁻¹ 를 쓴 사칙연산, 삼각함수, 복소수 Abs,
   * CMPLX 극형식뿐. log3+√2 처럼 √ 나 분수로 나타낼 수 없는 항이 있으면 소수로 표시.
   */
  const SURD_NODES = new Set(['frac', 'mixed', 'sqrt', 'abs']);
  const SURD_KINDS = new Set(['digit', 'dot', 'E', 'neg', 'lp', 'rp', 'var', 'comma', 'fsep']);
  const SURD_FUNCS = new Set(['sin(', 'cos(', 'tan(', 'sin⁻¹(', 'cos⁻¹(', 'tan⁻¹(', '√(', 'Abs(', 'arg(', 'Conjg(']);
  const SURD_POSTS = new Set(['²', '³', '⁻¹', '°u', 'ʳ', 'ᵍ', '▶r∠θ', '▶a+bi']);
  const SURD_OPS = new Set(['+', '−', '×', '÷', '∠']);
  const SURD_CONSTS = new Set(['π', 'i', 'Ans']);

  function tokenAllowsSurd(x) {
    const t = FX.tokens.T[x];
    if (!t) return x === '⌟';
    if (SURD_KINDS.has(t.k)) return true;
    if (t.k === 'op') return SURD_OPS.has(x);
    if (t.k === 'func') return SURD_FUNCS.has(x);
    if (t.k === 'post') return SURD_POSTS.has(x);
    if (t.k === 'const') return SURD_CONSTS.has(x);
    return false;
  }

  function allowsSurd(row) {
    return row.every((x) => (typeof x === 'object'
      ? SURD_NODES.has(x.t) && x.r.every(allowsSurd)
      : tokenAllowsSurd(x)));
  }

  const valueOf = (terms) => terms.reduce((s, t) => s + (t.p / t.q) * Math.sqrt(t.m), 0);

  FX.surd = { evaluateRow, allowsSurd, valueOf, add, mul, div, sqrt };
})(globalThis.FX = globalThis.FX || {});
