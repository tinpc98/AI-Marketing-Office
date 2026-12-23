import fs from 'node:fs';
import { controlFile, origin, random, sign } from './common.mjs';

// The launcher verifies a fresh challenge before trusting a loopback listener.
// No permanent key goes in a URL or in a browser process argument.
export async function control(action) {
  const nonce = Date.now() + '-' + random();
  const key = fs.existsSync(controlFile) ? fs.readFileSync(controlFile, 'utf8') : '';
  let response;
  try {
    response = await fetch(origin + '/_control/' + action, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(3000),
      headers: { 'x-aimo-nonce': nonce, 'x-aimo-signature': sign(key, action + nonce) }
    });
  } catch (error) {
    if (error.cause?.code === 'ECONNREFUSED') return null;
    throw new Error('Dịch vụ không phản hồi trên cổng 39831.');
  }
  if (response.status === 503) return { starting: true };
  const result = await response.json().catch(() => ({}));
  if (!key || result.proof !== sign(key, nonce + result.ticket)) throw new Error('Cổng 39831 đang được chương trình hoặc tài khoản khác sử dụng.');
  if (!response.ok) throw new Error(result.error || 'Dịch vụ đang bận.');
  return result;
}

export function gate(app, key, stop) {
  const tickets = new Set();
  const used = new Set();
  app.use((req, res, next) => {
    res.set({
      'Content-Security-Policy': "default-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https://*.fbcdn.net https://*.fbsbx.com https://*.facebook.com; media-src 'self' blob:; form-action 'self'",
      'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'Cache-Control': 'no-store'
    });
    if ('http://' + req.headers.host !== origin || (req.headers.origin && req.headers.origin !== origin)) return res.sendStatus(403);
    next();
  });
  app.post('/_control/:action', (req, res) => {
    const { action } = req.params;
    const nonce = req.get('x-aimo-nonce') || '';
    if (!['open', 'stop', 'probe'].includes(action) || !/^\d{13}-[0-9a-f]{64}$/.test(nonce)
      || Math.abs(Date.now() - Number(nonce.split('-')[0])) > 30000 || used.has(nonce)
      || req.get('x-aimo-signature') !== sign(key, action + nonce)) return res.sendStatus(403);
    used.add(nonce);
    setTimeout(() => used.delete(nonce), 60000).unref();
    const ticket = random();
    const proof = sign(key, nonce + ticket);
    if (action === 'open') {
      tickets.add(ticket);
      setTimeout(() => tickets.delete(ticket), 30000).unref();
    }
    if (action === 'stop' && !stop(res)) return res.status(409).json({ ticket, proof, error: 'Chờ tác vụ hoàn tất rồi thử lại.' });
    res.json({ ticket, proof });
  });
  app.get('/_open/:ticket', (req, res) => {
    if (!tickets.delete(req.params.ticket)) return res.sendStatus(403);
    const until = Date.now() + 12 * 3600000;
    res.cookie('aimo', until + '.' + sign(key, 'session:' + until), { httpOnly: true, sameSite: 'strict', path: '/api' });
    res.redirect(303, '/');
  });
  app.use('/api', (req, res, next) => {
    // OAuth callback has its own one-use state validation.
    if (req.path === '/meta/oauth/callback' && req.method === 'GET') return next();
    const match = /(?:^|;\s*)aimo=(\d+)\.([0-9a-f]{64})(?:;|$)/.exec(req.get('cookie') || '');
    if (!match || Date.now() >= Number(match[1]) || match[2] !== sign(key, 'session:' + match[1])) {
      return res.status(401).json({ error: 'Hãy mở lại AI Marketing Office từ biểu tượng ứng dụng.' });
    }
    if ((!['GET', 'HEAD'].includes(req.method) && req.get('origin') !== origin)
      || (req.get('sec-fetch-site') && !['same-origin', 'none'].includes(req.get('sec-fetch-site')))) return res.sendStatus(403);
    next();
  });
}
