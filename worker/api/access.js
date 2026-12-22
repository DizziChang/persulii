/* 訂單後台的門禁：Cloudflare Access（email 驗證碼）
   Access 應用程式「沛素會員後台」已保護 /admin/orders 與 /api/admin，允許的 email 在
   Cloudflare Zero Trust 後台管理。這裡再驗一次 JWT，從 *.workers.dev 繞過來也進不去。
   沒設定 ACCESS_TEAM_DOMAIN／ACCESS_AUD 時一律拒絕，不會在沒有保護的情況下開放。 */

import { HttpError, devAuthOn } from './util.js';

const denied = () => new HttpError(403, 'access_invalid', '登入已失效，請重新整理頁面');

function b64urlToBytes(s) {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}
const decodeJson = (s) => JSON.parse(new TextDecoder().decode(b64urlToBytes(s)));

let certs = { at: 0, keys: null };
async function accessKeys(domain) {
  if (certs.keys && Date.now() - certs.at < 3600_000) return certs.keys;
  const res = await fetch(`https://${domain}/cdn-cgi/access/certs`);
  if (!res.ok) throw new HttpError(503, 'access_certs', '無法取得 Cloudflare Access 憑證');
  certs = { at: Date.now(), keys: (await res.json()).keys };
  return certs.keys;
}

/** 通過時回傳管理員 email，否則丟出 HttpError */
export async function requireAdmin(env, request, url) {
  if (devAuthOn(env, url)) return 'dev@localhost';
  if (!env.ACCESS_TEAM_DOMAIN || !env.ACCESS_AUD) {
    throw new HttpError(503, 'access_not_configured', 'Cloudflare Access 尚未設定，暫不開放');
  }
  const [h, p, s] = (request.headers.get('Cf-Access-Jwt-Assertion') || '').split('.');
  if (!h || !p || !s) {
    /* 測試網址（*.workers.dev）沒有設 Access 就不會出現登入頁，重新整理也沒用，直接說明去哪裡看 */
    if (url.hostname.endsWith('.workers.dev')) {
      throw new HttpError(403, 'no_login_here', '這裡是測試網址，沒有開放登入後台。網站上線後，請到 https://persulii.com.tw/admin/orders/ 登入查看訂單');
    }
    throw new HttpError(403, 'access_required', '登入已過期，請重新登入');
  }

  let header, payload, sig;
  try {
    header = decodeJson(h);
    payload = decodeJson(p);
    sig = b64urlToBytes(s);
  } catch {
    throw denied();
  }
  const jwk = (await accessKeys(env.ACCESS_TEAM_DOMAIN)).find((k) => k.kid === header.kid);
  if (!jwk) throw denied();
  const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, sig, new TextEncoder().encode(h + '.' + p));
  const aud = [].concat(payload.aud || []);
  if (!ok || !aud.includes(env.ACCESS_AUD) || payload.iss !== `https://${env.ACCESS_TEAM_DOMAIN}`
    || !(payload.exp * 1000 > Date.now())) throw denied();
  return payload.email || payload.sub;
}
