/* 입력 토큰 정의: id → { d: 표시문자, k: 종류, ... } */
(function (FX) {
  'use strict';

  const T = {};
  const def = (id, k, d, extra) => { T[id] = Object.freeze({ id, k, d: d === undefined ? id : d, ...(extra || {}) }); };

  '0123456789'.split('').forEach((c) => def(c, 'digit'));
  def('.', 'dot');
  def('E', 'E', '×10', { line: 'E' });

  // 이항 연산자 (prec: 높을수록 먼저)
  def('+', 'op', '+', { prec: 3 });
  def('−', 'op', '−', { prec: 3 });
  def('×', 'op', '×', { prec: 4 });
  def('÷', 'op', '÷', { prec: 4 });
  def('•', 'op', '•', { prec: 5 });
  def('∠', 'op', '∠', { prec: 7 }); // 원래 기종: nPr·nCr 과 같은 우선순위(6)
  def('P', 'op', 'P', { prec: 7 });
  def('C', 'op', 'C', { prec: 7 });
  def('and', 'op', ' and ', { prec: 2 });
  def('or', 'op', ' or ', { prec: 1 });
  def('xor', 'op', ' xor ', { prec: 1 });
  def('xnor', 'op', ' xnor ', { prec: 1 });

  def('neg', 'neg', '-');
  def('(', 'lp');
  def(')', 'rp');
  def(',', 'comma');
  def(':', 'colon');
  def('=', 'eq');

  // 후위 연산자
  ['²', '³', '⁻¹', '!', '%'].forEach((p) => def(p, 'post'));
  def('°dms', 'dms', '°');
  def('°u', 'post', '°');
  def('ʳ', 'post');
  def('ᵍ', 'post');
  def('x̂', 'post');
  def('ŷ', 'post');
  def('x̂₁', 'post');
  def('x̂₂', 'post');
  def('▶t', 'post');
  def('▶r∠θ', 'post');
  def('▶a+bi', 'post');
  def('⌟', 'fsep', '⌟');

  // 괄호 함수
  const FUNCS = ['sin(', 'cos(', 'tan(', 'sin⁻¹(', 'cos⁻¹(', 'tan⁻¹(',
    'sinh(', 'cosh(', 'tanh(', 'sinh⁻¹(', 'cosh⁻¹(', 'tanh⁻¹(',
    'log(', 'ln(', '√(', '∛(', '10^(', 'e^(', 'Abs(', 'Pol(', 'Rec(', 'Rnd(', 'RanInt#(',
    'det(', 'Trn(', 'arg(', 'Conjg(', 'P(', 'Q(', 'R(', '∫(', 'd/dx(', 'Σ(',
    'Not(', 'Neg('];
  FUNCS.forEach((f) => def(f, 'func'));
  def('^(', 'func', '^(', { linPost: 'pow' });
  def('ˣ√(', 'func', 'ˣ√(', { linPost: 'root' });

  // 변수·상수
  ['A', 'B', 'C_', 'D', 'E_', 'F', 'X', 'Y', 'M'].forEach((v) => def(v, 'var', v.replace('_', '')));
  ['hA', 'hB', 'hC', 'hD', 'hE', 'hF'].forEach((h) => def(h, 'hex', h[1]));
  def('π', 'const');
  def('ℯ', 'const', 'e');
  def('i', 'const');
  def('Ans', 'const');
  def('PreAns', 'const');
  def('Ran#', 'const');
  ['MatA', 'MatB', 'MatC', 'MatAns'].forEach((m) => def(m, 'mat'));
  ['VctA', 'VctB', 'VctC', 'VctAns'].forEach((v) => def(v, 'vct'));

  // 진법 접두사
  def('pd', 'bpre', 'd', { base: 10 });
  def('ph', 'bpre', 'h', { base: 16 });
  def('pb', 'bpre', 'b', { base: 2 });
  def('po', 'bpre', 'o', { base: 8 });

  // 통계 변수
  ['n', 'x̄', 'xσn', 'xsn', 'ȳ', 'yσn', 'ysn', 'Σx²', 'Σx', 'Σy²', 'Σy', 'Σxy',
    'Σx³', 'Σx²y', 'Σx⁴', 'minX', 'maxX', 'minY', 'maxY'].forEach((s) => def(s, 'stat'));
  // 원래 fx-570ES 표기: 표본표준편차는 xσn-1 / yσn-1
  def('xsn', 'stat', 'xσn-1');
  def('ysn', 'stat', 'yσn-1');
  def('rA', 'stat', 'A');
  def('rB', 'stat', 'B');
  def('rC', 'stat', 'C');
  def('rr', 'stat', 'r');

  // 과학 상수 / 단위 변환
  FX.data.CONSTANTS.forEach((c, i) => def(`k${i + 1}`, 'sci', c.sym, { idx: i }));
  FX.data.CONVERSIONS.forEach((c, i) => def(`cv${i + 1}`, 'post', c.label, { conv: i }));

  /** 시작 위치에 Ans를 붙여야 하는 키(결과 직후 입력) */
  const ANS_CONTINUE = new Set(['+', '−', '×', '÷', '²', '³', '⁻¹', '!', '%', 'P', 'C', '∠', '•',
    'and', 'or', 'xor', 'xnor', '^(', 'ˣ√(', 'x̂', 'ŷ', 'x̂₁', 'x̂₂', '▶t', '°u', 'ʳ', 'ᵍ',
    '▶r∠θ', '▶a+bi', 'node:pow']);
  FX.data.CONVERSIONS.forEach((c, i) => ANS_CONTINUE.add(`cv${i + 1}`));

  FX.tokens = { T, ANS_CONTINUE, get: (id) => T[id] };
})(globalThis.FX = globalThis.FX || {});
