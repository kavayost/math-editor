(function () {
  'use strict';

  const MQ = MathQuill.getInterface(2);
  const F = window.Formats;
  const SELFTEST = /selftest/.test(location.search);
  const STORAGE_KEY = 'math-editor:autosave:v1';
  const PREFS_KEY = 'math-editor:prefs:v1';
  const ZWSP = '​';

  const $ = id => document.getElementById(id);
  const docEl = $('doc'), titleEl = $('title'), statusEl = $('status');
  const panel = $('mathPanel'), latexInput = $('latexInput'), fileMenu = $('fileMenu');

  const state = {
    active: null,       // { el, mf } – the equation being edited
    fileHandle: null,   // where Ctrl+S writes (File System Access API)
    fileName: null,
    fileDirty: false,   // changes not yet saved to a file
    lastRange: null,    // last caret/selection in the text, to return to after using a panel
    pendingSize: 12,    // font size being applied (pt)
    sidebarTab: null,   // 'commands' | 'source' | null
    editCount: 0,       // goes up with every change; tells whether edits happened during a save
    autoFile: false,    // true when changes are written to the file automatically
  };
  const sidebar = $('sidebar'), sizeInput = $('fontSize');

  const later = fn => setTimeout(fn, 0); // let MathQuill finish its key handling first
  const side = dir => (dir === MQ.L ? 'before' : 'after');

  // MathQuill settings chosen to behave like the Abitti equation editor.
  const MQ_CONFIG = {
    spaceBehavesLikeTab: false,
    restrictMismatchedBrackets: true,
    sumStartsWithNEquals: true,
    supSubsRequireOperand: true,
    charsThatBreakOutOfSupSub: '+-=<>',
    autoSubscriptNumerals: false,
    autoCommands: 'pi theta sqrt nthroot sum prod int infty alpha beta gamma delta epsilon lambda mu sigma phi omega Delta Sigma Omega pm',
    handlers: {
      edit: mf => onMathEdit(mf),
      enter: () => later(newEquationBelow),
      moveOutOf: dir => later(() => closeEquation(side(dir))),
      deleteOutOf: dir => later(() => closeEquation(side(dir))),
      upOutOf: () => later(() => closeEquation('before')),
      downOutOf: () => later(() => closeEquation('after')),
    },
  };

  // Equation toolbar: [label, latex, 'cmd' | 'write', tooltip]
  const SYMBOLS = [
    ['a⁄b', '\\frac', 'cmd', 'Fraction  ( / )'],
    ['√', '\\sqrt', 'cmd', 'Square root  (type sqrt)'],
    ['ⁿ√', '\\nthroot', 'cmd', 'n-th root  (type nthroot)'],
    ['xⁿ', '^', 'cmd', 'Exponent  ( ^ )'],
    ['xₙ', '_', 'cmd', 'Subscript  ( _ )'],
    ['( )', '(', 'cmd', 'Parentheses'],
    ['|x|', '|', 'cmd', 'Absolute value'],
    ['·', '\\cdot', 'cmd', 'Multiply  ( * )'],
    ['×', '\\times', 'cmd', 'Cross product'],
    ['÷', '\\div', 'cmd', 'Divide'],
    ['±', '\\pm', 'cmd', 'Plus-minus  (type pm)'],
    ['≤', '\\le', 'cmd', 'Less or equal'],
    ['≥', '\\ge', 'cmd', 'Greater or equal'],
    ['≠', '\\ne', 'cmd', 'Not equal'],
    ['≈', '\\approx', 'cmd', 'Approximately'],
    ['→', '\\rightarrow', 'cmd', 'Arrow'],
    ['⇒', '\\Rightarrow', 'cmd', 'Implies'],
    ['⇔', '\\Leftrightarrow', 'cmd', 'Equivalent'],
    ['∞', '\\infty', 'cmd', 'Infinity  (type infty)'],
    ['π', '\\pi', 'cmd', 'Pi  (type pi)'],
    ['°', '^{\\circ}', 'write', 'Degrees'],
    ['α', '\\alpha', 'cmd', 'alpha'],
    ['β', '\\beta', 'cmd', 'beta'],
    ['γ', '\\gamma', 'cmd', 'gamma'],
    ['θ', '\\theta', 'cmd', 'theta'],
    ['λ', '\\lambda', 'cmd', 'lambda'],
    ['Δ', '\\Delta', 'cmd', 'Delta'],
    ['∑', '\\sum', 'cmd', 'Sum  (type sum)'],
    ['∫', '\\int', 'cmd', 'Integral  (type int)'],
    ['lim', '\\lim_{x\\to\\infty}', 'write', 'Limit'],
    ['x̄', '\\overline', 'cmd', 'Overline'],
    ['v⃗', '\\vec', 'cmd', 'Vector'],
    ['∠', '\\angle', 'cmd', 'Angle'],
    ['⊥', '\\perp', 'cmd', 'Perpendicular'],
    ['∥', '\\parallel', 'cmd', 'Parallel'],
    ['∈', '\\in', 'cmd', 'Element of'],
  ];

  const WELCOME = String.raw`
<h1>Welcome to Math Editor</h1>
<p>Write text normally. Press <b>Ctrl+E</b> to start an equation, just like in Abitti.</p>
<p>Example: <span class="eq" data-latex="x=\frac{-b\pm\sqrt{b^2-4ac}}{2a}"></span></p>
<p>Inside an equation: <b>/</b> fraction, <b>*</b> multiply, <b>^</b> exponent, <b>_</b> subscript, <b>Enter</b> new equation on the next line, <b>Esc</b> close. Type <i>sqrt</i>, <i>pi</i>, <i>sum</i>… to get symbols.</p>
<p><b>Tab</b> jumps to the next box (numerator → denominator) and finally out of the equation. Type <b>\</b> for a list of commands. Arrow keys step into and out of equations.</p>
<p>Paste a screenshot with <b>Ctrl+V</b>; click a picture to resize it. <b>Ctrl+Z</b> undoes anything, also inside equations.</p>
<p>Click an equation to edit it. While you edit, its LaTeX code is shown at the bottom of the screen. Turn on <b>Show LaTeX</b> to see the code under every equation.</p>
<p>Markdown works while you type: <b>#</b> + space heading, <b>-</b> + space list, <b>1.</b> + space numbered list, <b>**bold**</b>, <b>*italic*</b>, <b>$x^2$</b> equation, <b>---</b> + Enter divider line.</p>
<p>Press <b>?</b> in the toolbar for all shortcuts.</p>`;

  // ======================================================================
  // Equations
  // ======================================================================

  function renderStatic(el) {
    const latex = el.getAttribute('data-latex') || '';
    el.contentEditable = 'false';
    el.title = 'LaTeX: ' + latex + '\nClick to edit';
    el.classList.remove('active', 'eq-error');
    el.textContent = '';
    const inner = document.createElement('span');
    inner.className = 'eq-static';
    inner.textContent = LatexFix.prepare(latex); // LaTeX that MathQuill can't read is drawn by latexfix.js
    el.appendChild(inner);
    try { MQ.StaticMath(inner); } catch (e) { inner.textContent = latex; el.classList.add('eq-error'); }
    fitEq(el);
  }

  // Let an equation wrap onto several lines only when it is too wide for the
  // page. (Allowing it always made short equations break after every sign,
  // because the browser rounds their width slightly too small.)
  function overflows(el) {
    const root = el.querySelector('.mq-root-block');
    return !!root && root.scrollWidth > root.clientWidth + 2;
  }
  function fitEq(el) {
    el.classList.remove('eq-wrap');
    if (overflows(el)) el.classList.add('eq-wrap');
  }
  function fitAllEqs() {
    const eqs = Array.from(docEl.querySelectorAll('.eq'));
    eqs.forEach(el => el.classList.remove('eq-wrap'));        // measure all first,
    eqs.filter(overflows).forEach(el => el.classList.add('eq-wrap')); // then change
  }

  function renderAll() {
    docEl.querySelectorAll('.eq').forEach(el => {
      if (!state.active || state.active.el !== el) renderStatic(el);
    });
    ensureCaretSpots();
  }

  // Browsers can't put the caret next to a non-editable element unless there
  // is a text node there, so keep an invisible character on each side.
  function ensureCaretSpots() {
    docEl.querySelectorAll('.eq').forEach(el => {
      if (!el.previousSibling || el.previousSibling.nodeType !== 3) el.before(ZWSP);
      if (!el.nextSibling || el.nextSibling.nodeType !== 3) el.after(ZWSP);
    });
  }

  function openEquation(el, atStart) {
    if (state.active && state.active.el === el) return state.active.mf;
    if (state.active) closeEquation(null);
    const latex = el.getAttribute('data-latex') || '';
    el.textContent = '';
    el.title = '';
    el.classList.add('active');
    const inner = document.createElement('span');
    inner.className = 'eq-field';
    el.appendChild(inner);
    const mf = MQ.MathField(inner, MQ_CONFIG);
    state.active = { el, mf };
    mf.latex(LatexFix.prepare(latex));
    fitEq(el);
    if (atStart) mf.moveToLeftEnd(); else mf.moveToRightEnd();
    latexInput.value = latex;
    panel.hidden = false;
    document.body.classList.add('math-open');
    mf.focus();
    return mf;
  }

  // caret: 'before' | 'after' | null (null = don't move the caret)
  function closeEquation(caret) {
    const a = state.active;
    if (!a) return;
    const latex = a.mf.latex().trim();
    state.active = null;
    hideAc();
    panel.hidden = true;
    document.body.classList.remove('math-open');
    try { a.mf.revert(); } catch (e) { /* field already gone */ }

    if (!latex) {
      const r = document.createRange();
      r.setStartBefore(a.el);
      r.collapse(true);
      a.el.remove();
      if (caret) setCaret(r);
    } else {
      a.el.setAttribute('data-latex', latex);
      renderStatic(a.el);
      ensureCaretSpots();
      if (caret) caretBeside(a.el, caret);
    }
    markDirty();
  }

  function caretBeside(el, where) {
    const r = document.createRange();
    const n = where === 'before' ? el.previousSibling : el.nextSibling;
    if (n && n.nodeType === 3) {
      if (where === 'before') r.setStart(n, n.nodeValue.length);
      else r.setStart(n, n.nodeValue[0] === ZWSP ? 1 : 0);
    } else if (where === 'before') r.setStartBefore(el);
    else r.setStartAfter(el);
    r.collapse(true);
    setCaret(r);
  }

  function caretBesideNode(node) {
    const r = document.createRange();
    r.setStartAfter(node);
    r.collapse(true);
    setCaret(r);
  }

  function setCaret(range) {
    docEl.focus({ preventScroll: true });
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
  }

  function insertEquation(latex) {
    if (state.active) closeEquation(null);
    hideImageHandle();
    noteBeforeEdit();
    let r = docRange(); // never inside another equation
    const selectedText = r.collapsed ? '' : r.toString().replace(/​/g, '').trim();
    r.deleteContents();
    if (!docEl.firstChild) { docEl.innerHTML = '<p><br></p>'; r.selectNodeContents(docEl.firstChild); r.collapse(true); }
    const el = F.makeEq(selectedText || latex || '');
    r.insertNode(el);
    ensureCaretSpots();
    openEquation(el);
    markDirty();
    return el;
  }

  // Enter inside an equation: start a new equation on the next line (Abitti behaviour).
  function newEquationBelow() {
    const a = state.active;
    if (!a) return;
    const el = a.el;
    closeEquation(null);
    const newEl = F.makeEq('');
    let block = el.closest('li');
    if (!block) { block = el; while (block.parentNode && block.parentNode !== docEl) block = block.parentNode; }
    if (block && block !== el && /^(P|DIV|H[1-6]|LI)$/.test(block.tagName)) {
      const line = document.createElement(block.tagName === 'LI' ? 'li' : 'p');
      line.appendChild(newEl);
      block.after(line);
    } else {
      const br = document.createElement('br');
      el.after(br);
      br.after(newEl);
    }
    ensureCaretSpots();
    openEquation(newEl);
  }

  function onMathEdit(mf) {
    if (state.active && state.active.mf === mf) syncActive();
  }

  // Copy the open equation's LaTeX to the LaTeX box, "Show LaTeX" and the source view.
  // MathQuill 0.10.1 does not report every keystroke through its edit handler,
  // so this also runs after each key press inside the equation (see below).
  function syncActive() {
    const a = state.active;
    if (!a) return;
    const latex = a.mf.latex();
    if (latex === a.el.getAttribute('data-latex')) return;
    a.el.setAttribute('data-latex', latex);
    fitEq(a.el);
    if (document.activeElement !== latexInput) latexInput.value = latex;
    markDirty();
  }
  // Typing \deg becomes the degree sign ^{\circ} (as soon as the g is typed).
  docEl.addEventListener('keydown', e => {
    const a = state.active;
    if (!a || e.key !== 'g' || e.ctrlKey || e.metaKey || e.altKey || !a.el.contains(e.target)) return;
    const box = a.el.querySelector('.mq-latex-command-input');
    if (!box || box.textContent.replace(/[\s​]/g, '') !== '\\de') return;
    e.preventDefault();
    e.stopPropagation();
    for (let i = 0; i < 3; i++) a.mf.keystroke('Backspace');
    a.mf.write('^{\\circ}');
    setTimeout(() => { syncActive(); updateAc(); }, 10);
  }, true);
  ['keydown', 'keyup', 'input', 'paste', 'cut'].forEach(type => {
    docEl.addEventListener(type, e => {
      if (state.active && state.active.el.contains(e.target)) setTimeout(() => { syncActive(); updateAc(); }, 10);
    }, true);
  });

  // Tab inside an equation (like Mathcha): go to the next box — numerator to
  // denominator, out of an exponent — and when there is no next box, leave the
  // equation. Shift+Tab does the same to the left.
  function tabInEquation(back) {
    const a = state.active;
    if (!a) return;
    if (a.el.querySelector('.mq-latex-command-input')) { a.mf.keystroke('Tab'); syncActive(); return; } // finish a \command
    const cursor = a.el.querySelector('.mq-cursor');
    const atTop = !cursor || !cursor.parentElement || cursor.parentElement.classList.contains('mq-root-block');
    if (atTop) closeEquation(back ? 'before' : 'after');
    else { a.mf.keystroke(back ? 'Shift-Tab' : 'Tab'); syncActive(); }
  }

  // The equation right next to the caret, on the given side, if there is one.
  function eqBesideCaret(side) {
    const sel = window.getSelection();
    if (!sel.rangeCount || !sel.isCollapsed) return null;
    const r = sel.getRangeAt(0);
    const node = r.startContainer, off = r.startOffset;
    const blank = s => s.replace(/​/g, '') === '';
    let n;
    if (side === 'after') {
      if (node.nodeType === 3) { if (!blank(node.nodeValue.slice(off))) return null; n = node.nextSibling; }
      else n = node.childNodes[off];
      while (n && n.nodeType === 3 && blank(n.nodeValue)) n = n.nextSibling;
    } else {
      if (node.nodeType === 3) { if (!blank(node.nodeValue.slice(0, off))) return null; n = node.previousSibling; }
      else n = node.childNodes[off - 1];
      while (n && n.nodeType === 3 && blank(n.nodeValue)) n = n.previousSibling;
    }
    return n && n.nodeType === 1 && n.classList.contains('eq') ? n : null;
  }

  // ---------- Command suggestions: type \ in an equation ----------
  const ac = { box: $('acPopup'), items: [], index: 0, dismissed: false, entries: null };

  function acEntries() {
    if (ac.entries) return ac.entries;
    ac.entries = [];
    const seen = new Set();
    for (const group of window.LATEX_COMMANDS) {
      for (const item of group.items) {
        const [code, insert, , name] = typeof item === 'string' ? [item, item, 'cmd', ''] : item;
        const m = /^\\([a-zA-Z]+)$/.exec(insert);
        if (!m || seen.has(m[1])) continue;
        seen.add(m[1]);
        const codeWord = (/^\\([a-zA-Z]+)/.exec(code) || [])[1] || m[1];
        ac.entries.push({ word: m[1], codeWord, code, insert, name: (name || '').split('·')[0].trim(), el: null });
      }
    }
    return ac.entries;
  }
  function acNode(entry, i) {
    if (!entry.el) {
      const row = document.createElement('div');
      row.className = 'ac-item';
      const preview = document.createElement('span');
      preview.className = 'preview';
      renderPreview(preview, entry.code, entry.insert);
      const code = document.createElement('code');
      code.textContent = '\\' + entry.codeWord;
      const name = document.createElement('span');
      name.className = 'name';
      name.textContent = entry.name;
      row.append(preview, code, name);
      row.addEventListener('mousedown', e => e.preventDefault());
      row.addEventListener('click', () => acAccept(Number(row.dataset.i)));
      entry.el = row;
    }
    entry.el.dataset.i = i;
    return entry.el;
  }
  function hideAc() { ac.box.hidden = true; ac.items = []; }
  function acOpen() { return !ac.box.hidden && ac.items.length > 0; }

  function updateAc() {
    const a = state.active;
    const input = a && a.el.querySelector('.mq-latex-command-input');
    if (!input) { ac.dismissed = false; hideAc(); return; }
    if (ac.dismissed) return;
    const typed = input.textContent.replace(/[\\​]/g, '');
    const q = typed.toLowerCase();
    const all = acEntries();
    const starts = all.filter(x => x.word.toLowerCase().startsWith(q) || x.codeWord.toLowerCase().startsWith(q));
    starts.sort((x, y) => (y.word.startsWith(typed) - x.word.startsWith(typed)) || (x.word.length - y.word.length));
    const more = q.length >= 2 ? all.filter(x => !starts.includes(x) && (x.word.toLowerCase().includes(q) || x.name.toLowerCase().includes(q))) : [];
    const items = starts.concat(more).slice(0, 6);
    if (!items.length) { hideAc(); return; }
    const same = items.length === ac.items.length && items.every((x, i) => x === ac.items[i]);
    ac.items = items;
    if (!same) {
      ac.index = 0;
      const hint = document.createElement('div');
      hint.className = 'ac-hint';
      hint.textContent = '↑ ↓ choose · Enter or Tab insert · Esc hide';
      ac.box.replaceChildren(...items.map(acNode), hint);
    }
    items.forEach((x, i) => x.el.classList.toggle('on', i === ac.index));
    ac.box.hidden = false;
    // Below the command, or above it if there is more room there (the bottom toolbar can be in the way).
    const b = input.getBoundingClientRect();
    const limit = panel.hidden ? window.innerHeight : panel.getBoundingClientRect().top;
    const below = limit - b.bottom - 10, above = b.top - 10;
    ac.box.style.maxHeight = '';
    const full = ac.box.offsetHeight;
    const goBelow = below >= full || below >= above;
    ac.box.style.maxHeight = Math.max(100, goBelow ? below : above) + 'px';
    const h = ac.box.offsetHeight, w = ac.box.offsetWidth;
    ac.box.style.left = Math.max(4, Math.min(b.left, window.innerWidth - w - 4)) + 'px';
    ac.box.style.top = Math.max(4, goBelow ? b.bottom + 6 : b.top - h - 6) + 'px';
  }

  function acAccept(i) {
    const a = state.active, item = ac.items[i];
    if (!a || !item) return;
    const input = a.el.querySelector('.mq-latex-command-input');
    const typed = input ? input.textContent.replace(/[\\​]/g, '') : '';
    if (input && item.word.startsWith(typed)) {
      a.mf.typedText(item.word.slice(typed.length));
      a.mf.keystroke('Tab'); // MathQuill turns the typed \command into the real thing
    } else {
      if (input) for (let k = 0; k <= typed.length; k++) a.mf.keystroke('Backspace');
      a.mf.cmd(item.insert);
    }
    hideAc();
    syncActive();
    a.mf.focus();
  }

  // Returns true when the key was used by the suggestion list.
  function acKey(e) {
    if (!acOpen()) return false;
    const n = ac.items.length;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      ac.index = (ac.index + (e.key === 'ArrowDown' ? 1 : n - 1)) % n;
      ac.items.forEach((x, i) => x.el.classList.toggle('on', i === ac.index));
      ac.items[ac.index].el.scrollIntoView({ block: 'nearest' });
    } else if (e.key === 'Enter' || e.key === 'Tab') {
      acAccept(ac.index);
    } else if (e.key === 'Escape') {
      ac.dismissed = true;
      hideAc();
    } else return false;
    e.preventDefault();
    e.stopPropagation();
    return true;
  }
  window.addEventListener('scroll', () => { if (acOpen()) updateAc(); }, true);

  // ======================================================================
  // Document, autosave, status
  // ======================================================================

  function setDocument(html, title) {
    if (state.active) closeEquation(null);
    const tpl = document.createElement('template');
    tpl.innerHTML = html || '';
    docEl.replaceChildren(F.sanitize(tpl.content));
    if (!docEl.firstChild) docEl.innerHTML = '<p><br></p>';
    titleEl.value = title || 'Untitled document';
    renderAll();
    hideImageHandle();
    resetHistory();
  }

  let autosaveTimer = null;
  function markDirty() {
    state.fileDirty = true;
    state.editCount++;
    scheduleRecord();
    updateStatus();
    scheduleSource();
    scheduleFileSave();
    clearTimeout(autosaveTimer);
    autosaveTimer = setTimeout(autosave, 600);
  }

  // The browser backup normally goes to localStorage. That only holds about 5 MB,
  // so a document with big pictures goes to IndexedDB instead (no small limit).
  function autosave() {
    if (SELFTEST) return;
    const data = {
      title: titleEl.value,
      html: F.toInnerHtml(docEl),
      fileName: state.fileName,
      fileDirty: state.fileDirty,
      at: Date.now(),
    };
    try {
      if (data.html.length > 2500000) throw new Error('too big for localStorage');
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    } catch (e) {
      idbSet('autosave', data).catch(err => console.warn('Autosave failed', err));
      try { localStorage.setItem(STORAGE_KEY, JSON.stringify(Object.assign({}, data, { html: null, inDb: true }))); } catch (e2) { /* ignore */ }
    }
  }

  function restore() {
    if (SELFTEST) { setDocument('<p><br></p>', 'Test'); return; }
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null'); } catch (e) { /* ignore */ }
    if (saved && saved.inDb) {
      setDocument('<p><br></p>', saved.title);
      updateStatus('Loading…');
      idbGet('autosave').then(d => applySaved(d && d.html ? d : saved), () => applySaved(saved));
      return;
    }
    applySaved(saved);
  }
  function applySaved(saved) {
    if (saved && saved.html) {
      setDocument(saved.html, saved.title);
      state.fileName = saved.fileName || null;
      state.fileDirty = !!saved.fileDirty;
      if (state.fileName) reconnectFile();
    } else if (saved && saved.inDb) {
      // The backup could not be read back: keep an empty page rather than overwrite it with the welcome text.
      state.fileName = saved.fileName || null;
    } else {
      setDocument(WELCOME, 'Welcome');
      state.fileDirty = false;
    }
    updateStatus();
  }

  // ======================================================================
  // Undo / redo
  // ======================================================================
  // The browser's own undo doesn't understand equations, so the editor keeps its
  // own list of versions of the document. Typing is grouped: a version is kept
  // after a short pause, or every few seconds while typing without a pause.
  const BLOCK_TAGS = /^(P|DIV|H[1-6]|LI)$/;
  const hist = { stack: [], index: -1, timer: null, burstStart: 0, restoring: false };
  const imgToken = new Map(), tokenImg = new Map();

  // Pictures would make every version huge, so each picture is kept once and referred to.
  function packImages(html) {
    return html.replace(/src="(data:[^"]+)"/g, (m, d) => {
      let t = imgToken.get(d);
      if (!t) { t = 'img-' + (imgToken.size + 1); imgToken.set(d, t); tokenImg.set(t, d); }
      return 'src="' + t + '"';
    });
  }
  const unpackImages = html => html.replace(/src="(img-\d+)"/g, (m, t) => 'src="' + (tokenImg.get(t) || '') + '"');

  // The caret is remembered as a count: characters, plus 1 per equation, picture,
  // line break and paragraph start. That count survives rebuilding the page.
  function countUnits(n) {
    if (n.nodeType === 3) return n.nodeValue.replace(/​/g, '').length;
    if (n.nodeType === 1 && (n.classList.contains('eq') || n.tagName === 'IMG' || n.tagName === 'BR')) return 1;
    let c = n.nodeType === 1 && BLOCK_TAGS.test(n.tagName) ? 1 : 0;
    for (const k of n.childNodes) c += countUnits(k);
    return c;
  }
  function caretOffset() {
    const sel = window.getSelection();
    if (!sel.rangeCount) return null;
    const r = sel.getRangeAt(0);
    if (!docEl.contains(r.startContainer)) return null;
    const before = document.createRange();
    before.setStart(docEl, 0);
    before.setEnd(r.startContainer, r.startOffset);
    return countUnits(before.cloneContents());
  }
  function placeCaret(target) {
    let count = 0, spot = null;
    const visit = parent => {
      for (const k of Array.from(parent.childNodes)) {
        if (k.nodeType === 3) {
          const t = k.nodeValue, vis = t.replace(/​/g, '').length;
          if (count + vis >= target) {
            let need = target - count, i = 0;
            while (need > 0 && i < t.length) { if (t[i] !== ZWSP) need--; i++; }
            spot = [k, i];
            return true;
          }
          count += vis;
        } else if (k.nodeType === 1) {
          if (k.classList.contains('eq') || k.tagName === 'IMG' || k.tagName === 'BR') {
            if (count >= target) { spot = ['before', k]; return true; }
            count++;
            continue;
          }
          const block = BLOCK_TAGS.test(k.tagName);
          if (block) count++;
          if (visit(k)) return true;
          if (block && count >= target) { spot = [k, k.childNodes.length]; return true; }
        }
      }
      return false;
    };
    visit(docEl);
    const r = document.createRange();
    if (!spot) { r.selectNodeContents(docEl); r.collapse(false); }
    else if (spot[0] === 'before') { r.setStartBefore(spot[1]); r.collapse(true); }
    else { r.setStart(spot[0], spot[1]); r.collapse(true); }
    setCaret(r);
  }

  const eqIndex = el => Array.from(docEl.querySelectorAll('.eq')).indexOf(el);
  function snapshot() {
    const a = state.active;
    return { html: packImages(F.toInnerHtml(docEl)), caret: a ? null : caretOffset(), eq: a ? eqIndex(a.el) : -1 };
  }

  function record() {
    clearTimeout(hist.timer);
    hist.timer = null;
    if (hist.restoring) return;
    const s = snapshot();
    const cur = hist.stack[hist.index];
    if (cur && cur.html === s.html) { cur.caret = s.caret; cur.eq = s.eq; return; }
    hist.stack.length = hist.index + 1;
    hist.stack.push(s);
    if (hist.stack.length > 300) hist.stack.shift();
    hist.index = hist.stack.length - 1;
  }
  function scheduleRecord() {
    if (hist.restoring) return;
    const now = Date.now();
    if (!hist.timer) hist.burstStart = now;
    clearTimeout(hist.timer);
    if (now - hist.burstStart > 3000) { record(); return; }
    hist.timer = setTimeout(record, 600);
  }
  // Just before an edit starts, remember where the caret is, so undo puts it back there.
  function noteBeforeEdit() {
    if (hist.timer || hist.restoring) return;
    const cur = hist.stack[hist.index];
    if (!cur) return;
    if (state.active) { cur.eq = eqIndex(state.active.el); cur.caret = null; }
    else { cur.eq = -1; cur.caret = caretOffset(); }
  }
  function resetHistory() {
    clearTimeout(hist.timer);
    hist.timer = null;
    imgToken.clear();
    tokenImg.clear();
    hist.stack = [Object.assign(snapshot(), { caret: null, eq: -1 })];
    hist.index = 0;
  }

  function restoreSnapshot(s) {
    hist.restoring = true;
    try {
      if (state.active) closeEquation(null);
      const tpl = document.createElement('template');
      tpl.innerHTML = unpackImages(s.html);
      docEl.replaceChildren(F.sanitize(tpl.content));
      if (!docEl.firstChild) docEl.innerHTML = '<p><br></p>';
      renderAll();
      hideImageHandle();
      const eq = s.eq >= 0 ? docEl.querySelectorAll('.eq')[s.eq] : null;
      if (eq) openEquation(eq);
      else if (s.caret != null) placeCaret(s.caret);
      else docEl.focus({ preventScroll: true });
      markDirty();
    } finally {
      hist.restoring = false;
    }
  }
  function undo() {
    if (state.active) syncActive();
    if (hist.timer) record();
    if (hist.index <= 0) return;
    hist.index--;
    restoreSnapshot(hist.stack[hist.index]);
  }
  function redo() {
    if (state.active) syncActive();
    if (hist.timer) record();
    if (hist.index >= hist.stack.length - 1) return;
    hist.index++;
    restoreSnapshot(hist.stack[hist.index]);
  }

  // ======================================================================
  // Pictures
  // ======================================================================
  const MAX_IMG_PX = 1600; // bigger pictures are scaled down, to keep documents small

  function readImage(file) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        URL.revokeObjectURL(url);
        const scale = Math.min(1, MAX_IMG_PX / img.naturalWidth);
        const w = Math.max(1, Math.round(img.naturalWidth * scale)), h = Math.max(1, Math.round(img.naturalHeight * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w; canvas.height = h;
        const g = canvas.getContext('2d');
        const photo = /jpe?g/i.test(file.type);
        if (photo) { g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); }
        g.drawImage(img, 0, 0, w, h);
        let src = canvas.toDataURL(photo ? 'image/jpeg' : 'image/png', 0.9);
        if (!photo && src.length > 1500000) {
          // A big photo pasted as PNG: store it as JPEG instead (on white, JPEG has no transparency).
          const flat = document.createElement('canvas');
          flat.width = w; flat.height = h;
          const f = flat.getContext('2d');
          f.fillStyle = '#fff'; f.fillRect(0, 0, w, h); f.drawImage(canvas, 0, 0);
          src = flat.toDataURL('image/jpeg', 0.88);
        }
        // Show it at its real size on screen (screenshots on a 150% display are 1.5× too big otherwise).
        const pad = parseFloat(getComputedStyle(docEl).paddingLeft) * 2 || 160;
        const width = Math.min(Math.round(w / (window.devicePixelRatio || 1)), docEl.clientWidth - pad);
        resolve({ src, width });
      };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Not a picture')); };
      img.src = url;
    });
  }

  // Where to insert something: the caret in the document, or where it last was.
  function docRange() {
    const sel = window.getSelection();
    let r;
    if (sel.rangeCount && docEl.contains(sel.getRangeAt(0).commonAncestorContainer)) r = sel.getRangeAt(0);
    else if (state.lastRange && docEl.contains(state.lastRange.startContainer)) r = state.lastRange.cloneRange();
    else {
      if (!docEl.lastElementChild) docEl.innerHTML = '<p><br></p>';
      r = document.createRange();
      r.selectNodeContents(docEl.lastElementChild);
      r.collapse(false);
    }
    const n = r.startContainer.nodeType === 1 ? r.startContainer : r.startContainer.parentElement;
    const inEq = n && n.closest('.eq');
    if (inEq) { r = document.createRange(); r.setStartAfter(inEq); r.collapse(true); }
    return r;
  }

  async function insertImageFiles(files, range) {
    const pics = Array.from(files).filter(f => f && /^image\//.test(f.type));
    if (!pics.length) return false;
    if (state.active) closeEquation(null);
    let r = range || docRange();
    noteBeforeEdit();
    for (const file of pics) {
      try {
        const { src, width } = await readImage(file);
        const img = F.makeImg(src, width);
        if (!img) continue;
        if (!docEl.contains(r.startContainer)) r = docRange();
        r.deleteContents();
        r.insertNode(img);
        r = document.createRange();
        r.setStartAfter(img);
        r.collapse(true);
      } catch (e) {
        updateStatus('Could not read the picture ' + (file.name || ''));
        setTimeout(() => updateStatus(), 2500);
      }
    }
    setCaret(r);
    markDirty();
    return true;
  }

  // Click a picture to select it; drag the corner handle to resize it.
  let selImg = null;
  const handle = $('imgHandle');
  function selectImage(img) {
    if (selImg && selImg !== img) selImg.classList.remove('selected');
    selImg = img;
    img.classList.add('selected');
    const r = document.createRange();
    r.selectNode(img);
    setCaret(r);
    placeHandle();
  }
  function hideImageHandle() {
    if (selImg) selImg.classList.remove('selected');
    selImg = null;
    handle.hidden = true;
  }
  function placeHandle() {
    if (!selImg) return;
    if (!selImg.isConnected) { hideImageHandle(); return; }
    const b = selImg.getBoundingClientRect();
    handle.hidden = false;
    handle.style.left = b.right + 'px';
    handle.style.top = b.bottom + 'px';
  }
  window.addEventListener('scroll', placeHandle, true);
  window.addEventListener('resize', placeHandle);
  handle.addEventListener('pointerdown', e => {
    if (!selImg) return;
    e.preventDefault();
    // Screen pixels are zoomed; the picture's width attribute is not.
    const z = prefs.zoom || 1;
    const img = selImg, startX = e.clientX, startW = img.getBoundingClientRect().width / z;
    const pad = parseFloat(getComputedStyle(docEl).paddingLeft) * 2 || 160;
    const maxW = docEl.clientWidth - pad;
    noteBeforeEdit();
    document.body.classList.add('resizing');
    handle.setPointerCapture(e.pointerId);
    const move = ev => {
      img.setAttribute('width', Math.max(24, Math.min(maxW, Math.round(startW + (ev.clientX - startX) / z))));
      placeHandle();
    };
    const up = () => {
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('pointerup', up);
      document.body.classList.remove('resizing');
      selectImage(img);
      markDirty();
    };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', up);
  });

  // The status is an icon (style.css draws it from data-state); the full text is
  // shown when hovering, and clicking saves.
  //   none = not in a file yet, unsaved = changes not in the file,
  //   saving = the loader plus "Saving…", saved = ✓ (with "Saved" for a moment
  //   right after saving), message = a short note such as "LaTeX copied".
  let savedFlashTimer = null;
  // Firefox and Safari can't write into a file on the computer: there every
  // save downloads a new copy, and there is no automatic saving to the file.
  const NO_PICKER_NOTE = 'This browser can only download copies: each save is a new file in Downloads, with no auto-save. ' +
    'In Edge or Chrome, Ctrl+S saves straight into the same file and keeps it up to date.';
  function updateStatus(message) {
    const before = statusEl.dataset.state;
    updateStatusNow(message);
    if (before === 'saving' && statusEl.dataset.state === 'saved') {
      statusEl.classList.add('just-saved');
      clearTimeout(savedFlashTimer);
      savedFlashTimer = setTimeout(() => statusEl.classList.remove('just-saved'), 1800);
    } else if (statusEl.dataset.state !== 'saved') {
      statusEl.classList.remove('just-saved');
    }
  }
  function updateStatusNow(message) {
    const textEl = statusEl.querySelector('.status-text');
    if (message) {
      statusEl.dataset.state = 'message';
      textEl.textContent = statusEl.title = message;
      return;
    }
    let text, st;
    if (!state.fileName) { text = 'Not saved to a file yet — press Ctrl+S'; st = 'none'; }
    else if (state.fileHandle && state.autoFile) {
      text = state.fileDirty ? 'Saving to ' + state.fileName + '…' : 'All changes saved to ' + state.fileName;
      st = state.fileDirty ? 'saving' : 'saved';
    }
    else if (state.fileHandle && state.fileDirty) { text = state.fileName + ' — unsaved changes (press Ctrl+S to save and turn on auto-save)'; st = 'unsaved'; }
    else { text = state.fileDirty ? state.fileName + ' — unsaved changes (Ctrl+S)' : 'Saved to ' + state.fileName; st = state.fileDirty ? 'unsaved' : 'saved'; }
    statusEl.dataset.state = st;
    statusEl.title = text + ' · backup kept in this browser\nClick to save (Ctrl+S)' + (window.showSaveFilePicker ? '' : '\n' + NO_PICKER_NOTE);
    // Only "Saving…" is shown as text; the other states are just the icon.
    textEl.textContent = st === 'saving' ? 'Saving…' : text + ' · backup kept in this browser';
  }

  function hasContent() {
    return docEl.textContent.replace(/[\s​]/g, '') !== '' || !!docEl.querySelector('.eq, img');
  }
  function confirmDiscard() {
    return !state.fileDirty || !hasContent() ||
      confirm('This document has changes that are not saved to a file. Continue anyway?');
  }

  // ======================================================================
  // Files
  // ======================================================================

  const TYPES = {
    md: { desc: 'Markdown', mime: 'text/markdown', ext: '.md' },
    html: { desc: 'Web page', mime: 'text/html', ext: '.html' },
    tex: { desc: 'LaTeX', mime: 'application/x-tex', ext: '.tex' },
    txt: { desc: 'Plain text', mime: 'text/plain', ext: '.txt' },
    // Export only: Word files can't be opened again here.
    docx: { desc: 'Word document', mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', ext: '.docx' },
  };

  function serialize(fmt) {
    const title = titleEl.value.trim();
    switch (fmt) {
      case 'docx': return window.Docx.build(docEl, title); // a Blob
      case 'md': return F.toMarkdown(docEl, title);
      case 'tex': return F.toLatex(docEl, title);
      case 'html': return F.toHtmlFile(docEl, title);
      default: return F.toPlain(docEl);
    }
  }

  function formatOf(name) {
    const m = /\.([a-z]+)$/i.exec(name || '');
    const x = m ? m[1].toLowerCase() : '';
    if (x === 'markdown') return 'md';
    if (x === 'htm') return 'html';
    return TYPES[x] && x !== 'docx' ? x : 'md';
  }

  const baseName = () => (titleEl.value.trim() || 'document').replace(/[\\/:*?"<>|]+/g, '_');
  const pickerTypes = keys => keys.map(k => ({ description: TYPES[k].desc, accept: { [TYPES[k].mime]: [TYPES[k].ext] } }));

  async function writeHandle(handle, quiet) {
    const editsBefore = state.editCount;
    const w = await handle.createWritable();
    await w.write(serialize(formatOf(handle.name)));
    await w.close();
    if (handle !== state.fileHandle) { rememberFile(handle); addRecent(handle); }
    state.fileHandle = handle;
    state.fileName = handle.name;
    state.fileDirty = state.editCount !== editsBefore; // still dirty if you typed during the save
    state.autoFile = true;
    autosave();
    if (quiet) updateStatus();
    else { updateStatus('Saved to ' + handle.name); setTimeout(() => updateStatus(), 2500); }
  }

  async function save() {
    if (state.active) closeEquation(null);
    if (state.fileHandle) {
      try {
        // After reopening the page the browser may ask once for permission to write to the file again.
        if (!(await canWrite(state.fileHandle)) &&
            (await state.fileHandle.requestPermission({ mode: 'readwrite' })) !== 'granted') throw new Error('Permission denied');
        await writeHandle(state.fileHandle);
        return;
      } catch (e) { console.warn(e); }
    }
    return saveAs();
  }

  // ---------- Automatic saving to the file (like Google Docs) ----------
  let fileTimer = null, fileSaving = false;

  async function canWrite(handle) {
    try { return (await handle.queryPermission({ mode: 'readwrite' })) === 'granted'; } catch (e) { return false; }
  }

  function scheduleFileSave() {
    if (!state.fileHandle || SELFTEST) return;
    clearTimeout(fileTimer);
    fileTimer = setTimeout(saveToFileNow, 1000);
  }

  async function saveToFileNow() {
    clearTimeout(fileTimer);
    const h = state.fileHandle;
    if (!h || !state.fileDirty || fileSaving) return;
    if (!(await canWrite(h))) { state.autoFile = false; updateStatus(); return; }
    fileSaving = true;
    try { await writeHandle(h, true); }
    catch (e) { console.warn('Automatic save to file failed', e); state.autoFile = false; updateStatus(); }
    finally { fileSaving = false; }
    if (state.fileDirty && state.autoFile) scheduleFileSave(); // more typing arrived meanwhile
  }

  // The browser can remember which file was open (in IndexedDB), so after
  // reopening the page Ctrl+S and auto-save go to the same file.
  function openDb() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open('math-editor', 1);
      req.onupgradeneeded = () => req.result.createObjectStore('kv');
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  async function idbSet(key, value) {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('kv', 'readwrite');
      if (value == null) tx.objectStore('kv').delete(key); else tx.objectStore('kv').put(value, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }
  async function idbGet(key) {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const req = db.transaction('kv').objectStore('kv').get(key);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  async function rememberFile(handle) {
    if (SELFTEST) return;
    try { await idbSet('fileHandle', handle || null); } catch (e) { /* not available: Save will ask where to save */ }
  }
  async function reconnectFile() {
    if (SELFTEST) return;
    try {
      const handle = await idbGet('fileHandle');
      if (!handle || handle.name !== state.fileName || state.fileHandle) return;
      state.fileHandle = handle;
      state.autoFile = await canWrite(handle);
      updateStatus();
      if (state.autoFile && state.fileDirty) scheduleFileSave();
    } catch (e) { /* not available */ }
  }

  // ---------- Recent files (File menu) ----------
  // The browser keeps a "handle" to each file you opened or saved with the
  // file picker, so it can be opened again later with one click.
  const RECENT_MAX = 6;
  let recent = [];   // [{ name, handle }], newest first
  async function loadRecent() {
    if (SELFTEST) return;
    try { recent = (await idbGet('recent')) || []; } catch (e) { recent = []; }
  }
  async function storeRecent() {
    if (SELFTEST) return;
    try { await idbSet('recent', recent); } catch (e) { /* not available */ }
  }
  async function addRecent(handle) {
    // Only files the editor can open again (.tex can be saved but not read back).
    if (!handle || !['md', 'html', 'txt'].includes(formatOf(handle.name))) return;
    const keep = [];
    for (const r of recent) {
      let same = false;
      try { same = await r.handle.isSameEntry(handle); } catch (e) { same = r.name === handle.name; }
      if (!same) keep.push(r);
    }
    recent = [{ name: handle.name, handle }, ...keep].slice(0, RECENT_MAX);
    await storeRecent();
  }
  function buildRecentMenu() {
    const box = $('recentList');
    box.replaceChildren();
    if (!recent.length) {
      const p = document.createElement('div');
      p.className = 'menu-empty';
      p.textContent = 'Files you open or save appear here';
      box.appendChild(p);
      return;
    }
    recent.forEach((r, i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.dataset.recent = i;
      b.title = 'Open ' + r.name;
      b.textContent = r.name.replace(/\.[^.]+$/, '');
      const ext = document.createElement('kbd');
      ext.textContent = (r.name.match(/\.[^.]+$/) || [''])[0];
      b.appendChild(ext);
      box.appendChild(b);
    });
  }
  async function openRecent(i) {
    const r = recent[i];
    if (!r) return;
    if (state.active) closeEquation(null);
    if (!confirmDiscard()) return;
    try {
      // After restarting the browser it asks once whether the editor may use the file again.
      if ((await r.handle.queryPermission({ mode: 'readwrite' })) !== 'granted') {
        await r.handle.requestPermission({ mode: 'readwrite' });
      }
      const file = await r.handle.getFile();
      loadText(await file.text(), file.name);
      state.fileHandle = r.handle;
      state.autoFile = await canWrite(r.handle);
      rememberFile(r.handle);
      addRecent(r.handle);
      updateStatus();
    } catch (e) {
      console.warn('Could not open recent file', e);
      if (e.name === 'NotFoundError') {
        recent.splice(i, 1);
        storeRecent();
        updateStatus(r.name + ' was moved or deleted — removed from Recent');
      } else {
        updateStatus('Could not open ' + r.name);
      }
      setTimeout(() => updateStatus(), 3000);
    }
  }

  async function saveAs() {
    if (state.active) closeEquation(null);
    if (window.showSaveFilePicker) {
      try {
        const h = await window.showSaveFilePicker({ suggestedName: baseName() + '.md', types: pickerTypes(['md', 'html', 'tex', 'txt']) });
        // The name you give the file becomes the document's title (without ".md").
        const named = h.name.replace(/\.[^.]+$/, '').trim();
        if (named) titleEl.value = named;
        await writeHandle(h);
        return;
      } catch (e) {
        if (e.name === 'AbortError') return;
        console.warn('Save picker failed, downloading instead', e);
      }
    }
    download('md');
    forgetFile();
    state.fileName = baseName() + '.md';
    state.fileDirty = false;
    autosave();
    if (!window.showSaveFilePicker) {
      updateStatus('Downloaded ' + state.fileName + ' — use Edge or Chrome to save into the file with auto-save (hover for more)');
      statusEl.title = NO_PICKER_NOTE;
      setTimeout(() => updateStatus(), 6000);
    } else updateStatus();
  }

  async function exportAs(fmt) {
    fileMenu.hidden = true;
    if (state.active) closeEquation(null);
    if (fmt === 'pdf') { window.print(); return; }
    if (window.showSaveFilePicker) {
      try {
        const h = await window.showSaveFilePicker({ suggestedName: baseName() + TYPES[fmt].ext, types: pickerTypes([fmt]) });
        const w = await h.createWritable();
        await w.write(serialize(fmt));
        await w.close();
        updateStatus('Exported ' + h.name);
        setTimeout(() => updateStatus(), 2500);
        return;
      } catch (e) {
        if (e.name === 'AbortError') return;
        console.warn('Save picker failed, downloading instead', e);
      }
    }
    download(fmt);
  }

  function download(fmt) {
    const data = serialize(fmt);
    const blob = data instanceof Blob ? data : new Blob([data], { type: TYPES[fmt].mime + ';charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = baseName() + TYPES[fmt].ext;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    updateStatus('Downloaded ' + a.download);
    setTimeout(() => updateStatus(), 2500);
  }

  function loadText(text, name) {
    const fmt = formatOf(name);
    let html, title = null;
    if (fmt === 'html') {
      const d = new DOMParser().parseFromString(text, 'text/html');
      title = d.title;
      html = F.toInnerHtml(d.getElementById('content') || d.body);
    } else if (fmt === 'txt') {
      html = F.plainToHtml(text);
    } else {
      const r = F.markdownToHtml(text);
      html = r.html;
      title = r.title;
    }
    setDocument(html, title || name.replace(/\.[^.]+$/, ''));
    state.fileName = name;
    state.fileDirty = false;
    autosave();
    updateStatus();
  }

  async function openFile() {
    if (state.active) closeEquation(null);
    if (!confirmDiscard()) return;
    if (window.showOpenFilePicker) {
      try {
        const [h] = await window.showOpenFilePicker({
          types: [{ description: 'Documents', accept: { 'text/markdown': ['.md', '.markdown'], 'text/html': ['.html', '.htm'], 'text/plain': ['.txt'] } }],
        });
        const file = await h.getFile();
        loadText(await file.text(), file.name);
        // Opening only gives read access; the first Ctrl+S asks to write and then auto-save starts.
        state.fileHandle = h;
        state.autoFile = await canWrite(h);
        rememberFile(h);
        addRecent(h);
        updateStatus();
        return;
      } catch (e) {
        if (e.name === 'AbortError') return;
        console.warn('Open picker failed, using file input', e);
      }
    }
    $('fileInput').click();
  }

  $('imageInput').addEventListener('change', e => {
    const files = Array.from(e.target.files);
    e.target.value = '';
    insertImageFiles(files, state.imageRange);
  });

  $('fileInput').addEventListener('change', async e => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    forgetFile(); // can't write back without the picker; Save will ask where
    loadText(await file.text(), file.name);
  });

  function forgetFile() {
    state.fileHandle = null;
    state.autoFile = false;
    clearTimeout(fileTimer);
    rememberFile(null);
  }

  function newDocument() {
    if (!confirmDiscard()) return;
    setDocument('<p><br></p>', 'Untitled document');
    forgetFile();
    state.fileName = null;
    state.fileDirty = false;
    autosave();
    updateStatus();
    caretBeside(docEl.firstChild.firstChild, 'before');
  }

  // ======================================================================
  // Font size
  // ======================================================================

  function selectionInDoc() {
    const s = window.getSelection();
    return s.rangeCount > 0 && docEl.contains(s.getRangeAt(0).commonAncestorContainer);
  }
  function currentSize() {
    const v = parseFloat(String(sizeInput.value).replace(',', '.'));
    return isFinite(v) ? v : 12;
  }

  function applyFontSize(pt) {
    pt = Math.max(4, Math.min(400, Math.round(pt * 2) / 2));
    sizeInput.value = pt;
    if (state.active) {
      // Resize the equation that is being edited.
      const el = state.active.el;
      closeEquation(null);
      if (el.isConnected) { const r = document.createRange(); r.selectNode(el); setCaret(r); }
    } else if (!selectionInDoc() && state.lastRange) {
      setCaret(state.lastRange);
    } else {
      docEl.focus({ preventScroll: true });
    }
    state.pendingSize = pt;
    // The browser marks the text with <font size="7">; we turn that into a real size.
    document.execCommand('styleWithCSS', false, false);
    document.execCommand('fontSize', false, '7');
    convertFontTags();
    markDirty();
  }

  function convertFontTags() {
    const fonts = docEl.querySelectorAll('font[size]');
    if (!fonts.length) return;
    const sel = window.getSelection();
    let saved = null;
    if (sel.rangeCount) { const r = sel.getRangeAt(0); saved = [r.startContainer, r.startOffset, r.endContainer, r.endOffset]; }
    let last = null;
    fonts.forEach(f => {
      // A new size replaces any size set earlier inside the same text.
      f.querySelectorAll('span[style*="font-size"]').forEach(s => {
        if (s.closest('.eq')) return;
        s.style.fontSize = '';
        if (!s.getAttribute('style')) s.replaceWith(...Array.from(s.childNodes));
      });
      const parent = f.parentNode;
      if (F.sizeOf(parent) && parent.childNodes.length === 1) {
        parent.style.fontSize = state.pendingSize + 'pt';
        f.replaceWith(...Array.from(f.childNodes));
        last = parent;
      } else {
        const span = F.makeSizeSpan(state.pendingSize);
        while (f.firstChild) span.appendChild(f.firstChild);
        f.replaceWith(span);
        last = span;
      }
    });
    try {
      const r = document.createRange();
      if (saved && docEl.contains(saved[0]) && docEl.contains(saved[2])) { r.setStart(saved[0], saved[1]); r.setEnd(saved[2], saved[3]); }
      else r.selectNodeContents(last);
      sel.removeAllRanges();
      sel.addRange(r);
    } catch (e) { /* selection could not be restored */ }
  }

  // Show the size and paragraph style of the text at the caret, and remember the caret.
  document.addEventListener('selectionchange', () => {
    const sel = window.getSelection();
    if (!sel.rangeCount) return;
    const r = sel.getRangeAt(0);
    if (!docEl.contains(r.commonAncestorContainer)) return;
    if (selImg && (sel.isCollapsed || !r.intersectsNode(selImg))) hideImageHandle();
    const node = r.startContainer.nodeType === 1 ? r.startContainer : r.startContainer.parentElement;
    if (!node || node.closest('.eq')) return;
    state.lastRange = r.cloneRange();
    if (document.activeElement !== sizeInput) {
      sizeInput.value = String(Math.round(parseFloat(getComputedStyle(node).fontSize) * 0.75 * 2) / 2);
    }
    const block = String(document.queryCommandValue('formatBlock')).toLowerCase();
    $('blockFormat').value = /^h[1-3]$/.test(block) ? block : 'p';
  });

  sizeInput.addEventListener('keydown', e => {
    if (e.key === 'Enter') { e.preventDefault(); applyFontSize(currentSize()); }
    else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); sizeInput.value = currentSize() + (e.key === 'ArrowUp' ? 1 : -1); }
    else if (e.key === 'Escape') { e.preventDefault(); if (state.lastRange) setCaret(state.lastRange); }
  });
  sizeInput.addEventListener('input', e => {
    // Picking a size from the dropdown list applies it straight away.
    if (!e.inputType || e.inputType === 'insertReplacementText') applyFontSize(currentSize());
  });
  sizeInput.addEventListener('focus', () => sizeInput.select());

  // ======================================================================
  // Divider line: type ___ (or --- or ***) on a line of its own and press
  // Enter, like in Obsidian. Ctrl+Z turns it back into the characters.
  // ======================================================================
  function dividerFromLine() {
    const sel = window.getSelection();
    if (!sel.rangeCount || !sel.isCollapsed) return false;
    let n = sel.anchorNode;
    if (n && n.nodeType === 3) n = n.parentElement;
    // The paragraph the caret is in (directly in the page, not in a list or heading).
    let block = n;
    while (block && block.parentElement !== docEl) block = block.parentElement;
    if (!block || !/^(P|DIV)$/.test(block.tagName) || block.querySelector('.eq, img')) return false;
    if (!/^([-_*])\1{2,}$/.test(block.textContent.replace(/[​\s]/g, ''))) return false;
    const hr = document.createElement('hr');
    const next = document.createElement('p');
    next.appendChild(document.createElement('br'));
    block.replaceWith(hr);
    hr.after(next);
    const r = document.createRange();
    r.setStart(next, 0);
    r.collapse(true);
    setCaret(r);
    markDirty();
    return true;
  }

  // ======================================================================
  // Side panel: LaTeX command list and live document source
  // ======================================================================

  function openSidebar(tab) {
    sidebar.hidden = false;
    document.body.classList.add('sidebar-open');
    state.sidebarTab = tab;
    sidebar.querySelectorAll('[data-tab]').forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
    $('tab-commands').hidden = tab !== 'commands';
    $('tab-source').hidden = tab !== 'source';
    markOn('toggleCommands', tab === 'commands');
    markOn('toggleSource', tab === 'source');
    fitAllEqs(); // the page may have become narrower
    if (tab === 'commands') {
      buildCommandList();
      if (!state.active) $('cmdSearch').focus();
    } else {
      updateSource();
    }
  }
  function closeSidebar() {
    sidebar.hidden = true;
    document.body.classList.remove('sidebar-open');
    state.sidebarTab = null;
    markOn('toggleCommands', false);
    markOn('toggleSource', false);
    fitAllEqs();
    if (state.active) state.active.mf.focus();
  }
  // Highlight every top-bar button (and View menu item) for one action.
  function markOn(action, on) {
    $('topbar').querySelectorAll(`[data-action="${action}"]`).forEach(b => b.classList.toggle('on', on));
  }
  function toggleSidebar(tab) {
    if (state.sidebarTab === tab) closeSidebar(); else openSidebar(tab);
  }

  const FUNCTION_NAMES = new Set('sin cos tan cot sec csc arcsin arccos arctan sinh cosh tanh ln log exp min max gcd det'.split(' '));
  const AUTO_COMMANDS = new Set(MQ_CONFIG.autoCommands.split(' '));
  let commandsBuilt = false;

  function buildCommandList() {
    if (commandsBuilt) return;
    commandsBuilt = true;
    const list = $('cmdList');
    for (const group of window.LATEX_COMMANDS) {
      const section = document.createElement('section');
      const h = document.createElement('h3');
      h.textContent = group.group;
      const grid = document.createElement('div');
      grid.className = 'cmd-grid';
      for (const item of group.items) {
        const [code, insert, kind, name] = typeof item === 'string' ? [item, item, 'cmd', ''] : item;
        let label = name || '';
        const word = /^\\([a-zA-Z]+)$/.exec(code);
        if (word && !label.includes('type ') && (AUTO_COMMANDS.has(word[1]) || FUNCTION_NAMES.has(word[1]))) {
          label += (label ? '  · ' : '') + 'type ' + word[1];
        }
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'cmd';
        b.title = code + (label ? '\n' + label : '') + '\nClick to insert';
        const preview = document.createElement('span');
        preview.className = 'preview';
        renderPreview(preview, code, insert);
        const info = document.createElement('span');
        info.className = 'info';
        const c = document.createElement('code');
        c.textContent = code;
        info.appendChild(c);
        if (label) { const n = document.createElement('span'); n.className = 'name'; n.textContent = label; info.appendChild(n); }
        b.append(preview, info);
        b.addEventListener('mousedown', e => e.preventDefault()); // keep the equation focused
        b.addEventListener('click', () => insertCommand(insert, kind));
        grid.appendChild(b);
        b.dataset.search = (code + ' ' + label + ' ' + group.group + ' ' + preview.textContent).toLowerCase();
      }
      section.append(h, grid);
      list.appendChild(section);
    }
  }

  // Draw a command. Some (like \mathbb{R}) MathQuill can only read in its short form (\R).
  function renderPreview(box, code, insert) {
    for (const latex of [code, insert]) {
      box.textContent = '';
      const math = document.createElement('span');
      math.textContent = latex;
      box.appendChild(math);
      try { if (MQ.StaticMath(math).latex()) return; } catch (e) { /* try the next form */ }
    }
    box.textContent = code;
  }

  function filterCommands() {
    const words = $('cmdSearch').value.trim().toLowerCase().split(/\s+/).filter(Boolean);
    let first = null;
    $('cmdList').querySelectorAll('section').forEach(section => {
      let any = false;
      section.querySelectorAll('.cmd').forEach(b => {
        const show = words.every(w => b.dataset.search.includes(w));
        b.hidden = !show;
        b.classList.remove('first');
        if (show) { any = true; if (!first) first = b; }
      });
      section.hidden = !any;
    });
    if (words.length && first) first.classList.add('first');
  }

  function insertCommand(insert, kind) {
    if (!state.active) {
      if (state.lastRange) setCaret(state.lastRange);
      insertEquation();
    }
    const mf = state.active.mf;
    if (kind === 'write') mf.write(insert); else mf.cmd(insert);
    syncActive();
    mf.focus();
  }

  $('cmdSearch').addEventListener('input', filterCommands);
  $('cmdSearch').addEventListener('keydown', e => {
    if (e.key === 'Enter') { e.preventDefault(); const b = $('cmdList').querySelector('.cmd.first'); if (b) b.click(); }
  });

  let sourceTimer = null;
  function scheduleSource() {
    if (state.sidebarTab !== 'source') return;
    clearTimeout(sourceTimer);
    sourceTimer = setTimeout(updateSource, 120);
  }
  function updateSource() {
    const view = $('sourceView');
    const text = serialize($('sourceFormat').value);
    if (view.value !== text) { const top = view.scrollTop; view.value = text; view.scrollTop = top; }
  }
  $('sourceFormat').addEventListener('change', updateSource);

  sidebar.addEventListener('mousedown', e => { if (e.target.closest('button')) e.preventDefault(); });
  sidebar.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.tab) openSidebar(b.dataset.tab);
    else if (b.dataset.action) actions[b.dataset.action]();
  });

  // ======================================================================
  // UI wiring
  // ======================================================================

  function buildSymbols() {
    const box = $('symbols');
    for (const [label, latex, kind, tip] of SYMBOLS) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = label;
      b.title = tip + '\n' + latex;
      b.addEventListener('mousedown', e => e.preventDefault()); // keep focus in the equation
      b.addEventListener('click', () => {
        if (!state.active) return;
        const mf = state.active.mf;
        if (kind === 'cmd') mf.cmd(latex); else mf.write(latex);
        syncActive();
        mf.focus();
      });
      box.appendChild(b);
    }
    // The row scrolls sideways: let the normal mouse wheel do that.
    box.addEventListener('wheel', e => {
      if (!e.ctrlKey && Math.abs(e.deltaY) > Math.abs(e.deltaX) && box.scrollWidth > box.clientWidth) {
        e.preventDefault();
        box.scrollLeft += e.deltaY;
      }
    }, { passive: false });
  }

  // Top-bar dropdowns: only one is open at a time.
  const MENUS = ['fileMenu', 'viewMenu', 'themeMenu'];
  function closeMenus(except) {
    MENUS.forEach(id => { if (id !== except) $(id).hidden = true; });
  }
  function toggleMenu(id) {
    closeMenus(id);
    $(id).hidden = !$(id).hidden;
  }

  const actions = {
    new: newDocument,
    open: openFile,
    save: save,
    saveAs: saveAs,
    toggleFileMenu: () => { buildRecentMenu(); toggleMenu('fileMenu'); },
    clearRecent: () => { recent = []; storeRecent(); },
    toggleViewMenu: () => toggleMenu('viewMenu'),
    toggleTheme: () => toggleMenu('themeMenu'),
    resetTheme: () => { setTheme('light'); setAccent(DEFAULT_ACCENT); setEqTint(true); setEqScale(100); setEqFont('cambria'); },
    eqScaleUp: () => setEqScale((prefs.eqScale || 100) + 10),
    eqScaleDown: () => setEqScale((prefs.eqScale || 100) - 10),
    zoomReset: () => setZoom(1),
    undo: () => undo(),
    redo: () => redo(),
    insertImage: () => {
      if (state.active) closeEquation(null);
      state.imageRange = docRange().cloneRange();
      $('imageInput').click();
    },
    insertEquation: () => insertEquation(),
    toggleLatex: () => setShowLatex(!document.body.classList.contains('show-latex')),
    help: () => $('helpDialog').showModal(),
    sizeUp: () => applyFontSize(currentSize() + 1),
    sizeDown: () => applyFontSize(currentSize() - 1),
    toggleCommands: () => toggleSidebar('commands'),
    toggleSource: () => toggleSidebar('source'),
    closeSidebar: () => closeSidebar(),
    copySource: () => {
      navigator.clipboard.writeText($('sourceView').value).then(
        () => { updateStatus('Source copied'); setTimeout(() => updateStatus(), 1500); },
        () => { $('sourceView').select(); document.execCommand('copy'); });
    },
    copyLatex: () => {
      const text = state.active ? state.active.mf.latex() : latexInput.value;
      navigator.clipboard.writeText(text).then(
        () => { updateStatus('LaTeX copied'); setTimeout(() => updateStatus(), 1500); },
        () => { latexInput.select(); document.execCommand('copy'); });
      if (state.active) state.active.mf.focus();
    },
  };

  // ---------- Preferences (remembered in this browser) ----------
  const DEFAULT_ACCENT = '#1a73e8';
  const DARK_ACCENT = '#ffcc00'; // the default blue in dark mode (Ulysses yellow)
  const ACCENTS = ['#1a73e8', '#0b8043', '#00897b', '#8430ce', '#c2185b',
                   '#d93025', '#e37400', '#f9ab00', '#5f6368', '#202124'];
  const prefs = { showLatex: false, latexPos: 'bottom', accent: DEFAULT_ACCENT, eqTint: true, theme: 'light' };
  try { Object.assign(prefs, JSON.parse(localStorage.getItem(PREFS_KEY) || '{}')); } catch (e) { /* ignore */ }
  function savePrefs() {
    if (!SELFTEST) localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  }

  function setShowLatex(on) {
    prefs.showLatex = on;
    document.body.classList.toggle('show-latex', on);
    markOn('toggleLatex', on);
    savePrefs();
  }

  // ---------- Accent colour ----------
  function setAccent(hex) {
    if (!/^#[0-9a-f]{6}$/i.test(hex || '')) hex = DEFAULT_ACCENT;
    hex = hex.toLowerCase();
    prefs.accent = hex;
    const dark = document.documentElement.dataset.theme === 'dark';
    // Dark mode (Ulysses style) shows the default blue as Ulysses yellow.
    const shown = dark && hex === DEFAULT_ACCENT ? DARK_ACCENT : hex;
    // Light colours (yellow, orange…) need dark text on top and a darker shade for text.
    const lin = c => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
    const [r, g, b] = [1, 3, 5].map(i => lin(parseInt(shown.slice(i, i + 2), 16) / 255));
    const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    const whiteText = 1.05 / (lum + 0.05) >= (lum + 0.05) / 0.05;
    const root = document.documentElement.style;
    root.setProperty('--accent', shown);
    root.setProperty('--on-accent', whiteText ? '#fff' : '#202124');
    root.setProperty('--accent-text', dark ? `color-mix(in srgb, ${shown} 65%, white)`
      : whiteText ? hex : `color-mix(in srgb, ${hex} 50%, black)`);
    const defaultSwatch = $('swatches').querySelector(`[data-accent="${DEFAULT_ACCENT}"]`);
    if (defaultSwatch) defaultSwatch.style.background = dark ? DARK_ACCENT : DEFAULT_ACCENT;
    $('accentPicker').value = shown;
    $('swatches').querySelectorAll('button').forEach(s => s.classList.toggle('on', s.dataset.accent === hex));
    savePrefs();
  }

  // Light, dark, or 'auto' = follow the Windows setting.
  const darkQuery = window.matchMedia('(prefers-color-scheme: dark)');
  function setTheme(mode) {
    if (!['light', 'dark', 'auto'].includes(mode)) mode = 'light';
    prefs.theme = mode;
    const dark = mode === 'dark' || (mode === 'auto' && darkQuery.matches);
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    document.querySelectorAll('[data-theme-mode]').forEach(b => b.classList.toggle('on', b.dataset.themeMode === mode));
    setAccent(prefs.accent); // the accent's text shade depends on light/dark
  }
  darkQuery.addEventListener('change', () => { if (prefs.theme === 'auto') setTheme('auto'); });

  function setEqTint(on) {
    prefs.eqTint = on;
    document.body.classList.toggle('eq-tint', on);
    $('eqTint').checked = on;
    savePrefs();
  }

  // ---------- Equation font: 'cambria', 'calibri' or 'classic' (MathQuill's own) ----------
  function setEqFont(font) {
    if (!['cambria', 'calibri', 'classic'].includes(font)) font = 'cambria';
    prefs.eqFont = font;
    document.documentElement.dataset.eqFont = font;
    document.querySelectorAll('#themeMenu [data-eq-font]').forEach(b => b.classList.toggle('on', b.dataset.eqFont === font));
    savePrefs();
    fitAllEqs(); // a different font changes the equations' widths
    placeHandle();
  }

  // ---------- Page zoom (only the document, not the toolbars) ----------
  const ZOOMS = [0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3];
  function setZoom(z) {
    z = Math.min(3, Math.max(0.5, Number(z) || 1));
    prefs.zoom = z;
    document.documentElement.style.setProperty('--doc-zoom', z);
    const btn = $('zoomReset');
    btn.textContent = Math.round(z * 100) + '%';
    btn.hidden = z === 1;
    savePrefs();
    fitAllEqs();
    placeHandle();
  }
  function stepZoom(dir) {
    const cur = prefs.zoom || 1;
    const next = dir > 0 ? ZOOMS.find(v => v > cur + 0.001) : [...ZOOMS].reverse().find(v => v < cur - 0.001);
    setZoom(next || cur);
  }
  // Ctrl + mouse wheel zooms the page instead of the whole browser window.
  window.addEventListener('wheel', e => {
    if (!e.ctrlKey) return;
    e.preventDefault();
    stepZoom(e.deltaY < 0 ? 1 : -1);
  }, { passive: false });

  // ---------- Page layout: 'pages' (A4 sheets) or 'infinite' (one long page) ----------
  const PAGE_BODY = 979, PAGE_PAD = 72; // must match --page-body and #doc padding in style.css
  function setLayout(mode) {
    if (!['pages', 'infinite'].includes(mode)) mode = 'pages';
    prefs.layout = mode;
    document.body.dataset.layout = mode;
    document.querySelectorAll('[data-layout-mode]').forEach(b => b.classList.toggle('on', b.dataset.layoutMode === mode));
    savePrefs();
    fitPages();
    fitAllEqs(); // the page width changes
    placeHandle();
  }
  // Pages: make the sheet a whole number of pages tall, so its bottom edge is
  // where the last printed page ends.
  function fitPages() {
    if (prefs.layout !== 'pages') { docEl.style.minHeight = ''; return; }
    const last = docEl.lastElementChild;
    const z = prefs.zoom || 1;
    const top = docEl.getBoundingClientRect().top;
    const used = last ? (last.getBoundingClientRect().bottom - top) / z - PAGE_PAD : 0;
    const pages = Math.max(1, Math.ceil((used + 2) / PAGE_BODY));
    const h = PAGE_PAD * 2 + pages * PAGE_BODY - 2 + 'px'; // (−2: no page line at the very bottom)
    if (docEl.style.minHeight !== h) docEl.style.minHeight = h;
  }
  new ResizeObserver(() => fitPages()).observe(docEl);
  docEl.addEventListener('input', () => fitPages());

  // ---------- Equation size ----------
  function setEqScale(pct) {
    pct = Math.min(250, Math.max(60, Math.round(Number(pct) || 100)));
    prefs.eqScale = pct;
    document.documentElement.style.setProperty('--eq-scale', pct / 100);
    $('eqScale').value = pct + '%';
    savePrefs();
    fitAllEqs();
    placeHandle();
  }
  $('eqScale').addEventListener('change', e => setEqScale(parseFloat(e.target.value)));
  $('eqScale').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); setEqScale(parseFloat(e.target.value)); } });

  function buildSwatches() {
    for (const c of ACCENTS) {
      const s = document.createElement('button');
      s.type = 'button';
      s.dataset.accent = c;
      s.title = c;
      s.style.background = c;
      $('swatches').appendChild(s);
    }
  }
  $('accentPicker').addEventListener('input', e => setAccent(e.target.value));
  $('eqTint').addEventListener('change', e => setEqTint(e.target.checked));

  // Where the equation's LaTeX box lives: 'bottom' toolbar, 'side' panel, or 'hidden'.
  function setLatexPosition(pos, fromUser) {
    if (!['bottom', 'side', 'hidden'].includes(pos)) pos = 'bottom';
    prefs.latexPos = pos;
    document.body.dataset.latexPos = pos;
    (pos === 'side' ? $('latexSlotSide') : $('latexSlotBottom')).appendChild($('latexRow'));
    panel.querySelectorAll('.seg [data-latexpos]').forEach(b => b.classList.toggle('on', b.dataset.latexpos === pos));
    savePrefs();
    if (fromUser && pos === 'side' && !state.sidebarTab) openSidebar('commands');
    if (state.active) state.active.mf.focus();
  }
  document.addEventListener('click', e => {
    const b = e.target.closest && e.target.closest('[data-latexpos]');
    if (b) setLatexPosition(b.dataset.latexpos, true);
  });

  // Toolbar buttons must not steal the caret from the document.
  $('topbar').addEventListener('mousedown', e => { if (e.target.closest('button')) e.preventDefault(); });
  $('topbar').addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.action) actions[b.dataset.action]();
    else if (b.dataset.accent) setAccent(b.dataset.accent);
    else if (b.dataset.themeMode) setTheme(b.dataset.themeMode);
    else if (b.dataset.layoutMode) setLayout(b.dataset.layoutMode);
    else if (b.dataset.eqFont) setEqFont(b.dataset.eqFont);
    else if (b.dataset.export) exportAs(b.dataset.export);
    else if (b.dataset.recent) openRecent(Number(b.dataset.recent));
    else if (b.dataset.cmd) { if (state.active) closeEquation(null); noteBeforeEdit(); document.execCommand(b.dataset.cmd); markDirty(); }
  });
  panel.addEventListener('mousedown', e => { if (e.target.closest('button')) e.preventDefault(); });
  panel.addEventListener('click', e => {
    const b = e.target.closest('button[data-action]');
    if (b) actions[b.dataset.action]();
  });
  $('blockFormat').addEventListener('change', e => {
    if (state.active) closeEquation(null);
    docEl.focus();
    document.execCommand('formatBlock', false, e.target.value);
    markDirty();
  });
  document.addEventListener('click', e => {
    if (!e.target.closest('.dropdown')) closeMenus();
    // A plain command in the File / View menu closes it too.
    else if (e.target.closest('.menu-list button')) closeMenus();
  });

  // Clicking an equation opens it; clicking anywhere else closes the open one.
  // Clicking a picture selects it.
  document.addEventListener('mousedown', e => {
    const eq = e.target.closest && e.target.closest('.eq');
    if (e.target === handle) return;
    if (state.active) {
      if (panel.contains(e.target) || sidebar.contains(e.target) || e.target.closest('[data-keep-eq]') || eq === state.active.el) return;
      closeEquation(null);
    }
    if (e.target.tagName === 'IMG' && docEl.contains(e.target)) { e.preventDefault(); selectImage(e.target); return; }
    if (selImg && !e.target.closest('#topbar')) hideImageHandle();
    if (eq && docEl.contains(eq)) { e.preventDefault(); openEquation(eq); }
  }, true);

  document.addEventListener('keydown', e => {
    const mod = (e.ctrlKey || e.metaKey) && !e.altKey; // AltGr = Ctrl+Alt on Finnish keyboards
    const k = e.key.toLowerCase();
    const inDoc = docEl.contains(e.target);
    if (state.active && acKey(e)) return;
    // Undo / redo, in the document and in equations (other text boxes keep their own).
    const otherField = !inDoc && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName);
    if (mod && !otherField && (k === 'z' || k === 'y')) {
      e.preventDefault(); e.stopPropagation();
      if (k === 'y' || e.shiftKey) redo(); else undo();
      return;
    }
    if (state.active && e.key === 'Tab' && !e.ctrlKey && !e.altKey && !e.metaKey) {
      e.preventDefault(); e.stopPropagation();
      tabInEquation(e.shiftKey);
      return;
    }
    if (!state.active && inDoc && !mod && !e.shiftKey && !e.altKey && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) {
      const eq = eqBesideCaret(e.key === 'ArrowRight' ? 'after' : 'before');
      if (eq) { e.preventDefault(); openEquation(eq, e.key === 'ArrowRight'); return; }
    }
    if (!state.active && inDoc && e.key === 'Tab' && !mod && !e.altKey) {
      // Tab in a list indents it; elsewhere it adds a wide space instead of jumping to the toolbar.
      e.preventDefault();
      noteBeforeEdit();
      const inList = (() => { const s = window.getSelection(); const n = s.rangeCount && s.getRangeAt(0).startContainer; return n && (n.nodeType === 1 ? n : n.parentElement).closest('li'); })();
      if (inList) document.execCommand(e.shiftKey ? 'outdent' : 'indent');
      else if (!e.shiftKey) document.execCommand('insertText', false, ' ');
      return;
    }
    if (inDoc && ((!mod && e.key.length === 1) || (mod && (k === 'v' || k === 'x' || k === 'b' || k === 'i' || k === 'u')) ||
        e.key === 'Backspace' || e.key === 'Delete' || e.key === 'Enter')) noteBeforeEdit();
    if (!state.active && inDoc && e.key === 'Enter' && !mod && !e.shiftKey && !e.altKey && dividerFromLine()) {
      e.preventDefault();
      return;
    }
    if (mod && k === 'e') {
      e.preventDefault(); e.stopPropagation();
      if (state.active) closeEquation('after'); else insertEquation();
      return;
    }
    if (mod && e.shiftKey && k === 'l') { e.preventDefault(); toggleSidebar('commands'); return; }
    // Ctrl + / Ctrl - / Ctrl 0: zoom the page only (the toolbars keep their size).
    // (Matched by character, so it works on Finnish and US keyboards alike.)
    if (mod && ['+', '=', '-', '0'].includes(e.key)) {
      e.preventDefault(); e.stopPropagation();
      if (e.key === '0') setZoom(1);
      else stepZoom(e.key === '-' ? -1 : 1);
      return;
    }
    if (mod && e.shiftKey && inDoc && !state.active && (e.code === 'Digit7' || e.code === 'Digit8')) {
      e.preventDefault();
      noteBeforeEdit();
      document.execCommand(e.code === 'Digit8' ? 'insertUnorderedList' : 'insertOrderedList');
      markDirty();
      return;
    }
    if (mod && e.shiftKey && (e.code === 'Period' || e.code === 'Comma')) {
      e.preventDefault();
      applyFontSize(currentSize() + (e.code === 'Period' ? 1 : -1));
      return;
    }
    if (e.key === 'Escape' && sidebar.contains(e.target) && e.target !== latexInput) {
      e.preventDefault();
      if ($('cmdSearch').value) { $('cmdSearch').value = ''; filterCommands(); } else closeSidebar();
      return;
    }
    if (state.active && e.key === 'Escape') { e.preventDefault(); closeEquation('after'); return; }
    if (selImg && e.key === 'Escape') { const img = selImg; hideImageHandle(); caretBesideNode(img); return; }
    if (e.key === 'Escape' && state.sidebarTab && !$('helpDialog').open && e.target !== sizeInput) { closeSidebar(); return; }
    if (mod && k === 's') { e.preventDefault(); if (e.shiftKey) saveAs(); else save(); return; }
    if (mod && k === 'o') { e.preventDefault(); openFile(); return; }
    if (mod && k === 'p' && state.active) closeEquation(null);
  }, true);

  latexInput.addEventListener('input', () => {
    if (!state.active) return;
    state.active.mf.latex(LatexFix.prepare(latexInput.value));
    state.active.el.setAttribute('data-latex', latexInput.value);
    fitEq(state.active.el);
    markDirty();
  });
  latexInput.addEventListener('keydown', e => {
    if (e.key === 'Enter' && !e.shiftKey && state.active) { e.preventDefault(); state.active.mf.focus(); }
  });

  // Undo/redo from the right-click menu also uses the editor's own history.
  docEl.addEventListener('beforeinput', e => {
    if (e.inputType === 'historyUndo' || e.inputType === 'historyRedo') {
      e.preventDefault();
      if (e.inputType === 'historyUndo') undo(); else redo();
    } else noteBeforeEdit();
  });

  // ======================================================================
  // Markdown while typing, like Obsidian. At the start of a line:
  //   "# " "## " "### " heading, "- " "* " "+ " bullet list, "1. " numbered list.
  // In a line, when the closing mark is typed:
  //   **bold**  __bold__  *italic*  _italic_  $equation$  $$equation$$
  // Ctrl+Z turns it back into the characters.
  // ======================================================================
  function markdownWhileTyping(e) {
    if (e.inputType !== 'insertText' || !e.data || state.active || e.target.closest('.eq')) return false;
    const sel = window.getSelection();
    if (!sel.rangeCount || !sel.isCollapsed) return false;
    const node = sel.anchorNode, off = sel.anchorOffset;
    if (!node || node.nodeType !== 3 || !docEl.contains(node)) return false;
    const before = node.data.slice(0, off);

    // Line start + space.
    if (/^[  ]$/.test(e.data)) {
      const m = /^(#{1,6}|[-+*]|\d{1,3}[.)])[  ]$/.exec(before);
      const block = node.parentElement;
      if (!m || block.parentElement !== docEl || !/^(P|DIV)$/.test(block.tagName) || block.firstChild !== node) return false;
      const rest = node.data.slice(off);
      if (rest) node.data = rest; else node.remove();
      let target;
      if (m[1][0] === '#') target = document.createElement('h' + Math.min(3, m[1].length));
      else {
        const num = /^\d+/.exec(m[1]);
        target = document.createElement(num ? 'ol' : 'ul');
        if (num && +num[0] !== 1) target.start = +num[0];
      }
      const line = target.tagName === 'UL' || target.tagName === 'OL' ? target.appendChild(document.createElement('li')) : target;
      while (block.firstChild) line.appendChild(block.firstChild);
      if (!line.firstChild) line.appendChild(document.createElement('br'));
      block.replaceWith(target);
      const r = document.createRange();
      r.setStart(line, 0);
      r.collapse(true);
      setCaret(r);
      return true;
    }

    // Inline marks, when the closing one is typed.
    if (!/^[*_$]$/.test(e.data)) return false;
    const rules = [
      [/(^|[^\\$])\$\$(\S(?:[^$]*\S)?)\$\$$/, 'eq'],
      [/(^|[^\\$])\$([^$\s](?:[^$]*[^$\s])?)\$$/, 'eq'],
      [/(^|[^*\\])\*\*([^*\s](?:[^*]*[^*\s])?)\*\*$/, 'b'],
      [/(^|[^\w\\])__([^_\s](?:[^_]*[^_\s])?)__$/, 'b'],
      [/(^|[^\w*\\])\*([^*\s](?:[^*]*[^*\s])?)\*$/, 'i'],
      [/(^|[^\w\\])_([^_\s](?:[^_]*[^_\s])?)_$/, 'i'],
    ];
    for (const [re, kind] of rules) {
      const m = re.exec(before);
      if (!m) continue;
      const r = document.createRange();
      r.setStart(node, m.index + m[1].length);
      r.setEnd(node, off);
      r.deleteContents();
      if (kind === 'eq') {
        const eq = F.makeEq(m[2].trim());
        r.insertNode(eq);
        renderStatic(eq);
        ensureCaretSpots();
        caretBeside(eq, 'after');
      } else {
        const el = document.createElement(kind);
        el.textContent = m[2];
        r.insertNode(el);
        // The caret goes after the mark, so the next letters are not bold/italic too.
        let next = el.nextSibling;
        if (next && next.nodeType === 3) next.data = ZWSP + next.data;
        else { next = document.createTextNode(ZWSP); el.after(next); }
        const c = document.createRange();
        c.setStart(next, 1);
        c.collapse(true);
        setCaret(c);
      }
      return true;
    }
    return false;
  }

  docEl.addEventListener('input', e => {
    markdownWhileTyping(e);
    if (!docEl.firstChild || docEl.innerHTML === '<br>') docEl.innerHTML = '<p><br></p>';
    if (docEl.querySelector('font[size]')) convertFontTags(); // text typed after choosing a size
    markDirty();
  });
  titleEl.addEventListener('input', markDirty);
  titleEl.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); docEl.focus(); } });

  // Copy/cut keep equations (as LaTeX in plain text, as equations in this editor).
  function handleCopy(e, cut) {
    if (state.active && state.active.el.contains(e.target)) return; // MathQuill handles its own
    const sel = window.getSelection();
    if (!sel.rangeCount || sel.isCollapsed) return;
    const r = sel.getRangeAt(0);
    if (!docEl.contains(r.commonAncestorContainer)) return;
    const div = document.createElement('div');
    div.appendChild(r.cloneContents());
    e.clipboardData.setData('text/plain', F.toPlain(div).trim());
    e.clipboardData.setData('text/html', F.toInnerHtml(div));
    e.preventDefault();
    if (cut) { document.execCommand('delete'); markDirty(); }
  }
  docEl.addEventListener('copy', e => handleCopy(e, false));
  docEl.addEventListener('cut', e => handleCopy(e, true));

  // Pasting LaTeX into an open equation: MathQuill alone drops the whole paste
  // when it meets one command it doesn't know, so it goes through LatexFix.
  docEl.addEventListener('paste', e => {
    const a = state.active;
    if (!a || !a.el.contains(e.target)) return;
    const text = e.clipboardData.getData('text/plain');
    if (!text.trim()) return;
    e.preventDefault();
    e.stopPropagation();
    a.mf.write(LatexFix.prepare(LatexFix.unwrap(text)));
    syncActive();
  }, true);

  // Equations copied from web pages (KaTeX, MathJax, Wikipedia…) keep their
  // LaTeX in the page: use it, instead of the jumble of drawn characters.
  function renderedMathToEqs(body) {
    let found = false;
    const replace = (node, latex) => {
      latex = (latex || '').trim().replace(/^\{\\displaystyle\s*([\s\S]*)\}$/, '$1');
      if (!latex) return;
      node.replaceWith(F.makeEq(latex));
      found = true;
    };
    body.querySelectorAll('annotation[encoding="application/x-tex"]').forEach(an => {
      if (!an.isConnected) return;
      const box = an.closest('.katex-display') || an.closest('.katex') || an.closest('mjx-container') || an.closest('math');
      if (box) replace(box, an.textContent);
    });
    body.querySelectorAll('script[type^="math/tex"]').forEach(sc => replace(sc, sc.textContent));
    // Leftover drawn copies next to the replaced equations (MathJax 2 previews).
    if (found) body.querySelectorAll('.MathJax_Preview, .MathJax, .mwe-math-fallback-image-inline, .mwe-math-fallback-image-display').forEach(n => n.remove());
    return found;
  }

  docEl.addEventListener('paste', e => {
    if (state.active && state.active.el.contains(e.target)) return;
    // A screenshot or copied picture.
    const files = Array.from(e.clipboardData.items || []).filter(i => i.kind === 'file' && /^image\//.test(i.type)).map(i => i.getAsFile());
    if (files.length) { e.preventDefault(); insertImageFiles(files, docRange()); return; }
    const html = e.clipboardData.getData('text/html');
    const text = e.clipboardData.getData('text/plain');
    e.preventDefault();
    const d = html ? new DOMParser().parseFromString(html, 'text/html') : null;
    const math = d && /application\/x-tex|math\/tex/.test(html) && renderedMathToEqs(d.body);
    const t = text.trim();
    const dollars = /\$[^$\n]+\$|\\\([\s\S]+?\\\)|\\\[[\s\S]+?\\\]/;
    if (math || (html && (html.includes('data-latex') || /<img[^>]+src="data:image\//i.test(html)))) {
      document.execCommand('insertHTML', false, F.toInnerHtml(d.body));
      renderAll();
    } else if (t && LatexFix.looksLikeLatex(t) && (!dollars.test(t) || LatexFix.unwrap(t) !== t && !dollars.test(LatexFix.unwrap(t)))) {
      // A formula on its own (like "\int_0^1 x^2 dx" or "$x^2$"): one equation.
      // Put in directly (insertHTML turns a lone equation span into a plain span).
      noteBeforeEdit();
      const r = docRange();
      r.deleteContents();
      const eq = F.makeEq(LatexFix.unwrap(t));
      r.insertNode(eq);
      renderStatic(eq);
      ensureCaretSpots();
      caretBeside(eq, 'after');
    } else if (t && dollars.test(t)) {
      // Text with $…$ (or \(…\), \[…\]) equations in it.
      const md = t.replace(/\\\(([\s\S]+?)\\\)/g, (_, x) => '$' + x + '$').replace(/\\\[([\s\S]+?)\\\]/g, (_, x) => '$$' + x + '$$');
      const blocks = F.plainToHtml(md);
      const single = /^<p>((?:(?!<p>)[\s\S])*)<\/p>$/.exec(blocks);
      document.execCommand('insertHTML', false, single ? single[1] : blocks);
      renderAll();
    } else if (text) {
      document.execCommand('insertText', false, text);
    }
    markDirty();
  });
  // Dragging text around would break equations, so only files can be dropped:
  // pictures go where they are dropped, documents (.md, .html, .txt) are opened.
  // Without this, dropping a file anywhere would make the browser leave the editor.
  window.addEventListener('dragover', e => e.preventDefault());
  window.addEventListener('drop', async e => {
    e.preventDefault();
    const files = Array.from((e.dataTransfer && e.dataTransfer.files) || []);
    if (!files.length) return;
    if (files.some(f => /^image\//.test(f.type))) {
      const at = document.caretRangeFromPoint && document.caretRangeFromPoint(e.clientX, e.clientY);
      insertImageFiles(files, at && docEl.contains(at.startContainer) ? at : docRange());
      return;
    }
    const doc = files.find(f => /\.(md|markdown|html?|txt)$/i.test(f.name));
    if (doc && confirmDiscard()) {
      forgetFile();
      loadText(await doc.text(), doc.name);
    }
  });

  // ======================================================================
  // Start
  // ======================================================================
  const setTopbarHeight = () => document.documentElement.style.setProperty('--topbar-h', $('topbar').offsetHeight + 'px');
  window.addEventListener('resize', setTopbarHeight);
  let fitTimer = null;
  window.addEventListener('resize', () => { clearTimeout(fitTimer); fitTimer = setTimeout(fitAllEqs, 100); });
  if (document.fonts) document.fonts.ready.then(fitAllEqs); // math fonts change widths once loaded
  loadRecent();
  setTopbarHeight();
  document.execCommand('defaultParagraphSeparator', false, 'p');
  buildSymbols();
  buildSwatches();
  setTheme(prefs.theme);
  setEqTint(prefs.eqTint !== false);
  setZoom(prefs.zoom || 1);
  setLayout(prefs.layout || 'pages');
  setEqScale(prefs.eqScale || 100);
  setEqFont(prefs.eqFont);
  setShowLatex(!!prefs.showLatex);
  setLatexPosition(prefs.latexPos);
  restore();
  // Closing or leaving the page: keep the browser backup, try to finish saving to
  // the file, and if something isn't in a file yet, let the browser ask "Leave site?".
  window.addEventListener('beforeunload', e => {
    autosave();
    if (SELFTEST || !state.fileDirty || !hasContent()) return;
    if (state.autoFile) saveToFileNow();
    e.preventDefault();
    e.returnValue = '';
  });
  // Switching tab or minimising: save straight away instead of waiting.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'hidden') return;
    autosave();
    if (state.autoFile && state.fileDirty) saveToFileNow();
  });

  window.App = {
    state, MQ_CONFIG, SYMBOLS,
    insertEquation, openEquation, closeEquation, newEquationBelow,
    setDocument, loadText, serialize,
    saveToFileNow, saveAs, updateStatus, setLatexPosition,
    addRecent, openRecent, buildRecentMenu, getRecent: () => recent, fitAllEqs,
    setLayout, fitPages, dividerFromLine,
    applyFontSize, openSidebar, closeSidebar, insertCommand, filterCommands, renderPreview,
    undo, redo, record, hist, caretOffset, placeCaret, insertImageFiles, selectImage,
    tabInEquation, eqBesideCaret, updateAc, acAccept, ac, setTheme, setAccent,
  };
})();
