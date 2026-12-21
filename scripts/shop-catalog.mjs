/* ============================================================
   shop-catalog.mjs — 購物車的商品清單

   content/products.json 的 homeBundles（CMS「組合售價」）＋下方 OTHER_ITEMS
     →  content/shop-catalog.json（自動產生，請勿直接編輯）

   購物車頁（js/shop.js）和訂單 API（worker/api/orders.js）讀同一份，
   商品頁顯示的售價也來自 homeBundles，所以改價只要在 CMS 改一次。
   ============================================================ */

import { existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/* 新增組合時，在這裡補上購物車縮圖與商品頁連結 */
const DISPLAY = {
  vs: { img: '/images/product-vs-01.webp', url: '/products/vs-essences' },
  vv: { img: '/images/pcard_V.webp', url: '/products/v-essence' },
  ss: { img: '/images/pcard_S.webp', url: '/products/s-essence' }
};

/* V／S 組合以外的商品，沒有進 CMS，品名與售價直接改這裡（產品頁的卡片也讀這份）。
   preorder：預購商品的出貨時間，顯示在產品卡、購物車、結帳與完成頁；開始正常出貨後，刪掉這欄並拿掉品名的【預購】 */
export const OTHER_ITEMS = [
  {
    sku: 'anymen', name: '【預購】沛素 胺立曼舒緩噴霧', contents: '舒緩噴霧 × 1 瓶', price: '1,980', unit: '瓶', preorder: '預計 2027/1/15 出貨',
    img: '/images/anymen-soothing-mist.webp', url: '/products#bundles' /* 介紹頁做好後改成該頁網址 */
  }
];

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
  writeFileSync(join(root, 'content/shop-catalog.json'), JSON.stringify({ items }, null, 2) + '\n');
  return items.length;
}
