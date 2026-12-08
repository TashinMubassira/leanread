// Applies the text size chosen by a policy to a reading pane, and keeps the
// reader's place when the text reflows (reading-position anchoring).
//
// Anchoring: before a resize we find the exact character under an anchor line
// (1/3 down the pane). After the resize we scroll so that the same character is
// back under the anchor line. The browser's own scroll anchoring is disabled in
// CSS (overflow-anchor: none) so the two mechanisms do not fight.

import { CONFIG } from './config.js';

function caretAt(x, y) {
  if (document.caretRangeFromPoint) return document.caretRangeFromPoint(x, y);
  if (document.caretPositionFromPoint) {
    const p = document.caretPositionFromPoint(x, y);
    if (!p) return null;
    const r = document.createRange();
    r.setStart(p.offsetNode, p.offset);
    r.collapse(true);
    return r;
  }
  return null;
}

function rectOfOffset(node, offset) {
  const r = document.createRange();
  const len = node.textContent.length;
  const start = Math.min(offset, Math.max(0, len - 1));
  r.setStart(node, start);
  r.setEnd(node, Math.min(len, start + 1));
  const rects = r.getClientRects();
  return rects.length ? rects[0] : r.getBoundingClientRect();
}

export class TextController {
  constructor(pane, content, opts = {}) {
    this.pane = pane; // scrolling element
    this.content = content; // element whose font-size is set
    this.opts = { ...CONFIG.typography, ...opts };
    this.baseSizePx = this.opts.baseSizePx;
    this.policyScale = 1;
    this.manual = 1;
    this.anchoring = true;
    this.sizePx = null;
    this.listeners = new Set();
    this.apply('init');
  }

  onChange(cb) {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  setBaseSize(px) {
    this.baseSizePx = px;
    this.apply('base');
  }

  setScale(scale) {
    this.policyScale = scale;
    this.apply('policy');
  }

  zoom(direction) {
    const step = this.opts.manualStep;
    if (direction === 'in') this.manual *= step;
    else if (direction === 'out') this.manual /= step;
    else this.manual = 1;
    this.apply('manual');
  }

  targetSize() {
    const { minSizePx, maxSizePx, quantumPx } = this.opts;
    const raw = this.baseSizePx * this.policyScale * this.manual;
    const clamped = Math.min(maxSizePx, Math.max(minSizePx, raw));
    return Math.round(clamped / quantumPx) * quantumPx;
  }

  apply(cause) {
    const px = this.targetSize();
    if (px === this.sizePx) return;
    const prev = this.sizePx;
    // A reader who has not scrolled yet stays at the top of the text.
    const atTop = this.pane.scrollTop < 4;
    const anchor = this.anchoring && prev !== null && !atTop ? this.captureAnchor() : null;
    this.content.style.fontSize = `${px}px`;
    this.sizePx = px;
    if (anchor) this.restoreAnchor(anchor);
    for (const cb of this.listeners) cb({ px, prev, cause, scale: this.policyScale, manual: this.manual });
  }

  anchorY() {
    const r = this.pane.getBoundingClientRect();
    return r.top + r.height * this.opts.anchorRatio;
  }

  captureAnchor() {
    const paneRect = this.pane.getBoundingClientRect();
    if (paneRect.height === 0) return null;
    const y = this.anchorY();
    const contentRect = this.content.getBoundingClientRect();
    // Probe a few x positions in case the anchor line falls in a gap.
    for (const fx of [0.15, 0.35, 0.6]) {
      const x = contentRect.left + contentRect.width * fx;
      for (const dy of [0, -12, 12, -24, 24]) {
        const range = caretAt(x, y + dy);
        const node = range?.startContainer;
        if (node && node.nodeType === Node.TEXT_NODE && this.content.contains(node)) {
          // A space at a line break belongs to either line after reflow, so
          // anchor on the next visible character instead.
          const text = node.textContent;
          let offset = range.startOffset;
          while (offset < text.length - 1 && /\s/.test(text[offset])) offset++;
          const rect = rectOfOffset(node, offset);
          return { node, offset, top: rect.top - y };
        }
      }
    }
    return this.captureParagraphAnchor(y);
  }

  // Fallback: remember which block is under the line and how far into it.
  captureParagraphAnchor(y) {
    for (const el of this.content.children) {
      const r = el.getBoundingClientRect();
      if (r.top <= y && r.bottom >= y && r.height > 0) {
        return { el, fraction: (y - r.top) / r.height };
      }
    }
    return null;
  }

  restoreAnchor(anchor) {
    const y = this.anchorY();
    let delta = 0;
    if (anchor.node && anchor.node.isConnected) {
      const rect = rectOfOffset(anchor.node, anchor.offset);
      delta = rect.top - y - anchor.top;
    } else if (anchor.el) {
      const r = anchor.el.getBoundingClientRect();
      delta = r.top + r.height * anchor.fraction - y;
    }
    if (delta) this.pane.scrollTop += delta;
  }
}
