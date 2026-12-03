/* 입력 행(토큰/템플릿 노드 배열) → AST */
(function (FX) {
  'use strict';

  const { T } = FX.tokens;
  const { ERR, fail } = FX;
  const MAX_DEPTH = 24;

  const isNode = (x) => x !== null && typeof x === 'object';

  function parseBaseNumber(str, radix, negated) {
    const digits = '0123456789ABCDEF'.slice(0, radix);
    for (const ch of str) if (!digits.includes(ch)) fail(ERR.SYNTAX);
    const n = parseInt(str, radix);
    if (radix === 10) {
      if (n > (negated ? 2147483648 : 2147483647)) fail(ERR.MATH);
      return n;
    }
    if (radix === 2) {
      if (str.length > 16) fail(ERR.MATH);
      return n >= 32768 ? n - 65536 : n;
    }
    if (n > 0xFFFFFFFF) fail(ERR.MATH);
    return n >= 0x80000000 ? n - 0x100000000 : n;
  }

  /** 토큰화: 숫자를 묶고 나머지는 종류를 붙인다 */
  function lex(row, ctx) {
    const out = [];
    const base = ctx && ctx.base;
    let i = 0;
    while (i < row.length) {
      const item = row[i];
      if (isNode(item)) { out.push({ t: 'node', node: item }); i++; continue; }
      const tok = T[item];
      if (!tok) fail(ERR.SYNTAX);
      if (base && (tok.k === 'digit' || tok.k === 'hex' || tok.k === 'bpre')) {
        let radix = base;
        const prev = out[out.length - 1];
        const negated = !!prev && (prev.t === 'neg' || (prev.t === 'op' && prev.id === '−'));
        if (tok.k === 'bpre') { radix = tok.base; i++; }
        let s = '';
        while (i < row.length && !isNode(row[i]) && T[row[i]] && (T[row[i]].k === 'digit' || T[row[i]].k === 'hex')) {
          s += T[row[i]].d; i++;
        }
        if (!s) fail(ERR.SYNTAX);
        out.push({ t: 'num', v: parseBaseNumber(s, radix, negated) });
        continue;
      }
      if (tok.k === 'digit' || tok.k === 'dot' || tok.k === 'E') {
        if (base) fail(ERR.SYNTAX);
        let s = '';
        while (i < row.length && !isNode(row[i]) && (row[i] === '.' || T[row[i]].k === 'digit')) { s += row[i]; i++; }
        if ((s.match(/\./g) || []).length > 1) fail(ERR.SYNTAX);
        if (s === '.') s = '0';
        if (i < row.length && row[i] === 'E') {
          i++;
          if (!s) s = '1';
          let sign = '';
          if (row[i] === 'neg' || row[i] === '−') { sign = '-'; i++; } else if (row[i] === '+') i++;
          let e = '';
          while (i < row.length && !isNode(row[i]) && T[row[i]] && T[row[i]].k === 'digit') { e += row[i]; i++; }
          if (!e) fail(ERR.SYNTAX);
          s += `e${sign}${e}`;
        }
        const v = Number(s);
        if (!Number.isFinite(v)) fail(ERR.MATH);
        out.push({ t: 'num', v });
        continue;
      }
      out.push({ t: tok.k, id: item });
      i++;
    }
    return out;
  }

  const PRIMARY_START = new Set(['num', 'var', 'const', 'sci', 'stat', 'mat', 'vct', 'lp', 'neg']);
  const MUL_PREC = T['×'].prec;
  const ESTIMATES = new Set(['x̂', 'ŷ', 'x̂₁', 'x̂₂']);
  const isLowPost = (id) => ESTIMATES.has(id) || /^cv\d+$/.test(id);

  class Parser {
    constructor(toks, ctx) {
      this.toks = toks;
      this.i = 0;
      this.ctx = ctx;
      this.depth = 0;
    }
    peek() { return this.toks[this.i]; }
    eof() { return this.i >= this.toks.length; }
    at(t, id) {
      const p = this.peek();
      return !!p && p.t === t && (id === undefined || p.id === id);
    }
    enter() { if (++this.depth > MAX_DEPTH) fail(ERR.STACK); }
    leave() { this.depth--; }

    statement() {
      const l = this.expr(1);
      if (this.at('eq')) {
        this.i++;
        const r = this.expr(1);
        return { k: 'eq', l, r };
      }
      return l;
    }

    expr(minPrec) {
      let left = this.unary();
      for (;;) {
        const p = this.peek();
        // 원래 fx-570ES: 곱셈 기호 생략은 ×, ÷ 와 같은 우선순위(8)로 왼쪽부터 (1÷2i = ½i)
        if (this.startsPrimary(p)) {
          if (MUL_PREC < minPrec) break;
          const right = this.expr(MUL_PREC + 1);
          left = { k: 'bin', op: '×i', a: left, b: right };
          continue;
        }
        if (!p || p.t !== 'op') break;
        const prec = T[p.id].prec;
        if (prec < minPrec) break;
        this.i++;
        const right = this.expr(prec + 1);
        left = { k: 'bin', op: p.id, a: left, b: right };
      }
      return left;
    }

    startsPrimary(p) {
      if (!p) return false;
      if (PRIMARY_START.has(p.t)) return true;
      if (p.t === 'func') return !T[p.id].linPost;
      if (p.t === 'node') return p.node.t !== 'pow';
      return false;
    }

    /** 우선순위 6: 단위 변환·추정값은 음수 부호(5)보다 나중에 적용 (−40°F▶°C = −40) */
    unary() {
      let a = this.signed();
      for (;;) {
        const p = this.peek();
        if (!p || p.t !== 'post' || !isLowPost(p.id)) break;
        this.i++;
        a = { k: 'post', op: p.id, a };
      }
      return a;
    }

    signed() {
      if (this.at('neg') || this.at('op', '−')) {
        this.i++;
        return { k: 'neg', a: this.signed() };
      }
      if (this.at('op', '+')) {
        this.i++;
        return this.signed();
      }
      return this.postfix(this.primary());
    }

    postfix(base) {
      let a = base;
      for (;;) {
        const p = this.peek();
        if (!p) break;
        if (p.t === 'post' && isLowPost(p.id)) break;
        if (p.t === 'post') { this.i++; a = { k: 'post', op: p.id, a }; continue; }
        if (p.t === 'dms') { this.i++; continue; }
        if (p.t === 'node' && p.node.t === 'pow') {
          this.i++;
          a = { k: 'pow', a, b: parseExprRow(p.node.r[0], this.ctx) };
          continue;
        }
        if (p.t === 'func' && T[p.id].linPost) {
          this.i++;
          const args = this.args();
          if (args.length !== 1) fail(ERR.SYNTAX);
          a = T[p.id].linPost === 'pow'
            ? { k: 'pow', a, b: args[0] }
            : { k: 'root', n: a, x: args[0] };
          continue;
        }
        break;
      }
      return a;
    }

    /** '(' 이후 인수 목록, 닫는 괄호는 끝에서 생략 가능 */
    args() {
      this.enter();
      const list = [this.expr(1)];
      while (this.at('comma')) { this.i++; list.push(this.expr(1)); }
      if (this.at('rp')) this.i++;
      else if (!this.eof() && !this.at('colon') && !this.at('eq')) fail(ERR.SYNTAX);
      this.leave();
      return list;
    }

    number() {
      const p = this.peek();
      this.i++;
      let v = p.v;
      if (this.at('fsep')) {
        this.i++;
        if (!this.at('num')) fail(ERR.SYNTAX);
        const b = this.peek().v; this.i++;
        if (this.at('fsep')) {
          this.i++;
          if (!this.at('num')) fail(ERR.SYNTAX);
          const c = this.peek().v; this.i++;
          return { k: 'mixed', w: v, n: b, d: c };
        }
        return { k: 'bin', op: 'frac', a: { k: 'num', v }, b: { k: 'num', v: b } };
      }
      if (this.at('dms')) {
        this.i++;
        const parts = [v];
        while (parts.length < 3 && this.at('num') && this.toks[this.i + 1] && this.toks[this.i + 1].t === 'dms') {
          parts.push(this.peek().v);
          this.i += 2;
        }
        v = parts[0] + (parts[1] || 0) / 60 + (parts[2] || 0) / 3600;
      }
      return { k: 'num', v };
    }

    primary() {
      const p = this.peek();
      if (!p) fail(ERR.SYNTAX);
      switch (p.t) {
        case 'num': return this.number();
        case 'var': this.i++; return { k: 'var', n: T[p.id].d };
        case 'const': this.i++; return { k: 'const', n: p.id };
        case 'sci': this.i++; return { k: 'num', v: FX.data.CONSTANTS[T[p.id].idx].value };
        case 'stat': this.i++; return { k: 'stat', n: p.id };
        case 'mat': this.i++; return { k: 'mat', n: p.id };
        case 'vct': this.i++; return { k: 'vct', n: p.id };
        case 'lp': {
          this.i++;
          this.enter();
          const e = this.expr(1);
          if (this.at('rp')) this.i++;
          else if (!this.eof() && !this.at('colon') && !this.at('eq') && !this.at('comma')) fail(ERR.SYNTAX);
          this.leave();
          return e;
        }
        case 'func': this.i++; return { k: 'call', f: p.id, args: this.args() };
        case 'node': this.i++; return parseTemplate(p.node, this.ctx);
        default: return fail(ERR.SYNTAX);
      }
    }
  }

  function parseExprRow(row, ctx) {
    if (!row || row.length === 0) fail(ERR.SYNTAX);
    const p = new Parser(lex(row, ctx), ctx);
    const ast = p.expr(1);
    if (!p.eof()) fail(ERR.SYNTAX);
    return ast;
  }

  function parseTemplate(node, ctx) {
    const parts = node.r.map((row) => parseExprRow(row, ctx));
    switch (node.t) {
      case 'frac': return { k: 'bin', op: 'frac', a: parts[0], b: parts[1] };
      case 'mixed': return { k: 'mixedT', w: parts[0], n: parts[1], d: parts[2] };
      case 'sqrt': return { k: 'call', f: '√(', args: parts };
      case 'cbrt': return { k: 'call', f: '∛(', args: parts };
      case 'root': return { k: 'root', n: parts[0], x: parts[1] };
      case 'tenpow': return { k: 'call', f: '10^(', args: parts };
      case 'epow': return { k: 'call', f: 'e^(', args: parts };
      case 'logab': return { k: 'call', f: 'log(', args: [parts[0], parts[1]] };
      case 'abs': return { k: 'call', f: 'Abs(', args: parts };
      case 'int': return { k: 'call', f: '∫(', args: parts };
      case 'deriv': return { k: 'call', f: 'd/dx(', args: parts };
      case 'sum': return { k: 'call', f: 'Σ(', args: parts };
      default: return fail(ERR.SYNTAX);
    }
  }

  /** 행 전체를 하나의 문장으로 파싱 ('=' 허용) */
  function parseStatement(row, ctx) {
    if (!row || row.length === 0) fail(ERR.SYNTAX);
    const p = new Parser(lex(row, ctx), ctx);
    const ast = p.statement();
    if (!p.eof()) fail(ERR.SYNTAX);
    return ast;
  }

  /** 최상위 구분자(':' 또는 ',')로 행을 나눈다 */
  function splitTop(row, sep) {
    const parts = [[]];
    let depth = 0;
    row.forEach((item) => {
      if (!isNode(item)) {
        const tok = T[item];
        if (tok && (tok.k === 'lp' || tok.k === 'func')) depth++;
        if (tok && tok.k === 'rp') depth = Math.max(0, depth - 1);
        if (item === sep && depth === 0) { parts.push([]); return; }
      }
      parts[parts.length - 1].push(item);
    });
    return parts;
  }

  /** AST에서 사용된 변수 이름(등장 순서). ∫/d/dx/Σ 본문에서는 바인딩 변수 X 만 제외 */
  function collectVars(ast, out = [], bound = null) {
    if (!ast || typeof ast !== 'object') return out;
    if (ast.k === 'var' && ast.n !== bound && !out.includes(ast.n)) out.push(ast.n);
    if (ast.k === 'call' && ['∫(', 'd/dx(', 'Σ('].includes(ast.f)) {
      collectVars(ast.args[0], out, 'X');
      ast.args.slice(1).forEach((x) => collectVars(x, out, bound));
      return out;
    }
    Object.values(ast).forEach((v) => {
      if (Array.isArray(v)) v.forEach((x) => collectVars(x, out, bound));
      else if (v && typeof v === 'object') collectVars(v, out, bound);
    });
    return out;
  }

  FX.parser = { lex, parseExprRow, parseStatement, splitTop, collectVars };
})(globalThis.FX = globalThis.FX || {});
