/*
 * Word export (.docx), with no libraries.
 *
 * Equations become real Word equations (OMML, the format of Word's own
 * equation editor), so they can still be edited in Word. The LaTeX → OMML
 * conversion below covers what the equation editor can produce: fractions,
 * roots, powers, indices, brackets, sums/integrals/limits, accents, \text,
 * functions and symbols. Anything it doesn't know is kept as upright text.
 *
 * A .docx file is a zip of XML files; a small zip writer (no compression)
 * is at the end.
 */
(function () {
  'use strict';

  const F = window.Formats;
  const xesc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  // ======================================================================
  // LaTeX → OMML
  // ======================================================================

  // Commands that are one symbol. Relations end the body of a sum/integral.
  const SYM = {
    alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ϵ', varepsilon: 'ε', zeta: 'ζ', eta: 'η',
    theta: 'θ', vartheta: 'ϑ', iota: 'ι', kappa: 'κ', lambda: 'λ', mu: 'μ', nu: 'ν', xi: 'ξ', omicron: 'ο',
    pi: 'π', varpi: 'ϖ', rho: 'ρ', varrho: 'ϱ', sigma: 'σ', varsigma: 'ς', tau: 'τ', upsilon: 'υ',
    phi: 'ϕ', varphi: 'φ', chi: 'χ', psi: 'ψ', omega: 'ω',
    Gamma: 'Γ', Delta: 'Δ', Theta: 'Θ', Lambda: 'Λ', Xi: 'Ξ', Pi: 'Π', Sigma: 'Σ', Upsilon: 'Υ',
    Phi: 'Φ', Psi: 'Ψ', Omega: 'Ω',
    cdot: '⋅', times: '×', div: '÷', pm: '±', mp: '∓', circ: '∘', ast: '∗', star: '⋆', bullet: '∙',
    cdots: '⋯', ldots: '…', dots: '…', vdots: '⋮', ddots: '⋱',
    infty: '∞', partial: '∂', nabla: '∇', angle: '∠', measuredangle: '∡', perp: '⊥', parallel: '∥',
    triangle: '△', hbar: 'ℏ', ell: 'ℓ', degree: '°', prime: '′', emptyset: '∅', varnothing: '∅',
    forall: '∀', exists: '∃', nexists: '∄', neg: '¬', lnot: '¬', land: '∧', wedge: '∧', lor: '∨', vee: '∨',
    cup: '∪', cap: '∩', setminus: '∖', aleph: 'ℵ', Re: 'ℜ', Im: 'ℑ', wp: '℘',
    lbrace: '{', rbrace: '}', langle: '⟨', rangle: '⟩', lfloor: '⌊', rfloor: '⌋', lceil: '⌈', rceil: '⌉',
    vert: '|', Vert: '‖', lvert: '|', rvert: '|', lVert: '‖', rVert: '‖', backslash: '∖', mid: '∣', colon: ':',
    iint: '∬', iiint: '∭', odot: '⊙', otimes: '⊗', oplus: '⊕', dagger: '†', therefore: '∴', because: '∵',
    '%': '%', '{': '{', '}': '}', $: '$', '&': '&', '#': '#', _: '_', '|': '‖',
  };
  const REL = {
    ne: '≠', neq: '≠', le: '≤', leq: '≤', ge: '≥', geq: '≥', lt: '<', gt: '>', approx: '≈', equiv: '≡', sim: '∼',
    simeq: '≃', cong: '≅', propto: '∝', ll: '≪', gg: '≫', in: '∈', notin: '∉', ni: '∋',
    subset: '⊂', subseteq: '⊆', supset: '⊃', supseteq: '⊇', nsubseteq: '⊈',
    to: '→', rightarrow: '→', leftarrow: '←', gets: '←', leftrightarrow: '↔', Rightarrow: '⇒',
    Leftarrow: '⇐', Leftrightarrow: '⇔', implies: '⟹', iff: '⟺', mapsto: '↦', uparrow: '↑', downarrow: '↓',
    longrightarrow: '⟶', longleftarrow: '⟵', Longrightarrow: '⟹', Longleftarrow: '⟸', Longleftrightarrow: '⟺',
  };
  const REL_CHARS = new Set(['=', '<', '>']);
  const NARY = { sum: '∑', prod: '∏', coprod: '∐', int: '∫', iint: '∬', iiint: '∭', oint: '∮', bigcup: '⋃', bigcap: '⋂' };
  const FUNCS = new Set(['sin', 'cos', 'tan', 'cot', 'sec', 'csc', 'arcsin', 'arccos', 'arctan', 'sinh', 'cosh', 'tanh',
    'coth', 'ln', 'log', 'lg', 'exp', 'min', 'max', 'gcd', 'lcm', 'det', 'dim', 'ker', 'deg', 'arg', 'lim', 'sup', 'inf',
    'liminf', 'limsup', 'Pr', 'sgn', 'mod']);
  const LIMIT_FUNCS = new Set(['lim', 'max', 'min', 'sup', 'inf', 'liminf', 'limsup']); // subscript goes underneath
  const ACCENT = { vec: '⃗', hat: '̂', widehat: '̂', bar: '̅', dot: '̇', ddot: '̈', dddot: '⃛',
    tilde: '̃', widetilde: '̃', check: '̌', breve: '̆', acute: '́', grave: '̀', mathring: '̊' };
  // \begin{…}: brackets around the rows (null = no box, just the content).
  const ENVS = {
    matrix: ['', ''], smallmatrix: ['', ''], pmatrix: ['(', ')'], bmatrix: ['[', ']'], Bmatrix: ['{', '}'], vmatrix: ['|', '|'],
    Vmatrix: ['‖', '‖'], array: ['', ''], cases: ['{', ''], dcases: ['{', ''], rcases: ['', '}'],
  };
  const LINES_ENVS = /^(aligned|align\*?|alignat\*?|gathered|gather\*?|split|multline\*?)$/; // rows of equations
  const BB = { N: 'ℕ', Z: 'ℤ', Q: 'ℚ', R: 'ℝ', C: 'ℂ', P: 'ℙ', H: 'ℍ' };
  const SPACES = { ',': ' ', ':': ' ', '>': ' ', ';': ' ', ' ': ' ', '!': '', quad: ' ', qquad: '  ', enspace: ' ', thinspace: ' ' };
  const DELIM = { '(': '(', ')': ')', '[': '[', ']': ']', '|': '|', '.': '', '\\{': '{', '\\}': '}', '\\|': '‖',
    '\\langle': '⟨', '\\rangle': '⟩', '\\lfloor': '⌊', '\\rfloor': '⌋', '\\lceil': '⌈', '\\rceil': '⌉', '\\vert': '|', '\\Vert': '‖',
    '\\lbrace': '{', '\\rbrace': '}', '<': '⟨', '>': '⟩' };

  function tokenize(s) {
    const t = [];
    for (let i = 0; i < s.length;) {
      const c = s[i];
      if (c === '\\') {
        const m = /^\\([a-zA-Z]+|.)/.exec(s.slice(i));
        if (!m) { i++; continue; }
        t.push('\\' + m[1]); i += m[0].length;
        // A space after a command name only ends the name.
        if (/[a-zA-Z]$/.test(m[1])) while (s[i] === ' ') i++;
      } else if (/\s/.test(c)) {
        while (/\s/.test(s[i] || '')) i++;
        t.push(' '); // kept for \text{…}; math skips it
      }
      else { const cp = String.fromCodePoint(s.codePointAt(i)); t.push(cp); i += cp.length; }
    }
    return t;
  }

  // An atom: { kind: 'run', text, sty } | { kind: 'xml', xml } | { kind: 'nary', chr, sub, sup }
  //          | { kind: 'func', name (xml) } ; rel: true for relation symbols.
  const run = (text, sty, extra) => Object.assign({ kind: 'run', text, sty: sty || '' }, extra);
  const xml = (x, extra) => Object.assign({ kind: 'xml', xml: x }, extra);

  function runXml(text, sty) {
    if (!text) return '';
    const pr = sty === 'nor' ? '<m:rPr><m:nor/></m:rPr><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri"/></w:rPr>'
      : sty ? '<m:rPr><m:sty m:val="' + sty + '"/></m:rPr>' : '';
    return '<m:r>' + pr + '<m:t xml:space="preserve">' + xesc(text) + '</m:t></m:r>';
  }

  class Parser {
    constructor(latex) { this.t = tokenize(latex); this.i = 0; }
    skip() { while (this.t[this.i] === ' ') this.i++; }
    peek() { this.skip(); return this.t[this.i]; }
    next() { this.skip(); return this.t[this.i++]; }
    more() { return this.peek() !== undefined; }

    // Reads one argument: {group} or a single token (without scripts:
    // in x^2_1 the 2 doesn't take the _1). Returns OMML.
    arg() {
      const tok = this.peek();
      if (tok === undefined) return '';
      if (tok === '{') { this.next(); return this.row('}'); }
      const a = this.item(true);
      return a ? this.finish([a]) : '';
    }
    // Optional [..] argument, as OMML, or null.
    optArg() {
      if (this.peek() !== '[') return null;
      this.next();
      return this.row(']');
    }
    // Raw text of a {group}, for \text.
    rawGroup() {
      if (this.peek() !== '{') return this.next() || '';
      this.next();
      let depth = 0, out = '';
      while (this.i < this.t.length) {
        const tok = this.t[this.i++]; // spaces count here
        if (tok === '{') depth++;
        else if (tok === '}') { if (!depth--) break; }
        out += tok === '\\ ' ? ' ' : /^\\[^a-zA-Z]$/.test(tok) ? tok.slice(1) : tok.startsWith('\\') ? tok + ' ' : tok;
      }
      return out;
    }
    row(end) {
      const atoms = [];
      while (this.more() && this.peek() !== end) atoms.push(...this.atoms());
      if (end !== undefined && this.peek() === end) this.next();
      return this.finish(atoms);
    }

    // Reads the next item (with its ^ and _) and returns atoms.
    atoms() {
      let base = this.item(false);
      if (!base) return [];
      // Scripts
      let sub = null, sup = null;
      while (this.peek() === '^' || this.peek() === '_') {
        const op = this.next();
        const a = this.arg();
        if (op === '^') sup = a; else sub = a;
      }
      if (sub === null && sup === null) return [base];
      if (base.kind === 'nary') { base.sub = sub; base.sup = sup; return [base]; }
      if (base.kind === 'func') {
        if (sub !== null && base.limits) {
          base.name = '<m:limLow><m:e>' + base.name + '</m:e><m:lim>' + sub + '</m:lim></m:limLow>';
          sub = null;
        }
        if (sub !== null || sup !== null) base.name = scripts(base.name, sub, sup);
        return [base];
      }
      const b = base.kind === 'run' ? runXml(base.text, base.sty) : base.xml;
      return [xml(scripts(b, sub, sup))];
    }

    item(single) {
      if (single && (this.peek() === '}' || this.peek() === ']')) return null; // belongs to the outer group
      const tok = this.next();
      if (tok === undefined) return null;
      if (tok === '{') return xml(this.row('}'));
      if (tok === '}' || tok === ']') return run(tok); // stray closer
      if (tok === '^' || tok === '_') { this.i--; return xml(''); } // script with no base
      if (tok === "'") return run('′');
      if (tok === '~') return run(' ');
      if (REL_CHARS.has(tok)) return run(tok, '', { rel: true });
      if (!tok.startsWith('\\')) return run(tok);

      const name = tok.slice(1);
      if (name in SPACES) return run(SPACES[name]);
      if (name in SYM) return run(SYM[name], /^[A-Z]/.test(name) ? 'p' : ''); // capital Greek stays upright, as in LaTeX
      if (name in REL) return run(REL[name], '', { rel: true });
      if (name === 'not') { const n = this.item(true); return run((n && n.text ? n.text : '') + '̸', '', { rel: true }); }
      if (name in NARY) return { kind: 'nary', chr: NARY[name], int: /int/.test(name), sub: null, sup: null };
      if (FUNCS.has(name)) return { kind: 'func', name: runXml(name, 'p'), limits: LIMIT_FUNCS.has(name) };
      if (name === 'operatorname') return { kind: 'func', name: runXml(this.rawGroup(), 'p'), limits: false };
      switch (name) {
        case 'frac': case 'dfrac': case 'tfrac': case 'cfrac': {
          const num = this.arg(), den = this.arg();
          return xml('<m:f><m:num>' + num + '</m:num><m:den>' + den + '</m:den></m:f>');
        }
        case 'binom': case 'dbinom': case 'tbinom': {
          const n = this.arg(), k = this.arg();
          return xml(delim('(', ')', '<m:f><m:fPr><m:type m:val="noBar"/></m:fPr><m:num>' + n + '</m:num><m:den>' + k + '</m:den></m:f>'));
        }
        case 'sqrt': {
          const deg = this.optArg();
          const e = this.arg();
          return xml(deg === null || deg === ''
            ? '<m:rad><m:radPr><m:degHide m:val="1"/></m:radPr><m:deg/><m:e>' + e + '</m:e></m:rad>'
            : '<m:rad><m:deg>' + deg + '</m:deg><m:e>' + e + '</m:e></m:rad>');
        }
        case 'nthroot': {
          const deg = this.arg(), e = this.arg();
          return xml('<m:rad><m:deg>' + deg + '</m:deg><m:e>' + e + '</m:e></m:rad>');
        }
        case 'left': {
          const open = this.delimTok();
          const body = [];
          while (this.more() && this.peek() !== '\\right') body.push(...this.atoms());
          this.next();
          const close = this.delimTok();
          return xml(delim(open, close, this.finish(body)));
        }
        case 'right': this.delimTok(); return xml('');
        case 'big': case 'Big': case 'bigg': case 'Bigg': case 'bigl': case 'bigr': case 'Bigl': case 'Bigr':
          return run(DELIM[this.next()] || '');
        case 'overline': case 'bar': if (name === 'overline' || this.peek() === '{') {
          return xml('<m:bar><m:barPr><m:pos m:val="top"/></m:barPr><m:e>' + this.arg() + '</m:e></m:bar>');
        } break;
        case 'underline':
          return xml('<m:bar><m:barPr><m:pos m:val="bot"/></m:barPr><m:e>' + this.arg() + '</m:e></m:bar>');
        case 'overrightarrow':
          return xml('<m:groupChr><m:groupChrPr><m:chr m:val="→"/><m:pos m:val="top"/><m:vertJc m:val="bot"/></m:groupChrPr><m:e>' + this.arg() + '</m:e></m:groupChr>');
        case 'text': case 'textrm': case 'textnormal': case 'mbox': case 'textit': case 'textbf':
          return run(this.rawGroup(), 'nor');
        case 'mathrm': case 'rm': case 'mathup': return run(this.rawGroup(), 'p');
        case 'mathbf': case 'bf': case 'boldsymbol': return run(this.rawGroup(), name === 'boldsymbol' ? 'bi' : 'b');
        case 'mathit': return run(this.rawGroup(), 'i');
        case 'mathbb': case 'Bbb': { const s = this.rawGroup(); return run(s.split('').map(c => BB[c] || c).join('')); }
        case 'N': case 'Z': case 'Q': case 'R': case 'C': case 'P': case 'H': return run(BB[name]);
        case 'displaystyle': case 'textstyle': case 'scriptstyle': case 'limits': case 'nolimits': case 'nonumber': case 'notag':
          return xml('');
        case 'label': this.rawGroup(); return xml('');
        case 'mathcal': case 'mathscr': case 'mathfrak':
          return run(window.LatexFix ? LatexFix.styleLetters(name, this.rawGroup()) : this.rawGroup());
        case 'boxed': case 'fbox':
          return xml('<m:borderBox><m:e>' + this.arg() + '</m:e></m:borderBox>');
        case 'overset': case 'stackrel': case 'underset': {
          const a = this.arg(), b = this.arg();
          const tag = name === 'underset' ? 'limLow' : 'limUpp';
          return xml('<m:' + tag + '><m:e>' + b + '</m:e><m:lim>' + a + '</m:lim></m:' + tag + '>');
        }
        case 'overbrace': case 'underbrace': {
          const top = name === 'overbrace';
          return xml('<m:groupChr><m:groupChrPr><m:chr m:val="' + (top ? '⏞' : '⏟') + '"/><m:pos m:val="' + (top ? 'top' : 'bot') +
            '"/><m:vertJc m:val="' + (top ? 'bot' : 'top') + '"/></m:groupChrPr><m:e>' + this.arg() + '</m:e></m:groupChr>');
        }
        case 'color': this.rawGroup(); return xml('');
        case 'textcolor': this.rawGroup(); return xml(this.arg());
        case 'bmod': case 'mod': return run(' mod ', 'p');
        case 'pmod': return xml(runXml(' (mod ', 'p') + this.arg() + runXml(')', 'p'));
        case 'begin': return xml(this.environment(this.rawGroup().trim()));
        case 'end': this.rawGroup(); return xml('');
        case '\\': return run(' ');
      }
      if (name in ACCENT) {
        return xml('<m:acc><m:accPr><m:chr m:val="' + ACCENT[name] + '"/></m:accPr><m:e>' + this.arg() + '</m:e></m:acc>');
      }
      if (name.length === 1) return run(name);       // \X → X
      return run(name, 'p');                          // unknown command: keep its name, upright
    }

    // \begin{env} … \end{env}: matrices, cases and rows of equations.
    environment(env) {
      // The tokens up to the matching \end{env}, split into rows (\\) and cells (&).
      const rows = [[[]]];
      let depth = 0;
      while (this.i < this.t.length) {
        const tok = this.t[this.i++];
        if (tok === '\\begin') depth++;
        if (tok === '\\end') {
          if (depth === 0) { this.rawGroup(); break; }
          depth--;
        }
        const row = rows[rows.length - 1];
        if (depth === 0 && tok === '\\\\') rows.push([[]]);
        else if (depth === 0 && tok === '&') row.push([]);
        else row[row.length - 1].push(tok);
      }
      if (env === 'array' || /^alignat/.test(env)) {  // column spec {cc} / {2}
        const first = rows[0][0];
        let k = 0;
        while (first[k] === ' ') k++;
        if (first[k] === '{') { const close = first.indexOf('}', k); first.splice(0, close + 1); }
      }
      const cell = toks => { const p = new Parser(''); p.t = toks.filter(t => t !== '\\hline'); let b = ''; while (p.more()) b += p.row(undefined); return b; };
      const filled = rows.filter((r, k) => k < rows.length - 1 || r.some(c => c.some(t => t !== ' ')));
      if (/^equation\*?$/.test(env)) return filled.map(r => r.map(cell).join('')).join('');
      if (LINES_ENVS.test(env) || /cases/.test(env)) {
        // cases: a gap between value and condition; aligned rows: the & just marks the alignment point.
        const gap = /cases/.test(env) ? runXml(' ') : '';
        const arr = '<m:eqArr>' + filled.map(r => '<m:e>' + r.map(cell).join(gap) + '</m:e>').join('') + '</m:eqArr>';
        const d = ENVS[env];
        return d ? delim(d[0], d[1], arr) : arr;
      }
      const d = ENVS[env] || ['', ''];
      const cols = Math.max(1, ...filled.map(r => r.length));
      const m = '<m:m><m:mPr><m:mcs><m:mc><m:mcPr><m:count m:val="' + cols + '"/><m:mcJc m:val="center"/></m:mcPr></m:mc></m:mcs></m:mPr>' +
        filled.map(r => '<m:mr>' + Array.from({ length: cols }, (_, c) => '<m:e>' + cell(r[c] || []) + '</m:e>').join('') + '</m:mr>').join('') + '</m:m>';
      return d[0] || d[1] ? delim(d[0], d[1], m) : m;
    }

    delimTok() {
      const tok = this.next();
      return tok in DELIM ? DELIM[tok] : (tok || '');
    }

    // Atoms → OMML. Merges neighbouring runs, and gives sums/integrals and
    // functions their argument (the rest of the term).
    finish(atoms) {
      let out = '';
      let buf = '', bufSty = null;
      const flush = () => { if (buf) out += runXml(buf, bufSty); buf = ''; bufSty = null; };
      for (let k = 0; k < atoms.length; k++) {
        const a = atoms[k];
        if (a.kind === 'run') {
          if (bufSty !== null && bufSty !== a.sty) flush();
          buf += a.text; bufSty = a.sty;
          continue;
        }
        flush();
        if (a.kind === 'xml') out += a.xml;
        else if (a.kind === 'nary') {
          // The body: everything up to the next relation (=, <, ≤ …).
          let j = k + 1;
          while (j < atoms.length && !atoms[j].rel) j++;
          const body = this.finish(atoms.slice(k + 1, j));
          k = j - 1;
          out += '<m:nary><m:naryPr><m:chr m:val="' + a.chr + '"/>' +
            '<m:limLoc m:val="' + (a.int ? 'subSup' : 'undOvr') + '"/>' +
            (a.sub === null ? '<m:subHide m:val="1"/>' : '') + (a.sup === null ? '<m:supHide m:val="1"/>' : '') +
            '</m:naryPr><m:sub>' + (a.sub || '') + '</m:sub><m:sup>' + (a.sup || '') + '</m:sup><m:e>' + body + '</m:e></m:nary>';
        } else if (a.kind === 'func') {
          // sin x, \lim_{x\to0} f(x): the next item is the argument.
          let arg = '';
          const n = atoms[k + 1];
          if (n && !n.rel) { arg = this.finish([n]); k++; }
          out += '<m:func><m:fName>' + a.name + '</m:fName><m:e>' + arg + '</m:e></m:func>';
        }
      }
      flush();
      return out;
    }
  }

  function scripts(base, sub, sup) {
    if (sub !== null && sup !== null) return '<m:sSubSup><m:e>' + base + '</m:e><m:sub>' + sub + '</m:sub><m:sup>' + sup + '</m:sup></m:sSubSup>';
    if (sup !== null) return '<m:sSup><m:e>' + base + '</m:e><m:sup>' + sup + '</m:sup></m:sSup>';
    return '<m:sSub><m:e>' + base + '</m:e><m:sub>' + sub + '</m:sub></m:sSub>';
  }
  function delim(open, close, body) {
    return '<m:d><m:dPr><m:begChr m:val="' + xesc(open) + '"/><m:endChr m:val="' + xesc(close) + '"/></m:dPr><m:e>' + body + '</m:e></m:d>';
  }

  function latexToOmml(latex) {
    try {
      const p = new Parser(latex);
      let body = '';
      while (p.more()) body += p.row(undefined);
      return '<m:oMath>' + body + '</m:oMath>';
    } catch (e) {
      console.warn('Equation could not be converted for Word', latex, e);
      return '<m:oMath>' + runXml(latex, 'p') + '</m:oMath>';
    }
  }

  // ======================================================================
  // Document → WordprocessingML
  // ======================================================================

  const PAGE_W = 11906, PAGE_H = 16838;        // A4 in twentieths of a point
  const MARGIN_TB = 1440, MARGIN_LR = 1200;     // 72px and 80px, like the page on screen and in print
  const TEXT_W_PX = (PAGE_W - 2 * MARGIN_LR) / 15; // 15 twips per pixel
  const EMU = 9525;                             // per pixel

  function build(root, title) {
    const media = [];   // { name, bytes, ext }
    const nums = [];    // numbering instances: { abstract }
    const body = [];

    // ----- inline content -----
    function runsOf(nodes, fmt) {
      let out = '';
      for (const n of nodes) out += inlineNode(n, fmt);
      return out;
    }
    function rPr(fmt) {
      let s = '';
      if (fmt.b) s += '<w:b/>';
      if (fmt.i) s += '<w:i/>';
      if (fmt.u) s += '<w:u w:val="single"/>';
      if (fmt.sz) s += '<w:sz w:val="' + Math.round(fmt.sz * 2) + '"/><w:szCs w:val="' + Math.round(fmt.sz * 2) + '"/>';
      return s ? '<w:rPr>' + s + '</w:rPr>' : '';
    }
    function inlineNode(n, fmt) {
      if (n.nodeType === 3) {
        const t = F.cleanText(n.nodeValue);
        return t ? '<w:r>' + rPr(fmt) + '<w:t xml:space="preserve">' + xesc(t) + '</w:t></w:r>' : '';
      }
      if (n.nodeType !== 1) return '';
      if (n.classList && n.classList.contains('eq')) {
        const l = (n.getAttribute('data-latex') || '').trim();
        return l ? latexToOmml(l) : '';
      }
      if (n.tagName === 'BR') return '<w:r><w:br/></w:r>';
      if (n.tagName === 'IMG') return image(n, fmt);
      const f = Object.assign({}, fmt);
      switch (n.tagName) {
        case 'B': case 'STRONG': f.b = true; break;
        case 'I': case 'EM': f.i = true; break;
        case 'U': f.u = true; break;
        case 'SPAN': { const pt = F.sizeOf(n); if (pt) f.sz = pt; break; }
      }
      return runsOf(Array.from(n.childNodes), f);
    }

    function image(img, fmt) {
      const pic = pictureBytes(img);
      if (!pic) return '<w:r>' + rPr(fmt) + '<w:t>[image]</w:t></w:r>';
      const id = media.length + 1;
      const name = 'image' + id + '.' + pic.ext;
      media.push({ name, bytes: pic.bytes, ext: pic.ext });
      let w = parseFloat(F.imgWidth(img)) || pic.w;
      let h = pic.w ? w * pic.h / pic.w : w;
      if (w > TEXT_W_PX) { h = h * TEXT_W_PX / w; w = TEXT_W_PX; }
      const cx = Math.round(w * EMU), cy = Math.round(h * EMU);
      return '<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0">' +
        '<wp:extent cx="' + cx + '" cy="' + cy + '"/><wp:docPr id="' + id + '" name="Picture ' + id + '"/>' +
        '<wp:cNvGraphicFramePr><a:graphicFrameLocks noChangeAspect="1"/></wp:cNvGraphicFramePr>' +
        '<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">' +
        '<pic:pic><pic:nvPicPr><pic:cNvPr id="' + id + '" name="' + name + '"/><pic:cNvPicPr/></pic:nvPicPr>' +
        '<pic:blipFill><a:blip r:embed="rImg' + id + '"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>' +
        '<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="' + cx + '" cy="' + cy + '"/></a:xfrm>' +
        '<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic>' +
        '</a:graphicData></a:graphic></wp:inline></w:drawing></w:r>';
    }

    // A paragraph with only spaces in it (e.g. line breaks between blocks) is left out.
    const hasContent = nodes => nodes.some(n => n.nodeType === 1 || (n.nodeType === 3 && F.cleanText(n.nodeValue).trim()));

    // ----- blocks -----
    const para = (pPr, content) => '<w:p>' + (pPr ? '<w:pPr>' + pPr + '</w:pPr>' : '') + content + '</w:p>';
    let listKey = null, listNums = {};
    for (const b of F.blocks(root)) {
      if (b.type !== 'li') { listKey = null; listNums = {}; }
      if (b.type === 'hr') {
        body.push(para('<w:pBdr><w:bottom w:val="single" w:sz="8" w:space="1" w:color="000000"/></w:pBdr>', ''));
        continue;
      }
      const content = runsOf(b.nodes, {});
      if (b.type === 'h') { body.push(para('<w:pStyle w:val="Heading' + b.level + '"/>', content)); continue; }
      if (b.type === 'li') {
        // Each separate list gets its own numbering, so numbered lists start at 1.
        const k = b.ordered ? 'ol' : 'ul';
        if (!listNums[k]) { nums.push({ abstract: b.ordered ? 1 : 0 }); listNums[k] = nums.length; }
        body.push(para('<w:pStyle w:val="ListParagraph"/><w:numPr><w:ilvl w:val="' + Math.min(8, b.depth) +
          '"/><w:numId w:val="' + listNums[k] + '"/></w:numPr>', content));
        continue;
      }
      if (!content || !hasContent(b.nodes)) continue;
      // An equation on a line of its own: Word would centre it; keep it on the left, as in the editor.
      const only = /^<m:oMath>[\s\S]*<\/m:oMath>$/.test(content) && content.indexOf('<m:oMath>', 1) < 0;
      body.push(para('', only ? '<m:oMathPara><m:oMathParaPr><m:jc m:val="left"/></m:oMathParaPr>' + content + '</m:oMathPara>' : content));
    }
    if (!body.length) body.push('<w:p/>');

    const documentXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
      '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"' +
      ' xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math"' +
      ' xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"' +
      ' xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"' +
      ' xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"' +
      ' xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">' +
      '<w:body>' + body.join('') +
      '<w:sectPr><w:pgSz w:w="' + PAGE_W + '" w:h="' + PAGE_H + '"/>' +
      '<w:pgMar w:top="' + MARGIN_TB + '" w:right="' + MARGIN_LR + '" w:bottom="' + MARGIN_TB + '" w:left="' + MARGIN_LR +
      '" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>';

    const files = [
      ['[Content_Types].xml', contentTypes(media)],
      ['_rels/.rels', ROOT_RELS],
      ['docProps/core.xml', coreXml(title)],
      ['word/document.xml', documentXml],
      ['word/styles.xml', STYLES],
      ['word/numbering.xml', numberingXml(nums)],
      ['word/_rels/document.xml.rels', docRels(media)],
    ];
    const enc = new TextEncoder();
    const entries = files.map(([name, text]) => ({ name, bytes: enc.encode(text) }));
    media.forEach(m => entries.push({ name: 'word/media/' + m.name, bytes: m.bytes }));
    return new Blob([zip(entries)], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
  }

  // Picture → bytes. Word reads PNG, JPEG and GIF; others are redrawn as PNG.
  function pictureBytes(img) {
    const src = img.getAttribute('src') || '';
    const w = img.naturalWidth, h = img.naturalHeight;
    let m = /^data:image\/(png|jpe?g|gif);base64,(.*)$/is.exec(src);
    if (!m && w && h) {
      try {
        const c = document.createElement('canvas');
        c.width = w; c.height = h;
        c.getContext('2d').drawImage(img, 0, 0);
        m = /^data:image\/(png);base64,(.*)$/is.exec(c.toDataURL('image/png'));
      } catch (e) { m = null; } // a picture from another website can't be read
    }
    if (!m) return null;
    const bin = atob(m[2].replace(/\s+/g, ''));
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return { bytes, ext: m[1].toLowerCase() === 'jpg' ? 'jpeg' : m[1].toLowerCase(), w: w || 300, h: h || 200 };
  }

  // ----- the fixed parts of the file -----
  const ROOT_RELS = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>' +
    '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>' +
    '</Relationships>';

  function contentTypes(media) {
    const exts = [...new Set(media.map(m => m.ext))];
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
      '<Default Extension="xml" ContentType="application/xml"/>' +
      exts.map(e => '<Default Extension="' + e + '" ContentType="image/' + e + '"/>').join('') +
      '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
      '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>' +
      '<Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/>' +
      '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>' +
      '</Types>';
  }

  function docRels(media) {
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
      '<Relationship Id="rIdNumbering" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering" Target="numbering.xml"/>' +
      media.map((m, i) => '<Relationship Id="rImg' + (i + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/' + m.name + '"/>').join('') +
      '</Relationships>';
  }

  function coreXml(title) {
    const now = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
      '<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties"' +
      ' xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/"' +
      ' xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">' +
      '<dc:title>' + xesc(title || '') + '</dc:title><dc:creator>Math Editor</dc:creator>' +
      '<dcterms:created xsi:type="dcterms:W3CDTF">' + now + '</dcterms:created>' +
      '<dcterms:modified xsi:type="dcterms:W3CDTF">' + now + '</dcterms:modified>' +
      '</cp:coreProperties>';
  }

  // Calibri 12 pt like the editor; headings 20 / 16 / 14 pt.
  const heading = (n, pt, before) =>
    '<w:style w:type="paragraph" w:styleId="Heading' + n + '"><w:name w:val="heading ' + n + '"/><w:basedOn w:val="Normal"/>' +
    '<w:next w:val="Normal"/><w:uiPriority w:val="9"/><w:qFormat/><w:pPr><w:keepNext/><w:spacing w:before="' + before + '" w:after="80"/>' +
    '<w:outlineLvl w:val="' + (n - 1) + '"/></w:pPr><w:rPr><w:b/><w:sz w:val="' + pt * 2 + '"/><w:szCs w:val="' + pt * 2 + '"/></w:rPr></w:style>';
  const STYLES = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
    '<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
    '<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:eastAsia="Calibri" w:cs="Calibri"/>' +
    '<w:sz w:val="24"/><w:szCs w:val="24"/><w:lang w:val="en-US"/></w:rPr></w:rPrDefault>' +
    '<w:pPrDefault><w:pPr><w:spacing w:after="140" w:line="300" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>' +
    '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>' +
    heading(1, 20, 120) + heading(2, 16, 240) + heading(3, 14, 240) +
    '<w:style w:type="paragraph" w:styleId="ListParagraph"><w:name w:val="List Paragraph"/><w:basedOn w:val="Normal"/>' +
    '<w:uiPriority w:val="34"/><w:qFormat/><w:pPr><w:spacing w:after="40"/><w:contextualSpacing/></w:pPr></w:style>' +
    '</w:styles>';

  function numberingXml(nums) {
    const BUL = ['•', '◦', '▪'];
    const ORD = ['decimal', 'lowerLetter', 'lowerRoman'];
    const lvls = ordered => Array.from({ length: 9 }, (_, l) =>
      '<w:lvl w:ilvl="' + l + '"><w:start w:val="1"/><w:numFmt w:val="' + (ordered ? ORD[l % 3] : 'bullet') + '"/>' +
      '<w:lvlText w:val="' + (ordered ? '%' + (l + 1) + '.' : BUL[l % 3]) + '"/><w:lvlJc w:val="left"/>' +
      '<w:pPr><w:ind w:left="' + 720 * (l + 1) + '" w:hanging="360"/></w:pPr>' +
      (ordered ? '' : '<w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri"/></w:rPr>') + '</w:lvl>').join('');
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
      '<w:numbering xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
      '<w:abstractNum w:abstractNumId="0"><w:multiLevelType w:val="hybridMultilevel"/>' + lvls(false) + '</w:abstractNum>' +
      '<w:abstractNum w:abstractNumId="1"><w:multiLevelType w:val="hybridMultilevel"/>' + lvls(true) + '</w:abstractNum>' +
      nums.map((n, i) => '<w:num w:numId="' + (i + 1) + '"><w:abstractNumId w:val="' + n.abstract + '"/>' +
        (n.abstract === 1 ? '<w:lvlOverride w:ilvl="0"><w:startOverride w:val="1"/></w:lvlOverride>' : '') + '</w:num>').join('') +
      '</w:numbering>';
  }

  // ======================================================================
  // Zip (stored, no compression)
  // ======================================================================
  const CRC_TABLE = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
      t[n] = c >>> 0;
    }
    return t;
  })();
  function crc32(bytes) {
    let c = 0xFFFFFFFF;
    for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
  }

  function zip(entries) {
    const enc = new TextEncoder();
    const d = new Date();
    const time = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
    const date = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
    const parts = [], central = [];
    let offset = 0;
    for (const e of entries) {
      const name = enc.encode(e.name);
      const crc = crc32(e.bytes), size = e.bytes.length;
      const local = new DataView(new ArrayBuffer(30));
      local.setUint32(0, 0x04034b50, true);
      local.setUint16(4, 20, true);
      local.setUint16(6, 0x0800, true);    // names are UTF-8
      local.setUint16(8, 0, true);         // stored
      local.setUint16(10, time, true);
      local.setUint16(12, date, true);
      local.setUint32(14, crc, true);
      local.setUint32(18, size, true);
      local.setUint32(22, size, true);
      local.setUint16(26, name.length, true);
      local.setUint16(28, 0, true);
      parts.push(new Uint8Array(local.buffer), name, e.bytes);

      const c = new DataView(new ArrayBuffer(46));
      c.setUint32(0, 0x02014b50, true);
      c.setUint16(4, 20, true);
      c.setUint16(6, 20, true);
      c.setUint16(8, 0x0800, true);
      c.setUint16(10, 0, true);
      c.setUint16(12, time, true);
      c.setUint16(14, date, true);
      c.setUint32(16, crc, true);
      c.setUint32(20, size, true);
      c.setUint32(24, size, true);
      c.setUint16(28, name.length, true);
      c.setUint32(42, offset, true);
      central.push(new Uint8Array(c.buffer), name);
      offset += 30 + name.length + size;
    }
    const centralSize = central.reduce((s, p) => s + p.length, 0);
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true);
    end.setUint16(8, entries.length, true);
    end.setUint16(10, entries.length, true);
    end.setUint32(12, centralSize, true);
    end.setUint32(16, offset, true);
    const all = [...parts, ...central, new Uint8Array(end.buffer)];
    const out = new Uint8Array(all.reduce((s, p) => s + p.length, 0));
    let pos = 0;
    for (const p of all) { out.set(p, pos); pos += p.length; }
    return out;
  }

  window.Docx = { build, latexToOmml, zip, crc32 };
})();
