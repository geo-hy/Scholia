// Where a press in a text belongs. WebKit counts the free space below the letters of a line to the next line, and below the last line
// to the end of the paragraph. In wide line spacing that is a third of the height, so that a selection began or ended a whole line off.
// Other engines share the space between the two lines, and nothing is done there.
const PRESS = (() => {
  const needed = /AppleWebKit/.test(navigator.userAgent) && !/Chrome|Chromium|Edg/.test(navigator.userAgent) && !!document.caretRangeFromPoint;
  const BLOCKS = 'p,h1,h2,h3,h4,li,td,th,figcaption,blockquote,div';
  const same = (a, b) => !!a && !!b && a.startContainer === b.startContainer && a.startOffset === b.startOffset;
  // Sizes on a page with zoom, in the measure of the pointer.
  const scale = root => { const z = +getComputedStyle(root).zoom || 1; return [z, Math.abs(root.getBoundingClientRect().width / root.offsetWidth - 1) < .01 ? z : 1]; };

  // The place in the text at a point, or null where WebKit is right.
  function place(root, x, y, plain) {
    const own = document.caretRangeFromPoint(x, y);
    if (!own || !root.contains(own.startContainer)) return null;
    const [z, k] = scale(root), box = root.getBoundingClientRect(), cs = getComputedStyle(root);
    const left = box.left * k + parseFloat(cs.paddingLeft) * z + 2, right = box.right * k - parseFloat(cs.paddingRight) * z - 2;
    const block = (x, y) => { const e = document.elementFromPoint(x, y), b = e && root.contains(e) ? e.closest(BLOCKS) : null; return b && (b === root ? plain : root.contains(b)) ? b : null; };
    const near = y => block(Math.max(left, Math.min(right, x)), y) || (x < left || x > right ? block((left + right) / 2, y) : null);
    let b = near(y);
    // Between two paragraphs the nearer one counts.
    if (!b) for (let d = 2; d < 40 && !b; d += 2) { b = near(y - d) || near(y + d); }
    if (!b || b.querySelector(':scope>img')) return null;
    const s = getComputedStyle(b), size = parseFloat(s.fontSize), high = parseFloat(s.lineHeight);
    const free = high ? (high - size * 1.13) / 2 * z : 0;
    if (!(free > .5)) return null;
    const r = b.getBoundingClientRect(), top = r.top * k + parseFloat(s.paddingTop) * z;
    let low = r.bottom * k - parseFloat(s.paddingBottom) * z;
    // The own text of a line in a list ends above the list in it.
    for (const q of b.children) if (q.matches('ul,ol')) { const u = q.getBoundingClientRect().top * k; if (y < u) low = Math.min(low, u - parseFloat(getComputedStyle(q).marginTop) * z); }
    const to = Math.max(top + free + 2, Math.min(y - free, low - free - 2));
    const c = document.caretRangeFromPoint(x, to);
    if (!c || !b.contains(c.startContainer) || same(c, own)) return null;
    // A citation or an equation is one piece: the place is before or after it.
    const piece = (c.startContainer.nodeType === 1 ? c.startContainer : c.startContainer.parentElement).closest('[contenteditable=false]');
    if (piece && piece !== root && root.contains(piece)) { const q = piece.getBoundingClientRect(); x < (q.left + q.right) / 2 * k ? c.setStartBefore(piece) : c.setStartAfter(piece); c.collapse(true); }
    return c;
  }

  // plain: text may stand in the root itself. skip: presses that belong to something else.
  function steady(root, { plain = false, skip = () => false } = {}) {
    if (!needed) return;
    let touch = false, last = null;
    root.addEventListener('pointerdown', e => { touch = e.pointerType === 'touch'; }, true);
    root.addEventListener('mousedown', e => {
      last?.();
      if (touch || e.button || e.ctrlKey || e.defaultPrevented || skip(e)) return;
      const s = getSelection(), old = s.rangeCount && !s.isCollapsed ? s.getRangeAt(0) : null, here = document.caretRangeFromPoint(e.clientX, e.clientY);
      // Chosen text may be about to be dragged away. Without a move the press only takes the choice back.
      const held = !e.shiftKey && e.detail === 1 && old && here && old.isPointInRange(here.startContainer, here.startOffset);
      const c = place(root, e.clientX, e.clientY, plain);
      let from = null, moved = false;
      const set = (a, o, c) => { if (s.anchorNode !== a || s.anchorOffset !== o || s.focusNode !== c.startContainer || s.focusOffset !== c.startOffset) s.setBaseAndExtent(a, o, c.startContainer, c.startOffset); };
      const begin = () => {
        if (!c) return;
        if (e.shiftKey && s.rangeCount && root.contains(s.anchorNode)) return set(s.anchorNode, s.anchorOffset, c);
        if (e.detail === 2) { const w = c.cloneRange(); w.expand?.('word'); s.removeAllRanges(); s.addRange(w); return; }
        if (e.detail === 1) s.collapse(c.startContainer, c.startOffset);
      };
      if (!held) setTimeout(() => { begin(); if (s.rangeCount && root.contains(s.anchorNode)) from = [s.anchorNode, s.anchorOffset]; });
      const go = m => {
        if (Math.abs(m.clientX - e.clientX) + Math.abs(m.clientY - e.clientY) > 3) moved = true;
        if (held || !from || !moved || e.detail > 1 || !from[0].isConnected) return;
        const t = place(root, m.clientX, m.clientY, plain);
        if (t) { m.preventDefault(); const a = from; set(...a, t); setTimeout(() => { if (a[0].isConnected) set(...a, t); }); return; }
        // WebKit moves the end by itself. The beginning stays where the press was.
        setTimeout(() => { if (from && s.rangeCount && (s.anchorNode !== from[0] || s.anchorOffset !== from[1]) && from[0].isConnected && root.contains(s.focusNode)) s.setBaseAndExtent(...from, s.focusNode, s.focusOffset); });
      };
      const end = m => {
        if (m?.type === 'mouseup' && moved) go(m);
        last = null;
        removeEventListener('mousemove', go, true); removeEventListener('mouseup', end, true); removeEventListener('blur', end);
        if (held && !moved && c) setTimeout(() => { if (s.isCollapsed) s.collapse(c.startContainer, c.startOffset); });
      };
      last = end;
      addEventListener('mousemove', go, true); addEventListener('mouseup', end, true); addEventListener('blur', end);
    });
  }
  return { steady, place, needed };
})();
