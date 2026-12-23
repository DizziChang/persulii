/* 配送方式，以及超商取貨的選門市
     GET  /api/store-map?ship=seven  帶客人到綠界的門市電子地圖（各超商自己的地圖頁）
     POST /api/store-map             客人選好後，綠界讓瀏覽器把門市送回這裡，再回結帳頁
   規格：https://developers.ecpay.com.tw/8795/ 。規格要求同一個視窗開啟，不可用新視窗或 iframe。 */

import catalog from '../../content/shop-catalog.json';
import { isTestHost } from './util.js';

/* 特店編號不是機密，開啟地圖不需要金鑰。content/settings-shipping.json 還沒填編號時，測試網址改用綠界公開的測試特店：
   不會出現地圖，固定帶回一間測試門市。正式網址沒有編號就不開放超商取貨。 */
const TEST_MERCHANT_ID = '2000933';

function storeMap(url) {
  if (catalog.cvsMerchantId) return { merchantId: catalog.cvsMerchantId, action: 'https://logistics.ecpay.com.tw/Express/map' };
  return isTestHost(url.hostname) ? { merchantId: TEST_MERCHANT_ID, action: 'https://logistics-stage.ecpay.com.tw/Express/map' } : null;
}

/** 目前網址可以選的配送方式（js/shop.js 的 availableMethods 有同樣的判斷） */
export const availableMethods = (url) => catalog.shipping.filter((m) => m.enabled && (!m.cvsType || storeMap(url)));

/** 整理門市資料，格式不對時回傳 null */
export function readStore(raw) {
  const [id, name, address] = ['id', 'name', 'address'].map((k) => (typeof raw?.[k] === 'string' ? raw[k].trim() : ''));
  return /^[0-9A-Za-z]{3,9}$/.test(id) && name && name.length <= 30 && address.length <= 100 ? { id, name, address } : null;
}

const attr = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const page = (title, body) => new Response(`<!DOCTYPE html>
<html lang="zh-Hant"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0">
<meta name="robots" content="noindex"><title>${title}</title></head>
<body style="margin:0;padding:40vh 24px 0;text-align:center;font-family:sans-serif;color:#2a2a2a"><p>${title}…</p>${body}</body></html>`, {
  headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }
});

export function openStoreMap(request, url) {
  const method = availableMethods(url).find((m) => m.cvsType && m.id === url.searchParams.get('ship'));
  if (!method) return Response.redirect(url.origin + '/checkout', 302);
  const { merchantId, action } = storeMap(url);
  const fields = {
    MerchantID: merchantId,
    LogisticsType: 'CVS',
    LogisticsSubType: method.cvsType,
    IsCollection: 'N',
    ServerReplyURL: url.origin + '/api/store-map',
    Device: /Mobi/i.test(request.headers.get('User-Agent') || '') ? '1' : '0'
  };
  return page('正在開啟門市地圖', `<form method="post" action="${action}">${Object.entries(fields)
    .map(([k, v]) => `<input type="hidden" name="${k}" value="${attr(v)}">`).join('')}</form><script>document.forms[0].submit()</script>`);
}

export async function receiveStore(request) {
  const form = await request.formData().catch(() => new FormData());
  const method = catalog.shipping.find((m) => m.cvsType && m.cvsType === form.get('LogisticsSubType'));
  const store = readStore({ id: form.get('CVSStoreID'), name: form.get('CVSStoreName'), address: form.get('CVSAddress') });
  /* ps_store 由 js/shop.js 的結帳頁讀取；< 要跳脫，門市名稱才不會被當成 HTML */
  const save = method && store
    ? `try{sessionStorage.setItem('ps_store',${JSON.stringify(JSON.stringify({ ship: method.id, ...store })).replace(/</g, '\\u003c')})}catch(e){}`
    : '';
  return page('正在回到結帳頁', `<script>${save}location.replace('/checkout')</script>`);
}
