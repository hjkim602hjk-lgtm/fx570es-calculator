/* CALC(변수 대입 계산)와 SOLVE(뉴턴법 방정식 풀이) 화면 */
(function (FX) {
  'use strict';

  const { T } = FX.tokens;
  const { CalcError } = FX;
  const X = FX.cx;
  const P = FX.parser;
  const EV = FX.evaluator;
  const proto = FX.Calc.prototype;

  /**
   * SOLVE 식과 풀이 변수 분리. 매뉴얼: "Y=X×log(2,Y" 처럼 괄호가 닫히지 않은 채
   * 끝이 ",변수" 이면 그 변수가 풀이 변수 (닫힌 "log(2,Y)" 는 밑이 2 인 로그)
   */
  function splitSolveTarget(expr) {
    const parts = P.splitTop(expr, ',');
    if (parts.length > 1) return parts;
    const n = expr.length;
    const last = expr[n - 1];
    if (n < 3 || expr[n - 2] !== ',' || typeof last !== 'string' || !T[last] || T[last].k !== 'var') return parts;
    const depth = expr.slice(0, n - 2).reduce((d, x) => {
      if (typeof x !== 'string' || !T[x]) return d;
      if (x === ')') return d - 1;
      return x.endsWith('(') ? d + 1 : d;
    }, 0);
    return depth > 0 ? [expr.slice(0, n - 2), [last]] : parts;
  }

  proto.startCalc = function startCalc(given) {
    if (this.mode !== 'COMP' && this.mode !== 'CMPLX') return; // 매뉴얼: CALC 는 COMP·CMPLX 모드 전용
    const expr = given || (this.scr.showResult ? this.scr.expr : this.ed.snapshot());
    if (!expr || !expr.length) return;
    const ctx = this.ctx();
    const stmts = P.splitTop(expr, ':');
    const asts = stmts.map((st) => P.parseStatement(st, ctx));
    const vars = [];
    const assigned = new Set();
    asts.forEach((a) => {
      const rhsVars = [];
      P.collectVars(a.k === 'eq' ? a.r : a, rhsVars);
      rhsVars.forEach((v) => { if (!assigned.has(v) && !vars.includes(v)) vars.push(v); });
      if (a.k === 'eq' && a.l.k === 'var') assigned.add(a.l.n);
    });
    this.promptVars(vars, expr, () => this.runCalcStep(expr, asts, 0));
  };

  /** CALC 다중 문장 한 단계 실행: 중간 결과마다 Disp 를 켜고 = 로 다음 문장 진행 */
  proto.runCalcStep = function runCalcStep(expr, asts, i) {
    this.guard(expr, () => {
      const a = asts[i];
      let value;
      if (a.k === 'eq') {
        if (a.l.k !== 'var') throw new CalcError(FX.ERR.SYNTAX);
        value = EV.unwrap(EV.run(a.r, this.ctx()));
        this.vars = { ...this.vars, [a.l.n]: value };
      } else {
        value = EV.run(a, this.ctx());
      }
      this.storeResult(value);
      const more = i + 1 < asts.length;
      const pending = more ? { kind: 'calc', expr, asts, i: i + 1 } : null;
      this.showResult(expr, value, pending, more ? null : { calcInfo: { expr } });
      if (!more) this.pushHistory();
    });
  };

  /** 변수 값을 차례로 묻는다 */
  proto.promptVars = function promptVars(names, expr, done, labels) {
    const ask = (k) => {
      if (k >= names.length) { done(); return; }
      const n = names[k];
      this.valuePrompt(labels && labels[k] ? labels[k] : `${n}?`, this.vars[n], (v) => {
        if (v !== undefined) this.vars = { ...this.vars, [n]: v };
        ask(k + 1);
      }, () => { this.ed.load(expr); this.toEdit(); });
    };
    ask(0);
  };

  proto.startSolve = function startSolve(given) {
    if (this.mode !== 'COMP') return; // 매뉴얼: SOLVE 는 COMP 모드 전용
    const expr = given || (this.scr.showResult ? this.scr.expr : this.ed.snapshot());
    if (!expr || !expr.length) return;
    const ctx = this.ctx();
    const parts = splitSolveTarget(expr);
    if (parts.length > 2) throw new CalcError(FX.ERR.SYNTAX);
    const ast = P.parseStatement(parts[0], ctx);
    const vars = P.collectVars(ast);
    let target = 'X';
    if (parts[1]) {
      const v = parts[1];
      if (v.length !== 1 || !T[v[0]] || T[v[0]].k !== 'var') throw new CalcError(FX.ERR.SYNTAX);
      target = T[v[0]].d;
    }
    // 매뉴얼 Variable ERROR: 풀이 변수를 지정하지 않았는데 X 가 없거나, 지정한 변수가 식에 없음
    if (!vars.includes(target)) throw new CalcError(FX.ERR.VARIABLE);
    const lhs = ast.k === 'eq' ? ast.l : ast;
    const rhs = ast.k === 'eq' ? ast.r : { k: 'num', v: 0 };
    const others = vars.filter((v) => v !== target);
    const names = [...others, target];
    const labels = [...others.map((v) => `${v}?`), `Solve for ${target}`];
    const job = { expr, lhs, rhs, target };
    this.promptVars(names, expr, () => this.solveRun(job, this.vars[target].re, false), labels);
  };

  /** 뉴턴법 실행. 반복 한도에 걸리면 "Continue: [=]" 확인 화면 */
  proto.solveRun = function solveRun(job, x0, resume) {
    const { expr, target } = job;
    this.guard(expr, () => {
      const res = FX.solver.solve(job.lhs, job.rhs, target, x0, this.ctx(), { resume });
      if (res.cont) {
        this.scr = { type: 'solvecont', job, x: res.x };
        return;
      }
      this.vars = { ...this.vars, [target]: X.C(res.x, 0) };
      this.preAns = this.ans;
      this.ans = X.C(res.x, 0);
      this.ed.load(expr);
      const opt = this.fmtOpts({ decimal: true }, expr);
      this.scr = {
        type: 'edit', showResult: true, expr, value: X.C(res.x, 0), view: { decimal: true },
        solveInfo: { expr },
        html: `<div class="pair"><span>${target}=${this.rowHtml(FX.fmt.realRow(res.x, opt))}</span>`
          + `<span>L−R=${this.rowHtml(FX.fmt.realRow(res.lr, opt))}</span></div>`,
        pair: true,
      };
      this.pushHistory();
    });
  };

  proto.key_solvecont = function keySolvecont(act) {
    const s = this.scr;
    if (act === 'cmd:eq') { this.solveRun(s.job, s.x, true); return; }
    if (act === 'cmd:ac') { this.ed.load(s.job.expr); this.toEdit(); }
  };

  proto.view_solvecont = function viewSolvecont() {
    return '<div class="err"><div class="err-title">Continue: [=]</div><div>[AC] :Cancel</div></div>';
  };

})(globalThis.FX = globalThis.FX || {});
