// Automatic checks. Open index.html?selftest to run them.
(async function () {
  'use strict';
  // index.html?demo opens the first equation and the command list, to check how things look.
  if (/demo/.test(location.search)) {
    if (/dark/.test(location.search)) App.setTheme('dark');
    const eq = document.querySelector('#doc .eq');
    if (eq) App.openEquation(eq);
    if (eq && /suggest/.test(location.search)) { App.state.active.mf.typedText('+\\s'); setTimeout(App.updateAc, 300); }
    if (/commands/.test(location.search)) App.openSidebar('commands');
    if (/latexside/.test(location.search)) App.setLatexPosition('side', true);
    if (/latexhide/.test(location.search)) App.setLatexPosition('hidden', true);
    if (/source/.test(location.search)) App.openSidebar('source');
    return;
  }
  if (!/selftest/.test(location.search)) return;
  const out = [];
  const check = (name, ok, info) => out.push((ok ? 'PASS ' : 'FAIL ') + name + (info !== undefined ? '  ::  ' + info : ''));
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const selectText = (node, start, end) => {
    const r = document.createRange(); r.setStart(node, start); r.setEnd(node, end);
    document.getElementById('doc').focus();
    getSelection().removeAllRanges(); getSelection().addRange(r);
  };
  try {
    const MQ = MathQuill.getInterface(2);
    const host = document.createElement('div');
    document.body.appendChild(host);
    const field = () => { const s = document.createElement('span'); host.appendChild(s); return MQ.MathField(s, App.MQ_CONFIG); };

    for (const [label, latex, kind] of App.SYMBOLS) {
      try { const mf = field(); mf.typedText('x'); if (kind === 'cmd') mf.cmd(latex); else mf.write(latex); check('button ' + label, mf.latex().length > 1, mf.latex()); }
      catch (e) { check('button ' + label, false, e.message); }
    }

    // Every entry of the LaTeX command list must insert something and draw a preview.
    let cmdCount = 0;
    for (const group of window.LATEX_COMMANDS) {
      for (const item of group.items) {
        const [code, insert, kind] = typeof item === 'string' ? [item, item, 'cmd'] : item;
        cmdCount++;
        try {
          const mf = field(); mf.typedText('x');
          if (kind === 'write') mf.write(insert); else mf.cmd(insert);
          mf.typedText('a');
          const box = document.createElement('span'); host.appendChild(box);
          App.renderPreview(box, code, insert);
          const drawn = !!box.querySelector('.mq-math-mode');
          check('command ' + code, mf.latex() !== 'xa' && drawn, mf.latex() + (drawn ? '' : '   (preview not drawn)'));
        } catch (e) { check('command ' + code, false, e.message); }
      }
    }
    out.push('(' + cmdCount + ' commands in the list)');

    const typing = [['1/2', '\\frac{1}{2}'], ['x^2', 'x^2'], ['a*b', 'a\\cdot b'], ['x_1', 'x_1'],
      ['sqrt', '\\sqrt{ }'], ['pi', '\\pi'], ['sin', '\\sin'], ['alpha', '\\alpha'], ['3pm1', '3\\pm1']];
    for (const [input, expected] of typing) {
      const mf = field(); mf.typedText(input);
      check('typing "' + input + '"', mf.latex().replace(/\s/g, '') === expected.replace(/\s/g, ''), mf.latex());
    }

    // Insert an equation like a user would.
    App.setDocument('<p>Hello </p>', 'Test');
    const p = document.querySelector('#doc p');
    const r = document.createRange(); r.selectNodeContents(p); r.collapse(false);
    getSelection().removeAllRanges(); getSelection().addRange(r);
    App.insertEquation();
    check('equation opens', !!App.state.active);
    // Type like a keyboard: MathQuill handles the key, then a keyup bubbles from its textarea.
    const typeKeys = async text => {
      App.state.active.mf.typedText(text);
      App.state.active.el.querySelector('textarea').dispatchEvent(new KeyboardEvent('keyup', { bubbles: true, key: text.slice(-1) }));
      await wait(50);
    };
    await typeKeys('1/');
    check('LaTeX box updates live (1)', document.getElementById('latexInput').value === '\\frac{1}{ }', document.getElementById('latexInput').value);
    await typeKeys('2');
    check('LaTeX box updates live (2)', document.getElementById('latexInput').value === '\\frac{1}{2}', document.getElementById('latexInput').value);
    check('Show LaTeX attribute updates live', App.state.active.el.getAttribute('data-latex') === '\\frac{1}{2}');
    App.newEquationBelow();
    check('Enter makes a new equation', !!App.state.active && document.querySelectorAll('#doc .eq').length === 2);
    App.state.active.mf.typedText('x^2');
    App.closeEquation('after');
    const eqs = document.querySelectorAll('#doc .eq');
    check('equations saved', eqs.length === 2 && eqs[0].dataset.latex === '\\frac{1}{2}' && eqs[1].dataset.latex === 'x^2',
      Array.from(eqs).map(e => e.dataset.latex).join(' | '));
    check('equations drawn', !!eqs[0].querySelector('.mq-math-mode'));
    App.insertEquation(); App.closeEquation('after');
    check('empty equation removed', document.querySelectorAll('#doc .eq').length === 2);

    // Command list: clicking inserts into a new equation when none is open.
    App.openSidebar('commands');
    check('command list built', document.querySelectorAll('#cmdList .cmd').length === cmdCount);
    document.getElementById('cmdSearch').value = 'integral';
    App.filterCommands();
    const visible = Array.from(document.querySelectorAll('#cmdList .cmd')).filter(b => !b.hidden);
    check('search "integral"', visible.length >= 1 && visible.length <= 3, visible.length + ' shown');
    document.getElementById('cmdSearch').value = '';
    App.filterCommands();
    App.insertCommand('\\alpha', 'cmd');
    check('command opens equation and inserts', !!App.state.active && App.state.active.mf.latex() === '\\alpha', App.state.active && App.state.active.mf.latex());
    App.insertCommand('\\frac', 'cmd');
    App.state.active.mf.typedText('1');
    check('command inserts into open equation', App.state.active.mf.latex() === '\\alpha\\frac{1}{ }', App.state.active.mf.latex());
    App.closeEquation('after');

    // Live document source.
    App.openSidebar('source');
    document.getElementById('sourceFormat').value = 'tex';
    App.insertEquation(); await typeKeys('y=3');
    await wait(300);
    check('source view updates live while typing math', document.getElementById('sourceView').value.includes('$y=3$'));
    App.closeEquation('after');
    App.closeSidebar();

    // Font size.
    App.setDocument('<p>Hello world</p>', 'Sizes');
    selectText(document.querySelector('#doc p').firstChild, 0, 5);
    App.applyFontSize(18);
    const sized = document.querySelector('#doc span[style*="font-size"]');
    check('font size applied', !!sized && sized.style.fontSize === '18pt' && sized.textContent === 'Hello', document.getElementById('doc').innerHTML);
    selectText(sized.firstChild, 0, 5);
    App.applyFontSize(24);
    check('font size changed, not nested', document.querySelectorAll('#doc span[style*="font-size"]').length === 1 &&
      document.querySelector('#doc span[style*="font-size"]').style.fontSize === '24pt', document.getElementById('doc').innerHTML);
    const mdSize = App.serialize('md');
    check('font size in Markdown', mdSize.includes('<span style="font-size:24pt">Hello</span>'), mdSize);
    App.loadText(mdSize, 'sizes.md');
    check('font size survives Markdown round trip', App.serialize('md') === mdSize, App.serialize('md'));
    App.loadText(App.serialize('html'), 'sizes.html');
    check('font size survives HTML round trip', App.serialize('md') === mdSize);
    check('font size in LaTeX', App.serialize('tex').includes('{\\fontsize{24}{29}\\selectfont Hello}'));

    // LaTeX box position.
    const row = document.getElementById('latexRow');
    const shown = el => !!(el.offsetWidth || el.offsetHeight);
    App.setLatexPosition('side', true);
    App.insertEquation(); await typeKeys('z^2');
    check('LaTeX box moves to the side panel', row.parentElement.id === 'latexSlotSide' && shown(row) && App.state.sidebarTab === 'commands');
    check('LaTeX box on the side still updates live', document.getElementById('latexInput').value === 'z^2', document.getElementById('latexInput').value);
    App.setLatexPosition('hidden', true);
    check('LaTeX box hidden', !shown(row) && shown(document.getElementById('symbols')));
    App.setLatexPosition('bottom', true);
    check('LaTeX box back at the bottom', row.parentElement.id === 'latexSlotBottom' && shown(row));
    App.closeEquation('after');
    App.closeSidebar();

    // Automatic save to file, with a pretend file.
    let written = null;
    const fakeFile = {
      name: 'notes.md',
      queryPermission: async () => 'granted',
      createWritable: async () => ({ write: async t => { written = t; }, close: async () => {} }),
    };
    App.setDocument('<p>Auto save me</p>', 'Auto');
    App.state.fileHandle = fakeFile; App.state.fileName = 'notes.md'; App.state.autoFile = true;
    document.getElementById('doc').dispatchEvent(new Event('input'));
    check('edit marks document unsaved', App.state.fileDirty === true);
    await App.saveToFileNow();
    check('auto-save writes the file', written !== null && written.includes('Auto save me'), written);
    check('document marked saved', App.state.fileDirty === false);
    const statusText = document.querySelector('#status .status-text').textContent;
    check('status says saved', statusText.startsWith('All changes saved to notes.md') && document.getElementById('status').dataset.state === 'saved', statusText);
    fakeFile.queryPermission = async () => 'prompt';
    document.getElementById('doc').dispatchEvent(new Event('input'));
    written = null;
    await App.saveToFileNow();
    check('no write without permission', written === null && App.state.fileDirty === true && !App.state.autoFile);
    App.state.fileHandle = null; App.state.fileName = null; App.state.autoFile = false;

    // Save as: the name chosen for the file becomes the title.
    const realPicker = window.showSaveFilePicker;
    window.showSaveFilePicker = async () => Object.assign({}, fakeFile, { name: 'Kotitehtävä 3.md', queryPermission: async () => 'granted' });
    App.setDocument('<p>Homework</p>', 'Untitled document');
    written = null;
    await App.saveAs();
    check('Save as puts the file name in the title box', document.getElementById('title').value === 'Kotitehtävä 3', document.getElementById('title').value);
    check('Save as writes the new title into the file', written !== null && written.includes('Kotitehtävä 3'), written);
    window.showSaveFilePicker = realPicker;
    App.state.fileHandle = null; App.state.fileName = null; App.state.autoFile = false;

    // Recent files.
    const fakeHandle = (name, text) => ({
      name,
      isSameEntry: async other => other.name === name,
      queryPermission: async () => 'granted',
      requestPermission: async () => 'granted',
      getFile: async () => ({ name, text: async () => text }),
      createWritable: async () => ({ write: async () => {}, close: async () => {} }),
    });
    check('Save as added the file to Recent', App.getRecent()[0] && App.getRecent()[0].name === 'Kotitehtävä 3.md');
    const hA = fakeHandle('A.md', '# Alpha\n\nfirst file\n'), hB = fakeHandle('B.md', '# Beta\n\nsecond file\n');
    await App.addRecent(hA); await App.addRecent(hB); await App.addRecent(fakeHandle('A.md', ''));
    check('Recent: newest first, no duplicates', App.getRecent().map(r => r.name).join(',') === 'A.md,B.md,Kotitehtävä 3.md', App.getRecent().map(r => r.name).join(','));
    App.buildRecentMenu();
    check('Recent shows in the File menu', document.querySelectorAll('#recentList [data-recent]').length === 3);
    App.state.fileDirty = false;
    await App.openRecent(1);
    check('Recent opens the file', document.getElementById('doc').textContent.includes('second file') && document.getElementById('title').value === 'B' && App.state.fileHandle === hB,
      document.getElementById('title').value);
    App.state.fileHandle = null; App.state.fileName = null; App.state.autoFile = false;

    // Long equations: wrap only when too wide for the page.
    App.setDocument('<p><span class="eq" data-latex="a+b=c"></span></p><p><span class="eq" data-latex="' +
      'a+b=c-d+e+f=g+h+i-j=k+l+m+n=o+p+q+r=s+t+u+v=w+x+y+z=a+b+c+d=e+f+g+h=i+j+k+l=m+n+o+p=q+r+s+t=u+v+w+x=y+z+a+b' + '"></span></p>', 'Wrap');
    App.fitAllEqs();
    const [shortEq, longEq] = document.querySelectorAll('#doc .eq');
    check('short equation stays on one line', !shortEq.classList.contains('eq-wrap'));
    check('long equation wraps inside the page', longEq.classList.contains('eq-wrap') &&
      longEq.getBoundingClientRect().right <= document.getElementById('doc').getBoundingClientRect().right);

    // Divider line: ___ + Enter.
    App.setDocument('<p>Tehtävä 1</p><p>___</p>', 'Div');
    {
      const p = document.querySelectorAll('#doc p')[1], r = document.createRange();
      r.setStart(p.firstChild, 3); r.collapse(true);
      document.getElementById('doc').focus(); getSelection().removeAllRanges(); getSelection().addRange(r);
      p.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    }
    check('___ + Enter makes a divider line', document.querySelectorAll('#doc hr').length === 1 && !document.getElementById('doc').textContent.includes('___'),
      document.getElementById('doc').innerHTML);
    check('caret goes below the divider line', getSelection().anchorNode && getSelection().anchorNode.previousSibling &&
      getSelection().anchorNode.previousSibling.tagName === 'HR');
    App.setDocument('<p>a</p><hr><p>b</p>', 'Div');
    const hrMd = App.serialize('md');
    check('divider saved as --- in Markdown', /\na\n\n---\n\nb\n/.test(hrMd), hrMd);
    check('divider opens again from Markdown', Formats.markdownToHtml(hrMd).html === '<p>a</p><hr><p>b</p>', Formats.markdownToHtml(hrMd).html);
    check('___ and *** in Markdown are dividers too', Formats.markdownToHtml('x\n\n___\n\n***\n').html === '<p>x</p><hr><hr>');
    check('--- at the start is not mistaken for a title header', Formats.markdownToHtml('---\n\ntext\n\n---\n').html === '<hr><p>text</p><hr>',
      Formats.markdownToHtml('---\n\ntext\n\n---\n').html);
    check('divider in LaTeX', App.serialize('tex').includes('\\rule{\\linewidth}'));
    check('divider in plain text', App.serialize('txt').includes('----------'));
    App.setDocument('<p>---</p>', 'Div');
    check('a typed --- paragraph stays text in Markdown', Formats.markdownToHtml(App.serialize('md')).html === '<p>---</p>', App.serialize('md'));

    // Page layout.
    App.setLayout('pages');
    App.setDocument('<p>short</p>', 'Pages');
    App.fitPages();
    const sheet = document.getElementById('doc');
    check('Pages: one page for a short document', sheet.style.minHeight === (72 * 2 + 979 - 2) + 'px', sheet.style.minHeight);
    App.setDocument('<p>x</p>'.repeat(80), 'Pages');
    App.fitPages();
    const pagesH = parseFloat(sheet.style.minHeight);
    check('Pages: sheet grows by whole pages', (pagesH - 144 + 2) % 979 === 0 && pagesH > 1200, sheet.style.minHeight);
    App.setLayout('infinite');
    check('Infinite: no page height', sheet.style.minHeight === '' && document.body.dataset.layout === 'infinite');
    App.setLayout('pages');

    // Round trips.
    const rich = '<h1>Head</h1><p>Some <b>bold</b> and <i>it*al</i> text, costs $5, see <span class="eq" data-latex="x^2+\\sqrt{y}"></span>.</p>' +
      '<p># not a heading</p><ul><li>one</li><li>two <span class="eq" data-latex="\\pi"></span><ul><li>nested</li></ul></li></ul><ol><li>first</li><li>second</li></ol>';
    App.setDocument(rich, 'Round "trip"');
    const md1 = App.serialize('md');
    const parsed = Formats.markdownToHtml(md1);
    App.setDocument(parsed.html, parsed.title);
    const md2 = App.serialize('md');
    check('markdown round trip', md1 === md2, md1 === md2 ? undefined : '\n' + md1 + '\n----\n' + md2);
    check('markdown title', parsed.title === 'Round "trip"', parsed.title);
    App.loadText(App.serialize('html'), 'x.html');
    check('html round trip', App.serialize('md') === md1);
    App.loadText('Line one $a+b$\nline two\n\nPara two', 'x.txt');
    check('txt open', document.querySelectorAll('#doc p').length === 2 && document.querySelectorAll('#doc .eq').length === 1);

    const docEl = document.getElementById('doc');
    const text = () => docEl.textContent.replace(/\u200B/g, '');
    const key = (target, k, opts) => target.dispatchEvent(new KeyboardEvent('keydown', Object.assign({ key: k, bubbles: true, cancelable: true }, opts)));
    const mqKey = (k, opts) => key(App.state.active.el.querySelector('textarea'), k, opts);

    // Undo / redo.
    App.setDocument('<p>One</p>', 'Undo');
    selectText(docEl.querySelector('p').firstChild, 3, 3);
    document.execCommand('insertText', false, ' two');
    App.record();
    App.insertEquation(); App.state.active.mf.typedText('x^2'); App.closeEquation('after'); App.record();
    check('undo: versions kept', App.hist.stack.length === 3, App.hist.stack.length);
    key(docEl, 'z', { ctrlKey: true });
    check('Ctrl+Z removes the equation', !docEl.querySelector('.eq') && text() === 'One two', docEl.innerHTML);
    App.undo();
    check('undo removes typing', text() === 'One', text());
    key(docEl, 'y', { ctrlKey: true }); App.redo();
    check('redo brings both back', !!docEl.querySelector('.eq') && docEl.querySelector('.eq').dataset.latex === 'x^2' && text().startsWith('One two'), docEl.innerHTML);
    App.insertEquation(); await typeKeys('a'); App.record(); await typeKeys('+b'); App.record();
    App.undo();
    check('undo inside an equation', !!App.state.active && App.state.active.mf.latex() === 'a', App.state.active && App.state.active.mf.latex());
    App.closeEquation('after');

    App.setDocument('<p>Hello world</p><p>Second</p>', 'Caret');
    selectText(docEl.querySelectorAll('p')[1].firstChild, 3, 3);
    const off = App.caretOffset();
    App.placeCaret(0); App.placeCaret(off);
    const cr = getSelection().getRangeAt(0);
    check('caret position remembered', cr.startContainer.nodeValue === 'Second' && cr.startOffset === 3, off);

    // Tab and arrow keys (Mathcha style).
    App.setDocument('<p>A </p>', 'Tab');
    selectText(docEl.querySelector('p').firstChild, 2, 2);
    App.insertEquation(); App.state.active.mf.typedText('1/2');
    mqKey('Tab');
    check('Tab leaves the denominator, stays in the equation', !!App.state.active && App.state.active.el.querySelector('.mq-cursor').parentElement.classList.contains('mq-root-block'));
    mqKey('Tab');
    const teq = docEl.querySelector('.eq');
    check('Tab at the end leaves the equation', !App.state.active && teq.dataset.latex === '\\frac{1}{2}', teq.dataset.latex);
    key(docEl, 'ArrowLeft');
    check('← steps back into the equation', !!App.state.active && App.state.active.el === teq);
    mqKey('Tab', { shiftKey: true });
    check('Shift+Tab leaves to the left', !App.state.active && App.eqBesideCaret('after') === teq);
    key(docEl, 'ArrowRight');
    check('→ steps into the equation', !!App.state.active && App.state.active.el === teq);
    App.closeEquation('after');

    // Command suggestions.
    App.insertEquation(); App.state.active.mf.typedText('\\fr'); App.updateAc();
    check('suggestions for \\fr', !App.ac.box.hidden && App.ac.items[0].word === 'frac', App.ac.items.map(x => x.word).join(','));
    mqKey('Enter');
    check('Enter inserts the suggestion', App.state.active.mf.latex() === '\\frac{ }{ }' && App.ac.box.hidden, App.state.active.mf.latex());
    App.state.active.mf.latex(''); App.state.active.mf.typedText('\\alp'); App.updateAc();
    mqKey('Tab');
    check('Tab inserts the suggestion', App.state.active.mf.latex() === '\\alpha', App.state.active.mf.latex());
    App.state.active.mf.latex(''); App.state.active.mf.typedText('\\mathb'); App.updateAc();
    App.acAccept(3);
    check('suggestion found by its LaTeX name', /^\\mathbb\{[A-Z]\}$/.test(App.state.active.mf.latex()), App.state.active.mf.latex());
    App.state.active.mf.latex(''); App.state.active.mf.typedText('\\fr'); App.updateAc();
    mqKey('Escape');
    check('Esc hides suggestions only', App.ac.box.hidden && !!App.state.active);
    App.closeEquation(null);

    // Pictures.
    const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
    const file = new File([await (await fetch(png)).blob()], 'shot.png', { type: 'image/png' });
    App.setDocument('<p>Pic: </p>', 'Img');
    selectText(docEl.querySelector('p').firstChild, 5, 5);
    await App.insertImageFiles([file]);
    const img = docEl.querySelector('img');
    check('picture inserted', !!img && img.getAttribute('src').startsWith('data:image/png'));
    const mdImg = App.serialize('md');
    check('picture in Markdown', /<img src="data:image\/png;base64,[^"]+" width="\d+">/.test(mdImg), mdImg.slice(0, 120));
    App.record(); App.undo();
    check('undo removes the picture', !docEl.querySelector('img'));
    App.redo();
    check('redo brings the picture back', !!docEl.querySelector('img') && App.serialize('md') === mdImg);
    App.selectImage(docEl.querySelector('img'));
    check('clicking a picture shows the resize handle', !document.getElementById('imgHandle').hidden);
    App.loadText(mdImg, 'pic.md');
    check('picture survives Markdown round trip', App.serialize('md') === mdImg);
    App.loadText(App.serialize('html'), 'pic.html');
    check('picture survives HTML round trip', App.serialize('md') === mdImg);
    check('picture in LaTeX and text', App.serialize('tex').includes('\\fbox{\\textit{image}}') && App.serialize('txt').includes('[image]'));
    check('Markdown ![](...) opens as a picture', Formats.markdownToHtml('a ![](' + png + ') b').html.includes('<img'));
    check('unsafe picture address refused', !Formats.markdownToHtml('![](javascript:alert(1))').html.includes('<img') &&
      !Formats.toInnerHtml(new DOMParser().parseFromString('<img src="javascript:x" onerror="x()">', 'text/html').body).includes('<img'));
    App.setDocument('<p>see ![x](y.png)</p>', 'Bang');
    check('"![...](...)" typed as text stays text', Formats.markdownToHtml(App.serialize('md')).html.includes('![x](y.png)') &&
      !Formats.markdownToHtml(App.serialize('md')).html.includes('<img'), App.serialize('md'));

    // Word export: every command converts to well-formed Word equation XML with no LaTeX left over.
    const NS = 'xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math" xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
    const wellFormed = x => !new DOMParser().parseFromString('<r ' + NS + '>' + x + '</r>', 'application/xml').querySelector('parsererror');
    const ommlText = x => x.replace(/<[^>]+>/g, '');
    let docxBad = [];
    for (const group of window.LATEX_COMMANDS) {
      for (const item of group.items) {
        const code = typeof item === 'string' ? item : item[0];
        const o = Docx.latexToOmml(code);
        if (!wellFormed(o) || /\\/.test(ommlText(o))) docxBad.push(code + ' → ' + ommlText(o));
      }
    }
    check('Word: every LaTeX command converts', !docxBad.length, docxBad.join(' | '));
    const om = l => Docx.latexToOmml(l);
    check('Word: fraction', /<m:f><m:num>.*a.*<\/m:num><m:den>.*b.*<\/m:den><\/m:f>/.test(om('\\frac{a}{b}')));
    check('Word: x^2_1 is one sub+sup', /<m:sSubSup><m:e><m:r><m:t xml:space="preserve">x<\/m:t><\/m:r><\/m:e><m:sub>.*1.*<\/m:sub><m:sup>.*2.*<\/m:sup>/.test(om('x^2_1')), om('x^2_1'));
    check('Word: root with degree', /<m:rad><m:deg>.*3.*<\/m:deg><m:e>.*x.*<\/m:e><\/m:rad>/.test(om('\\sqrt[3]{x}')));
    check('Word: brackets', /<m:begChr m:val="\("\/><m:endChr m:val="\)"\/>/.test(om('\\left(x+1\\right)')));
    const intO = om('\\int_{0}^{1}x^{2}dx=\\frac{1}{3}');
    check('Word: integral body stops at =', /<m:nary>.*<m:e>.*dx.*<\/m:e><\/m:nary>.*=.*<m:f>/.test(intO), ommlText(intO));
    check('Word: lim gets its limit underneath', /<m:limLow><m:e>.*lim.*<\/m:e><m:lim>.*x.*→.*0.*<\/m:lim>/.test(om('\\lim_{x\\to 0}\\frac{\\sin x}{x}')));
    check('Word: \\text keeps spaces', ommlText(om('\\text{if and only}')) === 'if and only');
    check('Word: unknown command kept as text', ommlText(om('\\foo+1')) === 'foo+1');
    check('Word: broken LaTeX still gives an equation', wellFormed(om('\\frac{1}{')) && wellFormed(om('}{\\left(')));

    App.setDocument('<h1>Title</h1><p>Text <b>bold</b> <span class="eq" data-latex="\\sqrt{x}"></span> &amp; &lt;</p>' +
      '<ol><li>one</li><li>two<ul><li>sub</li></ul></li></ol><hr><p><img src="' + png + '" width="40"></p>', 'Word test');
    const blob = App.serialize('docx');
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const zipText = new TextDecoder().decode(bytes);
    const part = (start, end) => { const i = zipText.indexOf(start); return i < 0 ? '' : zipText.slice(i, zipText.indexOf(end, i) + end.length); };
    const docXml = part('<w:document', '</w:document>');
    check('Word: file is a zip', bytes[0] === 0x50 && bytes[1] === 0x4b && zipText.includes('word/document.xml') && zipText.includes('word/media/image1.png'));
    check('Word: document XML is well-formed', !!docXml && !new DOMParser().parseFromString(docXml, 'application/xml').querySelector('parsererror'));
    check('Word: numbering and styles are well-formed', ['<w:numbering', '<w:styles', '<Types'].every(s => {
      const x = part(s, '</' + s.slice(1) + '>');
      return x && !new DOMParser().parseFromString(x, 'application/xml').querySelector('parsererror');
    }));
    check('Word: content', /Heading1/.test(docXml) && /<w:b\/>.*bold/.test(docXml) && /<m:oMath><m:rad>/.test(docXml) &&
      /&amp; &lt;/.test(docXml) && /w:numId/.test(docXml) && /w:pBdr/.test(docXml) && /r:embed="rImg1"/.test(docXml));
    check('Word: zip checksum', Docx.crc32(new TextEncoder().encode('123456789')) === 0xCBF43926);

    // Pasting LaTeX that MathQuill can't read on its own.
    const EX = '\\int_{-\\infty}^{\\infty} e^{-\\alpha x^2} \\, dx = \\sqrt{\\frac{\\pi}{\\alpha}} \\quad \\Longrightarrow \\quad \\frac{\\partial \\mathcal{L}}{\\partial q_i} - \\frac{d}{dt} \\left( \\frac{\\partial \\mathcal{L}}{\\partial \\dot{q}_i} \\right) = \\sum_{j=1}^{n} \\lambda_j \\frac{\\partial f_j}{\\partial q_i}';
    const squash = s => s.replace(/\s+/g, '');
    const roundTrip = l => { const mf = field(); mf.latex(LatexFix.prepare(l)); return mf.latex(); };
    check('LaTeX fix: the pasted example is readable', LatexFix.accepts(LatexFix.prepare(EX)));
    const rt = roundTrip(EX);
    check('LaTeX fix: example keeps \\mathcal, \\dot and \\,', /\\mathcal\{L\}/.test(rt) && /\\dot\{q\}_i/.test(rt) && /\\,/.test(rt), rt);
    for (const l of ['\\mathbb{R}', '\\tfrac{1}{2}', '\\hat{x}+\\tilde{y}', '\\left.\\frac{df}{dx}\\right|_{x=0}', '\\langle u,v\\rangle', '\\{1,2\\}', '\\|v\\|',
      '\\begin{pmatrix}a&b\\\\c&d\\end{pmatrix}', 'f(x)=\\begin{cases}x&x\\ge0\\\\-x&x<0\\end{cases}', '\\begin{aligned}a&=b\\\\&=c\\end{aligned}',
      '\\boxed{E=mc^2}', '\\overset{!}{=}', '\\underbrace{a+b}_{n}', 'a\\equiv b\\pmod{n}', '\\sum\\limits_{i=1}^n i', '\\displaystyle\\int f', '\\iint_D f\\,dA',
      '\\foo{x}+1', '\\color{red}{x}', '\\mathfrak{g}', '\\text{if } x>0', '\\left\\langle x\\right\\rangle', '\\binom{n}{k}\\;\\!']) {
      const p = LatexFix.prepare(l);
      check('LaTeX fix: ' + l, LatexFix.accepts(p) && LatexFix.showsCode(p) === /\\foo/.test(l), roundTrip(l));
    }
    check('LaTeX fix: unknown command shown as code and kept', /\\foo\{x\}/.test(roundTrip('\\foo{x}+1')));
    check('LaTeX fix: original LaTeX comes back unchanged', ['\\mathcal{L}', '\\dot{q}_i', '\\begin{pmatrix}a&b\\\\c&d\\end{pmatrix}', '\\left.x\\right|'].every(l => squash(roundTrip(l)) === squash(l)));
    check('LaTeX fix: looks like LaTeX', LatexFix.looksLikeLatex(EX) && LatexFix.looksLikeLatex('$x^2$') && !LatexFix.looksLikeLatex('Hello world') &&
      !LatexFix.looksLikeLatex('C:\\Users\\me\\file.txt'));

    const paste = (target, text, html) => {
      const dt = new DataTransfer();
      dt.setData('text/plain', text);
      if (html) dt.setData('text/html', html);
      target.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
    };
    App.setDocument('<p>start</p>', 'Paste');
    selectText(docEl.querySelector('p').firstChild, 5, 5);
    paste(docEl, EX);
    let pasted = docEl.querySelector('.eq');
    check('paste LaTeX into text makes an equation', !!pasted && squash(pasted.getAttribute('data-latex')) === squash(EX) &&
      !!pasted.querySelector('.mq-root-block') && pasted.querySelector('.mq-root-block').children.length > 5, docEl.innerHTML.slice(0, 300));
    App.setDocument('<p>start</p>', 'Paste');
    selectText(docEl.querySelector('p').firstChild, 5, 5);
    paste(docEl, 'Area is $\\pi r^2$ and \\(2\\pi r\\) around.');
    check('paste text with $…$ keeps its equations', docEl.querySelectorAll('.eq').length === 2 && /Area is/.test(docEl.textContent), docEl.innerHTML.slice(0, 200));
    App.setDocument('<p>start</p>', 'Paste');
    selectText(docEl.querySelector('p').firstChild, 5, 5);
    paste(docEl, 'x2', '<p>See <span class="katex"><span class="katex-mathml"><math><semantics><mrow><msup><mi>x</mi><mn>2</mn></msup></mrow>' +
      '<annotation encoding="application/x-tex">x^2</annotation></semantics></math></span><span class="katex-html" aria-hidden="true">x2</span></span> here</p>');
    pasted = docEl.querySelector('.eq');
    check('paste from a KaTeX web page uses its LaTeX', !!pasted && pasted.getAttribute('data-latex') === 'x^2' &&
      docEl.querySelectorAll('.eq').length === 1 && !/katex|x2/.test(docEl.innerHTML.replace(/<span class="eq"[\s\S]*?data-latex="x\^2"/, '')) &&
      /See/.test(docEl.textContent) && /here/.test(docEl.textContent), docEl.innerHTML.slice(0, 300));
    App.setDocument('<p><span class="eq" data-latex="a+"></span></p>', 'Paste');
    App.openEquation(docEl.querySelector('.eq'));
    paste(App.state.active.el.querySelector('textarea') || App.state.active.el, '\\mathcal{L}+\\dot{q}');
    check('paste LaTeX inside an open equation', /^a\+\\mathcal\{L\}\+\\dot\{q\}/.test(App.state.active.mf.latex()), App.state.active.mf.latex());
    App.closeEquation(null);

    // Word export of the same LaTeX.
    const omEx = Docx.latexToOmml(EX);
    check('Word: pasted example converts', wellFormed(omEx) && !/\\/.test(ommlText(omEx)) && /ℒ/.test(ommlText(omEx)), ommlText(omEx));
    const omMat = Docx.latexToOmml('\\begin{pmatrix}a&b\\\\c&d\\end{pmatrix}');
    check('Word: matrix', wellFormed(omMat) && /<m:m>/.test(omMat) && (omMat.match(/<m:mr>/g) || []).length === 2 && /begChr m:val="\("/.test(omMat), ommlText(omMat));
    const omCases = Docx.latexToOmml('f(x)=\\begin{cases}x&x\\ge0\\\\-x&x<0\\end{cases}');
    check('Word: cases', wellFormed(omCases) && /<m:eqArr>/.test(omCases) && /begChr m:val="\{"/.test(omCases), ommlText(omCases));

    // Dark mode.
    App.setDocument('<p><span class="eq" data-latex="\\frac{1}{2}"></span></p>', 'Dark');
    App.setTheme('dark');
    const bodyBg = getComputedStyle(document.body).backgroundColor;
    const den = docEl.querySelector('.mq-denominator');
    check('dark mode', document.documentElement.dataset.theme === 'dark' && bodyBg === 'rgb(31, 31, 34)', bodyBg);  // --bg in dark mode (#1f1f22)
    check('dark mode accent is Ulysses yellow', getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() === '#ffcc00');
    check('fraction line visible in dark mode', !!den && getComputedStyle(den).borderTopColor === getComputedStyle(den).color, den && getComputedStyle(den).borderTopColor);
    App.setTheme('light');
    check('light mode back', getComputedStyle(document.body).backgroundColor === 'rgb(241, 243, 244)');
  } catch (e) {
    out.push('ERROR ' + e.stack);
  }
  if (window.__errors.length) out.unshift('PAGE ERRORS: ' + window.__errors.join(' | '));
  const pre = document.getElementById('selftest');
  pre.hidden = false;
  pre.textContent = out.join('\n');
})();
