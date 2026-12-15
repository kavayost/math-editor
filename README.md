# Math Editor

A document editor with Abitti-style equation typing. Every equation is stored as LaTeX.

## Running it

**Online:** https://kavayost.github.io/math-editor/ (works in any browser, nothing to install).

Offline: double-click `index.html` (or drag it into Edge or Chrome). No install and no internet are needed.
To use it on another computer, copy the whole folder (for example to OneDrive or a USB stick).

## Files

| Path | What it is |
|---|---|
| `index.html` | The page layout |
| `css/style.css` | Look and feel |
| `js/app.js` | Editor behaviour: equations, shortcuts, saving, autosave |
| `js/commands.js` | The list in the "Commands" panel. Add your own entries here |
| `js/formats.js` | Conversion to and from Markdown, LaTeX, HTML and text |
| `js/docx.js` | Word export, including LaTeX → Word equations |
| `js/latexfix.js` | Lets equations show (and paste) LaTeX the equation engine doesn't know |
| `js/selftest.js` | Automatic checks: open `index.html?selftest` |
| `vendor/` | MathQuill (the equation engine Abitti also uses) and jQuery |

## Saving

- **Save / Save as** writes `.md`, `.html`, `.tex` or `.txt`. Pick the type in the save dialog.
- `.md` and `.html` reopen exactly as you saved them. `.tex` is export-only.
- **File → Export as → Word (.docx)** makes a Word document. Equations become real Word equations
  (you can still edit them in Word), and headings, lists, bold/italic, font sizes, divider lines and pictures come along.
  Word files are export-only: keep the `.md` to go on editing here.
- After the first save, every change is written to the file automatically (status bar: "All changes saved to …").
- Closing the page with changes that aren't in a file shows the browser's "Leave site?" warning.
- A backup is also kept in the browser, and it comes back when you reopen the page.

**Which browser?** Use **Edge or Chrome**. Only they let a web page write into a file on your computer.
In Firefox and Safari everything else works, but saving is different: every Ctrl+S downloads a new copy
into your Downloads folder, and changes are not saved to the file automatically.
(The backup in the browser still works there.)

## Pasting LaTeX

- Paste a formula (`\frac{a}{b}`, `$x^2$`, `\[ … \]`) into the text: it becomes an equation.
- Paste text with `$…$` equations in it: the text comes in with its equations.
- Paste LaTeX into an open equation: it is added at the cursor.
- Equations copied from web pages that use KaTeX or MathJax (ChatGPT, Wikipedia, many school sites) come in as equations.

The equation engine (MathQuill) only knows part of LaTeX, so `js/latexfix.js` fills the gaps:
`\mathcal`, `\dot`, `\hat`, `\,`, `\left. … \right|`, matrices, `cases`, `aligned`, `\boxed` and more are drawn
as finished pieces of the equation. You can't edit inside them, but the LaTeX is kept exactly as pasted (also in
the Word export). A command nobody knows is shown as its code in a dashed box.

## Pictures

Paste a screenshot (Ctrl+V), drag a picture onto the page, or use the **Image** button.
Click a picture to select it, drag its corner to resize, press Delete to remove it.
Pictures are stored inside the document itself (in `.md` and `.html` files), so a file stays a single file.
Large pictures are scaled down to 1600 px wide. The `.tex` export shows a placeholder box instead of the picture.

## Look

**Theme ▾** (top right) switches between light, dark (styled after the Ulysses writing app: charcoal greys
and a yellow accent) and "Auto" (follows Windows), sets the accent colour,
turns the light tint behind equations on or off, and picks the equation font
(Cambria, the default; Calibri; or Classic, MathQuill's own Times New Roman + Symbola, as in Abitti). Printing and PDFs are always light.The browser remembers these settings, together with "Show LaTeX" and where the LaTeX box goes.
They are kept per browser: if you copy the folder to another computer, or clear browsing data, you have to choose them again.
