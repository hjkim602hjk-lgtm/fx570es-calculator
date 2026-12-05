/* 자연표시(MathIO)/선형(LineIO) 수식 편집기와 렌더러 */
(function (FX) {
  'use strict';

  const { T } = FX.tokens;
  const isNode = (x) => x !== null && typeof x === 'object';
  const ROWS = { frac: 2, mixed: 3, sqrt: 1, cbrt: 1, root: 2, pow: 1, tenpow: 1, epow: 1, logab: 2, abs: 1, int: 3, deriv: 2, sum: 3 };
  /* 감싸기(INS) 시 내용이 들어갈 칸 */
  const MAIN = { frac: 0, mixed: 0, sqrt: 0, cbrt: 0, root: 1, pow: 0, tenpow: 0, epow: 0, logab: 1, abs: 0, int: 0, deriv: 0, sum: 0 };

  /* 입력 용량: 매뉴얼 "최대 99바이트, 보통 기호 하나 1바이트, 일부 함수 3~13바이트, 10바이트 이하 남으면 커서 ■" */
  const MAX_BYTES = 99;
  const LOW_BYTES = 10;
  const NODE_BYTES = { int: 6, deriv: 5, sum: 6, logab: 3, mixed: 3, root: 3 };
  const nodeBytes = (type) => NODE_BYTES[type] || 2;
  const rowBytes = (row) => row.reduce((n, x) => n + (isNode(x) ? nodeBytes(x.t) + x.r.reduce((m, r) => m + rowBytes(r), 0) : 1), 0);

  const clone = (row) => row.map((x) => (isNode(x) ? { t: x.t, r: x.r.map(clone) } : x));

  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  class Editor {
    constructor() {
      this.math = true;
      this.clear();
    }

    clear() {
      this.root = [];
      this.path = [];
      this.idx = 0;
      this.overwrite = false;
      this.wrapNext = false;
    }

    load(row, atStart) {
      this.clear();
      this.root = clone(row);
      this.idx = atStart ? 0 : this.root.length;
    }

    get row() {
      if (!this.path.length) return this.root;
      const top = this.path[this.path.length - 1];
      return top.node.r[top.ri];
    }

    isEmpty() { return this.root.length === 0; }
    snapshot() { return clone(this.root); }
    bytes() { return rowBytes(this.root); }
    isLow() { return MAX_BYTES - this.bytes() <= LOW_BYTES; }
    hasRoom(cost) { return this.bytes() + cost <= MAX_BYTES; }

    /** 토큰 입력. 용량(99바이트)을 넘으면 무시하고 false */
    insert(id) {
      this.wrapNext = false;
      const row = this.row;
      if (this.overwrite && !this.math && this.idx < row.length && !isNode(row[this.idx])) {
        row[this.idx] = id;
      } else {
        if (!this.hasRoom(1)) return false;
        row.splice(this.idx, 0, id);
      }
      this.idx++;
      return true;
    }

    insertMany(ids) { ids.forEach((id) => this.insert(id)); }

    insertTemplate(type) {
      if (!this.hasRoom(nodeBytes(type))) { this.wrapNext = false; return false; }
      const node = { t: type, r: Array.from({ length: ROWS[type] }, () => []) };
      const row = this.row;
      if (this.wrapNext) {
        this.wrapNext = false;
        let end = this.idx;
        if (isNode(row[end])) end++;
        else while (end < row.length && !isNode(row[end]) && T[row[end]] && ['digit', 'dot', 'var', 'const'].includes(T[row[end]].k)) end++;
        node.r[MAIN[type]] = row.splice(this.idx, end - this.idx);
      }
      row.splice(this.idx, 0, node);
      const parentIdx = this.idx;
      this.path.push({ node, ri: 0, at: parentIdx });
      this.idx = node.r[0].length;
      if (node.r[0].length && node.r.length > 1) {
        this.path[this.path.length - 1].ri = MAIN[type] === 0 ? 1 : 0;
        this.idx = 0;
      }
    }

    /** 현재 위치의 부모 행 */
    parentRow(depth) {
      if (depth === 0) return this.root;
      const p = this.path[depth - 1];
      return p.node.r[p.ri];
    }

    exitNode(after) {
      const top = this.path.pop();
      this.idx = after ? top.at + 1 : top.at;
    }

    enterNode(node, at, last) {
      const ri = last ? node.r.length - 1 : 0;
      this.path.push({ node, ri, at });
      this.idx = last ? node.r[ri].length : 0;
    }

    right() {
      const row = this.row;
      if (this.idx < row.length) {
        const el = row[this.idx];
        if (isNode(el)) this.enterNode(el, this.idx, false);
        else this.idx++;
        return;
      }
      if (!this.path.length) { this.idx = 0; return; }
      const top = this.path[this.path.length - 1];
      if (top.ri < top.node.r.length - 1) { top.ri++; this.idx = 0; return; }
      this.exitNode(true);
    }

    left() {
      if (this.idx > 0) {
        const el = this.row[this.idx - 1];
        if (isNode(el)) this.enterNode(el, this.idx - 1, true);
        else this.idx--;
        return;
      }
      if (!this.path.length) { this.idx = this.root.length; return; }
      const top = this.path[this.path.length - 1];
      if (top.ri > 0) { top.ri--; this.idx = this.row.length; return; }
      this.exitNode(false);
    }

    /** 분수 등에서 위/아래 칸 이동. 이동했으면 true */
    vertical(dir) {
      for (let d = this.path.length - 1; d >= 0; d--) {
        const p = this.path[d];
        const t = p.node.t;
        const map = {
          frac: { up: { 1: 0 }, down: { 0: 1 } },
          mixed: { up: { 2: 1 }, down: { 1: 2 } },
          int: { up: { 1: 2, 0: 2 }, down: { 2: 1, 0: 1 } },
          sum: { up: { 1: 2, 0: 2 }, down: { 2: 1, 0: 1 } },
          root: { up: { 1: 0 }, down: { 0: 1 } },
          logab: { down: { 1: 0 }, up: { 0: 1 } },
        }[t];
        const target = map && map[dir] && map[dir][p.ri];
        if (target !== undefined) {
          const deeper = d !== this.path.length - 1;
          this.path.length = d + 1;
          p.ri = target;
          this.idx = deeper ? p.node.r[target].length : Math.min(this.idx, p.node.r[target].length);
          return true;
        }
      }
      return false;
    }

    del() {
      this.wrapNext = false;
      const row = this.row;
      if (this.overwrite && !this.math && this.idx < row.length) {
        row.splice(this.idx, 1);
        return;
      }
      if (this.idx > 0) {
        const el = row[this.idx - 1];
        if (isNode(el)) {
          if (el.r.every((r) => r.length === 0)) { row.splice(this.idx - 1, 1); this.idx--; } else this.enterNode(el, this.idx - 1, true);
        } else {
          row.splice(this.idx - 1, 1);
          this.idx--;
        }
        return;
      }
      if (!this.path.length) return;
      const top = this.path[this.path.length - 1];
      if (top.ri > 0) { top.ri--; this.idx = this.row.length; return; }
      const node = top.node;
      this.path.pop();
      const parent = this.row;
      const content = node.r[MAIN[node.t]] || [];
      parent.splice(top.at, 1, ...content);
      this.idx = top.at;
    }

    toggleIns() {
      if (this.math) this.wrapNext = !this.wrapNext;
      else this.overwrite = !this.overwrite;
    }

    /** LCD 터치/클릭 좌표(pathStr: "at:ri/...", idx)로 커서 직접 이동 */
    setCursorPath(pathStr, idx) {
      let row = this.root;
      const newPath = [];
      if (pathStr) {
        const segs = pathStr.split('/');
        for (const seg of segs) {
          const [atStr, riStr] = seg.split(':');
          const at = Number(atStr);
          const ri = Number(riStr);
          if (!Number.isInteger(at) || !Number.isInteger(ri)) return false;
          const node = row[at];
          if (!isNode(node) || !node.r || ri < 0 || ri >= node.r.length) return false;
          newPath.push({ node, ri, at });
          row = node.r[ri];
        }
      }
      this.path = newPath;
      this.idx = Math.max(0, Math.min(row.length, Number.isInteger(idx) ? idx : row.length));
      this.wrapNext = false;
      return true;
    }

    html(showCursor, extra) {
      return renderRow(this.root, {
        cursor: showCursor ? { row: this.row, idx: this.idx, ow: this.overwrite, low: this.isLow() } : null,
        math: this.math,
        comma: !!(extra && extra.comma),
        top: true,
        p: '',
      });
    }
  }

  /* ---------------- 렌더링 ---------------- */
  function tokenText(id, opts) {
    if (opts.literal) return esc(id);
    const t = T[id];
    if (!t) return esc(id);
    if (opts.comma && id === '.') return ',';
    if (opts.comma && id === ',') return ';';
    if (!opts.math && t.line) return esc(t.line);
    if (t.k === 'E') return '<span class="m-x10">×10</span>';
    return esc(t.d);
  }

  function renderRow(row, opts) {
    const cur = opts.cursor && opts.cursor.row === row ? opts.cursor : null;
    const curHtml = cur ? `<span class="cur${cur.ow ? ' ow' : ''}${cur.low ? ' low' : ''}"></span>` : '';
    const p = opts.p || '';
    const track = !opts.literal;
    if (row.length === 0 && !opts.top) {
      return `<span class="ph"${track ? ` data-empty="${p}"` : ''}>${curHtml}</span>`;
    }
    let out = '';
    row.forEach((el, i) => {
      if (cur && cur.idx === i) out += curHtml;
      if (isNode(el)) {
        out += renderNode(el, { ...opts, top: false, p, at: i });
      } else {
        out += `<span class="tk"${track ? ` data-pos="${p}|${i}"` : ''}>${tokenText(el, opts)}</span>`;
      }
    });
    if (cur && cur.idx >= row.length) out += curHtml;
    const rowAttr = track ? ` data-row="${p}"` : '';
    return opts.top ? `<span class="row"${rowAttr}>${out}</span>` : (track ? `<span class="m-slot"${rowAttr}>${out}</span>` : out);
  }

  const RAD_HTML = '<span class="m-rad"><span class="m-rad-t">√</span><svg class="m-rad-svg" viewBox="0 0 12 24" preserveAspectRatio="none" aria-hidden="true"><path d="M0.5 14 L3 13 L6 22.6 L11.9 0.35" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="square" stroke-linejoin="miter" vector-effect="non-scaling-stroke"/></svg></span>';

  function renderNode(n, opts) {
    const childPath = (ri) => (opts.p ? `${opts.p}/${opts.at}:${ri}` : `${opts.at}:${ri}`);
    const r = (i) => renderRow(n.r[i], { ...opts, p: childPath(i) });
    switch (n.t) {
      case 'frac': return `<span class="m-frac"><span class="m-num">${r(0)}</span><span class="m-den">${r(1)}</span></span>`;
      case 'mixed': return `<span class="m-mixed">${r(0)}<span class="m-frac m-small"><span class="m-num">${r(1)}</span><span class="m-den">${r(2)}</span></span></span>`;
      case 'sqrt': return `<span class="m-sqrt">${RAD_HTML}<span class="m-body">${r(0)}</span></span>`;
      case 'cbrt': return `<span class="m-sqrt"><span class="m-idx"><span class="tk">3</span></span>${RAD_HTML}<span class="m-body">${r(0)}</span></span>`;
      case 'root': return `<span class="m-sqrt"><span class="m-idx">${r(0)}</span>${RAD_HTML}<span class="m-body">${r(1)}</span></span>`;
      case 'pow': return `<span class="m-sup">${r(0)}</span>`;
      case 'tenpow': return `<span class="tk">10</span><span class="m-sup">${r(0)}</span>`;
      case 'epow': return `<span class="tk">e</span><span class="m-sup">${r(0)}</span>`;
      case 'logab': return `<span class="tk">log</span><span class="m-sub">${r(0)}</span><span class="tk">(</span>${r(1)}<span class="tk">)</span>`;
      case 'abs': return `<span class="m-abs">${r(0)}</span>`;
      case 'int': return `<span class="m-big"><span class="m-lim-top">${r(2)}</span><span class="m-sign">∫</span><span class="m-lim-bot">${r(1)}</span></span>${r(0)}<span class="tk">dx</span>`;
      case 'deriv': return `<span class="m-frac m-small"><span class="m-num"><span class="tk">d</span></span><span class="m-den"><span class="tk">dx</span></span></span><span class="tk">(</span>${r(0)}<span class="tk">)</span><span class="m-at"><span class="tk">x=</span>${r(1)}</span>`;
      case 'sum': return `<span class="m-big"><span class="m-lim-top">${r(2)}</span><span class="m-sign">Σ</span><span class="m-lim-bot"><span class="tk">X=</span>${r(1)}</span></span><span class="tk">(</span>${r(0)}<span class="tk">)</span>`;
      case 'sci': return `${r(0)}<span class="m-x10">×10</span><span class="m-sup">${r(1)}</span>`;
      default: return '';
    }
  }

  FX.Editor = Editor;
  FX.render = { renderRow, esc, clone };
})(globalThis.FX = globalThis.FX || {});
