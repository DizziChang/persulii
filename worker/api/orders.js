/* 官網訂單：客人結帳建單、後台查詢與改狀態 */

import catalog from '../../content/shop-catalog.json';
import { decrypt, encrypt } from './pii.js';
import { availableMethods, readStore } from './shipping.js';
import { HttpError, json, normalizeMobile, nowIso, readJson, twDate, uuid } from './util.js';

const MAX_QTY = 10; /* 每種商品一次最多幾件；js/shop.js 的 MAX_QTY 要一致 */
const LIST_LIMIT = 200;

/* ── 客人結帳 ─────────────────────────────────────────────── */

/* 錯誤代碼 field_<欄位>：前端依此把訊息顯示在對應欄位下方 */
const fieldError = (field, message) => new HttpError(400, 'field_' + field, message);
const text = (v) => (typeof v === 'string' ? v.trim() : '');

function readCustomer(body) {
  const name = text(body.name);
  if (!name) throw fieldError('name', '請輸入收件人姓名');
  if (name.length > 40) throw fieldError('name', '姓名過長');
  const phone = normalizeMobile(body.phone);
  if (!phone) throw fieldError('phone', '請輸入 09 開頭、共 10 碼的手機號碼');
  const email = text(body.email);
  if (email && (email.length > 120 || !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email))) {
    throw fieldError('email', 'Email 格式不正確，例如 name@example.com');
  }
  const note = text(body.note);
  if (note.length > 300) throw fieldError('note', '備註請在 300 字以內');
  if (body.agree !== true) throw fieldError('agree', '請先閱讀並同意隱私權政策與退貨政策');
  return { name, phone, email, note };
}

/* 超商物流的收件人姓名：4～10 個半形字元（中文算 2 個），不可有數字與符號，否則無法建立寄件單。
   https://developers.ecpay.com.tw/8809/ ；js/shop.js 有同樣的檢查 */
function isCvsName(name) {
  const width = [...name].reduce((n, c) => n + (/[\x20-\x7e]/.test(c) ? 1 : 2), 0);
  return width >= 4 && width <= 10 && /^[\p{L}\p{M} .·‧]+$/u.test(name);
}

/* 宅配收地址，超商取貨收客人在地圖上選的門市。配送方式見 scripts/shop-catalog.mjs 的 SHIPPING */
function readShipping(url, body, customer, total) {
  const method = availableMethods(url).find((m) => m.id === body.ship);
  if (!method) throw new HttpError(400, 'bad_ship', '配送方式已更新，請重新選擇');
  if (!method.cvsType) {
    const address = text(body.address);
    if (address.length < 8) throw fieldError('address', '請輸入完整的收件地址');
    if (address.length > 200) throw fieldError('address', '地址過長');
    return { method, address, store: null };
  }
  if (total > method.maxTotal) {
    throw new HttpError(400, 'ship_limit', `超商取貨單筆上限 NT$ ${method.maxTotal.toLocaleString('en-US')}，請改選宅配或分次下單`);
  }
  const store = readStore(body.store);
  if (!store) throw fieldError('store', '請選擇取貨門市');
  if (!isCvsName(customer.name)) throw fieldError('name', '超商取貨的姓名限中文 2～5 字或英文 4～10 字，不可有數字與符號');
  return { method, address: '', store };
}

const shippingInfo = (methodId, store) => ({
  name: catalog.shipping.find((m) => m.id === methodId)?.name ?? methodId,
  store
});

/* 只收代碼與數量，品名與售價一律以伺服器的商品清單為準 */
function readItems(body) {
  if (!Array.isArray(body.items) || !body.items.length) throw new HttpError(400, 'empty_cart', '購物車是空的');
  const seen = new Set();
  return body.items.map((it) => {
    const product = catalog.items.find((c) => c.sku === it?.sku);
    if (!product || seen.has(product.sku)) throw new HttpError(400, 'bad_item', '購物車裡有已下架的商品，請重新加入');
    seen.add(product.sku);
    const quantity = it.quantity;
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_QTY) {
      throw new HttpError(400, 'bad_quantity', `每種商品一次最多可訂 ${MAX_QTY} 件，大量訂購請洽官方 LINE`);
    }
    return { ...product, quantity, subtotal: product.price * quantity };
  });
}

/* 去掉容易看錯的 0/O、1/I/L；只用英數字，之後可直接當綠界的 MerchantTradeNo */
const NO_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
function newOrderNo() {
  const rnd = crypto.getRandomValues(new Uint32Array(4));
  return 'PS' + twDate().slice(2).replace(/-/g, '') + [...rnd].map((n) => NO_CHARS[n % NO_CHARS.length]).join('');
}

/* 匯款帳戶放在 Secret「BANK_TRANSFER_INFO」（repo 是公開的，不寫進程式），格式：
   {"bank":"銀行與分行","code":"代號","account":"帳號","holder":"戶名"}
   沒設定時回傳 null，完成頁會改成請客人洽官方 LINE 取得帳號。 */
function bankInfo(env) {
  if (!env.BANK_TRANSFER_INFO) return null;
  try {
    const { bank, code, account, holder } = JSON.parse(env.BANK_TRANSFER_INFO);
    if (bank && code && account && holder) return { bank, code, account, holder };
  } catch { /* 往下記錄 */ }
  console.error('BANK_TRANSFER_INFO 格式錯誤');
  return null;
}

const receipt = (env, order, items, store) => ({
  orderNo: order.order_no,
  total: order.total,
  shipping: shippingInfo(order.ship_method, store),
  items: items.map((i) => ({
    sku: i.sku, name: i.name, price: i.price ?? i.unit_price, quantity: i.quantity,
    preorder: catalog.items.find((c) => c.sku === i.sku)?.preorder
  })),
  bank: bankInfo(env)
});

const decryptStore = async (env, order) => JSON.parse(await decrypt(env, order.store_enc)); /* 宅配是 null */

async function findByToken(env, token) {
  const order = await env.DB.prepare('SELECT * FROM shop_orders WHERE client_token = ?').bind(token).first();
  if (!order) return null;
  const { results } = await env.DB.prepare('SELECT * FROM shop_order_items WHERE order_id = ?').bind(order.id).all();
  return receipt(env, order, results, await decryptStore(env, order));
}

export async function createOrder(env, request) {
  const body = await readJson(request);
  if (text(body?.website)) throw new HttpError(400, 'rejected', '無法送出訂單，請改用官方 LINE 洽詢'); /* 蜜罐欄位 */

  const token = text(body?.token);
  if (!/^[0-9a-f-]{36}$/i.test(token)) throw new HttpError(400, 'bad_token', '資料格式錯誤，請重新整理頁面');

  const ip = request.headers.get('CF-Connecting-IP') || 'local';
  if (env.ORDER_LIMIT && !(await env.ORDER_LIMIT.limit({ key: ip })).success) {
    throw new HttpError(429, 'too_many', '送出次數過多，請稍候一分鐘再試');
  }

  const items = readItems(body);
  const customer = readCustomer(body);
  const total = items.reduce((sum, i) => sum + i.subtotal, 0);
  if (body.expectedTotal !== total) {
    throw new HttpError(409, 'price_changed', '商品售價已更新，請重新確認金額後再送出');
  }
  const { method, address, store } = readShipping(new URL(request.url), body, customer, total);

  const existing = await findByToken(env, token);
  if (existing) return json(existing);

  const id = uuid();
  const enc = await Promise.all([customer.name, customer.phone, customer.email, customer.note, address, store && JSON.stringify(store)]
    .map((v) => encrypt(env, v)));
  enc[4] ??= ''; /* 超商取貨沒有地址，但 address_enc 不可為 NULL */

  for (let attempt = 0; ; attempt++) {
    const orderNo = newOrderNo();
    try {
      await env.DB.batch([
        env.DB.prepare(`INSERT INTO shop_orders
          (id, order_no, client_token, total, ship_method, name_enc, phone_enc, email_enc, note_enc, address_enc, store_enc, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(id, orderNo, token, total, method.id, ...enc, nowIso()),
        ...items.map((i) => env.DB.prepare(`INSERT INTO shop_order_items
          (order_id, sku, name, contents, unit_price, quantity, subtotal) VALUES (?, ?, ?, ?, ?, ?, ?)`)
          .bind(id, i.sku, i.name, i.contents, i.price, i.quantity, i.subtotal))
      ]);
      return json(receipt(env, { order_no: orderNo, total, ship_method: method.id }, items, store), 201);
    } catch (e) {
      if (!/UNIQUE/i.test(String(e?.message)) || attempt >= 3) throw e;
      /* 同一筆同時送了兩次：回傳先成功的那筆；否則是訂單編號剛好重複，換一個再試 */
      const winner = await findByToken(env, token);
      if (winner) return json(winner);
    }
  }
}

/* ── 後台 ─────────────────────────────────────────────────── */

export async function listOrders(env, url) {
  const status = url.searchParams.get('status') || '';
  const where = status ? 'WHERE status = ?1' : '';
  const run = (sql) => {
    const stmt = env.DB.prepare(sql);
    return status ? stmt.bind(status) : stmt;
  };
  const picked = `FROM shop_orders ${where} ORDER BY created_at DESC LIMIT ${LIST_LIMIT}`;
  const [orders, items, counts] = await env.DB.batch([
    run(`SELECT * ${picked}`),
    run(`SELECT * FROM shop_order_items WHERE order_id IN (SELECT id ${picked})`),
    env.DB.prepare('SELECT status, COUNT(*) AS n FROM shop_orders GROUP BY status')
  ]);

  return json({
    counts: Object.fromEntries(counts.results.map((r) => [r.status, r.n])),
    orders: await Promise.all(orders.results.map(async (o) => {
      const [name, phone, email, address, note] = await Promise.all(
        [o.name_enc, o.phone_enc, o.email_enc, o.address_enc, o.note_enc].map((v) => decrypt(env, v)));
      return {
        id: o.id, orderNo: o.order_no, status: o.status, total: o.total,
        name, phone, email, address, note,
        shipping: shippingInfo(o.ship_method, await decryptStore(env, o)),
        createdAt: o.created_at, paidAt: o.paid_at, shippedAt: o.shipped_at, cancelledAt: o.cancelled_at,
        items: items.results.filter((i) => i.order_id === o.id)
          .map((i) => ({ name: i.name, quantity: i.quantity, subtotal: i.subtotal }))
      };
    }))
  });
}

/* 每個動作只能從指定狀態出發，兩個人同時操作也不會跳過步驟。?1 = 現在時間 */
const ACTIONS = {
  pay:     { from: ['pending'],         to: 'paid',      set: 'paid_at = ?1' },
  unpay:   { from: ['paid'],            to: 'pending',   set: 'paid_at = NULL' },
  ship:    { from: ['paid'],            to: 'shipped',   set: 'shipped_at = ?1' },
  unship:  { from: ['shipped'],         to: 'paid',      set: 'shipped_at = NULL' },
  cancel:  { from: ['pending', 'paid'], to: 'cancelled', set: 'cancelled_at = ?1' },
  restore: { from: ['cancelled'],       to: 'pending',   set: 'cancelled_at = NULL, paid_at = NULL' }
};

export async function updateOrder(env, request, id, admin) {
  const { action } = await readJson(request);
  const a = Object.hasOwn(ACTIONS, action) ? ACTIONS[action] : null;
  if (!a) throw new HttpError(400, 'bad_action', '不支援的動作');
  const from = a.from.map((s) => `'${s}'`).join(', ');
  const { meta } = await env.DB.prepare(
    `UPDATE shop_orders SET status = '${a.to}', ${a.set}, updated_by = ?2 WHERE id = ?3 AND status IN (${from})`
  ).bind(nowIso(), admin, id).run();
  if (!meta.changes) throw new HttpError(409, 'status_changed', '訂單狀態已變更，請重新整理');
  return json({ status: a.to });
}
