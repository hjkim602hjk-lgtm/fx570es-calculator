/* 설정·메모리 저장/복원 테스트 */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

['complex', 'data', 'tokens', 'parser', 'linalg', 'evaluator', 'numfmt', 'surd', 'solver', 'editor', 'keymap', 'calc', 'menus', 'calcsolve', 'modes', 'storage']
  .forEach((f) => require(path.join(__dirname, '..', 'js', `${f}.js`)));
const FX = globalThis.FX;

function fakeStorage() {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
  };
}

const pressAll = (c, seq) => seq.split(' ').forEach((k) => c.press(k));

test('SETUP·모드·변수(A–F)·Ans·PreAns 가 새 계산기에 복원된다', () => {
  globalThis.localStorage = fakeStorage();
  const a = new FX.Calc();
  pressAll(a, 'SHIFT MODE 4 SHIFT MODE 1 2 SHIFT MODE DOWN 5 2 7 SHIFT RCL NEG 9 SHIFT RCL COS 2 ADD 3 EQ 4 MUL 5 EQ MODE 2');
  assert.ok(FX.storage.save(a));

  const b = new FX.Calc();
  assert.ok(FX.storage.load(b));
  assert.equal(b.setup.angle, 'rad');
  assert.equal(b.setup.math, true);
  assert.equal(b.setup.mathOut, false);
  assert.equal(b.setup.tableG, true);
  assert.equal(b.mode, 'CMPLX');
  assert.equal(b.vars.A.re, 7);
  assert.equal(b.vars.E.re, 9);
  assert.equal(b.ans.re, 20);
  assert.equal(b.preAns.re, 5);
});

test('손상되거나 잘못된 저장값은 무시하고 기본값 유지', () => {
  globalThis.localStorage = fakeStorage();
  globalThis.localStorage.setItem(FX.storage.KEY, '{not json');
  const c = new FX.Calc();
  assert.equal(FX.storage.load(c), false);
  assert.equal(globalThis.localStorage.getItem(FX.storage.KEY), null);

  FX.storage.restore(c, { setup: { angle: 'evil', contrast: 99, fmt: { mode: 'x', n: -3 } }, mode: 'HACK', vars: { A: { re: 'x' } } });
  assert.equal(c.setup.angle, 'deg');
  assert.equal(c.setup.contrast, 5);
  assert.equal(c.setup.fmt.mode, 'norm');
  assert.equal(c.mode, 'COMP');
  assert.equal(c.vars.A.re, 0);
});

test('저장소가 없어도 오류 없이 동작', () => {
  delete globalThis.localStorage;
  const c = new FX.Calc();
  assert.equal(FX.storage.save(c), false);
  assert.equal(FX.storage.load(c), false);
});
