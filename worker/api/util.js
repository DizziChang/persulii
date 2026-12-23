/* 共用小工具：JSON 回應、錯誤、台灣時間 */

export class HttpError extends Error {
  constructor(status, code, message) {
    super(message || code);
    this.status = status;
    this.code = code;
  }
}

export function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...headers
    }
  });
}

/* 會改資料的請求一律要求 JSON body：跨站表單送不出 application/json，
   等於多一層 CSRF 防護（後台 cookie 另有 SameSite=Lax）。 */
export async function readJson(request) {
  const ct = request.headers.get('Content-Type') || '';
  if (!ct.toLowerCase().startsWith('application/json')) {
    throw new HttpError(415, 'json_required', '請以 JSON 送出');
  }
  try {
    return await request.json();
  } catch {
    throw new HttpError(400, 'bad_json', '資料格式錯誤');
  }
}

export const uuid = () => crypto.randomUUID();
export const nowIso = () => new Date().toISOString();

/* ── 台灣時間（UTC+8，無日光節約）──────────────────────────── */
const TW_OFFSET_MS = 8 * 3600 * 1000;

/** 某個時間點在台灣的日期 YYYY-MM-DD */
export function twDate(at = new Date()) {
  const t = typeof at === 'string' ? Date.parse(at) : at.getTime();
  return new Date(t + TW_OFFSET_MS).toISOString().slice(0, 10);
}

/** 日期加 1 年；2/29 落到非閏年時取 2/28 */
export function addOneYear(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const ny = y + 1;
  const last = new Date(Date.UTC(ny, m, 0)).getUTCDate();
  return `${ny}-${String(m).padStart(2, '0')}-${String(Math.min(d, last)).padStart(2, '0')}`;
}

/** b 比 a 晚幾天（兩者皆 YYYY-MM-DD） */
export function daysBetween(a, b) {
  return Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400000);
}

/** 台灣手機號碼正規化成 09 開頭 10 碼，+886 開頭轉回 0；市話或位數不對回傳 null（js/shop.js 有同樣的檢查） */
export function normalizeMobile(raw) {
  const p = String(raw || '').replace(/[\s\-()（）]/g, '').replace(/^\+?8860?/, '0');
  return /^09\d{8}$/.test(p) ? p : null;
}

export function maskPhone(p) {
  if (!p) return '';
  return '*'.repeat(Math.max(0, p.length - 3)) + p.slice(-3);
}

export function isLocalHost(url) {
  const h = url.hostname;
  return h === 'localhost' || h === '127.0.0.1' || h === '[::1]';
}

/** 測試用的 workers.dev 與本機開發：不受維護模式影響，超商取貨可以用綠界的測試環境。
    採「白名單」而非列出正式網域，因為之後若再綁其他自訂網域（www、.com 轉址等），
    預設就是正式網址，不會漏網。 */
export function isTestHost(hostname) {
  const h = hostname.toLowerCase();
  return h.endsWith('.workers.dev') || h === 'localhost' || h === '127.0.0.1' || h === '[::1]';
}

/** 本機測試模式：.dev.vars 設 DEV_AUTH=1，且只在 localhost 生效 */
export function devAuthOn(env, url) {
  return env.DEV_AUTH === '1' && isLocalHost(url);
}
