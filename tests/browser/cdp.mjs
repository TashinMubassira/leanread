// Minimal Chrome DevTools Protocol driver for end-to-end tests (no dependencies).
// Env: CHROME_PATH (default: macOS Chrome), LEANREAD_URL (default http://localhost:8000/)
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const SCRATCH = join(tmpdir(), 'leanread-e2e');
export const BASE_URL = process.env.LEANREAD_URL || 'http://localhost:8000/';
const PORT = 9333;
const CHROME = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

export async function launch({ fakeCamera = false } = {}) {
  mkdirSync(`${SCRATCH}/chrome-profile`, { recursive: true });
  mkdirSync(`${SCRATCH}/downloads`, { recursive: true });
  mkdirSync(`${SCRATCH}/shots`, { recursive: true });
  const args = [
    '--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${SCRATCH}/chrome-profile`,
    '--no-first-run', '--no-default-browser-check', '--window-size=1440,900', '--autoplay-policy=no-user-gesture-required',
  ];
  if (fakeCamera) args.push('--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream');
  const proc = spawn(CHROME, [...args, 'about:blank'], { stdio: 'ignore' });
  let ver;
  for (let i = 0; i < 50; i++) {
    try { ver = await (await fetch(`http://127.0.0.1:${PORT}/json/version`)).json(); break; } catch { await sleep(200); }
  }
  const tab = await (await fetch(`http://127.0.0.1:${PORT}/json/new?about:blank`, { method: 'PUT' })).json();
  const ws = new WebSocket(tab.webSocketDebuggerUrl);
  await new Promise((r) => ws.addEventListener('open', r, { once: true }));
  let id = 0;
  const pending = new Map();
  const logs = [];
  ws.addEventListener('message', (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); return; }
    if (msg.method === 'Runtime.consoleAPICalled') logs.push(`[console.${msg.params.type}] ${msg.params.args.map((a) => a.value ?? a.description ?? '').join(' ')}`);
    if (msg.method === 'Runtime.exceptionThrown') logs.push(`[EXCEPTION] ${msg.params.exceptionDetails.exception?.description || msg.params.exceptionDetails.text}`);
    if (msg.method === 'Log.entryAdded' && msg.params.entry.level !== 'verbose') logs.push(`[log.${msg.params.entry.level}] ${msg.params.entry.text} ${msg.params.entry.url || ''}`);
  });
  const send = (method, params = {}) => new Promise((resolve) => { const i = ++id; pending.set(i, resolve); ws.send(JSON.stringify({ id: i, method, params })); });
  await send('Runtime.enable');
  await send('Log.enable');
  await send('Page.enable');
  await send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: `${SCRATCH}/downloads` }).catch(() => {});
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });

  const evalJs = async (expression) => {
    const res = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true });
    if (res.result?.exceptionDetails) throw new Error(`${expression}\n→ ${res.result.exceptionDetails.exception?.description || res.result.exceptionDetails.text}`);
    return res.result?.result?.value;
  };
  const shot = async (name) => {
    const res = await send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(`${SCRATCH}/shots/${name}.png`, Buffer.from(res.result.data, 'base64'));
  };
  const goto = async (url) => { await send('Page.navigate', { url }); await sleep(1500); };
  const close = () => { try { ws.close(); } catch {} proc.kill(); };
  return { send, evalJs, shot, goto, close, logs };
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
