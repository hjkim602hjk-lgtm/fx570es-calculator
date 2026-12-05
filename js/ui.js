/* 화면 구성·마우스/키보드 입력 연결 */
(function (FX) {
  'use strict';

  const calc = new FX.Calc();
  const { LAYOUT } = FX.keys;
  const $ = (id) => document.getElementById(id);
  const IND_ORDER = [
    ['S', 'S'], ['A', 'A'], ['M', 'M'], ['STO', 'STO'], ['RCL', 'RCL'], ['STAT', 'STAT'], ['CMPLX', 'CMPLX'],
    ['MAT', 'MAT'], ['VCT', 'VCT'], ['D', 'D'], ['R', 'R'], ['G', 'G'], ['FIX', 'FIX'], ['SCI', 'SCI'],
    ['Math', 'Math'], ['up', '▲'], ['down', '▼'], ['Disp', 'Disp'],
  ];

  function keyHtml([id, label, shiftLabel, alphaLabel, cls, baseLabel]) {
    const base = baseLabel ? `<span class="b">${baseLabel}</span>` : '';
    return `<div class="kw"><div class="kl"><span class="s">${shiftLabel || ''}</span>${base}<span class="a">${alphaLabel || ''}</span></div>`
      + `<button type="button" class="key ${cls}" data-key="${id}">${label}</button></div>`;
  }

  function buildKeys() {
    const [shiftK, alphaK, modeK, onK] = LAYOUT.top;
    const [calcK, intK, invK, logabK] = LAYOUT.fn1;
    $('top-left').innerHTML = [shiftK, alphaK, calcK, intK].map(keyHtml).join('');
    $('top-right').innerHTML = [modeK, onK, invK, logabK].map(keyHtml).join('');
    $('fn-grid').innerHTML = [...LAYOUT.fn2, ...LAYOUT.fn3, ...LAYOUT.fn4].map(keyHtml).join('');
    $('num-grid').innerHTML = LAYOUT.num.map(keyHtml).join('');
  }

  function buildReference() {
    $('const-list').innerHTML = FX.data.CONSTANTS
      .map((c) => `<li>${FX.render.esc(c.sym)} — ${FX.render.esc(c.name)} = ${c.value}</li>`).join('');
    $('conv-list').innerHTML = FX.data.CONVERSIONS
      .map((c) => `<li>${FX.render.esc(c.label)}</li>`).join('');
  }

  function scrollCursorIntoView() {
    document.querySelectorAll('#lcd-main .ln-in').forEach((line) => {
      const cur = line.querySelector('.cur');
      if (!cur) { line.scrollLeft = 0; return; }
      const lr = line.getBoundingClientRect();
      const cr = cur.getBoundingClientRect();
      if (cr.right > lr.right - 4) line.scrollLeft += cr.right - lr.right + 12;
      else if (cr.left < lr.left + 2) line.scrollLeft -= lr.left - cr.left + 12;
    });
    document.querySelectorAll('#lcd-main .grid-wrap td.sel').forEach((sel) => {
      if (sel.scrollIntoView) sel.scrollIntoView({ block: 'nearest' });
    });
  }

  function render() {
    const v = calc.view();
    const lcd = $('lcd');
    lcd.classList.toggle('off', !!v.off);
    document.querySelector('.key.k-shift').classList.toggle('latched', calc.shift);
    document.querySelector('.key.k-alpha').classList.toggle('latched', calc.alpha);
    if (v.off) return;
    lcd.style.setProperty('--ink-alpha', String(0.35 + v.contrast * 0.065));
    $('lcd-ind').innerHTML = IND_ORDER
      .map(([k, label]) => `<span class="${v.ind[k] ? 'on' : ''}">${label}</span>`).join('');
    $('lcd-main').innerHTML = v.html;
    scrollCursorIntoView();
  }

  function flash(key) {
    const el = document.querySelector(`[data-key="${key}"]`);
    if (!el) return;
    el.classList.add('pressed');
    setTimeout(() => el.classList.remove('pressed'), 110);
  }

  const AUTO_OFF_MS = 6 * 60 * 1000; // 실물: 약 6분 무조작 시 자동 전원 차단
  let idleTimer = null;
  function restartIdleTimer() {
    if (idleTimer) clearTimeout(idleTimer);
    idleTimer = setTimeout(() => { calc.autoPowerOff(); render(); }, AUTO_OFF_MS);
  }

  function press(key) {
    restartIdleTimer();
    flash(key);
    try {
      calc.press(key);
    } catch (e) {
      // 예상치 못한 내부 오류도 계산기 화면의 오류로 처리
      calc.showError(FX.ERR.SYNTAX);
      if (window.console) window.console.error(e);
    }
    FX.storage.save(calc);
    render();
  }

  function pressSeq(seq) {
    calc.shift = false;
    calc.alpha = false;
    seq.forEach(press);
  }

  /* ---------------- 키보드 ---------------- */
  const KB = {
    '.': ['DOT'], ',': ['SHIFT', 'RP'], '+': ['ADD'], '-': ['SUB'], '*': ['MUL'], '/': ['DIV'],
    Enter: ['EQ'], '=': ['EQ'], Backspace: ['DEL'], Escape: ['AC'], Delete: ['AC'], Insert: ['SHIFT', 'DEL'],
    ArrowUp: ['UP'], ArrowDown: ['DOWN'], ArrowLeft: ['LEFT'], ArrowRight: ['RIGHT'],
    '(': ['LP'], ')': ['RP'], '%': ['SHIFT', 'LP'], '!': ['SHIFT', 'INV'], '^': ['POW'],
    q: ['SQR'], r: ['SQRT'], f: ['FRAC'], s: ['SIN'], c: ['COS'], t: ['TAN'], h: ['HYP'],
    l: ['LOG'], n: ['LN'], e: ['EXP'], p: ['SHIFT', 'EXP'], a: ['ANS'], d: ['SD'], g: ['ENG'], o: ['DMS'],
    x: ['ALPHA', 'RP'], y: ['ALPHA', 'SD'], m: ['ALPHA', 'MPLUS'], k: ['CALC'], K: ['SHIFT', 'CALC'],
    A: ['ALPHA', 'NEG'], B: ['ALPHA', 'DMS'], C: ['ALPHA', 'HYP'], D: ['ALPHA', 'SIN'], E: ['ALPHA', 'COS'], F: ['ALPHA', 'TAN'],
    Q: ['SHIFT', 'DMS'], R: ['ALPHA', 'DOT'], P: ['ALPHA', 'ANS'],
    F1: ['SHIFT'], F2: ['ALPHA'], F3: ['MODE'], F4: ['ON'], Home: ['ON'],
  };
  '0123456789'.split('').forEach((d) => { KB[d] = [d]; });

  let modifierAlone = null;

  function onKeyDown(e) {
    if (e.ctrlKey || e.metaKey) return;
    if (e.key === 'Shift' || e.key === 'Alt') { modifierAlone = e.key; if (e.key === 'Alt') e.preventDefault(); return; }
    modifierAlone = null;
    const seq = KB[e.key];
    if (!seq) return;
    e.preventDefault();
    if (seq.length === 1) press(seq[0]);
    else pressSeq(seq);
  }

  function onKeyUp(e) {
    if ((e.key === 'Shift' || e.key === 'Alt') && modifierAlone === e.key) {
      e.preventDefault();
      press(e.key === 'Shift' ? 'SHIFT' : 'ALPHA');
    }
    modifierAlone = null;
  }

  /** exe 창: 디스플레이 배율과 관계없이 창 크기를 계산기에 딱 맞춘다 */
  function fitAppWindow() {
    const r = document.querySelector('.calc').getBoundingClientRect();
    const pad = 20; // .app .page padding 10px × 2
    const w = Math.ceil(r.width + pad + (window.outerWidth - window.innerWidth));
    const h = Math.ceil(r.height + pad + (window.outerHeight - window.innerHeight));
    if (Math.abs(window.outerWidth - w) > 2 || Math.abs(window.outerHeight - h) > 2) window.resizeTo(w, h);
  }

  const FILL_KEY = 'fx570es.fill.v1';

  function applyFillMode(on) {
    document.documentElement.classList.toggle('fill-mode', !!on);
    const btn = $('fill-toggle');
    if (btn) {
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
      btn.textContent = on ? '❐ 기본크기' : '⛶ 꽉찬화면';
    }
    try { localStorage.setItem(FILL_KEY, on ? '1' : '0'); } catch (e) { /* ignore */ }
    fitMobileViewport();
  }

  /** 모바일(iPhone 등) 화면 폭·높이에 계산기를 딱 맞게 축소 */
  function fitMobileViewport() {
    const calcEl = document.querySelector('.calc');
    if (!calcEl) return;
    if (document.documentElement.classList.contains('fill-mode')
      || (window.innerWidth > 520 && !document.documentElement.classList.contains('ios-standalone'))) {
      calcEl.style.transform = '';
      calcEl.style.marginBottom = '';
      return;
    }
    calcEl.style.transform = '';
    const r = calcEl.getBoundingClientRect();
    const availW = window.innerWidth - 12;
    const availH = window.innerHeight - 16;
    const scale = Math.min(1, availW / r.width, availH / r.height);
    if (scale < 0.999) {
      calcEl.style.transform = `scale(${scale.toFixed(4)})`;
      calcEl.style.marginBottom = `${Math.round(r.height * (scale - 1))}px`;
    } else {
      calcEl.style.marginBottom = '';
    }
  }

  function registerServiceWorker() {
    if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.protocol === 'http:')) {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    }
  }

  /** LCD 화면 터치/클릭: 수식 커서 직접 이동, 메뉴 항목 선택, 표 셀 선택 */
  function onLcdClick(e) {
    if (!calc.on) return;
    restartIdleTimer();
    const mi = e.target.closest('[data-mi]');
    if (mi) {
      press(mi.dataset.mi);
      return;
    }
    const cell = e.target.closest('[data-cell]');
    if (cell) {
      const [r, c] = cell.dataset.cell.split(',').map(Number);
      if (calc.selectGridCell(r, c)) {
        FX.storage.save(calc);
        render();
      }
      return;
    }
    const line = e.target.closest('.ln-in');
    if (!line) return;
    const ph = e.target.closest('[data-empty]');
    if (ph) {
      if (calc.placeCursor(ph.dataset.empty, 0)) render();
      return;
    }
    const tok = e.target.closest('[data-pos]');
    if (tok) {
      const [p, iStr] = tok.dataset.pos.split('|');
      const rect = tok.getBoundingClientRect();
      const idx = Number(iStr) + (e.clientX >= rect.left + rect.width / 2 ? 1 : 0);
      if (calc.placeCursor(p, idx)) render();
      return;
    }
    const fracPart = e.target.closest('.m-num, .m-den');
    const fracTarget = fracPart && (fracPart.querySelector(':scope > [data-empty]') || fracPart.querySelector(':scope > [data-row]'));
    if (fracTarget && fracTarget.dataset.empty !== undefined) {
      if (calc.placeCursor(fracTarget.dataset.empty, 0)) render();
      return;
    }
    const rowEl = fracTarget || e.target.closest('[data-row]') || line.querySelector('[data-row=""]');
    if (!rowEl) return;
    const p = rowEl.dataset.row;
    const x = e.clientX;
    const rr = rowEl.getBoundingClientRect();
    if (x <= rr.left + 4) { if (calc.placeCursor(p, 0)) render(); return; }
    if (x >= rr.right - 4) { if (calc.placeCursor(p, 999)) render(); return; }
    const toks = Array.from(rowEl.querySelectorAll(':scope > [data-pos]'));
    if (!toks.length) {
      if (calc.placeCursor(p, 999)) render();
      return;
    }
    let bestIdx = Number(toks[toks.length - 1].dataset.pos.split('|')[1]) + 1;
    let bestDist = Infinity;
    toks.forEach((el) => {
      const r = el.getBoundingClientRect();
      const i = Number(el.dataset.pos.split('|')[1]);
      const dLeft = Math.abs(x - r.left);
      if (dLeft < bestDist) { bestDist = dLeft; bestIdx = i; }
      const dRight = Math.abs(x - r.right);
      if (dRight < bestDist) { bestDist = dRight; bestIdx = i + 1; }
    });
    if (calc.placeCursor(p, bestIdx)) render();
  }

  function init() {
    // exe 창(?app) 또는 iPhone 홈 화면 앱(standalone)에서는 계산기만 보여준다
    const isApp = new URLSearchParams(location.search).has('app');
    const isStandalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
    if (isApp && !isStandalone) {
      document.documentElement.classList.add('app');
      window.addEventListener('load', fitAppWindow);
    }
    if (isStandalone) {
      document.documentElement.classList.add('ios-standalone');
    }
    registerServiceWorker();
    FX.storage.load(calc);
    buildKeys();
    buildReference();
    document.querySelector('.calc').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-key]');
      if (!btn) return;
      press(btn.dataset.key);
      btn.blur();
    });
    const fillBtn = $('fill-toggle');
    if (fillBtn) {
      fillBtn.addEventListener('click', () => {
        applyFillMode(!document.documentElement.classList.contains('fill-mode'));
        fillBtn.blur();
      });
    }
    try {
      if (localStorage.getItem(FILL_KEY) === '1') applyFillMode(true);
    } catch (e) { /* ignore */ }
    $('lcd-main').addEventListener('click', onLcdClick);
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('keyup', onKeyUp);
    window.addEventListener('resize', fitMobileViewport);
    window.addEventListener('orientationchange', fitMobileViewport);
    restartIdleTimer();
    render();
    fitMobileViewport();
  }

  FX.app = { calc, press, render };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})(globalThis.FX = globalThis.FX || {});
