const { chromium } = require('playwright-core');

const SITE = 'https://empty-board.moreball.workers.dev';
const PAGE_URL = 'https://info.bct2-4.com/infoservice/index.html';
const KEY = process.env.PUSH_KEY;

if (!KEY) { console.error('PUSH_KEY 가 없어요'); process.exit(1); }

const val = t => {
  if (/문의/.test(t)) return -1;
  const n = Number(String(t).replace(/,/g, ''));
  return String(t).trim() !== '' && Number.isFinite(n) ? n : null;
};
const okCell = s => /^\d+$/.test(s) || /문의/.test(s);

async function readBCT() {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const page = await browser.newPage({ viewport: { width: 1400, height: 1600 } });
  try {
    await page.goto(PAGE_URL, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForFunction(() => document.body.innerText.includes('ZIM'), null, { timeout: 60000 });
    await page.waitForTimeout(3000);

    const cells = await page.evaluate(() => {
      const out = [];
      for (const d of document.querySelectorAll('div')) {
        if (d.children.length) continue;
        const t = (d.textContent || '').trim();
        if (!t || t.length > 20) continue;
        const r = d.getBoundingClientRect();
        if (r.width < 5 || r.height < 5) continue;
        out.push({ t, x: Math.round(r.left), y: Math.round(r.top) });
      }
      return out;
    });

    cells.sort((a, b) => a.y - b.y || a.x - b.x);
    const rows = [];
    for (const c of cells) {
      const last = rows[rows.length - 1];
      if (last && Math.abs(last.y - c.y) <= 4) last.cells.push(c);
      else rows.push({ y: c.y, cells: [c] });
    }

    const out = [];
    const seen = new Set();
    for (const r of rows) {
      r.cells.sort((a, b) => a.x - b.x);
      const t = r.cells.map(c => c.t);
      if (!/^(?=.*[A-Z])[A-Z0-9]{2,4}$/.test(t[0])) continue;
      if (seen.has(t[0])) continue;
      const v = t.slice(1, 8);
      if (v.length < 7 || !v.every(okCell)) continue;
      seen.add(t[0]);
      out.push({ op: t[0], s20: val(v[0]), s40: val(v[1]), s40h: val(v[2]) });
    }
    if (out.length < 5) throw new Error('BCT 선사를 ' + out.length + '곳만 읽었어요. 보내지 않아요');
    return out;
  } catch (e) {
    try { await page.screenshot({ path: 'bct-error.png' }); } catch (x) {}
    throw e;
  } finally {
    await browser.close();
  }
}

(async () => {
  try {
    const rows = await readBCT();
    console.log('읽음(40H):', rows.map(r => r.op + '=' + (r.s40h < 0 ? '문의' : r.s40h)).join(' '));
    const r = await fetch(SITE + '/api/push', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-push-key': KEY },
      body: JSON.stringify({ terminal: 'BCT', rows }),
    });
    const t = await r.text();
    console.log('BCT 전송', r.status, t);
    if (!r.ok) process.exit(1);
  } catch (e) {
    console.error('실패:', e.message);
    process.exit(1);
  }
})();
