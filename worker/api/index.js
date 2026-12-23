/* /api/* 路由
     POST  /api/orders            客人結帳
     GET   /api/store-map         超商取貨：開啟門市地圖；POST 接收選好的門市
     GET   /api/admin/orders      訂單列表（?status=）
     PATCH /api/admin/orders/:id  改狀態 */

import { requireAdmin } from './access.js';
import { createOrder, listOrders, updateOrder } from './orders.js';
import { openStoreMap, receiveStore } from './shipping.js';
import { HttpError, json } from './util.js';

export async function handleApi(request, env) {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, '');
  const method = request.method;

  try {
    /* 門市由綠界的頁面送回來，來源不是本站；只交還給瀏覽器，不寫入資料庫 */
    if (path === '/api/store-map') return method === 'POST' ? await receiveStore(request) : openStoreMap(request, url);

    /* 會寫入的請求只收本站頁面送出的 */
    const origin = request.headers.get('Origin');
    if (method !== 'GET' && origin !== url.origin) throw new HttpError(403, 'bad_origin', '請從官網送出');
    if (!env.DB) throw new HttpError(503, 'no_db', '線上訂購暫時無法使用，請改用官方 LINE 洽詢');

    if (path === '/api/orders' && method === 'POST') return await createOrder(env, request);

    if (path.startsWith('/api/admin/')) {
      const admin = await requireAdmin(env, request, url);
      if (path === '/api/admin/orders' && method === 'GET') return await listOrders(env, url);
      const m = path.match(/^\/api\/admin\/orders\/([0-9a-f-]{36})$/);
      if (m && method === 'PATCH') return await updateOrder(env, request, m[1], admin);
    }
    return json({ error: 'not_found', message: '找不到這個 API' }, 404);
  } catch (e) {
    if (e instanceof HttpError) return json({ error: e.code, message: e.message }, e.status);
    console.error('API error', path, e);
    return json({ error: 'server_error', message: '系統忙碌中，請稍後再試，或改用官方 LINE 洽詢' }, 500);
  }
}
