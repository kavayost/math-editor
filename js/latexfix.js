/*
 * Lets the equation editor show (and paste) LaTeX that MathQuill can't read.
 *
 * MathQuill knows only part of LaTeX, and when one command in a piece of LaTeX
 * is unknown it shows nothing at all. toMQ() rewrites LaTeX before MathQuill
 * sees it:
 *   - things MathQuill knows under another name are renamed (\mathbb{R} → \R,
 *     \tfrac → \frac, \boldsymbol → \mathbf …);
 *   - everything else (\mathcal{L}, \dot{q}, \, thin spaces, \left. … \right|,
 *     matrices, cases, aligned …) becomes an "embed": a finished piece of the
 *     equation that can't be edited inside, but is drawn properly and gives back
 *     exactly the original LaTeX. So the stored LaTeX never changes.
 *   - anything still unknown is shown as its LaTeX code in a dashed box.
 */
(function () {
  'use strict';

  const MQ = MathQuill.getInterface(2);
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  // ---------- embeds ----------
  const REG = [];           // id → { html, latex, text }
  const byKey = new Map();  // html + latex → id, so the same piece reuses its id
  MQ.registerEmbed('eqx', id => {
    const e = REG[+id] || { html: '<span class="eqx"></span>', latex: '', text: '' };
    return { htmlString: e.html, text: () => e.text, latex: () => e.latex };
  });
  function embed(latex, html, text) {
    // A command name at the end must not run into the next letter (\bmod n, not \bmodn).
    if (/\\[a-zA-Z]+$/.test(latex)) latex += ' ';
    const key = html + '\u0000' + latex;
    let id = byKey.get(key);
    if (id === undefined) { id = REG.length; REG.push({ html, latex, text: text || latex }); byKey.set(key, id); }
    return '\\embed{eqx}[' + id + ']';
  }
  const rawBox = latex => embed(latex, '<span class="eqx eqx-raw" title="MathQuill can\'t draw this, but the LaTeX is kept">' + esc(latex) + '</span>');

  // ---------- an off-screen MathQuill, for testing and drawing pieces ----------
  let stage = null, probe = null;
  function getStage() {
    if (!stage) {
      stage = document.createElement('div');
      stage.setAttribute('aria-hidden', 'true');
      stage.style.cssText = 'position:absolute;left:-9999px;top:0;visibility:hidden;';
      document.body.appendChild(stage);
    }
    return stage;
  }
  function accepts(latex) {
    if (!probe) { const s = document.createElement('span'); getStage().appendChild(s); probe = MQ.MathField(s); }
    probe.latex('');
    try { probe.latex(latex); } catch (e) { return false; }
    return probe.latex() !== '';
  }
  const known = new Map(); // command name → MathQuill knows it
  function knowsCommand(name) {
    // With 0, 1 or 2 arguments (\pi, \sqrt{x}, \frac{x}{x}), or an optional one (\sqrt[3]{x}).
    if (!known.has(name)) known.set(name, ['', '{x}', '{x}{x}', '[x]{x}'].some(a => accepts('\\' + name + a)));
    return known.get(name);
  }
  // LaTeX → the HTML MathQuill draws for it (used inside embeds).
  function mathHtml(latex) {
    const s = document.createElement('span');
    s.textContent = prepare(latex);
    getStage().appendChild(s);
    let html = '';
    try {
      MQ.StaticMath(s);
      const root = s.querySelector('.mq-root-block');
      html = root ? root.innerHTML : esc(latex);
    } catch (e) { html = esc(latex); }
    s.remove();
    return '<span class="eqx-math">' + html.replace(/ mathquill-(command|block)-id="\d+"/g, '') + '</span>';
  }

  // ---------- reading LaTeX ----------
  // From position i (at "{"), the group's content and the position after it.
  function readGroup(s, i) {
    let depth = 0;
    for (let j = i; j < s.length; j++) {
      if (s[j] === '\\') { j++; continue; }
      if (s[j] === '{') depth++;
      else if (s[j] === '}' && --depth === 0) return { body: s.slice(i + 1, j), end: j + 1 };
    }
    return { body: s.slice(i + 1), end: s.length };
  }
  const skipSpace = (s, i) => { while (s[i] === ' ' || s[i] === '\n' || s[i] === '\t') i++; return i; };
  // One argument: {group}, \command or a single character.
  function readArg(s, i) {
    i = skipSpace(s, i);
    if (s[i] === '{') return readGroup(s, i);
    if (s[i] === '\\') { const m = /^\\([a-zA-Z]+|.)/.exec(s.slice(i)); return { body: m ? m[0] : '\\', end: i + (m ? m[0].length : 1) }; }
    return { body: s[i] || '', end: Math.min(s.length, i + 1) };
  }
  function readOpt(s, i) {
    const k = skipSpace(s, i);
    if (s[k] !== '[') return null;
    let depth = 0;
    for (let j = k; j < s.length; j++) {
      if (s[j] === '{') depth++;
      else if (s[j] === '}') depth--;
      else if (s[j] === ']' && depth === 0) return { body: s.slice(k + 1, j), end: j + 1 };
    }
    return null;
  }
  // A delimiter after \left or \right: "(", "\{", "\langle", "." …
  function readDelim(s, i) {
    i = skipSpace(s, i);
    const m = /^\\([a-zA-Z]+|.)/.exec(s.slice(i));
    if (m) return { d: m[0], end: i + m[0].length };
    return { d: s[i] || '.', end: Math.min(s.length, i + 1) };
  }
  // Splits at a separator (& or \\) that is not inside {…} or \begin…\end.
  function splitTop(s, sep) {
    const parts = [];
    let depth = 0, env = 0, last = 0;
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (c === '\\') {
        if (s.startsWith('\\begin{', i)) env++;
        else if (s.startsWith('\\end{', i)) env--;
        else if (sep === '\\\\' && s[i + 1] === '\\' && !depth && !env) { parts.push(s.slice(last, i)); last = i + 2; }
        i++;
        continue;
      }
      if (c === '{') depth++;
      else if (c === '}') depth--;
      else if (sep === '&' && c === '&' && !depth && !env) { parts.push(s.slice(last, i)); last = i + 1; }
    }
    parts.push(s.slice(last));
    return parts;
  }

  // ---------- symbol tables ----------
  const letters = (base, ex) => c => {
    if (ex && ex[c]) return ex[c];
    const up = c >= 'A' && c <= 'Z', low = c >= 'a' && c <= 'z';
    if (!up && !low) return c;
    return String.fromCodePoint(base + (up ? c.charCodeAt(0) - 65 : 26 + c.charCodeAt(0) - 97));
  };
  const STYLES = {
    mathcal: letters(0x1D49C, { B: 'ℬ', E: 'ℰ', F: 'ℱ', H: 'ℋ', I: 'ℐ', L: 'ℒ', M: 'ℳ', R: 'ℛ', e: 'ℯ', g: 'ℊ', o: 'ℴ' }),
    mathfrak: letters(0x1D504, { C: 'ℭ', H: 'ℌ', I: 'ℑ', R: 'ℜ', Z: 'ℨ' }),
    mathbb: letters(0x1D538, { C: 'ℂ', H: 'ℍ', N: 'ℕ', P: 'ℙ', Q: 'ℚ', R: 'ℝ', Z: 'ℤ' }),
  };
  STYLES.mathscr = STYLES.mathcal;
  STYLES.symcal = STYLES.mathcal;
  const MQ_BB = new Set(['N', 'Z', 'Q', 'R', 'C', 'P', 'H']); // MathQuill has \R, \N …
  const RENAME = { tfrac: 'frac', dfrac: 'frac', cfrac: 'frac', boldsymbol: 'mathbf', bm: 'mathbf', textup: 'text', textrm: 'text', emph: 'text', textit: 'text', mbox: 'text', hbox: 'text' };
  const TEXTLIKE = new Set(['text', 'textbf', 'textnormal', 'mathrm', 'operatorname', 'mathit', 'textsf', 'texttt', 'mathsf', 'mathtt']);
  const DROP = new Set(['displaystyle', 'textstyle', 'scriptstyle', 'scriptscriptstyle', 'limits', 'nolimits', 'nonumber', 'notag', 'label', 'big', 'Big', 'bigg', 'Bigg', 'bigl', 'bigr', 'Bigl', 'Bigr', 'biggl', 'biggr']);
  const ACCENTS = { dot: '˙', ddot: '¨', dddot: '⃛', hat: 'ˆ', widehat: 'ˆ', tilde: '˜', widetilde: '˜', check: 'ˇ', breve: '˘', acute: '´', grave: '`', mathring: '˚' };
  const CHARS = {
    '\\{': '{', '\\}': '}', '\\|': '‖', '\\#': '#', '\\_': '_', '\\langle': '⟨', '\\rangle': '⟩', '\\lvert': '|', '\\rvert': '|',
    '\\lVert': '‖', '\\rVert': '‖', '\\vert': '|', '\\Vert': '‖', '\\lbrace': '{', '\\rbrace': '}', '\\iint': '∬', '\\iiint': '∭',
    '\\oiint': '∯', '\\hslash': 'ℏ', '\\lnot': '¬', '\\Longleftarrow': '⟸', '\\Longleftrightarrow': '⟺', '\\longmapsto': '⟼',
    '\\nexists': '∄', '\\varpi': 'ϖ', '\\varsigma': 'ς', '\\varrho': 'ϱ', '\\digamma': 'ϝ', '\\complement': '∁', '\\therefore': '∴',
    '\\because': '∵', '\\dagger': '†', '\\ddagger': '‡', '\\models': '⊨', '\\vdash': '⊢', '\\top': '⊤', '\\bot': '⊥',
    '\\leqslant': '⩽', '\\geqslant': '⩾', '\\lesssim': '≲', '\\gtrsim': '≳', '\\nleq': '≰', '\\ngeq': '≱', '\\coloneqq': '≔',
    '\\triangleq': '≜', '\\doteq': '≐', '\\circledast': '⊛', '\\odot': '⊙', '\\oslash': '⊘', '\\otimes': '⊗', '\\oplus': '⊕',
    '\\bigotimes': '⨂', '\\bigoplus': '⨁', '\\Box': '□', '\\square': '□', '\\blacksquare': '■', '\\diamond': '⋄',
    '\\checkmark': '✓', '\\mho': '℧', '\\beth': 'ℶ', '\\gimel': 'ℷ', '\\eth': 'ð', '\\smallsetminus': '∖', '\\leftrightarrows': '⇆',
    '\\rightleftharpoons': '⇌', '\\hookrightarrow': '↪', '\\twoheadrightarrow': '↠', '\\nearrow': '↗', '\\searrow': '↘',
    '\\nwarrow': '↖', '\\swarrow': '↙', '\\updownarrow': '↕', '\\Uparrow': '⇑', '\\Downarrow': '⇓', '\\nmid': '∤',
    '\\lll': '⋘', '\\ggg': '⋙', '\\asymp': '≍', '\\bowtie': '⋈', '\\wr': '≀', '\\amalg': '⨿', '\\uplus': '⊎', '\\sqcup': '⊔',
    '\\sqcap': '⊓', '\\sqsubseteq': '⊑', '\\sqsupseteq': '⊒', '\\Subset': '⋐', '\\Supset': '⋑', '\\varsubsetneq': '⊊', '\\subsetneq': '⊊',
    '\\supsetneq': '⊋', '\\ncong': '≇', '\\nsim': '≁', '\\lceil': '⌈', '\\rceil': '⌉', '\\lfloor': '⌊', '\\rfloor': '⌋',
  };
  const SPACES = { '\\,': '\u2009', '\\>': '\u205F', '\\:': '\u205F', '\\;': '\u2004', '\\!': '', '\\enspace': '\u2002', '\\thinspace': '\u2009' };
  // Can MathQuill stretch this pair with \left … \right?
  const pairs = new Map();
  function stretchy(open, close) {
    const key = open + ' ' + close;
    if (!pairs.has(key)) pairs.set(key, open !== '.' && close !== '.' && accepts('\\left' + open + ' x\\right' + close));
    return pairs.get(key);
  }
  const DELIM_CHAR = d => d === '.' ? '' : CHARS[d] || (d.length === 1 ? d : d.replace(/^\\/, ''));

  const charEmbed = (latex, ch, cls) => embed(latex, '<span class="eqx' + (cls ? ' ' + cls : '') + '">' + esc(ch) + '</span>', ch);

  // ---------- big structures ----------
  // A tall bracket drawn as a stretched SVG, so it fits any number of rows.
  const DELIM_PATH = {
    '(': 'M8,1 Q0,50 8,99', ')': 'M2,1 Q10,50 2,99', '[': 'M8,1 H3 V99 H8', ']': 'M2,1 H7 V99 H2',
    '{': 'M9,1 Q4,1 4,8 V42 Q4,50 1,50 Q4,50 4,58 V92 Q4,99 9,99', '}': 'M1,1 Q6,1 6,8 V42 Q6,50 9,50 Q6,50 6,58 V92 Q6,99 1,99',
    '|': 'M5,1 V99', '‖': 'M3,1 V99 M7,1 V99',
  };
  const tall = ch => DELIM_PATH[ch]
    ? '<span class="eqx-delim"><svg viewBox="0 0 10 100" preserveAspectRatio="none"><path d="' + DELIM_PATH[ch] + '"/></svg></span>' : '';
  const ENVS = {
    matrix: ['', ''], smallmatrix: ['', ''], pmatrix: ['(', ')'], bmatrix: ['[', ']'], Bmatrix: ['{', '}'],
    vmatrix: ['|', '|'], Vmatrix: ['‖', '‖'], cases: ['{', ''], dcases: ['{', ''], rcases: ['', '}'], array: ['', ''],
    aligned: ['', ''], align: ['', ''], 'align*': ['', ''], alignat: ['', ''], 'alignat*': ['', ''], gathered: ['', ''], gather: ['', ''],
    'gather*': ['', ''], split: ['', ''], equation: null, 'equation*': null, multline: ['', ''], 'multline*': ['', ''],
  };
  function environment(name, body, original) {
    const delims = ENVS[name];
    if (delims === null) return toMQ(body); // equation: just its content
    if (!delims) return rawBox(original);
    if (name === 'array' || name === 'alignat' || name === 'alignat*') body = body.replace(/^\s*\{[^}]*\}/, ''); // column spec
    const rows = splitTop(body, '\\\\').map(r => r.replace(/\\hline/g, '')).filter((r, k, all) => r.trim() || k < all.length - 1);
    const cells = rows.map(r => splitTop(r, '&'));
    const cols = Math.max(1, ...cells.map(r => r.length));
    const aligned = /^(aligned|align\*?|alignat\*?|split)$/.test(name);
    const left = /cases/.test(name);
    let grid = '';
    cells.forEach(r => {
      for (let c = 0; c < cols; c++) {
        const tex = (r[c] || '').trim();
        const just = aligned ? (c % 2 ? 'left' : 'right') : left ? 'left' : /gather|multline/.test(name) ? 'center' : 'center';
        grid += '<span class="eqx-cell" style="text-align:' + just + '">' + (tex ? mathHtml(tex) : '') + '</span>';
      }
    });
    const gap = aligned ? '0' : left ? '1em' : '.8em';
    const html = '<span class="eqx eqx-mat">' + tall(delims[0]) +
      '<span class="eqx-grid" style="grid-template-columns:repeat(' + cols + ',auto);column-gap:' + gap + '">' + grid + '</span>' +
      tall(delims[1]) + '</span>';
    return embed(original, html, original);
  }

  // ---------- the rewrite ----------
  function toMQ(latex) {
    const s = String(latex || '');
    let out = '';
    for (let i = 0; i < s.length;) {
      const c = s[i];
      if (c === '{') { const g = readGroup(s, i); out += '{' + toMQ(g.body) + '}'; i = g.end; continue; }
      if (c === '&') { out += charEmbed('&', '\u2003'); i++; continue; } // alignment mark outside an environment
      if (c === '~') { out += '\\ '; i++; continue; }
      if (c !== '\\') { out += c; i++; continue; }

      const m = /^\\([a-zA-Z]+|.)/.exec(s.slice(i));
      if (!m) { i++; continue; } // a lone \ at the very end (a stray character from copying) is dropped
      const tok = m[0], name = m[1];
      let j = i + tok.length;

      if (tok === '\\\\') { out += charEmbed('\\\\', ' '); i = j; continue; } // line break outside an environment
      if (tok in SPACES) { out += charEmbed(tok, SPACES[tok], tok === '\\!' ? 'eqx-neg' : ''); i = j; continue; }
      if (DROP.has(name)) { i = name === 'label' ? readArg(s, j).end : j; continue; }
      if (name === 'begin') {
        const g = readArg(s, j);
        const env = g.body;
        const endTag = '\\end{' + env + '}';
        // Find the matching \end (environments of the same name can nest).
        let depth = 1, k = g.end;
        while (k < s.length) {
          if (s.startsWith('\\begin{' + env + '}', k)) depth++;
          else if (s.startsWith(endTag, k) && --depth === 0) break;
          k++;
        }
        const body = s.slice(g.end, k);
        const end = Math.min(s.length, k + endTag.length);
        out += environment(env, body, s.slice(i, end));
        i = end;
        continue;
      }
      if (name === 'left' || name === 'right') {
        const d = readDelim(s, j);
        if (name === 'left') {
          // Find the matching \right.
          let depth = 1, k = d.end, rightAt = -1;
          while (k < s.length) {
            if (s.startsWith('\\left', k) && !/[a-zA-Z]/.test(s[k + 5] || '')) depth++;
            else if (s.startsWith('\\right', k) && !/[a-zA-Z]/.test(s[k + 6] || '') && --depth === 0) { rightAt = k; break; }
            k++;
          }
          if (rightAt >= 0) {
            const r = readDelim(s, rightAt + 6);
            const inner = toMQ(s.slice(d.end, rightAt));
            if (stretchy(d.d, r.d)) out += '\\left' + d.d + inner + '\\right' + r.d;
            else out += charEmbed(s.slice(i, d.end), DELIM_CHAR(d.d)) + inner + charEmbed(s.slice(rightAt, r.end), DELIM_CHAR(r.d));
            i = r.end;
            continue;
          }
        }
        // A \left or \right without its partner.
        out += charEmbed(s.slice(i, d.end), DELIM_CHAR(d.d));
        i = d.end;
        continue;
      }
      if (tok in CHARS) { out += charEmbed(tok, CHARS[tok]); i = j; continue; }
      if (name in RENAME) {
        // Renamed: continue as if the new name had been written.
        const rest = '\\' + RENAME[name] + s.slice(j);
        return out + toMQ(rest);
      }
      if (name === 'mathbb' || name === 'Bbb' || name in STYLES) {
        const g = readArg(s, j);
        const orig = s.slice(i, g.end);
        if ((name === 'mathbb' || name === 'Bbb') && MQ_BB.has(g.body.trim())) out += '\\' + g.body.trim();
        else {
          const f = STYLES[name === 'Bbb' ? 'mathbb' : name];
          const text = Array.from(g.body.replace(/\s+/g, '')).map(f).join('');
          out += embed(orig, '<span class="eqx eqx-letter">' + esc(text) + '</span>', text);
        }
        i = g.end;
        continue;
      }
      if (name in ACCENTS) {
        const g = readArg(s, j);
        out += embed(s.slice(i, g.end), '<span class="eqx eqx-acc"><span class="eqx-acc-mark">' + ACCENTS[name] +
          '</span>' + mathHtml(g.body) + '</span>');
        i = g.end;
        continue;
      }
      if (name === 'color' || name === 'textcolor') { // colours are left out
        const a = readArg(s, j);
        if (name === 'textcolor') { const b = readArg(s, a.end); out += '{' + toMQ(b.body) + '}'; i = b.end; }
        else i = a.end;
        continue;
      }
      if (name === 'boxed' || name === 'fbox') {
        const g = readArg(s, j);
        out += embed(s.slice(i, g.end), '<span class="eqx eqx-boxed">' + mathHtml(g.body) + '</span>');
        i = g.end;
        continue;
      }
      if (name === 'overset' || name === 'stackrel' || name === 'underset') {
        const a = readArg(s, j), b = readArg(s, a.end);
        const small = '<span class="eqx-small">' + mathHtml(a.body) + '</span>';
        out += embed(s.slice(i, b.end), '<span class="eqx eqx-stack">' + (name === 'underset' ? mathHtml(b.body) + small : small + mathHtml(b.body)) + '</span>');
        i = b.end;
        continue;
      }
      if (name === 'overbrace' || name === 'underbrace') {
        const g = readArg(s, j);
        out += embed(s.slice(i, g.end), '<span class="eqx eqx-' + name + '">' + mathHtml(g.body) + '</span>');
        i = g.end;
        continue;
      }
      if (name === 'bmod' || name === 'mod') { out += embed(tok, '<span class="eqx eqx-op">mod</span>', 'mod'); i = j; continue; }
      if (name === 'pmod') {
        const g = readArg(s, j);
        out += embed(s.slice(i, g.end), '<span class="eqx">(<span class="eqx-op">mod</span>\u2004' + mathHtml(g.body) + ')</span>');
        i = g.end;
        continue;
      }
      if (TEXTLIKE.has(name) && knowsCommand(name)) {
        // \text{…}: the words inside are not LaTeX to rewrite.
        // MathQuill drops spaces at the ends of \text{…}; "\ " outside keeps them visible.
        const g = readArg(s, j);
        const before = /^\s/.test(g.body) ? '\\ ' : '', after = /\s$/.test(g.body) && g.body.trim() ? '\\ ' : '';
        out += before + tok + '{' + g.body.trim() + '}' + after;
        i = g.end;
        continue;
      }
      if (/^[a-zA-Z]+$/.test(name) && knowsCommand(name)) {
        out += tok + (/^[a-zA-Z]/.test(s[j] || '') ? ' ' : '');
        i = j;
        continue;
      }
      if (/^[a-zA-Z]+$/.test(name)) {
        // Unknown command: keep it, with its {…} and […] arguments, as a dashed box.
        let k = j, a;
        while ((a = readOpt(s, k)) || s[skipSpace(s, k)] === '{') k = a ? a.end : readGroup(s, skipSpace(s, k)).end;
        out += rawBox(s.slice(i, k));
        i = k;
        continue;
      }
      // \X with a non-letter X
      out += accepts(tok) ? tok : charEmbed(tok, name);
      i = j;
    }
    return out;
  }

  // The LaTeX ready for MathQuill. If MathQuill still can't read it, the
  // whole thing is shown as code, so pasting never silently does nothing.
  function prepare(latex) {
    const t = toMQ(latex);
    return !String(latex || '').trim() || accepts(t) ? t : rawBox(latex);
  }

  // Strips $…$, $$…$$, \(…\) and \[…\] around pasted LaTeX.
  function unwrap(text) {
    let t = String(text || '').trim();
    const m = /^\$\$([\s\S]*)\$\$$/.exec(t) || /^\$([\s\S]*)\$$/.exec(t) || /^\\\(([\s\S]*)\\\)$/.exec(t) || /^\\\[([\s\S]*)\\\]$/.exec(t);
    if (m) t = m[1].trim();
    return t.replace(/\s*\n\s*/g, ' ').replace(/(^|[^\\])((?:\\\\)*)\\\s*$/, '$1$2'); // and a lone trailing \
  }

  // Does plain pasted text look like a LaTeX formula (rather than ordinary text)?
  function looksLikeLatex(text) {
    const t = String(text || '').trim();
    if (!t || /^[a-zA-Z]:\\|\\\\[a-zA-Z0-9]/.test(t) && !/\\[a-zA-Z]+\{/.test(t)) return false; // C:\Users… or \\server\share
    if (/^(\$\$?|\\\(|\\\[)[\s\S]+(\$\$?|\\\)|\\\])$/.test(t)) return true;
    return /\\[a-zA-Z]{2,}/.test(t) || /[\^_]\{/.test(t);
  }

  // \mathcal{L} → ℒ and friends (also used by the Word export).
  function styleLetters(name, text) {
    const f = STYLES[name === 'Bbb' ? 'mathbb' : name];
    return f ? Array.from(String(text).replace(/\s+/g, '')).map(f).join('') : text;
  }

  // Does prepared LaTeX contain a piece shown only as code? (for the self-test)
  const showsCode = t => Array.from(String(t).matchAll(/\\embed\{eqx\}\[(\d+)\]/g)).some(m => REG[+m[1]] && /eqx-raw/.test(REG[+m[1]].html));

  window.LatexFix = { toMQ, prepare, unwrap, looksLikeLatex, accepts, mathHtml, styleLetters, splitTop, showsCode };
})();
