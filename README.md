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
| `js/selftest.js` | Automatic checks: open `index.html?selftest` |
| `vendor/` | MathQuill (the equation engine Abitti also uses) and jQuery |

## Saving

- **Save / Save as** writes `.md`, `.html`, `.tex` or `.txt`. Pick the type in the save dialog.
- `.md` and `.html` reopen exactly as you saved them. `.tex` is export-only.
- After the first save, every change is written to the file automatically (status bar: "All changes saved to …").
- Closing the page with changes that aren't in a file shows the browser's "Leave site?" warning.
- A backup is also kept in the browser, and it comes back when you reopen the page.

## Pictures

Paste a screenshot (Ctrl+V), drag a picture onto the page, or use the **Image** button.
Click a picture to select it, drag its corner to resize, press Delete to remove it.
Pictures are stored inside the document itself (in `.md` and `.html` files), so a file stays a single file.
Large pictures are scaled down to 1600 px wide. The `.tex` export shows a placeholder box instead of the picture.

## Look

**Theme ▾** (top right) switches between light, dark and "Auto" (follows Windows), sets the accent colour,
and turns the light tint behind equations on or off. Printing and PDFs are always light.
**Toolbar: Left / Top / Right** moves the toolbar into a column beside the page (the page itself doesn't move).
If the window is too narrow for the column, the toolbar goes back to the top until there is room again.
The browser remembers these settings, together with "Show LaTeX" and where the LaTeX box goes.
They are kept per browser: if you copy the folder to another computer, or clear browsing data, you have to choose them again.
