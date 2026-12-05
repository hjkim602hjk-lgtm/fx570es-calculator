/* 키 입력 시퀀스 통합 테스트: node --test tests/ */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

['complex', 'data', 'tokens', 'parser', 'linalg', 'evaluator', 'numfmt', 'surd', 'solver', 'editor', 'keymap', 'calc', 'menus', 'calcsolve', 'modes']
  .forEach((f) => require(path.join(__dirname, '..', 'js', `${f}.js`)));
const FX = globalThis.FX;

/** HTML 결과를 사람이 읽는 텍스트로 */
const text = (html) => (html || '').replace(/<[^>]+>/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();

function session() {
  const c = new FX.Calc();
  const press = (seq) => { seq.split(' ').forEach((k) => c.press(k)); return text(c.view().html); };
  return { c, press };
}

test('분수 자연표시와 S⇔D', () => {
  const { press } = session();
  assert.match(press('FRAC 1 DOWN 3 RIGHT ADD FRAC 1 DOWN 6 EQ'), /1 2$/);
  assert.match(press('SD'), /0\.5$/);
});

test('결과 뒤 연산자는 Ans로 이어진다', () => {
  const { press } = session();
  press('2 MUL 3 EQ');
  assert.match(press('ADD 4 EQ'), /Ans \+ 4 10$/);
});

test('오류 화면에서 ◀ 로 수식 복귀', () => {
  const { c, press } = session();
  assert.match(press('1 DIV 0 EQ'), /Math ERROR/);
  press('LEFT');
  assert.equal(c.scr.type, 'edit');
  assert.deepEqual(c.ed.root, ['1', '÷', '0']);
});

test('CALC 와 SOLVE', () => {
  const { c, press } = session();
  assert.match(press('ALPHA RP SQR ADD 1 CALC 3 EQ'), /10$/);
  press('AC');
  assert.match(press('ALPHA RP SQR SUB 2 SHIFT CALC 1 EQ'), /X= 1\.414213562/);
  assert.ok(Math.abs(c.vars.X.re - Math.SQRT2) < 1e-12);
});

test('STO / RCL / M+', () => {
  const { c, press } = session();
  press('7 SHIFT RCL NEG');
  assert.equal(c.vars.A.re, 7);
  assert.match(press('AC RCL NEG'), /A= 7/);
  press('AC AC 3 MPLUS AC 2 SHIFT MPLUS');
  assert.equal(c.vars.M.re, 1);
});

test('다중 문장 ( : )', () => {
  const { press } = session();
  assert.match(press('1 ADD 1 ALPHA INT 2 MUL 5 EQ'), /2$/);
  assert.match(press('EQ'), /10$/);
});

test('EQN 이차·연립', () => {
  const { press } = session();
  press('MODE 5 3 1 EQ NEG 5 EQ 6 EQ');
  assert.match(press('EQ'), /X1= 3/);
  assert.match(press('DOWN'), /X2= 2/);
  press('AC MODE 5 1 1 EQ 1 EQ 2 EQ 1 EQ 1 EQ 3 EQ');
  assert.match(press('EQ'), /No Solution/);
});

test('STAT 회귀와 통계량', () => {
  const { press } = session();
  press('MODE 3 2 1 EQ 2 EQ 3 EQ UP UP UP RIGHT 2 EQ 4 EQ 6 EQ AC');
  assert.match(press('SHIFT 1 7 2 EQ'), /2$/);
  assert.match(press('AC SHIFT 1 5 2 EQ'), /2$/);
});

test('MATRIX 행렬식과 역행렬', () => {
  const { c, press } = session();
  press('MODE 6 AC SHIFT 4 1 1 2 2 2 EQ 0 EQ 0 EQ 4 EQ AC');
  assert.match(press('SHIFT 4 7 SHIFT 4 3 RP EQ'), /8$/);
  press('AC SHIFT 4 3 INV EQ');
  assert.equal(c.scr.type, 'grid');
  assert.equal(c.mats.MatAns.m[1][1].re, 0.25);
});

test('VECTOR 외적', () => {
  const { c, press } = session();
  press('MODE 8 AC SHIFT 5 1 1 1 1 EQ 0 EQ 0 EQ AC SHIFT 5 1 2 1 0 EQ 1 EQ 0 EQ AC');
  press('SHIFT 5 3 MUL SHIFT 5 4 EQ');
  assert.deepEqual(c.vcts.VctAns.v.map((z) => z.re), [0, 0, 1]);
});

test('TABLE 생성', () => {
  const { c, press } = session();
  press('MODE 7 ALPHA RP SQR EQ EQ EQ EQ');
  assert.equal(c.scr.type, 'grid');
  assert.equal(c.scr.g.get(2, 1), 9);
});

test('BASE-N 진법 전환', () => {
  const { press } = session();
  press('MODE 4 2 5 5 EQ');
  assert.match(press('POW'), /000000FF$/);
  assert.match(press('LOG'), /0000000011111111$/);
});

test('CMPLX 극형식', () => {
  const { press } = session();
  assert.match(press('MODE 2 LP 1 ADD ENG RP SHIFT 2 3 EQ'), /√ 2 ∠ 45$/);
});

test('SETUP Fix / LineIO', () => {
  const { press } = session();
  press('SHIFT MODE 6 2');
  assert.match(press('2 DIV 3 EQ'), /0\.67$/);
  press('SHIFT MODE 8 1 SHIFT MODE 2');
  assert.match(press('1 FRAC 4 EQ'), /1⌟4$/); // 매뉴얼: LineIO 분수 계산 결과는 분수
  assert.match(press('SD'), /0.25$/);
});

test('CLR All 은 메모리를 지운다', () => {
  const { c, press } = session();
  press('5 SHIFT RCL NEG SHIFT 9 3 EQ AC');
  assert.equal(c.vars.A.re, 0);
});

test('행렬 결과 뒤 REPLAY 는 오류 없이 동작', () => {
  const { c, press } = session();
  press('MODE 6 AC SHIFT 4 1 1 2 2 1 EQ 2 EQ 3 EQ 4 EQ AC SHIFT 4 3 ADD SHIFT 4 3 EQ AC');
  assert.doesNotThrow(() => press('UP'));
  assert.equal(c.scr.type, 'edit');
});

test('행렬 결과 화면에서 메뉴 삽입은 새 식으로 시작', () => {
  const { c, press } = session();
  press('MODE 6 AC SHIFT 4 1 1 2 2 1 EQ 2 EQ 3 EQ 4 EQ AC SHIFT 4 3 MUL SHIFT 4 3 EQ');
  press('SHIFT 4 3');
  assert.deepEqual(c.ed.root, ['MatA']);
});

test('모드 변경 시 REPLAY 기록 초기화', () => {
  const { c, press } = session();
  press('1 ADD 1 EQ MODE 2');
  assert.equal(c.history.length, 0);
});

test('CLR Memory 는 진법 설정을 유지', () => {
  const { c, press } = session();
  press('MODE 4 POW SHIFT 9 2 EQ AC');
  assert.equal(c.base, 16);
  assert.equal(c.scr.type, 'edit');
});

test('EQN 계수 편집기에서 AC 는 계수를 모두 0 으로 (매뉴얼)', () => {
  const { c, press } = session();
  press('MODE 5 3 1 EQ 2 EQ 3 EQ AC');
  assert.equal(c.scr.type, 'grid');
  assert.deepEqual(c.eqn.coef, [[0, 0, 0]]);
});

test('연립방정식 해는 √ 형태 없이, 이차방정식은 √ 형태로', () => {
  const { press } = session();
  assert.match(press('MODE 5 1 SQRT 2 EQ 0 EQ 1 EQ 0 EQ 1 EQ 1 EQ EQ'), /X= 0.7071067812$/);
  assert.match(press('AC MODE 5 3 1 EQ NEG 2 SQRT 2 EQ 2 EQ EQ'), /X= √ 2$/);
});

test('행렬·벡터 복사: STO 후 A/B/C', () => {
  const { c, press } = session();
  press('MODE 6 AC SHIFT 4 1 1 2 2 1 EQ 2 EQ 3 EQ 4 EQ SHIFT RCL DMS');
  assert.equal(c.scr.g.title, 'MatB');
  assert.equal(c.mats.MatB.m[1][1].re, 4);
  press('AC SHIFT 4 3 MUL 2 EQ SHIFT RCL HYP');
  assert.equal(c.mats.MatC.m[0][1].re, 4);
  press('AC MODE 8 AC SHIFT 5 1 1 2 5 EQ 6 EQ SHIFT RCL NEG');
  assert.deepEqual(c.vcts.VctA.v.map((z) => z.re), [5, 6]);
});

test('OFF / ON', () => {
  const { c, press } = session();
  press('SHIFT AC');
  assert.equal(c.on, false);
  press('5');
  press('ON');
  assert.equal(c.on, true);
});

test('입력은 99바이트까지, 10바이트 이하 남으면 ■ 커서', () => {
  const { c } = session();
  for (let i = 0; i < 88; i++) c.press('1');
  assert.ok(!c.ed.isLow());
  c.press('1');
  assert.ok(c.ed.isLow());
  assert.match(c.view().html, /cur[^"]* low/);
  for (let i = 0; i < 30; i++) c.press('1');
  assert.equal(c.ed.bytes(), 99);
  c.press('FRAC');
  assert.equal(c.ed.bytes(), 99);
});

test('VECTOR·MATRIX 모드에서도 자연표시 분수와 벡터 사잇각 계산 가능', () => {
  const { c, press } = session();
  press('MODE 8 AC SHIFT 5 1 1 2 1 EQ 2 EQ AC SHIFT 5 2 2 2 3 EQ 4 EQ AC SHIFT MODE 6 3');
  const out = press('SHIFT COS FRAC SHIFT 5 3 SHIFT 5 7 SHIFT 5 4 DOWN SHIFT HYP SHIFT 5 3 RIGHT SHIFT HYP SHIFT 5 4 RIGHT RIGHT RP EQ');
  assert.match(out, /10\.305$/);
  const html = c.view().html;
  assert.match(html, /class="m-frac"/);
  assert.doesNotMatch(html, /⌟/);
});

test('STAT·MATRIX·VECTOR 는 Math 표시가 켜지고 BASE-N 만 선형 입력', () => {
  const { c } = session();
  c.press('MODE'); c.press('3'); c.press('1');
  assert.equal(c.mathIO(), true);
  assert.equal(c.indicators().Math, true);
  c.press('MODE'); c.press('6');
  assert.equal(c.mathIO(), true);
  c.press('MODE'); c.press('8');
  assert.equal(c.mathIO(), true);
  c.press('MODE'); c.press('4');
  assert.equal(c.mathIO(), false);
  assert.equal(c.indicators().Math, false);
});

test('60분법 덧셈 결과는 60분법, °′″ 로 10진 전환 (매뉴얼 예제)', () => {
  const { press } = session();
  assert.match(press('2 DMS 2 0 DMS 3 0 DMS ADD 0 DMS 3 9 DMS 3 0 DMS EQ'), /3°0'0&quot;|3°0'0"/);
  press('AC');
  press('2 DMS 1 5 DMS 1 8 DMS EQ');
  assert.match(press('DMS'), /2\.255$/);
});

test('SHIFT = 는 결과를 소수로 표시', () => {
  const { press } = session();
  assert.match(press('SHIFT EXP DIV 6 SHIFT EQ'), /0\.5235987756$/);
});

test('우선순위: 음수 부호가 단위 변환보다 먼저 (−40°F▶°C = −40)', () => {
  const { press } = session();
  assert.match(press('NEG 4 0 SHIFT 8 3 7 EQ'), /-40$/);
  assert.match(press('AC NEG 2 SQR EQ'), /-4$/);
});

test('두 항 √ 결과는 계산 순서대로: (√2+2)√3 = √6+2√3 (매뉴얼 예제)', () => {
  const { press } = session();
  assert.match(press('LP SQRT 2 RIGHT ADD 2 RP SQRT 3 EQ'), /√ 6 \+ 2 √ 3$/);
  assert.match(press('AC SQRT 3 RIGHT ADD SQRT 2 EQ'), /√ 3 \+ √ 2$/);
  assert.match(press('AC FRAC 1 DOWN 1 ADD SQRT 2 EQ'), /- 1 \+ √ 2$/);
});

test('LineIO 복소수 결과는 a 와 bi 를 두 줄로', () => {
  const { c, press } = session();
  press('MODE 2 SHIFT MODE 2 LP 2 ADD 6 ENG RP DIV LP 2 ENG RP EQ');
  assert.match(c.view().html, /class="pair"/);
  assert.match(text(c.view().html), /3 - i$/);
});

test('SOLVE: X 가 없으면 Variable ERROR, ◀ 로 수식 복귀', () => {
  const { c, press } = session();
  assert.match(press('ALPHA NEG ADD 1 SHIFT CALC'), /Variable ERROR/);
  press('LEFT');
  assert.equal(c.scr.type, 'edit');
  assert.equal(c.ed.root.length, 3);
});

test('SOLVE: 반복 한도에 걸리면 Continue 화면, = 로 이어서 풀이', () => {
  const { c } = session();
  const ast = FX.parser.parseStatement(['X', '²', '−', '2'], c.ctx());
  const first = FX.solver.solve(ast, { k: 'num', v: 0 }, 'X', 1e6, c.ctx(), { maxIter: 3 });
  assert.equal(first.cont, true);
  const next = FX.solver.solve(ast, { k: 'num', v: 0 }, 'X', first.x, c.ctx(), { resume: true });
  assert.ok(Math.abs(next.x - Math.SQRT2) < 1e-9);
  c.scr = { type: 'solvecont', job: { expr: ['X', '²', '−', '2'], lhs: ast, rhs: { k: 'num', v: 0 }, target: 'X' }, x: first.x };
  assert.match(text(c.view().html), /Continue/);
  c.press('EQ');
  assert.ok(Math.abs(c.vars.X.re - Math.SQRT2) < 1e-9);
});

test('원래 매뉴얼 √ 형태 범위 예제', () => {
  const { press } = session();
  const cases = [
    ['FRAC SQRT 3 RIGHT DOWN 1 1 RIGHT ADD FRAC SQRT 2 RIGHT DOWN 1 0 EQ', /10 √ 3 \+ 11 √ 2 110$/],
    ['1 5 0 SQRT 2 RIGHT DIV 2 5 EQ', /8\.485281374$/],
    ['2 LP 3 SUB 2 SQRT 5 EQ', /6 - 4 √ 5$/],
    ['2 3 LP 5 SUB 2 SQRT 3 EQ', /35\.32566285$/],
    ['LP 1 ADD SQRT 2 RIGHT ADD SQRT 3 RIGHT RP LP 1 SUB SQRT 2 RIGHT SUB SQRT 3 RIGHT RP EQ', /-8\.898979486$/],
    ['SQRT 2 RIGHT ADD SQRT 3 RIGHT ADD SQRT 8 EQ', /√ 3 \+ 3 √ 2$/],
    ['1 0 SQRT 2 RIGHT ADD 1 5 MUL 3 SQRT 3 EQ', /45 √ 3 \+ 10 √ 2$/],
    ['LOG 3 RP ADD SQRT 2 EQ', /1\.891334817$/],
    ['3 5 SQRT 2 RIGHT MUL 3 EQ', /148\.492424$/],
  ];
  cases.forEach(([seq, re]) => { press('AC'); assert.match(press(seq), re, seq); });
});

test('원래 기종: hyp 메뉴, CMPLX 의 ^·√ 복소수 인수는 Math ERROR', () => {
  const { press } = session();
  assert.match(press('HYP 1 1 RP EQ'), /1\.175201194$/);
  assert.match(press('AC MODE 2 SQRT ENG EQ'), /Math ERROR/);
  assert.match(press('AC LP 1 ADD ENG RP SQR EQ'), /2 i$/);
});

test('분수+소수는 소수 결과, 변수 E·F 지원, CMPLX→COMP 에서 Ans·PreAns 허수부 삭제', () => {
  const { c, press } = session();
  assert.match(press('FRAC 1 DOWN 3 RIGHT ADD 0 DOT 5 EQ'), /0\.8333333333$/);
  press('AC 9 SHIFT RCL COS AC 4 SHIFT RCL TAN');
  assert.equal(c.vars.E.re, 9);
  assert.equal(c.vars.F.re, 4);
  assert.match(press('AC ALPHA COS ADD ALPHA TAN EQ'), /13$/);
  assert.match(press('AC RCL COS'), /E= 9/);
  press('AC AC MODE 2 1 ADD 2 ENG EQ 3 ADD 4 ENG EQ MODE 1');
  assert.equal(c.ans.im, 0);
  assert.equal(c.ans.re, 3);
  assert.equal(c.preAns.im, 0);
  assert.equal(c.preAns.re, 1);
});

test('결과 화면에서 AC 후 ◀ 로 직전 수식 복귀, 전원 끄면 기록 삭제', () => {
  const { c, press } = session();
  press('1 ADD 2 EQ AC LEFT');
  assert.deepEqual(c.ed.root, ['1', '+', '2']);
  press('EQ SHIFT AC ON');
  assert.equal(c.history.length, 0);
});

test('SETUP MthIO 하위 메뉴: MathO 와 LineO', () => {
  const { c, press } = session();
  // SHIFT MODE -> 1(MthIO) -> 2(LineO): 자연표시 입력, 선형 출력
  press('SHIFT MODE 1 2');
  assert.equal(c.mathIn(), true);
  assert.equal(c.mathIO(), false);
  assert.equal(c.indicators().Math, false);
  assert.match(press('FRAC 1 DOWN 2 EQ'), /1⌟2$/);
  assert.match(press('AC SQRT 2 EQ'), /1\.414213562$/);
  // SHIFT MODE -> 1(MthIO) -> 1(MathO): 자연표시 출력 복귀
  press('SHIFT MODE 1 1');
  assert.equal(c.mathIO(), true);
  assert.equal(c.indicators().Math, true);
  assert.match(press('AC SQRT 2 EQ'), /√ 2$/);
});

test('FACT 소인수분해와 60분법 복귀 호환', () => {
  const { press } = session();
  press('1 0 1 4 EQ');
  assert.match(press('SHIFT DMS'), /2 × 3 × 13 2$/);
  assert.match(press('SHIFT DMS'), /1014$/);
  // 60분법 결과에서는 SHIFT DMS 가 10진법으로 전환
  press('AC 2 DMS 1 5 DMS 1 8 DMS EQ');
  assert.match(press('SHIFT DMS'), /2\.255$/);
});

test('RanInt#(a, b) 정수 난수', () => {
  const { c, press } = session();
  for (let i = 0; i < 15; i++) {
    press('AC ALPHA DOT 1 SHIFT RP 6 RP EQ');
    const v = c.ans.re;
    assert.ok(Number.isInteger(v) && v >= 1 && v <= 6, `out of range: ${v}`);
  }
  assert.match(press('AC ALPHA DOT 6 SHIFT RP 1 RP EQ'), /Math ERROR/);
});

test('PreAns 이전 답 메모리', () => {
  const { press } = session();
  press('1 0 EQ 2 5 EQ');
  assert.match(press('ALPHA ANS ADD ANS EQ'), /35$/);
});

test('TABLE 2개 함수 f(X), g(X) 생성', () => {
  const { c, press } = session();
  // SETUP ▼ 5(TABLE) 2(f(x),g(x))
  press('SHIFT MODE DOWN 5 2');
  press('MODE 7 ALPHA RP SQR EQ 2 ALPHA RP EQ EQ EQ EQ');
  assert.equal(c.scr.type, 'grid');
  assert.deepEqual(c.scr.g.cols(), ['X', 'F(X)', 'G(X)']);
  assert.equal(c.scr.g.get(2, 1), 9); // X=3 -> f(3)=9
  assert.equal(c.scr.g.get(2, 2), 6); // X=3 -> g(3)=6
});

test('BASE-N: BIN 16비트 범위 초과 시 Math ERROR, 음수 DEC 및 HEX E·F 유지', () => {
  const { c, press } = session();
  press('MODE 4 4 0 0 0 0 EQ');
  assert.match(press('LOG'), /Math ERROR/);
  assert.equal(c.base, 10);
  press('AC SUB 1 0 EQ');
  assert.equal(c.ans.re, -10);
  assert.match(press('POW'), /FFFFFFF6$/);
  // BASE-N HEX 에서 COS/TAN 은 여전히 16진 숫자 E/F
  assert.match(press('AC COS TAN EQ'), /000000EF$/);
});

test('Rec 결과에서 S⇔D 전환, Disp Comma 구분자 표시', () => {
  const { press } = session();
  assert.match(press('SHIFT SUB 1 SHIFT RP 6 0 RP EQ'), /X= 1 2 Y= 0\.8660254038$/);
  assert.match(press('SD'), /X= 0\.5 Y= 0\.8660254038$/);
  // Disp: Comma (SETUP ▼ 6 2)
  press('AC SHIFT MODE DOWN 6 2');
  assert.match(press('SHIFT ADD 1 DOT 5 SHIFT RP 2 RP'), /Pol\( 1 , 5 ; 2 \)/);
});

test('EQN 결과에서 대분수 전환(SHIFT S⇔D)과 ENG', () => {
  const { press } = session();
  press('MODE 5 1 2 EQ 0 EQ 3 EQ 0 EQ 1 EQ 1 EQ EQ');
  assert.match(press('SHIFT SD'), /X= 1 1 2$/);
  assert.match(press('ENG'), /1\.5 ×10 0$/);
});

test('CALC 다중 문장 단계 실행(Disp)과 적분 내부 자유 변수 수집', () => {
  const { c, press } = session();
  // A=X+1 : B=A×2 -> X만 묻고, 첫 결과(4)에서 Disp ON, = 누르면 둘째 결과(8)
  assert.match(press('ALPHA NEG ALPHA CALC ALPHA RP ADD 1 ALPHA INT ALPHA DMS ALPHA CALC ALPHA NEG MUL 2 CALC 3 EQ'), /4$/);
  assert.equal(c.indicators().Disp, true);
  assert.match(press('EQ'), /8$/);
  assert.equal(c.indicators().Disp, false);
  assert.equal(c.vars.A.re, 4);
  assert.equal(c.vars.B.re, 8);
  // ∫(A×X, 0, 2) CALC -> A=3 넣으면 ∫₀² 3x dx = 6
  press('AC INT ALPHA NEG ALPHA RP RIGHT 0 RIGHT 2 CALC');
  assert.match(press('3 EQ'), /6$/);
});

test('CMPLX: arg(0) 은 Math ERROR, 극형식 0 은 0 으로 표시', () => {
  const { press } = session();
  press('MODE 2');
  assert.match(press('SHIFT 2 1 0 RP EQ'), /Math ERROR/);
  press('AC SHIFT MODE DOWN 3 2'); // CMPLX -> r∠θ
  assert.match(press('0 EQ'), /0$/);
  assert.doesNotMatch(press('EQ'), /∠/);
});

test('MatAns 표에서 S⇔D 로 분수/소수 전환', () => {
  const { c, press } = session();
  press('MODE 6 AC SHIFT 4 1 1 2 2 1 EQ 2 EQ 3 EQ 4 EQ AC SHIFT 4 3 INV EQ');
  // (1,0) 셀 = 1.5 -> S⇔D 누르면 자연표시 3/2
  press('DOWN');
  assert.match(press('SD'), /3 2$/);
  assert.match(c.view().html, /class="m-frac"/);
  assert.match(press('SD'), /1\.5$/);
});

test('EQN 삼차 중근 (x-1)²(x-2)=0 정확 풀이', () => {
  const { press } = session();
  press('MODE 5 4 1 EQ NEG 4 EQ 5 EQ NEG 2 EQ');
  assert.match(press('EQ'), /X1= 2$/);
  assert.match(press('DOWN'), /X2= 1$/);
});

test('BASE-N 에서 소수 변수 평가 시 정수로 절삭', () => {
  const { c, press } = session();
  press('3 DOT 7 SHIFT RCL NEG MODE 4 ALPHA NEG EQ');
  assert.equal(c.ans.re, 3);
});

test('SOLVE 실행 시 PreAns 갱신, 표 편집기 CONST 취소 시 빈 입력 미잔류', () => {
  const { c, press } = session();
  press('7 EQ ALPHA RP SQR SUB 4 SHIFT CALC 1 EQ');
  assert.ok(Math.abs(c.ans.re - 2) < 1e-12);
  assert.equal(c.preAns.re, 7);
  press('MODE 5 3 SHIFT 7 AC');
  assert.equal(c.scr.type, 'grid');
  assert.equal(c.scr.input, null);
});

test('LCD 터치 커서 이동: 분수 내부·결과 화면 편집·표 셀 직접 선택', () => {
  const { c, press } = session();
  // 1/2 + 3 입력 후 분자(0:0) 앞뒤·분모(0:1)로 직접 이동
  press('FRAC 1 DOWN 2 RIGHT ADD 3');
  assert.match(c.view().html, /data-pos="0:0\|0"/);
  assert.match(c.view().html, /data-pos="0:1\|0"/);
  assert.equal(c.placeCursor('0:1', 1), true);
  press('5'); // 분모 2 -> 25
  assert.equal(c.placeCursor('', 3), true);
  press('EQ'); // 1/25 + 3 = 76/25
  assert.match(text(c.view().html), /76 25$/);
  // 결과 화면에서 수식 터치 시 편집 모드 진입 + 커서 이동
  assert.equal(c.placeCursor('0:0', 1), true);
  assert.equal(c.scr.showResult, false);
  press('0 EQ'); // 10/25 + 3 = 17/5
  assert.match(text(c.view().html), /17 5$/);
  // 표 셀 직접 선택
  press('MODE 5 3');
  assert.equal(c.selectGridCell(0, 2), true);
  assert.deepEqual(c.scr.cur, { r: 0, c: 2 });
});

test('arccos(cos⁻¹) 에 분수 입력 및 근호 분수 렌더링', () => {
  const { c, press } = session();
  assert.match(press('SHIFT COS FRAC 1 DOWN 2 RIGHT RP EQ'), /60$/);
  press('AC SHIFT MODE 4'); // Rad
  assert.match(press('SHIFT COS FRAC 1 DOWN 2 RIGHT RP EQ'), /π 3$/);
  press('AC SHIFT MODE 3'); // Deg
  assert.match(press('SHIFT COS FRAC 1 DOWN SQRT 2 RIGHT RIGHT RP EQ'), /45$/);
  assert.match(press('AC SHIFT COS SQRT FRAC 1 DOWN 2 RIGHT RIGHT RP EQ'), /45$/);
  const html = c.view().html;
  assert.match(html, /class="m-frac"/);
  assert.match(html, /class="m-rad"[^>]*>.*√/);
});

test('MATRIX 5×5 생성, 분수 셀 입력, 행렬식·역행렬', () => {
  const { c, press } = session();
  press('MODE 6 1 5 5');
  assert.equal(c.scr.type, 'grid');
  assert.deepEqual(FX.linalg.dims(c.mats.MatA), [5, 5]);
  // 대각 원소 [2, 1, 1, 1, 3] 및 (0,1)에 분수 1/2 입력
  press('2 EQ FRAC 1 DOWN 2 EQ');
  assert.equal(c.mats.MatA.m[0][1].re, 0.5);
  press('0 EQ 0 EQ 0 EQ');
  press('0 EQ 1 EQ 0 EQ 0 EQ 0 EQ');
  press('0 EQ 0 EQ 1 EQ 0 EQ 0 EQ');
  press('0 EQ 0 EQ 0 EQ 1 EQ 0 EQ');
  press('0 EQ 0 EQ 0 EQ 0 EQ 3 EQ AC');
  assert.match(press('SHIFT 4 7 SHIFT 4 3 RP EQ'), /6$/);
  press('AC SHIFT 4 3 INV EQ');
  assert.equal(c.scr.type, 'grid');
  assert.deepEqual(FX.linalg.dims(c.mats.MatAns), [5, 5]);
  assert.equal(c.mats.MatAns.m[0][0].re, 0.5);
  assert.ok(Math.abs(c.mats.MatAns.m[4][4].re - 1 / 3) < 1e-12);
});
