const SITE = 'https://empty-board.moreball.workers.dev';
const BASE = 'https://www.dgtbusan.com';
const KEY = process.env.PUSH_KEY;
const UA = 'Mozilla/5.0 (compatible; team-dashboard/1.0)';
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;
const mask = s => String(s).replace(UUID, '<UUID>');

if (!KEY) { console.error('PUSH_KEY 가 없어요'); process.exit(1); }

async function readDGT() {
  const r0 = await fetch(BASE + '/DGT/esvc', { headers: { 'user-agent': UA } });
  const html = await r0.text();
  const cookie = r0.headers.getSetCookie().map(c => c.split(';')[0]).join('; ');

  let csrf = (html.match(/<meta[^>]+name=["']_csrf["'][^>]+content=["']([^"']+)/i) || [])[1];
  let how = 'meta';
  if (!csrf) { csrf = (html.match(/csrf[^\n]{0,80}?["']([0-9a-f-]{36})["']/i) || [])[1]; how = 'csrf 근처'; }
  if (!csrf) { csrf = (html.match(UUID) || [])[0]; how = '페이지 안 UUID(추정)'; }
  if (!csrf) {
    console.error('토큰을 못 찾았어요. 받은 페이지 앞부분:\n' + mask(html.slice(0, 800)));
    throw new Error('csrf 없음');
  }
  console.log('토큰 위치:', how);

  const r = await fetch(BASE + '/DGT/esvc/emptyCntrAmount', {
    method: 'POST',
    headers: {
      'user-agent': UA, 'content-type': 'application/json',
      accept: 'application/json, text/javascript, */*; q=0.01',
      'x-requested-with': 'XMLHttpRequest', 'x-csrf-token': csrf,
      origin: BASE, referer: BASE + '/DGT/esvc', cookie,
    },
    body: JSON.stringify({ operatorFilters: [{}] }),
  });
  const text = await r.text();
  if (!r.ok) throw new Error('DGT HTTP ' + r.status + ' ' + mask(text.slice(0, 300)));
  let js;
  try { js = JSON.parse(text); } catch { throw new Error('JSON이 아님: ' + mask(text.slice(0, 300))); }

  const m = {};
  for (const x of js) {
    if (x.CTYPE !== 'GE') continue;
    const key = x.CSIZE === '20' ? 's20' : x.CSIZE === '40' ? 's40' : x.CSIZE === '40H' ? 's40h' : null;
    if (!key) continue;
    m[x.OPR] = m[x.OPR] || { op: x.OPR, s20: null, s40: null, s40h: null };
    m[x.OPR][key] = Number(x.QTY);
  }
  return Object.values(m);
}

(async () => {
  try {
    const rows = await readDGT();
    if (rows.length < 5) throw new Error('DGT 선사를 ' + rows.length + '곳만 읽었어요. 보내지 않아요');
    const r = await fetch(SITE + '/api/push', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-push-key': KEY },
      body: JSON.stringify({ terminal: 'DGT', rows }),
    });
    const t = await r.text();
    console.log('DGT 전송', r.status, t);
    if (!r.ok) process.exit(1);
  } catch (e) {
    console.error('실패:', e.message);
    process.exit(1);
  }
})();
