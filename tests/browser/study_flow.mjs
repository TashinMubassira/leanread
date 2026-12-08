// End-to-end: one full study session with the simulator (timings shortened).
// Start the app first (npm start), then: node tests/browser/study_flow.mjs
import { launch, sleep, SCRATCH, BASE_URL } from './cdp.mjs';
import { mkdirSync, readdirSync } from 'node:fs';

const DL = `${SCRATCH}/downloads`;
mkdirSync(DL, { recursive: true });
const before = new Set(readdirSync(DL));
const B = BASE_URL;
const c = await launch();
const { evalJs, shot, goto, logs } = c;
const click = (sel) => evalJs(`(()=>{const el=document.querySelector(${JSON.stringify(sel)}); if(!el) throw new Error('missing '+${JSON.stringify(sel)}); el.click(); return true})()`);
const setSim = (r) => evalJs(`window.leanread.app.tracker.setRelative(${r}); true`);
const view = () => evalJs(`window.leanread.study.currentView + ' ' + location.hash`);
const out = [];
try {
  await goto(B + '#/study');
  // speed up timings via the shared CONFIG module instance
  await evalJs(`import('/js/config.js').then(m=>{m.CONFIG.study.minReadingMs=3000; m.CONFIG.study.postureSegmentMs=6000; return true})`);
  await evalJs(`document.querySelector('#pid').value='PTEST'; const n=document.querySelector('#pnum'); n.value='4'; n.dispatchEvent(new Event('input')); document.querySelector('#consent').checked=true; true`);
  out.push('order preview: ' + (await evalJs(`document.querySelector('#order-preview').textContent`)));
  await shot('10-study-start');
  await evalJs(`document.querySelector('#study-form').requestSubmit(); true`);
  await sleep(500);
  out.push('after submit: ' + (await view()));
  await click('#btn-start-sim'); await sleep(300);
  await click('#btn-setup-next'); await sleep(500);
  out.push('now: ' + (await view()));
  await setSim(1.0); await sleep(500);
  await click('[data-capture="upright"]'); await sleep(2300);
  await setSim(0.8); await sleep(500);
  await click('[data-capture="near"]'); await sleep(2300);
  await setSim(1.4); await sleep(500);
  await click('[data-capture="far"]'); await sleep(2300);
  await setSim(1.0);
  await click('#btn-calib-done'); await sleep(800);
  out.push('after calibration: ' + (await view()) + ' / ' + (await evalJs(`document.querySelector('#intro-title').textContent`)));
  // practice
  await click('#btn-intro-start'); await sleep(10500);
  await click('#btn-done-reading'); await sleep(400);
  out.push('after practice: ' + (await view()) + ' / ' + (await evalJs(`document.querySelector('#intro-title').textContent`)));
  for (let trial = 1; trial <= 3; trial++) {
    await click('#btn-intro-start'); await sleep(300);
    // cue schedule (6 s segments): upright 0-6, back 6-12, in 12-18
    await setSim(1.0); await sleep(3000);
    await click('#screen-study [data-zoom="in"]'); // one manual zoom
    await sleep(3200);
    await setSim(1.45); await sleep(2000); // comply with lean back
    if (trial === 1) await shot('11-study-reading');
    await setSim(1.0); await sleep(2500); // compensatory lean-in during "back" (after 4 s grace? cue started at 6 s, now ~8.5–11 s)
    await click('#btn-done-reading'); await sleep(400);
    out.push(`trial ${trial} → ` + (await view()));
    await evalJs(`document.querySelectorAll('#quiz-form fieldset').forEach(fs=>fs.querySelector('input').click()); document.querySelector('#quiz-form').requestSubmit(); true`);
    await sleep(300);
    if (trial === 1) {
      await shot('12-survey');
      out.push('sim panel hidden on survey: ' + (await evalJs(`document.querySelector('#sim-panel').hidden`)));
      // submit survey incomplete first to check validation
      await evalJs(`document.querySelector('#survey-form').requestSubmit(); true`);
      out.push('incomplete survey error shown: ' + (await evalJs(`!document.querySelector('#survey-error').hidden`)));
    }
    await evalJs(`document.querySelectorAll('#survey-form tr[data-name]').forEach(tr=>tr.querySelectorAll('input')[3].click()); document.querySelector('#survey-form').requestSubmit(); true`);
    await sleep(400);
    out.push(`after survey ${trial}: ` + (await view()));
  }
  await evalJs(`const s=[...document.querySelectorAll('#final-form select')]; s[0].selectedIndex=2; s[1].selectedIndex=1; s[2].selectedIndex=3; document.querySelector('#final-form').requestSubmit(); true`);
  await sleep(1500);
  out.push('final: ' + (await view()));
  out.push('summary: ' + (await evalJs(`document.querySelector('#done-summary').innerText`)));
  await shot('13-done');
  out.push('new download: ' + readdirSync(DL).filter((f) => !before.has(f)).join(', '));
} catch (e) {
  out.push('ERROR: ' + e.message);
  await shot('ERR');
}
console.log(out.join('\n'));
console.log('--- browser logs ---\n' + logs.join('\n'));
c.close();
process.exit(0);
