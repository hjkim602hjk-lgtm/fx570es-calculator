/* 엔진 단위 테스트: node --test tests/ */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

['complex', 'data', 'tokens', 'parser', 'linalg', 'evaluator', 'numfmt', 'surd'].forEach((f) => {
  require(path.join(__dirname, '..', 'js', `${f}.js`));
});
const FX = globalThis.FX;

function ctx(extra) {
  return {
    angle: 'deg', complex: false, base: null, vars: {}, ans: undefined,
    stat: { type: 'lin', rows: [], freq: false }, mats: {}, vcts: {},
    fmt: { mode: 'norm', n: 1 }, ...extra,
  };
}
const R = (x) => FX.cx.C(x, 0);

function calc(row, extra) {
  const c = ctx(extra);
  return FX.evaluator.run(FX.parser.parseStatement(row, c), c);
}
const val = (row, extra) => FX.evaluator.real(calc(row, extra));
const near = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) <= eps * Math.max(1, Math.abs(b)), `${a} != ${b}`);
const errOf = (fn) => { try { fn(); } catch (e) { return e.kind; } return null; };

test('사칙연산과 우선순위', () => {
  assert.equal(val(['2', '+', '3', '×', '4']), 14);
  assert.equal(val(['(', '2', '+', '3', ')', '×', '4']), 20);
  assert.equal(val(['neg', '2', '²']), -4);
  assert.equal(val(['1', '0', '÷', '4']), 2.5);
});

test('원래 fx-570ES: 곱셈 기호 생략은 ×÷ 와 같은 우선순위 (왼쪽부터)', () => {
  near(val(['1', '÷', '2', 'π']), Math.PI / 2);
  near(val(['6', '÷', '2', '(', '1', '+', '2', ')']), 9);
  near(val(['1', '÷', '(', '2', 'π', ')']), 1 / (2 * Math.PI));
});

test('삼각함수 각도 단위와 정확값', () => {
  near(val(['sin(', '3', '0', ')']), 0.5, 1e-15);
  assert.equal(val(['sin(', '1', '8', '0', ')']), 0);
  assert.equal(errOf(() => val(['tan(', '9', '0', ')'])), 'Math ERROR');
  near(val(['cos(', 'π', ')'], { angle: 'rad' }), -1);
  near(val(['sin⁻¹(', '1', ')'], { angle: 'gra' }), 100);
});

test('지수·로그·근호', () => {
  near(val(['log(', '1', '0', '0', '0', ')']), 3);
  near(val(['log(', '2', ',', '8', ')']), 3);
  near(val([{ t: 'logab', r: [['3'], ['8', '1']] }]), 4);
  near(val([{ t: 'sqrt', r: [['1', '6']] }]), 4);
  near(val([{ t: 'root', r: [['3'], ['neg', '8']] }]), -2);
  near(val(['2', { t: 'pow', r: [['1', '0']] }]), 1024);
  assert.equal(errOf(() => val(['√(', 'neg', '4', ')'])), 'Math ERROR');
});

test('분수 템플릿과 LineIO 분수', () => {
  near(val([{ t: 'frac', r: [['1'], ['3']] }, '+', { t: 'frac', r: [['1'], ['6']] }]), 0.5);
  near(val(['1', '⌟', '2', '⌟', '3']), 1 + 2 / 3);
});

test('팩토리얼·순열·조합·퍼센트', () => {
  assert.equal(val(['5', '!']), 120);
  assert.equal(val(['5', 'P', '2']), 20);
  assert.equal(val(['1', '0', 'C', '3']), 120);
  assert.equal(val(['5', '0', '%']), 0.5);
  assert.equal(errOf(() => val(['7', '0', '!'])), 'Math ERROR');
});

test('지수 표기 입력과 60분법 입력', () => {
  assert.equal(val(['2', 'E', 'neg', '3']), 0.002);
  near(val(['1', '°dms', '3', '0', '°dms']), 1.5);
});

test('적분·미분·Σ', () => {
  near(val([{ t: 'int', r: [['X', '²'], ['0'], ['3']] }]), 9, 1e-8);
  near(val([{ t: 'int', r: [[{ t: 'sqrt', r: [['X']] }], ['0'], ['1']] }]), 2 / 3, 1e-7);
  near(val([{ t: 'deriv', r: [['X', '³'], ['2']] }]), 12, 1e-8);
  assert.equal(val([{ t: 'sum', r: [['X'], ['1'], ['1', '0', '0']] }]), 5050);
});

test('복소수 모드', () => {
  const z = calc(['(', '1', '+', 'i', ')', '²'], { complex: true });
  near(z.re, 0); near(z.im, 2);
  const p = calc(['2', '∠', '9', '0'], { complex: true });
  near(p.re, 0); near(p.im, 2);
  assert.equal(errOf(() => calc(['i'])), 'Syntax ERROR');
});

test('Pol / Rec', () => {
  const p = calc(['Pol(', '1', ',', '1', ')']);
  near(p.a.re, Math.SQRT2); near(p.b.re, 45);
  const r = calc(['Rec(', '2', ',', '6', '0', ')']);
  near(r.a.re, 1); near(r.b.re, Math.sqrt(3));
});

test('진법 연산', () => {
  assert.equal(val(['ph', '1', 'hF', '+', '1'], { base: 16 }), 32);
  assert.equal(val(['hF', 'hF', 'hF', 'hF', 'hF', 'hF', 'hF', 'hF'], { base: 16 }), -1);
  assert.equal(val(['7', '÷', '2'], { base: 10 }), 3);
  assert.equal(val(['1', '1', '0', 'and', '0', '1', '1'], { base: 2 }), 2);
  assert.equal(FX.fmt.baseString(-1, 16), 'FFFFFFFF');
});

test('통계 회귀', () => {
  const stat = { type: 'lin', freq: false, rows: [{ x: 1, y: 3 }, { x: 2, y: 5 }, { x: 3, y: 7 }] };
  near(val(['rA'], { stat }), 1);
  near(val(['rB'], { stat }), 2);
  near(val(['rr'], { stat }), 1);
  near(val(['4', 'ŷ'], { stat }), 9);
  near(val(['x̄'], { stat }), 2);
  near(FX.stats.normCdf(0), 0.5);
  near(FX.stats.normCdf(1.96), 0.9750021048517795, 1e-9);
});

test('행렬·벡터', () => {
  const L = FX.linalg;
  const m = (a) => L.mat(a.map((r) => r.map(R)));
  const mats = { MatA: m([[1, 2], [3, 4]]), MatB: m([[0, 1], [1, 0]]) };
  near(FX.evaluator.real(calc(['det(', 'MatA', ')'], { mats })), -2);
  const inv = calc(['MatA', '⁻¹'], { mats });
  near(inv.m[0][0].re, -2); near(inv.m[1][1].re, -0.5);
  const prod = calc(['MatA', '×', 'MatB'], { mats });
  near(prod.m[0][0].re, 2);
  const vcts = { VctA: L.vct([1, 0, 0].map(R)), VctB: L.vct([0, 1, 0].map(R)) };
  const cr = calc(['VctA', '×', 'VctB'], { vcts });
  near(cr.v[2].re, 1);
  near(FX.evaluator.real(calc(['VctA', '•', 'VctB'], { vcts })), 0);

  // 5×5 행렬식·역행렬·전치 및 4×5 × 5×3 곱셈
  const m5 = m([
    [2, 1, 0, 0, 0],
    [0, 3, 1, 0, 0],
    [0, 0, 4, 1, 0],
    [0, 0, 0, 5, 1],
    [1, 0, 0, 0, 2],
  ]);
  const inv5 = calc(['MatA', '⁻¹'], { mats: { MatA: m5 } });
  near(FX.evaluator.real(calc(['det(', 'MatA', ')'], { mats: { MatA: m5 } })), 241);
  const prod5 = L.matMul(m5, inv5);
  for (let i = 0; i < 5; i++) {
    for (let j = 0; j < 5; j++) near(prod5.m[i][j].re, i === j ? 1 : 0, 1e-12);
  }
  const tr5 = L.transpose(m5);
  assert.equal(tr5.m[0][4].re, 1);
  assert.equal(tr5.m[4][0].re, 0);
  const a45 = m(Array.from({ length: 4 }, (_, i) => Array.from({ length: 5 }, (_, j) => i + j)));
  const b53 = m(Array.from({ length: 5 }, (_, i) => Array.from({ length: 3 }, (_, j) => i * 2 + j)));
  assert.deepEqual(L.dims(L.matMul(a45, b53)), [4, 3]);
});

test('결과 자연표시 판정', () => {
  assert.deepEqual(FX.fmt.exactForm(0.75), { kind: 'frac', p: 3, q: 4 });
  assert.deepEqual(FX.fmt.exactForm(Math.sqrt(8)), { kind: 'surd', a: 2, m: 2, c: 1 });
  assert.deepEqual(FX.fmt.exactForm(Math.PI / 2), { kind: 'pi', p: 1, q: 2 });
  assert.equal(FX.fmt.exactForm(Math.log(2)), null);
});

test('두 항 √ 결과: 1+√2, (1+√5)/2, √3+√2 (큰 √ 먼저), 1/2−√3/3', () => {
  const t = (a, m, c) => ({ a, m, c });
  assert.deepEqual(FX.fmt.exactForm(1 + Math.SQRT2), { kind: 'surd2', terms: [t(1, 1, 1), t(1, 2, 1)] });
  assert.deepEqual(FX.fmt.exactForm((1 + Math.sqrt(5)) / 2), { kind: 'surd2', terms: [t(1, 1, 2), t(1, 5, 2)] });
  assert.deepEqual(FX.fmt.exactForm(Math.SQRT2 + Math.sqrt(3)), { kind: 'surd2', terms: [t(1, 3, 1), t(1, 2, 1)] });
  assert.deepEqual(FX.fmt.exactForm(0.5 - Math.sqrt(3) / 3), { kind: 'surd2', terms: [t(1, 1, 2), t(-1, 3, 3)] });
  assert.deepEqual(FX.fmt.exactForm(-2 - 3 * Math.sqrt(7)), { kind: 'surd2', terms: [t(-2, 1, 1), t(-3, 7, 1)] });
  // 한 항 판정이 우선, LineIO(single) 에서는 두 항을 만들지 않음
  assert.equal(FX.fmt.exactForm(Math.sqrt(8)).kind, 'surd');
  assert.equal(FX.fmt.exactForm(1 + Math.SQRT2, { single: true }), null);
});

test('두 항 √ 표시 행', () => {
  const opt = { math: true, fmt: { mode: 'norm', n: 1 }, view: {} };
  const row = FX.fmt.realRow((1 + Math.sqrt(5)) / 2, opt);
  assert.equal(row.length, 1);
  assert.equal(row[0].t, 'frac');
  assert.deepEqual(row[0].r[1], ['2']);
  assert.deepEqual(FX.fmt.realRow(1 - Math.SQRT2, opt), ['1', '-', { t: 'sqrt', r: [['2']] }]);
});

test('무리수가 아닌 값은 빠르게 소수로 판정', () => {
  const start = Date.now();
  [Math.log(3), Math.sin(1), Math.E, 0.123456789123].forEach((x) => assert.equal(FX.fmt.exactForm(x), null));
  assert.ok(Date.now() - start < 2000, `too slow: ${Date.now() - start}ms`);
});

test('표시 서식', () => {
  const f = FX.fmt.formatReal;
  assert.deepEqual(f(1 / 3, { mode: 'norm', n: 1 }), { m: '0.3333333333', e: null });
  assert.deepEqual(f(0.001, { mode: 'norm', n: 1 }), { m: '1', e: -3 });
  assert.deepEqual(f(0.001, { mode: 'norm', n: 2 }), { m: '0.001', e: null });
  assert.deepEqual(f(2 / 3, { mode: 'fix', n: 3 }), { m: '0.667', e: null });
  assert.deepEqual(f(1234, { mode: 'sci', n: 3 }), { m: '1.23', e: 3 });
  assert.deepEqual(f(12345, { mode: 'norm', n: 1 }, 0), { m: '12.345', e: 3 });
});

test('오류 종류', () => {
  assert.equal(errOf(() => val(['1', '÷', '0'])), 'Math ERROR');
  assert.equal(errOf(() => val(['2', '+'])), 'Syntax ERROR');
  assert.equal(errOf(() => val([')'])), 'Syntax ERROR');
});

test('기호 √ 계산: 분배·유리화·제곱', () => {
  const row = (r) => FX.surd.evaluateRow(r, { angle: 'deg', vars: {}, ans: FX.cx.ZERO });
  const sq = (n) => ({ t: 'sqrt', r: [[String(n)]] });
  assert.deepEqual(row(['(', sq(2), '+', '2', ')', sq(3)]), [{ p: 1, q: 1, m: 6 }, { p: 2, q: 1, m: 3 }]);
  assert.deepEqual(row(['(', '1', '+', sq(2), ')', '²']), [{ p: 3, q: 1, m: 1 }, { p: 2, q: 1, m: 2 }]);
  assert.deepEqual(row([{ t: 'frac', r: [['1'], ['1', '+', sq(2)]] }]), [{ p: -1, q: 1, m: 1 }, { p: 1, q: 1, m: 2 }]);
  assert.equal(row(['sin(', '3', '0']), null);
});

test('소인수분해 (FACT)', () => {
  assert.deepEqual(FX.fmt.factorize(12), [{ p: 2, e: 2 }, { p: 3, e: 1 }]);
  assert.deepEqual(FX.fmt.factorize(1014), [{ p: 2, e: 1 }, { p: 3, e: 1 }, { p: 13, e: 2 }]);
  assert.deepEqual(FX.fmt.factorize(17), [{ p: 17, e: 1 }]);
  assert.deepEqual(FX.fmt.factorize(1013 * 1019), [{ p: 1013, e: 1 }, { p: 1019, e: 1 }]);
  assert.deepEqual(FX.fmt.factorize(2 * 10000019), [{ p: 2, e: 1 }, { p: 10000019, e: 1, unfactored: true }]);
  assert.equal(FX.fmt.factorize(1), null);
  assert.equal(FX.fmt.factorize(-6), null);
  assert.equal(FX.fmt.factorize(3.5), null);
});

test('BASE-N 범위 경계: -2147483648 허용, BIN 16비트 초과 Math ERROR', () => {
  assert.equal(val(['−', '2', '1', '4', '7', '4', '8', '3', '6', '4', '8'], { base: 10 }), -2147483648);
  assert.equal(errOf(() => FX.fmt.baseString(32768, 2)), 'Math ERROR');
  assert.equal(errOf(() => FX.fmt.baseString(-32769, 2)), 'Math ERROR');
  assert.equal(FX.fmt.baseString(-32768, 2), '1000000000000000');
});

test('단위 변환 cal↔J 공식 상수(4.1858) 및 arg(0) 오류', () => {
  near(val(['1', 'cv40']), 4.1858, 1e-12);
  near(val(['4', '.', '1', '8', '5', '8', 'cv39']), 1, 1e-12);
  assert.equal(errOf(() => calc(['arg(', '0', ')'], { complex: true })), 'Math ERROR');
});
