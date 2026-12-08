// End-to-end: how far the reader's anchor character moves on screen when the
// text resizes, with and without reading-position anchoring.
// Start the app first (npm start), then: node tests/browser/anchor_drift.mjs
import { launch, sleep, BASE_URL } from './cdp.mjs';
const c = await launch();
const { evalJs, goto } = c;
const click = (sel) => evalJs(`document.querySelector(${JSON.stringify(sel)}).click(); true`);
const setSim = (r) => evalJs(`window.leanread.app.tracker.setRelative(${r}); true`);
await goto(BASE_URL + '#/setup?next=demo');
await click('#btn-start-sim'); await sleep(300); await click('#btn-setup-next'); await sleep(400);
for (const [k, r] of [['upright', 1], ['near', 0.8], ['far', 1.4]]) { await setSim(r); await sleep(500); await click(`[data-capture="${k}"]`); await sleep(2300); }
await setSim(1); await click('#btn-calib-done'); await sleep(1500);
const mark = `(()=>{const pane=document.querySelector('#demo-pane');const pr=pane.getBoundingClientRect();const cr=document.querySelector('#demo-content').getBoundingClientRect();const y=pr.top+pr.height*0.33;const r=document.caretRangeFromPoint(cr.left+cr.width*0.15,y);let o=r.startOffset;const tx=r.startContainer.textContent;while(o<tx.length-1&&/\s/.test(tx[o]))o++;window.__a={node:r.startContainer,off:o,y0:(()=>{const q=document.createRange();q.setStart(r.startContainer,o);q.setEnd(r.startContainer,o+1);return q.getClientRects()[0].top})()};return true})()`;
const drift = `(()=>{const a=window.__a;const q=document.createRange();q.setStart(a.node,a.off);q.setEnd(a.node,a.off+1);const top=q.getClientRects()[0].top;return Math.round(top-a.y0)})()`;
const res = [];
for (const anchoring of [true, false]) {
  for (const policy of ['continuous', 'discrete']) {
    for (const scrollTo of [600, 1500, 2600]) {
      await evalJs(`document.querySelector('#opt-anchoring').checked=${anchoring}; document.querySelector('#opt-anchoring').dispatchEvent(new Event('change')); true`);
      await click(`[data-policy="${policy}"]`);
      await setSim(1); await sleep(2500);
      await evalJs(`document.querySelector('#demo-pane').scrollTop=${scrollTo}; true`); await sleep(200);
      await evalJs(mark);
      await setSim(1.45); await sleep(3500);
      res.push({ anchoring, policy, scrollTo, drift_px_leanback: await evalJs(drift) });
      await setSim(0.78); await sleep(3500);
      res.push({ anchoring, policy, scrollTo, drift_px_leanin: await evalJs(drift) });
    }
  }
}
console.log(JSON.stringify(res));
for (const anchoring of [true, false]) {
  const v = res.filter((r) => r.anchoring === anchoring).map((r) => Math.abs(r.drift_px_leanback ?? r.drift_px_leanin)).filter(Number.isFinite);
  console.log(`anchoring ${anchoring ? 'on ' : 'off'}: |drift| px = ${v.join(', ')} (max ${Math.max(...v)})`);
}
c.close(); process.exit(0);
