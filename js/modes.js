/* 모드별 화면: STAT/EQN/MATRIX/VECTOR 표 편집기, TABLE, 결과 화면 */
(function (FX) {
  'use strict';

  const { ANS_CONTINUE } = FX.tokens;
  const X = FX.cx;
  const P = FX.parser;
  const EV = FX.evaluator;
  const L = FX.linalg;
  const { esc } = FX.render;
  const proto = FX.Calc.prototype;

  const STAT_TYPES = [
    ['1var', '1-VAR'], ['lin', 'A+BX'], ['quad', '_+CX²'], ['log', 'ln X'],
    ['exp', 'e^X'], ['abx', 'A·B^X'], ['pow', 'A·X^B'], ['inv', '1/X'],
  ];
  const EQN_TYPES = [
    { label: 'anX+bnY=cn', rows: 2, cols: 3 },
    { label: 'anX+bnY+cnZ=dn', rows: 3, cols: 4 },
    { label: 'aX²+bX+c=0', rows: 1, cols: 3 },
    { label: 'aX³+bX²+cX+d=0', rows: 1, cols: 4 },
  ];
  const MAT_MAX = 5;
  const MAX_TABLE_ROWS = 30;

  /** 셀 표시용 짧은 숫자 */
  function shortNum(x) {
    if (x === undefined || x === null) return '';
    if (typeof x === 'string') return x;
    if (x === 0) return '0';
    const ax = Math.abs(x);
    if (ax >= 1e-3 && ax < 1e6) {
      const s = String(Number(x.toPrecision(6)));
      if (s.length <= 7) return s;
    }
    const [m, e] = x.toExponential(2).split('e');
    return `${FX.fmt.trimZeros(m)}E${Number(e)}`;
  }

  /* ================= 공통 표 편집기 ================= */
  proto.openGrid = function openGrid(g) {
    this.scr = { type: 'grid', g, cur: { r: 0, c: 0 }, top: 0, input: null, exact: false };
  };

  proto.gridCommit = function gridCommit() {
    const s = this.scr;
    if (!s.input || s.input.isEmpty()) { s.input = null; return false; }
    const ctx = this.ctx();
    const v = EV.real(EV.unwrap(EV.run(P.parseStatement(s.input.snapshot(), ctx), ctx)));
    s.g.set(s.cur.r, s.cur.c, v);
    s.input = null;
    return true;
  };

  proto.gridMove = function gridMove(dr, dc) {
    const s = this.scr;
    const rows = s.g.rows();
    const cols = s.g.cols().length;
    const r = Math.max(0, Math.min(rows - 1, s.cur.r + dr));
    const c = Math.max(0, Math.min(cols - 1, s.cur.c + dc));
    s.cur = { r, c };
    s.exact = false;
    const vis = s.g.visible || 4;
    if (r < s.top) s.top = r;
    if (r >= s.top + vis) s.top = r - vis + 1;
  };

  /** LCD 표 셀 직접 터치/클릭 선택 */
  proto.selectGridCell = function selectGridCell(r, c) {
    const s = this.scr;
    if (!this.on || s.type !== 'grid') return false;
    if (s.input) this.gridCommit();
    const rows = s.g.rows();
    const cols = s.g.cols().length;
    if (r < 0 || r >= rows || c < 0 || c >= cols) return false;
    s.cur = { r, c };
    s.exact = false;
    return true;
  };

  proto.gridAdvance = function gridAdvance() {
    const s = this.scr;
    const cols = s.g.cols().length;
    if (s.g.down) { this.gridMove(1, 0); return; }
    if (s.cur.c < cols - 1) this.gridMove(0, 1);
    else if (s.cur.r < s.g.rows() - 1) { s.cur = { r: s.cur.r, c: 0 }; this.gridMove(1, 0); }
  };

  /** 행렬/벡터 복사: 편집기나 MatAns·VctAns 화면에서 STO 후 A/B/C (매뉴얼 "To copy ... contents") */
  const COPY_DEST = { A: 'A', B: 'B', C_: 'C' };
  proto.gridCopyKey = function gridCopyKey(act) {
    const g = this.scr.g;
    if ((g.kind !== 'mat' && g.kind !== 'vct') || this.scr.input) return false;
    if (act === 'cmd:sto') { this.stoWait = 'STO'; return true; }
    if (this.stoWait !== 'STO') return false;
    this.stoWait = null;
    const dest = COPY_DEST[this.varFromAct(act)];
    if (!dest) return true;
    const value = g.value();
    if (g.kind === 'mat') {
      this.mats = { ...this.mats, [`Mat${dest}`]: value };
      this.matGrid(`Mat${dest}`);
    } else {
      this.vcts = { ...this.vcts, [`Vct${dest}`]: value };
      this.vctGrid(`Vct${dest}`);
    }
    return true;
  };

  proto.key_grid = function keyGrid(act) {
    const s = this.scr;
    const g = s.g;
    if (this.gridCopyKey(act)) return undefined;
    if (g.readOnly) return this.keyReadOnlyGrid(act);
    if (s.input) {
      switch (act) {
        case 'cmd:eq': this.gridCommit(); this.gridAdvance(); return;
        case 'cmd:ac': s.input = null; return;
        case 'cmd:del': s.input.del(); return;
        case 'cmd:left': s.input.left(); return;
        case 'cmd:right': s.input.right(); return;
        case 'cmd:up': case 'cmd:down':
          if (s.input.vertical(act === 'cmd:up' ? 'up' : 'down')) return;
          this.gridCommit(); this.gridMove(act === 'cmd:up' ? -1 : 1, 0); return;
        case 'cmd:hyp': this.hyp = !this.hyp; return;
        case 'cmd:dms': s.input.insert('°dms'); return;
        case 'cmd:drg': this.drgMenu(); return;
        case 'cmd:const': this.numberPrompt('CONST', (n) => this.insertToken(`k${n}`)); return;
        case 'cmd:conv': this.numberPrompt('CONV', (n) => this.insertToken(`cv${n}`)); return;
        default: break;
      }
      this.insertInto(s.input, act);
      return;
    }
    switch (act) {
      case 'cmd:eq': if (g.onEq) g.onEq(); else this.gridMove(1, 0); return;
      case 'cmd:ac': g.onExit(); return;
      case 'cmd:del': if (g.delRow) g.delRow(s.cur.r); return;
      case 'cmd:up': this.gridMove(-1, 0); return;
      case 'cmd:down': this.gridMove(1, 0); return;
      case 'cmd:left': this.gridMove(0, -1); return;
      case 'cmd:right': this.gridMove(0, 1); return;
      case 'cmd:sd': s.exact = !s.exact; return;
      case 'cmd:statmenu': if (this.mode === 'STAT') this.statMenu(true); return;
      case 'cmd:matrix': if (this.mode === 'MATRIX') this.matrixMenu(); return;
      case 'cmd:vector': if (this.mode === 'VECTOR') this.vectorMenu(); return;
      case 'cmd:hyp': this.hyp = !this.hyp; return;
      default: break;
    }
    if (g.canInput && !g.canInput(s.cur.c)) return;
    if (act === 'cmd:dms') {
      s.input = new FX.Editor();
      s.input.math = this.mathIn();
      s.input.insert('°dms');
      return;
    }
    if (act === 'cmd:drg') { this.drgMenu(); return; }
    if (act === 'cmd:const') { this.numberPrompt('CONST', (n) => this.insertToken(`k${n}`)); return; }
    if (act === 'cmd:conv') { this.numberPrompt('CONV', (n) => this.insertToken(`cv${n}`)); return; }
    if (act.startsWith('tok:') || act.startsWith('tpl:') || act.startsWith('trig:') || act.startsWith('var:')) {
      s.input = new FX.Editor();
      s.input.math = this.mathIn();
      if (!this.insertInto(s.input, act)) s.input = null;
    }
  };

  proto.keyReadOnlyGrid = function keyReadOnlyGrid(act) {
    const s = this.scr;
    switch (act) {
      case 'cmd:up': this.gridMove(-1, 0); return;
      case 'cmd:down': this.gridMove(1, 0); return;
      case 'cmd:left': this.gridMove(0, -1); return;
      case 'cmd:right': this.gridMove(0, 1); return;
      case 'cmd:sd': s.exact = !s.exact; return;
      case 'cmd:ac': s.g.onExit(); return;
      case 'cmd:matrix': this.matrixMenu(); return;
      case 'cmd:vector': this.vectorMenu(); return;
      case 'cmd:eq':
        if (s.pending) this.runStatement(s.pending.expr, s.pending.stmts, s.pending.i);
        return;
      default: break;
    }
    const r = this.tokenFromAct(act);
    if (!r) return;
    const tok = r.tpl ? `node:${r.tpl}` : r.tok;
    this.scr = { type: 'edit', showResult: false };
    this.ed.clear();
    if (ANS_CONTINUE.has(tok)) this.ed.insert(s.g.ansTok);
    if (r.tpl) this.ed.insertTemplate(r.tpl); else this.ed.insert(r.tok);
  };

  proto.view_grid = function viewGrid() {
    const s = this.scr;
    const g = s.g;
    const cols = g.cols();
    const vis = g.visible || 4;
    const rows = g.rows();
    const titleText = g.kind === 'mat'
      ? `${g.title} ${rows}×${cols.length} [${s.cur.r + 1},${s.cur.c + 1}]`
      : g.title;
    let html = titleText ? `<div class="grid-title">${esc(titleText)}</div>` : '';
    const matLg = g.kind === 'mat' && (rows >= 4 || cols.length >= 4) ? ' mat-lg' : '';
    html += `<table class="grid${g.bracket ? ' bracket' : ''}${matLg}">`;
    if (!g.noHeader) {
      html += `<tr>${g.rowNum ? '<th></th>' : ''}${cols.map((c) => `<th>${esc(c)}</th>`).join('')}</tr>`;
    }
    for (let r = s.top; r < Math.min(rows, s.top + vis); r++) {
      html += '<tr>';
      if (g.rowNum) html += `<td class="rn">${r + 1}</td>`;
      cols.forEach((_, c) => {
        const sel = r === s.cur.r && c === s.cur.c ? ' class="sel"' : '';
        html += `<td${sel} data-cell="${r},${c}">${esc(shortNum(g.get(r, c)))}</td>`;
      });
      html += '</tr>';
    }
    html += '</table>';
    let bottom;
    if (s.input) bottom = `<div class="ln-in grid-in${s.input.math ? ' math' : ''}">${this.edHtml(s.input, true)}</div>`;
    else {
      const v = g.get(s.cur.r, s.cur.c);
      const cellView = s.exact ? { decimal: false, exact: true } : { decimal: true, exact: false };
      const txt = typeof v === 'number' ? this.rowHtml(FX.fmt.realRow(v, this.fmtOpts(cellView, []))) : esc(v || '');
      bottom = `<div class="ln-out grid-out">${txt}</div>`;
    }
    return `<div class="grid-wrap">${html}</div>${bottom}`;
  };

  /* ================= STAT ================= */
  proto.statTypeMenu = function statTypeMenu() {
    const items = STAT_TYPES.map(([t, label]) => ({
      label,
      act: () => { this.stat = { type: t, rows: [] }; this.statGrid(); },
    }));
    this.menu(null, [items], { back: () => { this.statGrid(); } });
  };

  proto.statLimit = function statLimit() {
    const paired = this.stat.type !== '1var';
    if (this.setup.freq) return paired ? 26 : 40;
    return paired ? 40 : 80;
  };

  proto.statGrid = function statGrid() {
    const paired = () => this.stat.type !== '1var';
    const colKeys = () => [...['x'], ...(paired() ? ['y'] : []), ...(this.setup.freq ? ['f'] : [])];
    const rowsData = () => this.stat.rows;
    this.openGrid({
      kind: 'stat',
      rowNum: true,
      down: true,
      cols: () => colKeys().map((k) => ({ x: 'X', y: 'Y', f: 'FREQ' }[k])),
      rows: () => Math.min(this.statLimit(), rowsData().length + 1),
      get: (r, c) => {
        const row = rowsData()[r];
        if (!row) return undefined;
        const k = colKeys()[c];
        return k === 'f' ? (row.f === undefined ? 1 : row.f) : row[k];
      },
      set: (r, c, v) => {
        const k = colKeys()[c];
        const rows = rowsData().slice();
        const old = rows[r] || { x: 0, y: 0, f: 1 };
        rows[r] = { ...old, [k]: v };
        this.stat = { ...this.stat, rows };
      },
      delRow: (r) => {
        if (r >= rowsData().length) return;
        this.stat = { ...this.stat, rows: rowsData().filter((_, i) => i !== r) };
        this.gridMove(0, 0);
      },
      onExit: () => { this.ed.clear(); this.toEdit(); },
    });
  };

  proto.statMenu = function statMenu(fromGrid) {
    const paired = this.stat.type !== '1var';
    const quad = this.stat.type === 'quad';
    const sub = (title, ids) => () => this.menu(title, chunk(ids.map(([id, label]) => ({
      label: label || id, act: () => this.menuInsertFrom(prevScr, id),
    }))), { cols: 2, back: () => { this.scr = menuScr; } });
    const prevScr = this.scr;
    const sumIds = paired
      ? [['Σx²'], ['Σx'], ['Σy²'], ['Σy'], ['Σxy'], ['Σx³'], ['Σx²y'], ['Σx⁴']]
      : [['Σx²'], ['Σx']];
    const varIds = paired
      ? [['n'], ['x̄'], ['xσn'], ['xsn', 'xσn-1'], ['ȳ'], ['yσn'], ['ysn', 'yσn-1']]
      : [['n'], ['x̄'], ['xσn'], ['xsn', 'xσn-1']];
    const regIds = quad
      ? [['rA', 'A'], ['rB', 'B'], ['rC', 'C'], ['x̂₁'], ['x̂₂'], ['ŷ']]
      : [['rA', 'A'], ['rB', 'B'], ['rr', 'r'], ['x̂'], ['ŷ']];
    const distIds = [['P('], ['Q('], ['R('], ['▶t']];
    const mmIds = paired ? [['minX'], ['maxX'], ['minY'], ['maxY']] : [['minX'], ['maxX']];
    // 원래 fx-570ES 순서: 1:Type 2:Data 3:Edit 4:Sum 5:Var 6:MinMax 7:Distr/Reg
    // Edit 의 Ins·Del-A 는 STAT 편집 화면에서 불렀을 때만 동작 (매뉴얼)
    const editMenu = () => {
      if (!fromGrid) { this.scr = prevScr; return; }
      this.menu(null, [[
        { label: 'Ins', act: () => this.statInsertRow(prevScr) },
        { label: 'Del-A', act: () => { this.stat = { ...this.stat, rows: [] }; this.statGrid(); } },
      ]], { back: () => { this.scr = prevScr; } });
    };
    const items = [
      { label: 'Type', act: () => this.statTypeMenu() },
      { label: 'Data', act: () => this.statGrid() },
      { label: 'Edit', act: editMenu },
      { label: 'Sum', act: sub(null, sumIds) },
      { label: 'Var', act: sub(null, varIds) },
      { label: 'MinMax', act: sub(null, mmIds) },
      paired ? { label: 'Reg', act: sub(null, regIds) } : { label: 'Distr', act: sub(null, distIds) },
    ];
    this.menu(null, [items], { back: () => { this.scr = prevScr; } });
    const menuScr = this.scr;
  };

  function chunk(items) {
    const pages = [];
    for (let i = 0; i < items.length; i += 8) pages.push(items.slice(i, i + 8));
    return pages;
  }

  proto.menuInsertFrom = function menuInsertFrom(prevScr, id) {
    const fromEdit = prevScr && prevScr.type === 'edit';
    if (!fromEdit) {
      this.ed.clear();
      if (prevScr && prevScr.g && prevScr.g.readOnly && ANS_CONTINUE.has(id)) this.ed.insert(prevScr.g.ansTok);
    }
    this.scr = fromEdit ? prevScr : { type: 'edit', showResult: false };
    this.insertToken(id);
  };

  proto.statInsertRow = function statInsertRow(gridScr) {
    const r = gridScr.cur.r;
    if (this.stat.rows.length >= this.statLimit()) { this.scr = gridScr; return; }
    const rows = this.stat.rows.slice();
    rows.splice(r, 0, { x: 0, y: 0, f: 1 });
    this.stat = { ...this.stat, rows };
    this.scr = gridScr;
  };

  /* ================= EQN ================= */
  proto.eqnTypeMenu = function eqnTypeMenu() {
    const items = EQN_TYPES.map((t, i) => ({ label: t.label, act: () => this.eqnGrid(i) }));
    this.menu(null, [items], { cols: 1, back: () => { if (this.eqn) this.eqnGrid(this.eqn.type, true); } });
  };

  proto.eqnGrid = function eqnGrid(type, keep) {
    const t = EQN_TYPES[type];
    if (!keep || !this.eqn || this.eqn.type !== type) {
      this.eqn = { type, coef: Array.from({ length: t.rows }, () => Array(t.cols).fill(0)) };
    }
    const labels = 'abcd'.slice(0, t.cols).split('');
    this.openGrid({
      kind: 'eqn',
      rowNum: t.rows > 1,
      cols: () => labels,
      rows: () => t.rows,
      get: (r, c) => this.eqn.coef[r][c],
      set: (r, c, v) => {
        const coef = this.eqn.coef.map((row, i) => (i === r ? row.map((x, j) => (j === c ? v : x)) : row));
        this.eqn = { ...this.eqn, coef };
      },
      onEq: () => this.eqnSolve(),
      // 매뉴얼: 계수 편집기에서 AC 는 모든 계수를 0 으로 (유형 변경은 MODE → EQN)
      onExit: () => {
        this.eqn = { ...this.eqn, coef: this.eqn.coef.map((row) => row.map(() => 0)) };
      },
    });
  };

  proto.eqnSolve = function eqnSolve() {
    const { type, coef } = this.eqn;
    let res;
    if (type <= 1) res = FX.solver.linear(coef);
    else if (type === 2) res = FX.solver.quadratic(...coef[0]);
    else res = FX.solver.cubic(...coef[0]);
    const gridScr = this.scr;
    this.scr = { type: 'eqnres', res, i: 0, gridScr, view: { decimal: false } };
  };

  proto.key_eqnres = function keyEqnres(act) {
    const s = this.scr;
    const n = s.res.list ? s.res.list.length : 1;
    if (act === 'cmd:ac' || act === 'cmd:left' || act === 'cmd:right') { this.scr = s.gridScr; return; }
    if (act === 'cmd:up') { if (s.i > 0) s.i--; return; }
    if (act === 'cmd:down' || act === 'cmd:eq') {
      if (s.i < n - 1) s.i++;
      else if (act === 'cmd:eq') this.scr = s.gridScr;
      return;
    }
    if (act === 'cmd:sd') s.view = { ...s.view, decimal: !s.view.decimal, eng: null };
    if (act === 'cmd:mixtoggle') {
      const cur = s.view.mixed === null || s.view.mixed === undefined ? this.setup.mixed : s.view.mixed;
      s.view = { ...s.view, mixed: !cur, decimal: false, eng: null };
    }
    if (act === 'cmd:eng') s.view = { ...s.view, eng: s.view.eng === null || s.view.eng === undefined ? 0 : s.view.eng - 1 };
    if (act === 'cmd:engback') s.view = { ...s.view, eng: s.view.eng === null || s.view.eng === undefined ? 1 : s.view.eng + 1 };
  };

  proto.view_eqnres = function viewEqnres() {
    const s = this.scr;
    if (s.res.msg) return `<div class="ln-in"></div><div class="ln-out"><span class="tk">${esc(s.res.msg)}</span></div>`;
    const item = s.res.list[s.i];
    // 매뉴얼: 연립방정식 해는 자연표시여도 √ 형태로 나타내지 않는다
    const linear = this.eqn && this.eqn.type <= 1;
    const opt = { ...this.fmtOpts(s.view, []), polar: false, single: linear, noSurd: linear };
    const val = this.rowHtml(FX.fmt.complexRow(item.value, opt));
    return `<div class="ln-in"><span class="tk">${esc(item.label)}</span></div><div class="ln-out">${val}</div>`;
  };

  /* ================= MATRIX ================= */
  const NAMES = ['A', 'B', 'C'];

  proto.matrixMenu = function matrixMenu() {
    const prev = this.scr.type === 'menu' ? this.scr.prev : this.scr;
    const back = () => { this.scr = prev && prev.type !== 'menu' ? prev : { type: 'edit', showResult: false }; };
    const ins = (id) => () => this.menuInsertFrom(prev, id);
    const pick = (title, fn) => () => this.menu(title, [NAMES.map((n) => ({ label: `Mat${n}`, act: () => fn(n) }))], { cols: 1, back });
    this.menu(null, [[
      { label: 'Dim', act: pick('Matrix?', (n) => this.matDimMenu(n)) },
      { label: 'Data', act: pick('Matrix?', (n) => (this.mats[`Mat${n}`] ? this.matGrid(`Mat${n}`) : this.matDimMenu(n))) },
      { label: 'MatA', act: ins('MatA') }, { label: 'MatB', act: ins('MatB') },
      { label: 'MatC', act: ins('MatC') }, { label: 'MatAns', act: ins('MatAns') },
      { label: 'det', act: ins('det(') }, { label: 'Trn', act: ins('Trn(') },
    ]], { back });
  };

  proto.matSelectMenu = function matSelectMenu() {
    const items = NAMES.map((n) => ({ label: `Mat${n}`, act: () => this.matDimMenu(n) }));
    this.menu('Matrix?', [items], { cols: 1, back: () => this.toEdit() });
  };

  proto.matDimMenu = function matDimMenu(n) {
    const nums = Array.from({ length: MAT_MAX }, (_, i) => i + 1);
    const pickCol = (r) => () => {
      const cols = nums.map((c) => ({
        label: String(c),
        act: () => {
          const m = Array.from({ length: r }, () => Array.from({ length: c }, () => X.ZERO));
          this.mats = { ...this.mats, [`Mat${n}`]: L.mat(m) };
          this.matGrid(`Mat${n}`);
        },
      }));
      this.menu(`Mat${n}(${r}×n) Cols?`, [cols], { cols: 3, back: () => this.matDimMenu(n) });
    };
    const rows = nums.map((r) => ({ label: String(r), act: pickCol(r) }));
    this.menu(`Mat${n}(m×n) Rows?`, [rows], { cols: 3, back: () => this.toEdit() });
  };

  function matGridDef(calc, name, readOnly, value) {
    const getM = () => (readOnly ? value : calc.mats[name]);
    const [rows, cols] = L.dims(getM());
    return {
      kind: 'mat',
      title: `${name}`,
      noHeader: true,
      bracket: true,
      readOnly,
      ansTok: 'MatAns',
      value: getM,
      visible: MAT_MAX,
      cols: () => Array(cols).fill(''),
      rows: () => rows,
      get: (r, c) => getM().m[r][c].re,
      set: (r, c, v) => {
        const m = getM().m.map((row, i) => row.map((z, j) => (i === r && j === c ? X.C(v, 0) : z)));
        calc.mats = { ...calc.mats, [name]: L.mat(m) };
      },
      onExit: () => { calc.ed.clear(); calc.toEdit(); },
    };
  }

  proto.matGrid = function matGrid(name) {
    this.openGrid(matGridDef(this, name, false));
  };

  /** 계산 결과가 행렬/벡터일 때 */
  proto.showMatAns = function showMatAns(v, expr, pending) {
    if (v.k === 'mat') {
      this.openGrid(matGridDef(this, 'MatAns', true, v));
    } else {
      this.openGrid(vctGridDef(this, 'VctAns', true, v));
    }
    this.scr.showResult = true;
    this.scr.pending = pending || null;
  };

  /* ================= VECTOR ================= */
  proto.vectorMenu = function vectorMenu() {
    const prev = this.scr.type === 'menu' ? this.scr.prev : this.scr;
    const back = () => { this.scr = prev && prev.type !== 'menu' ? prev : { type: 'edit', showResult: false }; };
    const ins = (id) => () => this.menuInsertFrom(prev, id);
    const pick = (fn) => () => this.menu('Vector?', [NAMES.map((n) => ({ label: `Vct${n}`, act: () => fn(n) }))], { cols: 1, back });
    this.menu(null, [[
      { label: 'Dim', act: pick((n) => this.vctDimMenu(n)) },
      { label: 'Data', act: pick((n) => (this.vcts[`Vct${n}`] ? this.vctGrid(`Vct${n}`) : this.vctDimMenu(n))) },
      { label: 'VctA', act: ins('VctA') }, { label: 'VctB', act: ins('VctB') },
      { label: 'VctC', act: ins('VctC') }, { label: 'VctAns', act: ins('VctAns') },
      { label: 'Dot', act: ins('•') },
    ]], { back });
  };

  proto.vctSelectMenu = function vctSelectMenu() {
    const items = NAMES.map((n) => ({ label: `Vct${n}`, act: () => this.vctDimMenu(n) }));
    this.menu('Vector?', [items], { cols: 1, back: () => this.toEdit() });
  };

  proto.vctDimMenu = function vctDimMenu(n) {
    const mk = (m) => () => {
      this.vcts = { ...this.vcts, [`Vct${n}`]: L.vct(Array.from({ length: m }, () => X.ZERO)) };
      this.vctGrid(`Vct${n}`);
    };
    this.menu(`Vct${n}(m) m?`, [[{ label: '3', act: mk(3) }, { label: '2', act: mk(2) }]], { cols: 2, back: () => this.toEdit() });
  };

  function vctGridDef(calc, name, readOnly, value) {
    const getV = () => (readOnly ? value : calc.vcts[name]);
    const n = getV().v.length;
    return {
      kind: 'vct',
      title: name,
      noHeader: true,
      bracket: true,
      readOnly,
      ansTok: 'VctAns',
      value: getV,
      visible: 1,
      cols: () => Array(n).fill(''),
      rows: () => 1,
      get: (r, c) => getV().v[c].re,
      set: (r, c, v) => {
        calc.vcts = { ...calc.vcts, [name]: L.vct(getV().v.map((z, j) => (j === c ? X.C(v, 0) : z))) };
      },
      onExit: () => { calc.ed.clear(); calc.toEdit(); },
    };
  }

  proto.vctGrid = function vctGrid(name) {
    this.openGrid(vctGridDef(this, name, false));
  };

  /* ================= TABLE ================= */
  const MAX_TABLE_ROWS_2 = 20;

  proto.tableStart = function tableStart() {
    if (!this.table) this.table = { start: 1, end: 5, step: 1 };
    this.scr = { type: 'tablef' };
  };

  proto.tableEditKey = function tableEditKey(act, onEq) {
    const ed = this.ed;
    switch (act) {
      case 'cmd:eq': return onEq();
      case 'cmd:ac': ed.clear(); return undefined;
      case 'cmd:del': ed.del(); return undefined;
      case 'cmd:ins': ed.toggleIns(); return undefined;
      case 'cmd:left': ed.left(); return undefined;
      case 'cmd:right': ed.right(); return undefined;
      case 'cmd:up': ed.vertical('up'); return undefined;
      case 'cmd:down': ed.vertical('down'); return undefined;
      case 'cmd:hyp': this.hyp = !this.hyp; return undefined;
      case 'cmd:dms': ed.insert('°dms'); return undefined;
      case 'cmd:drg': return this.drgMenu();
      case 'cmd:const': return this.numberPrompt('CONST', (n) => this.insertToken(`k${n}`));
      case 'cmd:conv': return this.numberPrompt('CONV', (n) => this.insertToken(`cv${n}`));
      default: this.insertInto(ed, act); return undefined;
    }
  };

  proto.key_tablef = function keyTablef(act) {
    return this.tableEditKey(act, () => this.tableAfterF());
  };

  proto.view_tablef = function viewTablef() {
    return `<div class="ln-in${this.ed.math ? ' math' : ''}"><span class="tk">f(X)=</span>${this.edHtml(this.ed, true)}</div><div class="ln-out"></div>`;
  };

  proto.tableAfterF = function tableAfterF() {
    if (this.ed.isEmpty()) return;
    const fExpr = this.ed.snapshot();
    const fAst = P.parseExprRow(fExpr, this.ctx());
    if (this.setup.tableG) {
      this.ed.load(this.table.gExpr || []);
      this.scr = { type: 'tableg', fExpr, fAst };
      return;
    }
    this.tableAsk(fAst, fExpr, null, null);
  };

  proto.key_tableg = function keyTableg(act) {
    if (act === 'cmd:ac' && this.ed.isEmpty()) {
      this.ed.load(this.scr.fExpr);
      this.scr = { type: 'tablef' };
      return undefined;
    }
    return this.tableEditKey(act, () => {
      const { fExpr, fAst } = this.scr;
      const gExpr = this.ed.isEmpty() ? null : this.ed.snapshot();
      const gAst = gExpr ? P.parseExprRow(gExpr, this.ctx()) : null;
      this.table = { ...this.table, gExpr };
      this.tableAsk(fAst, fExpr, gAst, gExpr);
    });
  };

  proto.view_tableg = function viewTableg() {
    return `<div class="ln-in${this.ed.math ? ' math' : ''}"><span class="tk">g(X)=</span>${this.edHtml(this.ed, true)}</div><div class="ln-out"></div>`;
  };

  proto.tableAsk = function tableAsk(fAst, fExpr, gAst, gExpr) {
    const back = () => { this.ed.load(fExpr); this.scr = { type: 'tablef' }; };
    const t = { ...this.table };
    const ask = (label, key, next) => this.valuePrompt(label, X.C(t[key], 0), (v) => {
      if (v !== undefined) t[key] = EV.real(v);
      next();
    }, back);
    ask('Start?', 'start', () => ask('End?', 'end', () => ask('Step?', 'step', () => {
      this.table = t;
      this.tableBuild(fAst, fExpr, gAst, gExpr);
    })));
  };

  proto.tableBuild = function tableBuild(fAst, fExpr, gAst, gExpr) {
    const { start, end, step } = this.table;
    const back = () => { this.ed.load(fExpr); this.scr = { type: 'tablef' }; };
    if (step === 0 || (end - start) / step < 0) { back(); throw new FX.CalcError(FX.ERR.MATH); }
    const count = Math.floor((end - start) / step + 1e-9) + 1;
    const maxRows = gAst ? MAX_TABLE_ROWS_2 : MAX_TABLE_ROWS;
    if (count > maxRows) { back(); throw new FX.CalcError('Insufficient MEM'); }
    const evalAt = (ast) => (x) => {
      try {
        return EV.real(EV.unwrap(EV.run(ast, this.ctx(), { X: X.C(x, 0) })));
      } catch (e) {
        if (e instanceof FX.CalcError) return 'ERROR';
        throw e;
      }
    };
    const fx = evalAt(fAst);
    const gx = gAst ? evalAt(gAst) : null;
    let xs = Array.from({ length: count }, (_, i) => Number((start + i * step).toPrecision(12)));
    const calc = this;
    this.openGrid({
      kind: 'table',
      rowNum: true,
      down: true,
      cols: () => (gx ? ['X', 'F(X)', 'G(X)'] : ['X', 'F(X)']),
      rows: () => xs.length,
      get: (r, c) => (c === 0 ? xs[r] : c === 1 ? fx(xs[r]) : gx(xs[r])),
      set: (r, c, v) => { if (c === 0) xs = xs.map((x, i) => (i === r ? v : x)); },
      canInput: (c) => c === 0,
      onExit: () => { calc.ed.load(fExpr); calc.scr = { type: 'tablef' }; },
    });
  };

  FX.modeConst = { STAT_TYPES, EQN_TYPES };
})(globalThis.FX = globalThis.FX || {});
