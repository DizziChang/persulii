/* ============================================================
   shop-catalog.mjs — 購物車的商品清單與配送方式

   content/products.json 的 homeBundles（組合售價）＋下方 OTHER_ITEMS
   content/settings-shipping.json（配送方式的開關）＋下方 SHIPPING
     →  content/shop-catalog.json（自動產生，請勿直接編輯）

   購物車頁（js/shop.js）和訂單 API（worker/api/orders.js）讀同一份，
   商品頁顯示的售價也來自 homeBundles，所以改價只要改那裡一次。
   ============================================================ */

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/* 新增組合時，在這裡補上購物車縮圖與商品頁連結 */
const DISPLAY = {
  vs: { img: '/images/product-vs-01.webp', url: '/products/vs-essences' },
  vv: { img: '/images/pcard_V.webp', url: '/products/v-essence' },
  ss: { img: '/images/pcard_S.webp', url: '/products/s-essence' }
};

/* V／S 組合以外的商品，品名與售價直接改這裡（產品頁的卡片也讀這份）。
   preorder：預購商品的出貨時間，顯示在產品卡、購物車、結帳與完成頁；開始正常出貨後，刪掉這欄並拿掉品名的【預購】 */
export const OTHER_ITEMS = [
  {
    sku: 'anymen', name: '【預購】沛素 胺立曼舒緩噴霧', contents: '舒緩噴霧 × 1 瓶', price: '1,980', unit: '瓶', preorder: '預計 2027/1/15 出貨',
    img: '/images/anymen-soothing-mist.webp', url: '/products#bundles' /* 介紹頁做好後改成該頁網址 */
  }
];

/* 配送方式。開關與綠界物流的特店編號在 content/settings-shipping.json，固定的規則寫在這裡：
   - cvsType：綠界的物流子類型。這三個是 C2C 店到店（到超商門市寄件）；
     若申請的是 B2C 大宗寄倉，要改成 UNIMART、FAMI、HILIFE
   - maxTotal：綠界超商物流的商品金額上限（developers.ecpay.com.tw/8809） */
const CVS_MAX_TOTAL = 20000;
const SHIPPING = [
  { id: 'home', name: '宅配到府' },
  { id: 'seven', name: '7-ELEVEN 取貨', cvsType: 'UNIMARTC2C', maxTotal: CVS_MAX_TOTAL },
  { id: 'family', name: '全家取貨', cvsType: 'FAMIC2C', maxTotal: CVS_MAX_TOTAL },
  { id: 'hilife', name: '萊爾富取貨', cvsType: 'HILIFEC2C', maxTotal: CVS_MAX_TOTAL }
];

/* 關閉的方式也留在清單裡（enabled: false）：不能再選，但後台仍要能顯示舊訂單的配送方式 */
function shippingSettings(root) {
  const { shipping: s } = JSON.parse(readFileSync(join(root, 'content/settings-shipping.json'), 'utf8'));
  const cvsMerchantId = String(s.ecpay_merchant_id || '').trim();
  if (cvsMerchantId && !/^\d{7,10}$/.test(cvsMerchantId)) throw new Error('綠界特店編號應為 7～10 碼數字：' + cvsMerchantId);
  const shipping = SHIPPING.map((m) => ({ ...m, enabled: s[m.id] === true }));
  if (!shipping.some((m) => m.enabled && (!m.cvsType || cvsMerchantId))) {
    throw new Error('至少要開啟一種配送方式；超商取貨要填綠界特店編號才算開啟（content/settings-shipping.json）');
  }
  return { cvsMerchantId, shipping };
}

const toItem = (o, display) => ({
  sku: o.sku, name: o.name, contents: o.contents, price: Number(o.price.replace(/,/g, '')), unit: o.unit || '組',
  ...(o.preorder ? { preorder: o.preorder } : {}), img: display.img, url: display.url
});

export function writeShopCatalog(root, offers) {
  const items = offers.map((o) => {
    const d = DISPLAY[o.sku];
    if (!d) throw new Error('商品組合「' + o.name + '」的代碼 ' + o.sku + ' 還沒設定購物車縮圖（scripts/shop-catalog.mjs）');
    return toItem(o, d);
  }).concat(OTHER_ITEMS.map((o) => toItem(o, o)));
  for (const i of items) {
    if (!existsSync(join(root, i.img))) throw new Error('找不到購物車縮圖：' + i.img);
  }
  if (new Set(items.map((i) => i.sku)).size !== items.length) throw new Error('購物車商品代碼重複');
  writeFileSync(join(root, 'content/shop-catalog.json'), JSON.stringify({ items, ...shippingSettings(root) }, null, 2) + '\n');
  return items.length;
}
