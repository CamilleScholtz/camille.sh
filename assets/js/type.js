/* Sets the type of a plate on a canvas, letter by letter from where the
   browser put it, so kerning, wraps and soft hyphens carry over. `box` turns
   a client rect into canvas pixels, `d` is canvas pixels per CSS pixel. */
export function setType(g, el, box, d) {
  const range = document.createRange(), walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  const at = (node, i) => { range.setStart(node, i); range.setEnd(node, i + 1); return [...range.getClientRects()].at(-1); };
  g.textBaseline = 'alphabetic';
  for (let node; (node = walk.nextNode());) {
    const css = getComputedStyle(node.parentElement), size = parseFloat(css.fontSize) * d;
    g.font = `${css.fontStyle} ${css.fontWeight} ${size}px ${css.fontFamily}`;
    const up = g.measureText('x').fontBoundingBoxAscent;
    [...node.data].forEach((letter, i) => {
      if (letter === '\u00ad' || !letter.trim()) return;
      const rect = at(node, i); if (!rect) return;
      const [x, y] = box(rect); g.fillText(letter, x, y + up);
      /* A soft hyphen that broke the line shows up at the end of the line before. */
      if (node.data[i - 1] !== '\u00ad') return;
      const before = at(node, i - 2);
      if (before.top < rect.top - 4) { const [bx, by, bw] = box(before); g.fillText('-', bx + bw, by + up); }
    });
    if (!css.textDecorationLine.includes('underline')) continue;
    range.selectNodeContents(node);
    for (const rect of range.getClientRects()) { const [x, y, w] = box(rect); g.fillRect(x, Math.round(y + up + size * .25), w, Math.max(1, Math.round(d))); }
  }
}

/* The redactions in it. */
export function setBars(g, el, box) {
  for (const bar of el.querySelectorAll('.censor')) { g.fillStyle = getComputedStyle(bar).backgroundColor; g.fillRect(...box(bar.getBoundingClientRect())); }
}
