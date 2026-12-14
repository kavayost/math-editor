/*
 * Converting the document to and from file formats.
 *
 * Inside the editor an equation is <span class="eq" data-latex="...">.
 * Everything here works from that attribute, so it never depends on how
 * MathQuill happens to draw the equation on screen.
 */
(function () {
  'use strict';

  const ZWSP = /\u200B/g; // invisible caret helpers placed next to equations

  // ---------- small helpers ----------
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const isEq = n => n.nodeType === 1 && n.classList && n.classList.contains('eq');
  const INLINE = new Set(['B', 'STRONG', 'I', 'EM', 'U', 'SPAN', 'A', 'FONT', 'BR', 'SUB', 'SUP', 'CODE', 'S', 'MARK', 'SMALL', 'IMG']);

  // Images: pictures pasted into the document are stored inside it as data: URLs.
  // Only ordinary picture types and web/relative addresses are accepted.
  const SAFE_SRC = /^(data:image\/(png|jpe?g|gif|webp|bmp);base64,[a-z0-9+/=\s]+|https?:\/\/[^\s"<>]+|[^\s"<>:]+\.(png|jpe?g|gif|webp|bmp|svg))$/i;
  function makeImg(src, width) {
    if (!src || !SAFE_SRC.test(src)) return null;
    const img = document.createElement('img');
    img.src = src;
    const w = Math.round(parseFloat(width));
    if (w > 0) img.setAttribute('width', Math.min(w, 2000));
    return img;
  }
  const imgWidth = n => n.getAttribute('width') || (/^(\d+(\.\d+)?)px$/.exec(n.style.width || '') || [])[1] || '';
  const isInline = n => n.nodeType === 3 || isEq(n) || (n.nodeType === 1 && INLINE.has(n.tagName));
  const cleanText = t => t.replace(ZWSP, '').replace(/\u00A0/g, ' ').replace(/[ \t\r\n]+/g, ' ');

  // Font size of a <span style="font-size:14pt">, as a number, or null.
  function sizeOf(n) {
    const m = n.nodeType === 1 && n.tagName === 'SPAN' && /^(\d+(?:\.\d+)?)pt$/.exec(n.style.fontSize || '');
    return m ? +m[1] : null;
  }
  function makeSizeSpan(pt) {
    const el = document.createElement('span');
    el.style.fontSize = pt + 'pt';
    return el;
  }

  function makeEq(latex) {
    const el = document.createElement('span');
    el.className = 'eq';
    el.setAttribute('data-latex', latex || '');
    return el;
  }

  // ---------- document -> list of blocks ----------
  function blocks(root) {
    const out = [];
    let pending = [];
    const flush = () => { if (pending.length) { out.push({ type: 'p', nodes: pending }); pending = []; } };
    for (const n of Array.from(root.childNodes)) {
      if (isInline(n)) { pending.push(n); continue; }
      if (n.nodeType !== 1) continue;
      flush();
      const tag = n.tagName;
      if (tag === 'HR') out.push({ type: 'hr', nodes: [] });
      else if (/^H[1-6]$/.test(tag)) out.push({ type: 'h', level: Math.min(3, +tag[1]), nodes: Array.from(n.childNodes) });
      else if (tag === 'UL' || tag === 'OL') listItems(n, 0, out);
      else if (Array.from(n.childNodes).some(c => c.nodeType === 1 && !isInline(c))) out.push(...blocks(n));
      else out.push({ type: 'p', nodes: Array.from(n.childNodes) });
    }
    flush();
    return out;
  }

  function listItems(list, depth, out) {
    const ordered = list.tagName === 'OL';
    let index = 0;
    for (const li of Array.from(list.children)) {
      if (li.tagName !== 'LI') continue;
      index++;
      const own = [], nested = [];
      for (const c of Array.from(li.childNodes)) {
        (c.nodeType === 1 && (c.tagName === 'UL' || c.tagName === 'OL') ? nested : own).push(c);
      }
      out.push({ type: 'li', ordered, index, depth, nodes: own });
      nested.forEach(l => listItems(l, depth + 1, out));
    }
  }

  // ---------- inline rendering, one "format" object per output type ----------
  function inline(nodes, fmt) {
    return nodes.map(n => inlineNode(n, fmt)).join('');
  }
  function inlineNode(n, fmt) {
    if (n.nodeType === 3) return fmt.text(cleanText(n.nodeValue));
    if (n.nodeType !== 1) return '';
    if (isEq(n)) { const l = (n.getAttribute('data-latex') || '').trim(); return l ? fmt.eq(l) : ''; }
    if (n.tagName === 'BR') return fmt.br;
    if (n.tagName === 'IMG') return n.getAttribute('src') ? fmt.img(n.getAttribute('src'), imgWidth(n)) : '';
    const inner = inline(Array.from(n.childNodes), fmt);
    if (!inner.trim()) return inner;
    switch (n.tagName) {
      case 'B': case 'STRONG': return fmt.bold(inner);
      case 'I': case 'EM': return fmt.italic(inner);
      case 'U': return fmt.underline(inner);
      case 'SPAN': { const pt = sizeOf(n); return pt ? fmt.size(inner, pt) : inner; }
      default: return inner;
    }
  }
  // Keep spaces outside of markers: "** x**" is not valid Markdown.
  function wrap(s, left, right) {
    const m = s.match(/^(\s*)([\s\S]*?)(\s*)$/);
    return m[1] + left + m[2] + right + m[3];
  }
  function blockText(b, fmt) {
    let s = inline(b.nodes, fmt).trim();
    while (fmt.br.trim() && s.endsWith(fmt.br.trim())) s = s.slice(0, -fmt.br.trim().length).trim();
    return s;
  }

  // ---------- Markdown ----------
  const MD = {
    text: t => t.replace(/[\\*_$`]/g, '\\$&').replace(/</g, '&lt;').replace(/!\[/g, '!\\['),
    eq: l => '$' + l + '$',
    img: (src, w) => (w ? '<img src="' + esc(src) + '" width="' + w + '">' : '![](' + src + ')'),
    br: '<br>',
    bold: s => wrap(s, '**', '**'),
    italic: s => wrap(s, '*', '*'),
    underline: s => wrap(s, '<u>', '</u>'),
    size: (s, pt) => wrap(s, '<span style="font-size:' + pt + 'pt">', '</span>'),
  };

  function toMarkdown(root, title) {
    const lines = [];
    if (title) lines.push('---', 'title: ' + JSON.stringify(title), '---', '');
    let inList = false;
    for (const b of blocks(root)) {
      let s = blockText(b, MD);
      if (b.type !== 'li' && inList) { lines.push(''); inList = false; }
      if (b.type === 'hr') { lines.push('---', ''); continue; }
      if (b.type !== 'li' && !s) continue;
      // A paragraph of only dashes/underscores/stars would turn into a line when opened again.
      if (/^([-_*])( *\1){2,} *$/.test(s)) s = '\\' + s;
      // Text that would accidentally look like a heading or list marker.
      s = s.replace(/^#/, '\\#').replace(/^([-+]) /, '\\$1 ').replace(/^(\d+)\. /, '$1\\. ');
      if (b.type === 'h') lines.push('#'.repeat(b.level) + ' ' + s, '');
      else if (b.type === 'li') { lines.push('  '.repeat(b.depth) + (b.ordered ? b.index + '. ' : '- ') + s); inList = true; }
      else lines.push(s, '');
    }
    return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim() + '\n';
  }

  // Inline Markdown -> HTML. With plain = true only $...$ equations are recognised.
  function parseInline(s, plain) {
    let out = '';
    const open = [];
    const closeTo = tag => { const k = open.lastIndexOf(tag); if (k < 0) return false; while (open.length > k) out += '</' + open.pop() + '>'; return true; };
    const toggle = tag => { if (!closeTo(tag)) { out += '<' + tag + '>'; open.push(tag); } };
    let i = 0;
    while (i < s.length) {
      const c = s[i];
      if (!plain && c === '\\' && i + 1 < s.length && /[!-/:-@[-`{-~]/.test(s[i + 1])) {
        out += esc(s[i + 1]); i += 2; continue;
      }
      if (c === '$') {
        const d = s[i + 1] === '$' ? '$$' : '$';
        const start = i + d.length;
        let j = start;
        while ((j = s.indexOf(d, j)) !== -1 && s[j - 1] === '\\') j++;
        if (j > start) {
          out += '<span class="eq" data-latex="' + esc(s.slice(start, j).trim()) + '"></span>';
          i = j + d.length; continue;
        }
      }
      if (!plain) {
        const prevWord = /\w/.test(s[i - 1] || ''), nextWord = /\w/.test(s[i + 2] || '');
        if (s.startsWith('**', i) || (s.startsWith('__', i) && !(prevWord && nextWord))) { toggle('b'); i += 2; continue; }
        if (c === '*' || (c === '_' && !(/\w/.test(s[i - 1] || '') && /\w/.test(s[i + 1] || '')))) { toggle('i'); i++; continue; }
        const md = s.slice(i).match(/^!\[([^\]]*)\]\(([^)\s]+)\)/);
        const raw = !md && s.slice(i).match(/^<img\s+src="([^"]+)"(?:\s+width="(\d+)")?\s*\/?>/i);
        if (md || raw) {
          const img = md ? makeImg(md[2]) : makeImg(raw[1].replace(/&amp;/g, '&'), raw[2]);
          if (img) out += img.outerHTML;
          i += (md || raw)[0].length; continue;
        }
        const span = s.slice(i).match(/^<span style="font-size:\s*(\d+(?:\.\d+)?)pt;?">|^<\/span>/i);
        if (span) {
          if (span[1]) { out += '<span style="font-size:' + span[1] + 'pt">'; open.push('span'); }
          else closeTo('span');
          i += span[0].length; continue;
        }
        const tag = s.slice(i).match(/^<(\/?)(u|b|i|strong|em)>|^<br\s*\/?>/i);
        if (tag) {
          if (/^<br/i.test(tag[0])) out += '<br>';
          else {
            const t = { strong: 'b', em: 'i' }[tag[2].toLowerCase()] || tag[2].toLowerCase();
            if (tag[1]) closeTo(t); else { out += '<' + t + '>'; open.push(t); }
          }
          i += tag[0].length; continue;
        }
        const ent = s.slice(i).match(/^&(lt|gt|amp|quot|nbsp|#\d+);/);
        if (ent) {
          const named = { lt: '<', gt: '>', amp: '&', quot: '"', nbsp: ' ' }[ent[1]];
          out += esc(named !== undefined ? named : String.fromCharCode(+ent[1].slice(1)));
          i += ent[0].length; continue;
        }
      }
      out += esc(c); i++;
    }
    while (open.length) out += '</' + open.pop() + '>';
    return out;
  }

  function markdownToHtml(md) {
    md = md.replace(/\r\n?/g, '\n');
    let title = null;
    const fm = md.match(/^---\n([\s\S]*?)\n---[ \t]*(\n|$)/);
    // Only "key: value" lines make a header; otherwise the --- is a divider line.
    if (fm && /^[\w-]+:/m.test(fm[1]) && fm[1].split('\n').every(l => !l.trim() || /^[\w-]+:|^\s/.test(l))) {
      md = md.slice(fm[0].length);
      const t = fm[1].match(/^title:[ \t]*(.*)$/m);
      if (t) {
        title = t[1].trim();
        if (/^".*"$/.test(title)) { try { title = JSON.parse(title); } catch (e) { title = title.slice(1, -1); } }
        else title = title.replace(/^'(.*)'$/, '$1');
      }
    }
    const out = [];
    const stack = [];
    let para = [];
    const flushPara = () => {
      if (!para.length) return;
      let html = '';
      para.forEach((line, k) => {
        const hard = / {2,}$|\\$/.test(line);
        html += parseInline(line.replace(/ {2,}$|\\$/, '').trim());
        if (k < para.length - 1) html += hard ? '<br>' : ' ';
      });
      out.push('<p>' + html + '</p>');
      para = [];
    };
    const closeLists = () => { while (stack.length) out.push('</li></' + stack.pop() + '>'); };
    const listLine = (depth, tag, content) => {
      flushPara();
      if (depth > stack.length) depth = stack.length;
      if (depth === stack.length) { out.push('<' + tag + '><li>'); stack.push(tag); }
      else {
        while (stack.length > depth + 1) out.push('</li></' + stack.pop() + '>');
        if (stack[depth] !== tag) { out.push('</li></' + stack.pop() + '>', '<' + tag + '><li>'); stack.push(tag); }
        else out.push('</li><li>');
      }
      out.push(parseInline(content));
    };
    for (const line of md.split('\n')) {
      let m;
      if (!line.trim()) { flushPara(); closeLists(); continue; }
      // ---, ___ or *** on a line of its own: a divider line (like Obsidian).
      if (/^ {0,3}([-_*])( *\1){2,} *$/.test(line)) { flushPara(); closeLists(); out.push('<hr>'); continue; }
      if ((m = line.match(/^(#{1,6})\s+(.*?)\s*#*\s*$/))) {
        flushPara(); closeLists();
        const lv = Math.min(3, m[1].length);
        out.push('<h' + lv + '>' + parseInline(m[2]) + '</h' + lv + '>');
        continue;
      }
      if ((m = line.match(/^(\s*)([-+*]|\d+[.)])\s+(.*)$/))) {
        listLine(Math.floor(m[1].replace(/\t/g, '  ').length / 2), /\d/.test(m[2]) ? 'ol' : 'ul', m[3]);
        continue;
      }
      if (stack.length) { out.push(' ' + parseInline(line.trim())); continue; }
      para.push(line);
    }
    flushPara(); closeLists();
    return { html: out.join(''), title };
  }

  // ---------- LaTeX ----------
  const texEsc = t => t.replace(/[\\{}$&#%_^~]/g, c => ({
    '\\': '\\textbackslash{}', '{': '\\{', '}': '\\}', '$': '\\$', '&': '\\&', '#': '\\#',
    '%': '\\%', '_': '\\_', '^': '\\textasciicircum{}', '~': '\\textasciitilde{}',
  }[c]));
  const TEX = {
    text: texEsc,
    eq: l => '$' + l + '$',
    img: () => '\\fbox{\\textit{image}}', // pictures live inside the document; LaTeX needs separate files
    br: ' \\newline ',
    bold: s => '\\textbf{' + s + '}',
    italic: s => '\\textit{' + s + '}',
    underline: s => '\\underline{' + s + '}',
    size: (s, pt) => '{\\fontsize{' + pt + '}{' + Math.round(pt * 1.2) + '}\\selectfont ' + s + '}',
  };

  function toLatex(root, title) {
    const body = [];
    const envs = [];
    const closeEnv = () => body.push('\\end{' + envs.pop() + '}');
    for (const b of blocks(root)) {
      const s = blockText(b, TEX);
      if (b.type === 'li') {
        const env = b.ordered ? 'enumerate' : 'itemize';
        while (envs.length > b.depth + 1) closeEnv();
        if (envs.length === b.depth + 1 && envs[b.depth] !== env) closeEnv();
        while (envs.length < b.depth + 1) { body.push('\\begin{' + env + '}'); envs.push(env); }
        body.push('  \\item ' + s);
        continue;
      }
      while (envs.length) closeEnv();
      if (b.type === 'hr') { body.push('\\noindent\\rule{\\linewidth}{0.4pt}', ''); continue; }
      if (!s) continue;
      if (b.type === 'h') body.push(['', '\\section*{', '\\subsection*{', '\\subsubsection*{'][b.level] + s + '}', '');
      else body.push(s, '');
    }
    while (envs.length) closeEnv();
    return [
      '\\documentclass[12pt]{article}',
      '\\usepackage[utf8]{inputenc}',
      '\\usepackage[T1]{fontenc}',
      '\\usepackage{lmodern}',
      '\\usepackage{amsmath,amssymb}',
      '\\usepackage[margin=2.5cm]{geometry}',
      '',
      title ? '\\title{' + texEsc(title) + '}' : '',
      title ? '\\date{}' : '',
      '',
      '\\begin{document}',
      title ? '\\maketitle\n' : '',
      body.join('\n').trim(),
      '',
      '\\end{document}',
      '',
    ].join('\n').replace(/\n{3,}/g, '\n\n');
  }

  // ---------- Plain text ----------
  const TXT = { text: t => t, eq: l => '$' + l + '$', img: () => '[image]', br: '\n', bold: s => s, italic: s => s, underline: s => s, size: s => s };

  function toPlain(root) {
    const parts = [];
    let prevLi = false;
    for (const b of blocks(root)) {
      const s = blockText(b, TXT);
      if (b.type === 'li') {
        const line = '  '.repeat(b.depth) + (b.ordered ? b.index + '. ' : '- ') + s;
        if (prevLi) parts[parts.length - 1] += '\n' + line; else parts.push(line);
        prevLi = true;
      } else {
        prevLi = false;
        if (b.type === 'hr') parts.push('----------');
        else if (s) parts.push(s.replace(/ *\n */g, '\n'));
      }
    }
    return parts.join('\n\n') + '\n';
  }

  function plainToHtml(txt) {
    return txt.replace(/\r\n?/g, '\n').split(/\n\s*\n/).filter(b => b.trim())
      .map(b => /^\s*([-_*])\1{2,}\s*$/.test(b) ? '<hr>'
        : '<p>' + b.split('\n').map(l => parseInline(l, true)).join('<br>') + '</p>').join('');
  }

  // ---------- HTML ----------
  const KEEP = { P: 'p', DIV: 'p', H1: 'h1', H2: 'h2', H3: 'h3', H4: 'h3', H5: 'h3', H6: 'h3', UL: 'ul', OL: 'ol', LI: 'li', BR: 'br', HR: 'hr', B: 'b', STRONG: 'b', I: 'i', EM: 'i', U: 'u' };
  const DROP = new Set(['SCRIPT', 'STYLE', 'HEAD', 'TITLE', 'META', 'LINK', 'TEMPLATE', 'IFRAME', 'OBJECT', 'EMBED', 'SVG', 'MATH', 'TEXTAREA', 'INPUT', 'BUTTON', 'SELECT', 'NOSCRIPT', 'MJX-CONTAINER']);
  const BLOCKISH = /^(P|DIV|H[1-6]|UL|OL|SECTION|ARTICLE|MAIN|BLOCKQUOTE)$/;

  // Returns a fragment with only the tags this editor understands. Used for
  // opening files, pasting, and restoring autosave, so no foreign markup or
  // scripts ever get into the page.
  function sanitize(src) {
    const frag = document.createDocumentFragment();
    for (const c of Array.from(src.childNodes)) {
      const r = cleanNode(c);
      if (r) frag.appendChild(r);
    }
    return frag;
  }
  function cleanNode(n) {
    if (n.nodeType === 3) {
      if (!n.nodeValue.trim() && /\n/.test(n.nodeValue)) return null; // source-code indentation
      return document.createTextNode(n.nodeValue.replace(ZWSP, ''));
    }
    if (n.nodeType !== 1) return null;
    if (n.hasAttribute('data-latex')) return makeEq(n.getAttribute('data-latex'));
    if (n.tagName === 'IMG') return makeImg(n.getAttribute('src'), imgWidth(n));
    if (DROP.has(n.tagName)) return null;
    if (n.tagName === 'DIV' && Array.from(n.children).some(c => BLOCKISH.test(c.tagName))) return sanitize(n);
    const inner = sanitize(n);
    const pt = sizeOf(n);
    if (pt) { const s = makeSizeSpan(pt); s.appendChild(inner); return s; }
    const tag = KEEP[n.tagName];
    if (!tag) return inner;
    const el = document.createElement(tag);
    el.appendChild(inner);
    return el;
  }

  function toInnerHtml(root) {
    const div = document.createElement('div');
    div.appendChild(sanitize(root));
    return div.innerHTML;
  }

  function toHtmlFile(root, title) {
    const div = document.createElement('div');
    div.appendChild(sanitize(root));
    div.querySelectorAll('.eq').forEach(e => { e.textContent = '\\(' + e.getAttribute('data-latex') + '\\)'; });
    const body = div.innerHTML.replace(/<\/(p|h1|h2|h3|ul|ol|li)>|<hr>/g, '$&\n');
    return '<!DOCTYPE html>\n<html>\n<head>\n<meta charset="utf-8">\n' +
      '<meta name="generator" content="Math Editor">\n' +
      '<title>' + esc(title || 'Document') + '</title>\n' +
      '<script async src="https://cdn.jsdelivr.net/npm/mathjax@3/es5/tex-chtml.js"></' + 'script>\n' +
      '<style>body{font-family:Calibri,"Segoe UI",Arial,sans-serif;font-size:16px;line-height:1.6;max-width:760px;margin:40px auto;padding:0 20px;color:#202124}img{max-width:100%;height:auto;vertical-align:middle}</style>\n' +
      '</head>\n<body>\n<main id="content">\n' + body + '</main>\n</body>\n</html>\n';
  }

  window.Formats = {
    makeEq, makeImg, makeSizeSpan, sizeOf, sanitize, toInnerHtml, toHtmlFile,
    toMarkdown, markdownToHtml, toLatex, toPlain, plainToHtml, parseInline,
    blocks, cleanText, imgWidth, // used by docx.js
  };
})();
