/* 물리 키 → [기본, SHIFT, ALPHA] 동작, 키캡 표시 정보 */
(function (FX) {
  'use strict';

  /* 동작 문자열: tok:<토큰>, tpl:<템플릿>, cmd:<명령>, var:<변수토큰> */
  const KEYMAP = {
    SHIFT: { n: 'cmd:shift' },
    ALPHA: { n: 'cmd:alpha' },
    UP: { n: 'cmd:up' },
    DOWN: { n: 'cmd:down' },
    LEFT: { n: 'cmd:left' },
    RIGHT: { n: 'cmd:right' },
    MODE: { n: 'cmd:mode', s: 'cmd:setup' },
    ON: { n: 'cmd:on' },
    CALC: { n: 'cmd:calc', s: 'cmd:solve', a: 'tok:=' },
    INT: { n: 'tpl:int', s: 'tpl:deriv', a: 'tok::' },
    INV: { n: 'tok:⁻¹', s: 'tok:!' },
    LOGAB: { n: 'tpl:logab', s: 'tpl:sum' },
    FRAC: { n: 'tpl:frac', s: 'tpl:mixed' },
    SQRT: { n: 'tpl:sqrt', s: 'tpl:cbrt' },
    SQR: { n: 'tok:²', s: 'tok:³' },
    POW: { n: 'tpl:pow', s: 'tpl:root' },
    LOG: { n: 'tok:log(', s: 'tpl:tenpow' },
    LN: { n: 'tok:ln(', s: 'tpl:epow' },
    NEG: { n: 'tok:neg', s: 'tok:∠', a: 'var:A' },
    DMS: { n: 'cmd:dms', s: 'cmd:fact', a: 'var:B' },
    HYP: { n: 'cmd:hyp', s: 'tpl:abs', a: 'var:C_' },
    SIN: { n: 'trig:sin', s: 'trig:sin⁻¹', a: 'var:D' },
    COS: { n: 'trig:cos', s: 'trig:cos⁻¹', a: 'var:E_' },
    TAN: { n: 'trig:tan', s: 'trig:tan⁻¹', a: 'var:F' },
    RCL: { n: 'cmd:rcl', s: 'cmd:sto' },
    ENG: { n: 'cmd:eng', s: 'cmd:engback' },
    LP: { n: 'tok:(', s: 'tok:%' },
    RP: { n: 'tok:)', s: 'tok:,', a: 'var:X' },
    SD: { n: 'cmd:sd', s: 'cmd:mixtoggle', a: 'var:Y' },
    MPLUS: { n: 'cmd:mplus', s: 'cmd:mminus', a: 'var:M' },
    7: { n: 'tok:7', s: 'cmd:const' },
    8: { n: 'tok:8', s: 'cmd:conv' },
    9: { n: 'tok:9', s: 'cmd:clr' },
    DEL: { n: 'cmd:del', s: 'cmd:ins' },
    AC: { n: 'cmd:ac', s: 'cmd:off' },
    4: { n: 'tok:4', s: 'cmd:matrix' },
    5: { n: 'tok:5', s: 'cmd:vector' },
    6: { n: 'tok:6' },
    MUL: { n: 'tok:×', s: 'tok:P' },
    DIV: { n: 'tok:÷', s: 'tok:C' },
    1: { n: 'tok:1', s: 'cmd:statmenu' },
    2: { n: 'tok:2', s: 'cmd:cmplxmenu' },
    3: { n: 'tok:3', s: 'cmd:basemenu' },
    ADD: { n: 'tok:+', s: 'tok:Pol(' },
    SUB: { n: 'tok:−', s: 'tok:Rec(' },
    0: { n: 'tok:0', s: 'tok:Rnd(' },
    DOT: { n: 'tok:.', s: 'tok:Ran#', a: 'tok:RanInt#(' },
    EXP: { n: 'tok:E', s: 'tok:π', a: 'tok:ℯ' },
    ANS: { n: 'tok:Ans', s: 'cmd:drg', a: 'tok:PreAns' },
    EQ: { n: 'cmd:eq', s: 'cmd:eqdec' },
  };

  const BASE_KEYS = {
    SQR: 'cmd:base:10', POW: 'cmd:base:16', LOG: 'cmd:base:2', LN: 'cmd:base:8',
    NEG: 'tok:hA', DMS: 'tok:hB', HYP: 'tok:hC', SIN: 'tok:hD', COS: 'tok:hE', TAN: 'tok:hF',
  };

  /** 모드에 따라 동작 보정 */
  function resolve(key, layer, mode) {
    const def = KEYMAP[key];
    if (!def) return null;
    if (mode === 'BASE' && layer === 'n' && BASE_KEYS[key]) return BASE_KEYS[key];
    if (mode === 'CMPLX' && key === 'ENG' && layer === 'n') return 'tok:i';
    return def[layer] || null;
  }

  /* 키캡 표시 (UI용): [id, 주표시, shift 표시, alpha 표시, 클래스] */
  const LAYOUT = {
    top: [
      ['SHIFT', 'SHIFT', '', '', 'k-shift'],
      ['ALPHA', 'ALPHA', '', '', 'k-alpha'],
      ['MODE', 'MODE', 'SETUP', '', 'k-fn'],
      ['ON', 'ON', '', '', 'k-fn'],
    ],
    fn1: [
      ['CALC', 'CALC', 'SOLVE', '=', 'k-fn'],
      ['INT', '∫<small>□</small>', 'd/dx', ':', 'k-fn'],
      ['INV', 'x<sup>−1</sup>', 'x!', '', 'k-fn'],
      ['LOGAB', 'log<sub>□</sub>□', 'Σ', '', 'k-fn'],
    ],
    fn2: [
      ['FRAC', '<span class="kfrac"><i>■</i><i>□</i></span>', '□<span class="kfrac"><i>■</i><i>□</i></span>', '', 'k-fn'],
      ['SQRT', '√■', '∛■', '', 'k-fn'],
      ['SQR', 'x<sup>2</sup>', 'x<sup>3</sup>', '', 'k-fn', 'DEC'],
      ['POW', 'x<sup>■</sup>', '<sup>■</sup>√□', '', 'k-fn', 'HEX'],
      ['LOG', 'log', '10<sup>■</sup>', '', 'k-fn', 'BIN'],
      ['LN', 'ln', 'e<sup>■</sup>', '', 'k-fn', 'OCT'],
    ],
    fn3: [
      ['NEG', '(−)', '∠', 'A', 'k-fn'],
      ['DMS', '°′″', 'FACT', 'B', 'k-fn'],
      ['HYP', 'hyp', 'Abs', 'C', 'k-fn'],
      ['SIN', 'sin', 'sin<sup>−1</sup>', 'D', 'k-fn'],
      ['COS', 'cos', 'cos<sup>−1</sup>', 'E', 'k-fn'],
      ['TAN', 'tan', 'tan<sup>−1</sup>', 'F', 'k-fn'],
    ],
    fn4: [
      ['RCL', 'RCL', 'STO', '', 'k-fn'],
      ['ENG', 'ENG', '←', '<span class="ki">i</span>', 'k-fn'],
      ['LP', '(', '%', '', 'k-fn'],
      ['RP', ')', ',', 'X', 'k-fn'],
      ['SD', 'S⇔D', 'a<small>b/c</small>⇔d/c', 'Y', 'k-fn'],
      ['MPLUS', 'M+', 'M−', 'M', 'k-fn'],
    ],
    num: [
      ['7', '7', 'CONST', '', 'k-num'], ['8', '8', 'CONV', '', 'k-num'], ['9', '9', 'CLR', '', 'k-num'],
      ['DEL', 'DEL', 'INS', '', 'k-del'], ['AC', 'AC', 'OFF', '', 'k-del'],
      ['4', '4', 'MATRIX', '', 'k-num'], ['5', '5', 'VECTOR', '', 'k-num'], ['6', '6', '', '', 'k-num'],
      ['MUL', '×', 'nPr', '', 'k-num'], ['DIV', '÷', 'nCr', '', 'k-num'],
      ['1', '1', 'STAT', '', 'k-num'], ['2', '2', 'CMPLX', '', 'k-num'], ['3', '3', 'BASE', '', 'k-num'],
      ['ADD', '+', 'Pol', '', 'k-num'], ['SUB', '−', 'Rec', '', 'k-num'],
      ['0', '0', 'Rnd', '', 'k-num'], ['DOT', '.', 'Ran#', 'RanInt', 'k-num'],
      ['EXP', '×10<sup>x</sup>', 'π', 'e', 'k-num'], ['ANS', 'Ans', 'DRG▸', 'PreAns', 'k-num'], ['EQ', '=', '', '', 'k-num'],
    ],
  };

  FX.keys = { KEYMAP, resolve, LAYOUT };
})(globalThis.FX = globalThis.FX || {});
