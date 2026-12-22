#!/usr/bin/env node
/* ============================================================
   build-pages.mjs — 產品實體頁與 sitemap 產生器

   讀 content/products.json，輸出三個實體 HTML：
     V+S 組合銷售頁（版型在本檔）：
       content/products.json  →  products/vs-essences.html  →  /products/vs-essences
     V、S 單獨商品頁（版型在 scripts/single-product-pages.mjs）：
       content/products.json  →  products/v-essence.html    →  /products/v-essence
                                 products/s-essence.html    →  /products/s-essence

   為什麼要在建置時產生，而不是像以前一樣用 product.html?id= 由 JS 渲染：
     1. 每頁有自己的 title / description / canonical / OG，原始 HTML 就帶著，
        不必等 JS 執行。Facebook、LINE 的預覽爬蟲不跑 JS，只看得到原始 HTML。
     2. 兩款產品不再共用同一份 HTML 與同一個 canonical，不會被判定成重複頁。

   內文同樣在這裡預渲染（原本在 js/main.js 的 renderProductDetail），
   所以那個函式已從 main.js 移除，避免同一份版型維護兩套。

   一併重新產生 sitemap.xml，CMS 新增產品後網站地圖會自動跟上。

   Cloudflare Workers Builds 的 Build command（順序不可對調，
   stamp-assets 要能掃到這裡剛產生的 HTML）：
     node scripts/build-pages.mjs && node scripts/stamp-assets.mjs
   ============================================================ */

import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { writeFooters } from './site-footer.mjs';
import {
  singleProductPageHTML, purchaseOffers, addCartHTML, purchaseSectionHTML, sellerSectionHTML, productVideo, VIDEO_PUBLISHED,
  pathOf as singlePathOf
} from './single-product-pages.mjs';
import { writeShopCatalog } from './shop-catalog.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT_DIR = join(ROOT, 'products');

const SITE_URL = 'https://persulii.com.tw';
const SITE_NAME = 'per-sulii 沛素';
const GA_ID = 'G-LZB61GG4PM';
const DEFAULT_OG_IMAGE = SITE_URL + '/images/hbanner-homebeauty.webp';

/* V+S 組合銷售頁 */
const PAGE_SLUG = 'vs-essences';
const PAGE_PATH = '/products/' + PAGE_SLUG;
const PAGE_URL = SITE_URL + PAGE_PATH;
const PAGE_NAME = 'V+S 胜肽賦活精華';      /* 麵包屑、結構化資料用 */
const PAGE_HEADING = '沛素 V+S 胜肽賦活精華'; /* 頁面大標題（H1） */
/* 產品代稱（檢查 CMS id 是否重複用）。CMS 的 id 大小寫不拘，一律轉小寫 */
const slugOf = (p) => String(p.id).toLowerCase();
/* 本頁的結構化資料一律指向本頁網址（單獨商品頁的網址見 single-product-pages.mjs） */
const pathOf = () => PAGE_PATH;
/* 頁內排列：V 在前、S 在後（與「V+S」的說法一致），CMS 新增的其他產品接在後面 */
const ORDER = ['V-essence', 'S-essence'];
const ordered = (list) => list.slice().sort((a, b) => {
  const ia = ORDER.indexOf(a.en), ib = ORDER.indexOf(b.en);
  return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
});

/* CMS 的 media_folder 是 images，存出來的路徑有 "images/x.webp" 也有 "/images/x.webp"，
   在子目錄頁面上相對路徑會解析錯，統一補成根絕對路徑 */
function asset(p) {
  if (!p) return p;
  return /^(https?:)?\/\//.test(p) ? p : '/' + String(p).replace(/^\/+/, '');
}

/* ---- LINE 購買 CTA ----
   2026-12-12 起所有購買按鈕統一連到官方 LINE 短網址，不再用 oaMessage 預填訊息。
   辨識碼（P03…）仍留在 data-cta，供 GA4 line_click 區分是哪顆按鈕。 */
const LINE_ORDER_URL = 'https://lin.ee/ZiwmByI';
const LINE_ICON_SVG = '<svg class="line-ico" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2.5C6.2 2.5 1.5 6.3 1.5 11c0 4.2 3.7 7.7 8.7 8.4.34.07.8.22.92.51.1.27.07.68.03.95l-.15.9c-.04.27-.21 1.05.92.57 1.13-.47 6.07-3.57 8.28-6.12 1.53-1.66 2.3-3.36 2.3-5.21 0-4.7-4.7-8.5-10.5-8.5zM7.3 13.6H5.2a.55.55 0 0 1-.55-.55V8.9a.55.55 0 0 1 1.1 0v3.6h1.55a.55.55 0 0 1 0 1.1zm1.9-.55a.55.55 0 0 1-1.1 0V8.9a.55.55 0 0 1 1.1 0v4.15zm5.1 0a.55.55 0 0 1-.99.33l-2.06-2.8v2.47a.55.55 0 0 1-1.1 0V8.9a.55.55 0 0 1 .99-.33l2.06 2.8V8.9a.55.55 0 0 1 1.1 0v4.15zm3.5-2.63a.55.55 0 0 1 0 1.1h-1.55v.98h1.55a.55.55 0 0 1 0 1.1h-2.1a.55.55 0 0 1-.55-.55V8.9c0-.3.25-.55.55-.55h2.1a.55.55 0 0 1 0 1.1h-1.55v.97h1.55z"/></svg>';
function lineCtaURL() {
  return LINE_ORDER_URL;
}
/* variant：'solid'（綠底，準備購買）或 'ghost'（綠框，詢問）；loc 送進 GA4 line_click 的 link_location */
function lineCtaHTML(code, label, msg, variant, loc) {
  return '<a class="btn line-cta ' + variant + '" href="' + attr(lineCtaURL(code, msg)) + '" target="_blank" rel="noopener"'
    + ' data-cta="' + code + '" data-cta-loc="' + loc + '">' + LINE_ICON_SVG + '<span>' + label + '</span></a>';
}

/* 只用於屬性值（meta content、alt、src…）；內文沿用 CMS 原樣輸出，與改版前一致 */
function attr(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/* 摘要取自賣點＋簡介，過長則截斷，維持在搜尋結果不被切掉的長度 */
function descOf(p) {
  const d = (p.tagline || '').replace(/<br\s*\/?>/gi, ' ') + (p.intro ? ' ' + p.intro : '');
  return d.length > 120 ? d.slice(0, 117) + '...' : d;
}

/* ---- 產品資訊：各產品並排（手機上下排），認證只寫一次 ---- */
function productInfoHTML(products) {
  const col = (p) => {
    const b = p.bottleInfo || {};
    const rows = [
      ['品名', b.name], ['容量', b.volume], ['定價', b.price], ['保存方法', b.storage], ['有效期限', b.shelfLife],
      ['保存期限與批號', b.batchExpiry], ['製造業者', b.manufacturer], ['客服專線', b.phone], ['地址', b.address]
    ].filter((r) => r[1]).map((r) => '<tr><th>' + r[0] + '</th><td>' + r[1] + '</td></tr>').join('');
    const sp = p.specs || {};
    const inci = sp.inciList
      ? '<p class="body mt16" style="font-weight:500">' + sp.inciTitle + '</p>'
      + '<p class="small mt8 inci-text">' + sp.inciList + '</p>'
      + (sp.inciNote ? '<p class="small mt8">' + sp.inciNote + '</p>' : '')
      : (sp.inci ? '<p class="body mt16">成分標示：' + sp.inci + '</p>' : '');
    return '<div class="vs-info-col">'
      + '<h3 class="h3 vs-sub">' + p.en + ' ' + p.name + '</h3>'
      + (rows ? '<table class="pspecs mt16">' + rows + '</table>' : '')
      + inci
      + '</div>';
  };
  const certs = [...new Set(products.flatMap((p) => p.certifications || []))];
  return sectionHeadHTML('產品說明')
    + '<section class="sec tight"><div class="wrap">'
    + '<div class="grid g2 vs-info">' + products.map(col).join('') + '</div>'
    + (certs.length ? '<p class="small mt32">' + certs.join(' ｜ ') + '</p>' : '')
    + '</div></section>';
}

/* ---- 使用心得：沿用首頁的 Google 評論輪播（同一組 id，js/main.js 載入 content/reviews.json 後填入；
   沒有評論時整段維持隱藏，段落標題也包在裡面一起藏） ---- */
const REVIEW_ARROW = (d) => '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="' + d + '" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
function reviewsHTML() {
  return '<div id="reviews" hidden>'
    + sectionHeadHTML('使用回饋', true)
    + '<section class="sec tight"><div class="wrap">'
    + '<p class="reviews-summary center" id="reviews-summary"></p>'
    + '<div class="reviews-carousel mt24">'
    + '<button type="button" class="rc-btn rc-prev" id="reviews-prev" aria-label="上一則">' + REVIEW_ARROW('M15 5l-7 7 7 7') + '</button>'
    + '<div class="reviews-track" id="reviews-list" tabindex="0" aria-label="顧客評價"></div>'
    + '<button type="button" class="rc-btn rc-next" id="reviews-next" aria-label="下一則">' + REVIEW_ARROW('M9 5l7 7-7 7') + '</button>'
    + '</div>'
    + '<div class="rc-dots" id="reviews-dots"></div>'
    + '<p class="center mt32"><a class="reviews-more" id="reviews-more" href="#" target="_blank" rel="noopener">在 Google 查看全部評論</a></p>'
    + '</div></section></div>';
}

/* ============================================================
   2026-12-03 改版：頁面文案依「沛素宅養顏 V+S 胜肽賦活精華」新版文案，
   段落順序：商品簡介 → 產品特色摘要 → 商品介紹 → 使用方式 → 適用膚質 → 常見問答
             → 使用回饋 → 購買方式 → 產品說明 → 賣家資訊
   文案寫死在這裡（非 CMS 欄位）；產品說明的品名／容量／成分仍讀 content/products.json。
   ============================================================ */

/* ---- 圖片：填入路徑（例如 '/images/vs-gallery-1.webp'）就會顯示圖片，留空字串則顯示預留框 ----
   ratio 是預留框比例（寬/高），換上圖片後圖片以 cover 填滿同一比例 */
const IMG = {
  banner: 'images/pbanner-VS_.webp', /* 頁首 hero banner 底圖（不含手寫標語），與 V、S 單獨頁的 banner 同尺寸（1920x1000，滿版） */
  bannerSlogan: 'images/vs-wight-slogan.webp', /* 疊在 banner 上的手寫標語（631x183 去背），載入時以手寫動畫寫出 */
  gallery: [                     /* 商品圖模組：第一張為 1:1 主圖，其餘為縮圖 */
    { src: '/images/product-vs-01.webp', alt: '沛素 V+S 商品介紹圖 1' },
    { src: '/images/product-vs-02.webp', alt: '沛素 V+S 商品介紹圖 2' },
    { src: '/images/product-vs-03.webp', alt: '沛素 V+S 商品介紹圖 3' },
    { src: '/images/product-vs-04.webp', alt: '沛素 V+S 商品介紹圖 4' },
    { src: '/images/product-vs-05.webp', alt: '沛素 V+S 商品介紹圖 5' }
  ],
};

/* 圖片或預留框。label 只在預留框上顯示，提醒這格要放什麼圖 */
function imgSlot(src, label, ratio, cls) {
  const style = ' style="aspect-ratio:' + ratio + '"';
  if (src) {
    return '<div class="vs-img' + (cls ? ' ' + cls : '') + '"' + style + '>'
      + '<img src="' + attr(asset(src)) + '" alt="' + attr(label) + '" loading="lazy"></div>';
  }
  return '<div class="vs-img vs-ph' + (cls ? ' ' + cls : '') + '"' + style + ' role="img" aria-label="' + attr(label) + '（圖片準備中）">'
    + '<span class="vs-ph-t">' + label + '<br><small>圖片預留 ' + ratio.replace(' / ', ':') + '</small></span></div>';
}

/* ---- 組合方案：名稱寫死在這裡，售價依 sku 取自 content/products.json 的 homeBundles。 ---- */
const SETS = [
  { sku: 'vs', name: 'V+S 胜肽賦活精華' },
  { sku: 'vv', name: 'VV 蜂胜肽賦活精華' },
  { sku: 'ss', name: 'SS 外泌體賦活精華' }
];

/* ---- 商品簡介：左側商品圖模組（1:1 主圖＋縮圖），右側組合方案選擇＋LINE 購買。
   切換主圖由 js/main.js initVsGallery() 處理 ---- */
function overviewHTML(products) {
  const g = IMG.gallery;
  const main = '<div class="vs-gallery-main">'
    + g.map((im, i) => '<div class="vs-gallery-slide' + (i === 0 ? ' active' : '') + '" data-idx="' + i + '" aria-hidden="' + (i === 0 ? 'false' : 'true') + '">'
      + imgSlot(im.src, im.alt, '1 / 1') + '</div>').join('')
    + '<button type="button" class="vs-gallery-arrow vs-gallery-prev" aria-label="上一張商品圖"><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></button>'
    + '<button type="button" class="vs-gallery-arrow vs-gallery-next" aria-label="下一張商品圖"><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M9 5l7 7-7 7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></button>'
    + '</div>';
  const thumbs = '<div class="vs-gallery-thumbs" role="tablist" aria-label="商品圖">'
    + g.map((im, i) => '<button type="button" class="vs-thumb' + (i === 0 ? ' active' : '') + '" data-idx="' + i + '" aria-label="' + attr(im.alt) + '"' + (i === 0 ? ' aria-current="true"' : '') + '>'
      + (im.src ? '<img src="' + attr(asset(im.src)) + '" alt="" loading="lazy">' : '<span>' + (i + 1) + '</span>')
      + '</button>').join('')
    + '</div>';

  /* 組合方案：純文字排版（2026-12-04 拿掉選擇功能） */
  const sets = '<div class="vs-ov-block">'
    + '<p class="vs-ov-sub">組合方案</p>'
    + '<ul class="vs-sets">'
    + SETS.map((s) => {
      const offer = purchaseOffers(products).find((o) => o.sku === s.sku);
      if (!offer) throw new Error('V+S 頁組合方案找不到售價：' + s.sku);
      return '<li class="vs-set">'
        + '<div class="vs-set-head"><span class="vs-set-name">' + s.name + '</span>'
        + '<span class="vs-set-price"><span class="vs-set-cur">NT$</span>' + offer.price + '<small>/組</small></span>'
        + addCartHTML(offer, 'sm') + '</div>'
        + '</li>';
    }).join('')
    + '</ul></div>';

  /* 產品重點（2026-12-04 改版文案；三步驟移到「商品介紹」） */
  /* 每項兩行：成分名（略粗）一行，說明換行 */
  const ingredients = '<div class="vs-ov-block">'
    + '<p class="vs-ov-sub">沛素宅養顏V+S雙精華，修護、保護、養護一次到位。</p>'
    + '<ul class="vs-ov-ingr">'
    + INGREDIENTS.map((x) => '<li><span class="vs-ingr-name">' + x[0] + '</span>' + x[1] + '</li>').join('')
    + '</ul></div>';

  return '<section class="sec tight vs-overview"><div class="wrap vs-ov-grid">'
    + '<div class="vs-gallery">' + main + thumbs + '</div>'
    + '<div class="vs-ov-info">'
    + '<h1 class="h2 vs-name">' + PAGE_HEADING + '</h1>'
    + ingredients
    + sets
    + '<div class="vs-ov-block" id="product-hero-cta">'
    + '<p class="vs-buy-note">沛素僅在官網、官方 LINE 與合作夥伴販售，未於其他電商平台上架。</p>'
    + '</div>'
    + '</div>'
    + '</div></section>';
}

/* ---- 產品重點（商品簡介右欄） ---- */
const INGREDIENTS = [
  ['沛素 V 精華｜蜂胜肽 × 仿蛇毒胜肽', '淡化細紋，維持肌膚緊緻彈潤。'],
  ['沛素 S 精華｜外泌體養護配方', '細緻毛孔，均勻膚色，展現水嫩光采。'],
  ['菸鹼醯胺 B3', '強化肌膚防護力，改善暗沉與膚色不均。'],
  ['三重保濕防護成分', '補水、鎖水、滋潤肌膚，舒緩乾燥不適。'],
  ['醣基海藻糖 × β-葡聚醣', '雙重水潤養護，維持肌膚柔嫩健康。']
];

/* ---- 商品介紹前兩張：圖上疊文字（文字用 HTML，不燒進圖裡）----
   底圖是去掉文字的版本（檔名結尾 _），文字位置對照同名不帶 _ 的設計稿。
   x / y 是文字中心點在圖上的位置（%），fs 是字級（圖寬的 %，CSS 用 cqw 換算），
   所以任何螢幕寬度下文字都跟著圖等比縮放、位置不變。
   a: 'l' 以 x 為左緣、'r' 以 x 為右緣，省略則以 x 為中心。 */
const POSTERS = [
  /* @posters-generated-start（下面各張的數值由設計稿量測後換算，x/y/w/h 為圖寬高的 %，fs 為圖寬的 %） */
  {
    cls: 'vs-poster-hero',
    src: 'images/VS-hero-image_.webp', w: 1024, h: 1499,
    alt: '沛素 V 精華與 S 精華瓶身，由日本田邊製藥前研發課長與美國諾華製藥前製程研發部長領導研發',
    items: [
      { tag: 'p', cls: 'vsp-kicker', x: 49.85, y: 4.17, fs: 4.583, ls: 0.051, t: '科研底蘊<span class="vsp-gap"></span>素顏底氣' },
      { tag: 'span', cls: 'vsp-rule', a: 'l', x: 29.69, y: 6.67, w: 40.723, h: 0.267 },
      { tag: 'h3', cls: 'vsp-title', x: 49.46, y: 11.64, fs: 7.323, ls: 0.069, t: '沛素V+S胜肽賦活精華' },
      { tag: 'p', cls: 'vsp-sub', x: 49.32, y: 17.48, fs: 6.041, ls: -0.02, t: '修護<i>/</i>保護<i>/</i>養護<span class="vsp-gap-s"></span><em>雙效出擊!</em>' },
      { tag: 'p', cls: 'vsp-tag', a: 'l', x: 7.91, y: 30.49, fs: 3.516, ls: 0.076, t: '沛素V' },
      { tag: 'p', cls: 'vsp-box', a: 'l', x: 8.3, y: 34.56, fs: 3.424, ls: -0.001, t: '蜂胜肽撫紋精華' },
      { tag: 'p', cls: 'vsp-tag', a: 'r', x: 95.02, y: 43.63, fs: 3.516, ls: 0.006, t: '沛素S' },
      { tag: 'p', cls: 'vsp-box', a: 'l', x: 75.78, y: 47.36, fs: 3.424, ls: 0.09, t: '外泌體精華' }
    ]
  },
  {
    cls: 'vs-poster-skin',
    src: 'images/VS-skin-aging_.webp', w: 1024, h: 1195,
    alt: '女性側臉與三處肌膚近照：細紋、暗沉、鬆弛',
    items: [
      { tag: 'h3', cls: 'vsp-title', x: 51.03, y: 6.65, fs: 6.247, ls: 0.052, t: '<em>受損累積</em><span class="vsp-gap-s"></span>讓肌膚顯現老化' },
      { tag: 'p', cls: 'vsp-lede', x: 50.2, y: 13.81, fs: 4.59, ls: 0.069, t: '保護＋養護，維持肌膚健康狀態' },
      { tag: 'p', cls: 'vsp-dot', x: 67.58, y: 34.77, fs: 5.087, ls: 0.237, t: '細紋' },
      { tag: 'p', cls: 'vsp-dot', x: 67.82, y: 53.22, fs: 5.087, ls: 0.197, t: '暗沉' },
      { tag: 'p', cls: 'vsp-dot', x: 67.77, y: 70.75, fs: 5.087, ls: 0.052, t: '鬆弛' },
      { tag: 'p', cls: 'vsp-cause', x: 67.97, y: 86.74, fs: 3.429, ls: 0.066, t: '紫外線、環境刺激傷害肌膚' },
      { tag: 'p', cls: 'vsp-cause', x: 67.87, y: 91.17, fs: 3.523, ls: 0.029, t: '膠原蛋白合成效率下降' }
    ]
  },
  {
    cls: 'vs-poster-feat',
    src: 'images/vs-feature_.webp', w: 1024, h: 1784,
    alt: '滴管與手持的沛素 V 精華瓶身',
    items: [
      { tag: 'p', cls: 'vsp-h2', x: 50.37, y: 4.62, fs: 4.73, ls: 0.049, t: '專家科研配方' },
      { tag: 'h3', cls: 'vsp-h1', x: 50.98, y: 9.51, fs: 6.8, ls: 0.056, t: '日常養護，維持肌膚健康' },
      { tag: 'p', cls: 'vsp-lede', x: 50.22, y: 16.84, fs: 3.447, ls: 0.05, t: '精準成分配方' },
      { tag: 'p', cls: 'vsp-lede vsp-halt', x: 50.22, y: 20.05, fs: 3.447, ls: 0.048, t: '雙效養護，強化肌膚防護力' },
      { tag: 'p', cls: 'vsp-lede vsp-halt', x: 50.24, y: 23.27, fs: 3.447, ls: 0.047, t: '不含香精、酒精、A酸' },
      { tag: 'h4', cls: 'vsp-hd', a: 'l', x: 19.04, y: 44.61, fs: 3.651, ls: 0.048, t: '精萃蜂胜肽' },
      { tag: 'span', cls: 'vsp-bar', a: 'l', x: 19.73, y: 48.68, w: 0.195, h: 3.446 },
      { tag: 'p', cls: 'vsp-tx', a: 'l', x: 21.29, y: 47.49, fs: 2.19, t: '喚醒肌膚修護力' },
      { tag: 'p', cls: 'vsp-tx', a: 'l', x: 21.29, y: 49.4, fs: 2.19, t: '提升肌膚彈潤光澤' },
      { tag: 'h4', cls: 'vsp-hd', a: 'l', x: 62.4, y: 44.65, fs: 3.651, ls: 0.044, t: '菸鹼醯胺＋玻尿酸' },
      { tag: 'span', cls: 'vsp-bar', a: 'l', x: 62.4, y: 48.77, w: 0.195, h: 3.446 },
      { tag: 'p', cls: 'vsp-tx', a: 'l', x: 64.11, y: 47.72, fs: 2.19, t: '深層補水＋鎖水屏障' },
      { tag: 'p', cls: 'vsp-tx', a: 'l', x: 64.11, y: 49.57, fs: 2.19, t: '肌膚水潤透亮' },
      { tag: 'h4', cls: 'vsp-hd', a: 'l', x: 11.08, y: 54.92, fs: 3.651, ls: 0.042, t: '仿蛇毒胜肽' },
      { tag: 'span', cls: 'vsp-bar', a: 'l', x: 11.38, y: 58.88, w: 0.195, h: 3.446 },
      { tag: 'p', cls: 'vsp-tx', a: 'l', x: 13.04, y: 57.69, fs: 2.19, t: '舒緩肌膚緊繃' },
      { tag: 'p', cls: 'vsp-tx', a: 'l', x: 13.09, y: 59.6, fs: 2.19, t: '延緩並預防動態細紋' },
      { tag: 'h4', cls: 'vsp-hd', a: 'l', x: 66.8, y: 58.08, fs: 3.651, ls: 0.044, t: '醣基海藻糖' },
      { tag: 'span', cls: 'vsp-bar', a: 'l', x: 66.94, y: 62.36, w: 0.195, h: 3.446 },
      { tag: 'p', cls: 'vsp-tx', a: 'l', x: 68.85, y: 61.17, fs: 2.19, t: '抵禦外在環境乾燥與老化因子' },
      { tag: 'p', cls: 'vsp-tx', a: 'l', x: 68.85, y: 63.1, fs: 2.19, t: '延緩初老細紋' },
      { tag: 'h4', cls: 'vsp-hd', a: 'l', x: 14.01, y: 67.39, fs: 3.651, ls: 0.053, t: 'β-葡聚糖' },
      { tag: 'span', cls: 'vsp-bar', a: 'l', x: 14.45, y: 71.62, w: 0.195, h: 3.474 },
      { tag: 'p', cls: 'vsp-tx', a: 'l', x: 16.31, y: 70.47, fs: 2.19, t: '喚醒肌膚防禦修護力' },
      { tag: 'p', cls: 'vsp-tx', a: 'l', x: 16.31, y: 72.35, fs: 2.19, t: '打造水潤彈嫩肌底' },
      { tag: 'p', cls: 'vsp-note', a: 'l', x: 66.7, y: 70.94, fs: 2.19, ls: 0.036, t: '看不見的堅持，決定品質' },
      { tag: 'p', cls: 'vsp-note', a: 'l', x: 66.7, y: 73.05, fs: 2.19, ls: 0.038, t: '沛素研發團隊不只重視成分' },
      { tag: 'p', cls: 'vsp-note', a: 'l', x: 66.7, y: 75.14, fs: 2.19, ls: 0.037, t: '更重視成分活性與配方穩定性' }
    ]
  },
  {
    cls: 'vs-poster-target',
    src: 'images/vs-target_.webp', w: 1024, h: 1641,
    alt: '沛素 V 精華與 S 精華瓶身與質地',
    items: [
      { tag: 'h3', cls: 'vsp-h1', x: 50.39, y: 5.61, fs: 8.108, ls: 0.086, t: '守護肌膚素顏美' },
      { tag: 'p', cls: 'vsp-h2', x: 50.24, y: 11.09, fs: 5.57, ls: 0.065, t: '日常保養＋敏弱加強' },
      { tag: 'p', cls: 'vsp-pill', a: 'l', x: 54.2, y: 25.66, w: 19.434, h: 2.559, fs: 2.402, t: '<img class="vsp-ck" src="/images/icon/check-mark.webp" alt="打勾符號，推薦" width="512" height="512">熟齡肌修護' },
      { tag: 'p', cls: 'vsp-pill', a: 'l', x: 54.2, y: 29.01, w: 19.434, h: 2.559, fs: 2.402, t: '<img class="vsp-ck" src="/images/icon/check-mark.webp" alt="打勾符號，推薦" width="512" height="512">輕熟齡抗老' },
      { tag: 'p', cls: 'vsp-pname', a: 'l', x: 55.76, y: 33.39, fs: 3.007, ls: 0.02, t: '沛素 <b>V-essence</b>' },
      { tag: 'h4', cls: 'vsp-pfull', a: 'l', x: 55.76, y: 36.65, fs: 3.51, ls: 0.075, t: '精萃蜂胜肽<i>PLUS</i>精華' },
      { tag: 'span', cls: 'vsp-bar', a: 'l', x: 55.76, y: 41.32, w: 0.293, h: 4.022 },
      { tag: 'p', cls: 'vsp-tx vsp-halt', a: 'l', x: 57.42, y: 39.98, fs: 2.31, t: '淡化細紋、緊緻肌膚' },
      { tag: 'p', cls: 'vsp-tx', a: 'l', x: 57.42, y: 42.11, fs: 2.31, t: '強化肌膚屏障' },
      { tag: 'p', cls: 'vsp-pill', a: 'l', x: 10.25, y: 64.59, w: 20.996, h: 2.559, fs: 2.402, t: '<img class="vsp-ck" src="/images/icon/check-mark.webp" alt="打勾符號，推薦" width="512" height="512">改善肌膚泛紅' },
      { tag: 'p', cls: 'vsp-pill', a: 'l', x: 10.25, y: 68.01, w: 20.996, h: 2.559, fs: 2.402, t: '<img class="vsp-ck" src="/images/icon/check-mark.webp" alt="打勾符號，推薦" width="512" height="512">舒緩乾燥脆弱' },
      { tag: 'p', cls: 'vsp-pname', a: 'l', x: 10.25, y: 72.58, fs: 3.007, ls: 0.02, t: '沛素 <b>S-essence</b>' },
      { tag: 'h4', cls: 'vsp-pfull', a: 'l', x: 10.25, y: 75.96, fs: 3.51, ls: 0.044, t: '外泌體多胜肽養護精華' },
      { tag: 'span', cls: 'vsp-bar', a: 'l', x: 10.55, y: 80.47, w: 0.293, h: 3.961 },
      { tag: 'p', cls: 'vsp-tx', a: 'l', x: 12.3, y: 79.16, fs: 2.31, t: '賦活肌膚光采' },
      { tag: 'p', cls: 'vsp-tx', a: 'l', x: 12.3, y: 81.29, fs: 2.31, t: '細緻毛孔養護肌膚' }
    ]
  },
  {
    cls: 'vs-poster-ba',
    src: 'images/vs-ba_.webp', w: 1080, h: 1080,
    alt: '沛素 V 精華與 S 精華瓶身',
    items: [
      { tag: 'h3', cls: 'vsp-bn', a: 'l', x: 25.0, y: 6.9, fs: 4.492, ls: 0.091, t: '沛素V' },
      { tag: 'p', cls: 'vsp-bp', a: 'l', x: 40.28, y: 7.2, fs: 3.235, ls: 0.12, t: '精萃蜂胜肽PLUS精華' },
      { tag: 'p', cls: 'vsp-bs', x: 49.58, y: 13.6, fs: 3.05, ls: 0.07, t: '淡化紋路・緊緻肌膚・彈性澎潤' },
      { tag: 'h3', cls: 'vsp-bn', a: 'l', x: 22.31, y: 49.3, fs: 4.492, ls: 0.121, t: '沛素S' },
      { tag: 'p', cls: 'vsp-bp', a: 'l', x: 37.13, y: 49.4, fs: 3.235, ls: 0.117, t: '外泌體多胜肽養護精華' },
      { tag: 'p', cls: 'vsp-bs', x: 50.09, y: 56.3, fs: 3.05, ls: 0.07, t: '細緻毛孔・均勻膚色・柔嫩膚觸' },
      { tag: 'p', cls: 'vsp-bt vsp-bt1 vsp-halt', x: 50, y: 89.68, fs: 1.9, t: '實際使用者保養紀錄，連續使用7~21天，每日早晚各一次。' },
      { tag: 'p', cls: 'vsp-bt vsp-bt2 vsp-halt', x: 50, y: 92.92, fs: 1.9, t: '使用感受與膚況變化因個人膚質、生活習慣及使用方式而異。' }
    ]
  },
  /* @posters-generated-end */
];
/* 圖文底圖常會原地換新（同檔名、尺寸也可能變），網址帶上檔案內容雜湊，瀏覽器才不會沿用舊圖造成文字錯位 */
function versioned(src) {
  const file = join(ROOT, String(src).replace(/^\/+/, ''));
  if (!existsSync(file)) return asset(src);
  return asset(src) + '?v=' + createHash('sha1').update(readFileSync(file)).digest('hex').slice(0, 10);
}

/* ---- 前後對比（vs-ba）：圖上四格拉桿 ----
   x / y / w / h 是格子外框（含白邊）在設計稿 vs-ba.webp（1080×1080）上的位置（%）。
   照片是 images/BA{n}before.webp、BA{n}after.webp，已經裁成格子的比例，「使用前／使用後」字樣也寫在圖上。
   左邊是使用後、右邊是使用前，拉桿往右拉，使用後的範圍跟著變大。 */
const BA_SLIDERS = {
  'vs-poster-ba': [
    { n: '01', what: '眼周細紋', x: 5.37, y: 18.43, w: 43.01, h: 19.44 },
    { n: '02', what: '額頭紋路', x: 51.9, y: 18.43, w: 43.01, h: 19.44 },
    { n: '03', what: '臉頰毛孔', x: 5.37, y: 63.29, w: 43.01, h: 19.44 },
    { n: '05', what: '下巴與臉頰膚色', x: 51.9, y: 63.29, w: 43.01, h: 19.44 }
  ]
};
const BA_KNOB = '<svg class="vs-ba-knob" viewBox="0 0 34 34" aria-hidden="true"><circle cx="17" cy="17" r="17" fill="#fff"/><path d="M13.5 8.5v17L4.5 17zM20.5 8.5v17l9-8.5z" fill="#5d5f67"/></svg>';

function baHTML(b) {
  const im = (side, label) => '<img src="' + attr(versioned('images/BA' + b.n + side + '.webp')) + '" alt="' + attr(label + '：' + b.what) + '"'
    + ' loading="lazy" decoding="async" draggable="false">';
  return '<div class="vs-ba" data-ba style="left:' + b.x + '%;top:' + b.y + '%;width:' + b.w + '%;height:' + b.h + '%">'
    + '<div class="vs-ba-view">' + im('before', '使用前')
    + '<div class="vs-ba-after">' + im('after', '使用後') + '</div></div>'
    + '<input class="vs-ba-range" type="range" min="0" max="100" value="50" aria-label="' + attr('左右拖曳比較使用前後：' + b.what) + '">'
    + '<span class="vs-ba-line" aria-hidden="true">' + BA_KNOB + '</span>'
    + '</div>';
}

/* 圖文尾端的 LINE 按鈕（疊在圖上，位置是按鈕中心點在圖上的 %）。按鈕上會定時閃過一道金屬光（main.css 的 .vsp-cta） */
const POSTER_CTA = {
  'vs-poster-target': '<div class="vsp-cta" style="--x:50%;--y:94.6%">'
    + lineCtaHTML('P03', 'LINE 洽詢訂購', '', 'solid', 'product_target') + '</div>'
};

function posterHTML(p) {
  return '<div class="vs-poster ' + p.cls + '" style="aspect-ratio:' + p.w + ' / ' + p.h + '">'
    + '<img src="' + attr(versioned(p.src)) + '" alt="' + attr(p.alt) + '" width="' + p.w + '" height="' + p.h + '" loading="lazy">'
    + p.items.map((it) => '<' + it.tag + ' class="vsp ' + it.cls + (it.a ? ' vsp-' + it.a : '') + '"'
      + ' style="--x:' + it.x + '%;--y:' + it.y + '%' + (it.fs ? ';--fs:' + it.fs : '')
      + (it.ls != null ? ';letter-spacing:' + it.ls + 'em' : '')
      + (it.w ? ';width:' + it.w + '%' : '') + (it.h ? ';height:' + it.h + '%' : '') + '"'
      + (it.t ? '>' + it.t : ' aria-hidden="true">') + '</' + it.tag + '>').join('')
    + (BA_SLIDERS[p.cls] || []).map(baHTML).join('')
    + (POSTER_CTA[p.cls] || '')
    + '</div>';
}

function introHTML() {
  return sectionHeadHTML('商品介紹')
    + '<section class="sec tight"><div class="wrap">'
    + '<div class="vs-posters">' + POSTERS.map(posterHTML).join('') + '</div>'
    + '<div class="vs-brand mt56">'
    + '<div class="vs-brand-txt">'
    + '<p class="body">把保養做簡單，讓素顏更自在。</p>'
    + '<p class="lead mt12">每天30秒、悄悄變美的保養。</p>'
    + '<p class="body mt24">從配方開始，每一項成分為什麼加入，成分之間如何互相輔助搭配，如何讓質地更親膚、成分更容易吸收，以及怎麼用才容易融入日常，都是我們在設計時會問的問題。</p>'
    + '<p class="body mt16">我們相信，美有很多種定義，<br>最經得起考驗的美，來自健康的肌膚本質。</p>'
    + '<p class="body mt16">保養，是每天留一點時間，好好照顧自己。</p>'
    + '</div>'
    + '</div>'
    + '</div></section>';
}

/* ---- 使用方式 ---- */
function usageHTML() {
  return sectionHeadHTML('使用方式')
    + '<section class="sec tight"><div class="wrap vs-usage">'
    + '<h3 class="h3 vs-lead-t">早晚，先 V 後 S</h3>'
    + '<div class="vs-usage-step mt32"><span class="vs-step-circle" aria-label="Step 1"><small>STEP</small>1</span><p class="body">使用2滴沛素 V 精華，均勻塗抹於臉部。可於肌膚細紋處加強。</p></div>'
    + '<div class="vs-usage-step mt20"><span class="vs-step-circle" aria-label="Step 2"><small>STEP</small>2</span><p class="body">使用1～2滴沛素 S 精華，均勻塗抹於臉部。</p></div>'
    + '<p class="body mt32 vs-tip">若希望增加保濕度，在 Step 2 之後再使用一次沛素 V 加強滋潤。</p>'
    + '</div></section>';
}

/* ---- 適用膚質 ---- */
function skinHTML() {
  return sectionHeadHTML('適用膚質')
    + '<section class="sec tight"><div class="wrap vs-skin">'
    + '<ul class="vs-skin-list body">' + ['混合肌', '乾肌', '敏弱肌', '熟齡肌'].map((t) => '<li>' + t + '</li>').join('') + '</ul>'
    + '<ul class="vs-notes mt24"><li>不含酒精、香精</li><li>不含A酸、A醇</li></ul>'
    + '</div></section>';
}

/* ---- 常見問答：本頁專屬三題（完整問答在 /faq） ---- */
const PAGE_FAQ = [
  { q: '蜂胜肽、類蛇毒三胜肽 會造成過敏嗎？', a: '沛素精華液依照肌膚日常保養需求設計配方，包含蜂胜肽、類蛇毒三胜肽，一般膚質皆可使用。若對蜂產品有過敏史，建議先進行局部測試，確認無不適後再正常使用。' },
  { q: '醫美後保養可以使用嗎？', a: '一般美容課程或醫美後肌膚恢復穩定、無開放性傷口時可以使用；若接受醫美療程，建議依醫師指示使用保養品。' },
  { q: '孕婦、哺乳期可以使用嗎？', a: '本產品為肌膚保養品。孕婦、哺乳期間若有疑慮或特殊體質，建議先諮詢醫師後再使用。\n沛素-V 建議 12 歲以上使用。' }
];
function faqHTML() {
  return sectionHeadHTML('常見問答', true)
    + '<section class="sec tight"><div class="wrap"><div class="faq-plain vs-faq">'
    + PAGE_FAQ.map((it) => '<div class="faq-entry"><h3 class="h3">' + it.q + '</h3>'
      + '<p class="body mt16">' + it.a.split('\n').join('<br>') + '</p></div>').join('')
    + '</div>'
    + '<p class="body mt32"><a class="tlink" href="/faq">看更多常見問答</a></p>'
    + '</div></section>';
}

/* ---- 購買方式 ---- */
/* 購買方式：與 V、S 單獨頁同一個版型（single-product-pages.mjs 的 purchaseSectionHTML），
   列出全部組合（V+S、V+V、S+S），售價取自 content/products.json 的 homeBundles。
   products 已依 V、S 排序，所以表格順序是 V+S → V+V → S+S */
function purchaseHTML(products) {
  return purchaseSectionHTML(purchaseOffers(products), 'VS');
}

/* ---- 段落標題：上方留白、標題下一條細分隔線 ---- */
/* big = true：用小標題字級（常見問答、使用回饋），其餘段落為灰色小字 */
function sectionHeadHTML(title, big) {
  return '<div class="wrap vs-sechead"><h2 class="vs-sechead-t' + (big ? ' big' : '') + '">' + title + '</h2></div>';
}

/* ---- 頁首 hero banner：版型同 V、S 單獨頁（.pbanner-wrap／.pbanner，滿版、1920:1000）。
   IMG.banner 留空時顯示同尺寸的預留框 ---- */
function bannerHTML() {
  const alt = '沛素 V+S 胜肽賦活精華';
  /* 手寫標語：位置與大小對齊設計稿 pbanner-VS.webp（在 1920x1000 上位於 x651、y153，原寸 631x183），
     用百分比定位，任何寬度都維持同一位置。js/main.js 的 initHandwriting() 會把它逐筆寫出來 */
  const slogan = IMG.bannerSlogan
    ? '<img class="pbanner-slogan" data-handwrite src="' + attr(asset(IMG.bannerSlogan)) + '" alt="肌膚的修護和保護，我交給沛素" width="631" height="183"'
      + ' style="left:' + (651 / 1920 * 100).toFixed(3) + '%;top:' + (153 / 1000 * 100).toFixed(2) + '%;width:' + (631 / 1920 * 100).toFixed(3) + '%">'
    : '';
  return '<div class="pbanner-wrap">'
    + (IMG.banner
      ? '<div class="pbanner-stage"><img class="pbanner" src="' + attr(asset(IMG.banner)) + '" alt="' + alt + '">' + slogan + '</div>'
      : '<div class="pbanner vs-ph" style="aspect-ratio:1920 / 1000;background:var(--paper)" role="img" aria-label="' + alt + '（圖片準備中）">'
        + '<span class="vs-ph-t">Hero Banner<br><small>圖片預留 1920:1000</small></span></div>')
    + '</div>';
}

/* ---- 合併頁內文 ---- */
function detailHTML(products, next) {
  /* 麵包屑與 banner 的結構同 V、S 單獨頁，兩種頁面的頁首位置一致 */
  return '<div class="wrap"><div class="crumb"><a href="/">首頁</a> / <a href="/products">產品</a> / ' + PAGE_NAME + '</div></div>'
    + bannerHTML()
    + overviewHTML(products)
    + introHTML()
    + usageHTML()
    + skinHTML()
    + faqHTML()
    + reviewsHTML()
    + purchaseHTML(products) /* 購買方式放在產品說明之上 */
    + productInfoHTML(products)
    + sellerSectionHTML() /* 賣家資訊：與 V、S 頁同一個版型 */
    + '<section class="sec tight"><div class="wrap">'
    + '<div class="pn mt56">'
    + '<a href="/products" class="pn-i"><div class="eyebrow">← 回到產品頁</div></a>'
    + '<a href="' + next.path + '" class="pn-i" style="text-align:right"><div class="eyebrow">下一個商品 →</div><div class="nm">' + next.name + '</div></a>'
    + '</div></div></section>';
}


/* ---- 整頁 ---- */
function pageHTML(products, next) {
  const title = '沛素 V+S 胜肽賦活精華｜精萃蜂胜肽・外泌體｜沛素 per-sulii';
  const url = PAGE_URL;
  const ogImage = DEFAULT_OG_IMAGE;
  const desc = '沛素 V+S 胜肽賦活精華：修護、保護、養護三步驟。精萃蜂胜肽、類蛇毒三胜肽、訊聯外泌體與菸鹼醯胺，淡化紋路、緊緻毛孔、彈潤保濕。不含酒精、香精。';

  /* 每款產品一筆 Product。Google 的 Product 複合式結果必須有 offers／review／aggregateRating 其一，
     這裡用 CMS 的定價（例如 "NT$ 3,800"）產生 offers；沒填定價就不輸出 */
  const ld = products.map((p) => {
    const item = {
      '@context': 'https://schema.org',
      '@type': 'Product',
      name: p.en + ' ' + p.name,
      description: descOf(p),
      image: SITE_URL + asset(p.heroImg || p.img),
      brand: { '@type': 'Brand', name: 'per-sulii 沛素' },
      url: SITE_URL + pathOf(p)
    };
    const price = String((p.bottleInfo && p.bottleInfo.price) || '').replace(/[^\d.]/g, '');
    if (price) {
      item.offers = {
        '@type': 'Offer',
        price: price,
        priceCurrency: 'TWD',
        availability: 'https://schema.org/InStock',
        url: SITE_URL + pathOf(p)
      };
    }
    return item;
  });

  const breadcrumbLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: '首頁', item: SITE_URL + '/' },
      { '@type': 'ListItem', position: 2, name: '產品', item: SITE_URL + '/products' },
      { '@type': 'ListItem', position: 3, name: PAGE_NAME, item: url }
    ]
  };
  const breadcrumbLdTag = '\n  <script type="application/ld+json">' + JSON.stringify(breadcrumbLd) + '</script>';

  return `<!DOCTYPE html>
<html lang="zh-Hant-TW">

<head>
  <!-- Google tag (gtag.js) -->
  <script async src="https://www.googletagmanager.com/gtag/js?id=${GA_ID}"></script>
  <script>
    window.dataLayer = window.dataLayer || [];
    function gtag(){dataLayer.push(arguments);}
    gtag('js', new Date());
    /* 內部人員裝置：開過一次 /?internal=1 的瀏覽器會帶 traffic_type=internal，
       被 GA4「Internal Traffic」資料篩選器排除；/?internal=0 取消。
       參數讀完立刻從網址列移除，複製網址分享出去也不會帶到。 */
    var psInternal = false;
    try {
      var psQ = new URLSearchParams(location.search).get('internal');
      if (psQ === '1') localStorage.setItem('ps_internal', '1');
      if (psQ === '0') localStorage.removeItem('ps_internal');
      if (psQ !== null) {
        var psU = new URL(location.href);
        psU.searchParams.delete('internal');
        history.replaceState(history.state, '', psU.pathname + psU.search + psU.hash);
      }
      psInternal = localStorage.getItem('ps_internal') === '1';
    } catch (e) {}
    gtag('config', '${GA_ID}', psInternal ? { traffic_type: 'internal' } : {});
  </script>
  <!-- Microsoft Clarity：熱圖與工作階段錄影。只裝在公開頁面，會員中心與後台不裝 -->
  <script type="text/javascript">
    (function(c,l,a,r,i,t,y){
        c[a]=c[a]||function(){(c[a].q=c[a].q||[]).push(arguments)};
        t=l.createElement(r);t.async=1;t.src="https://www.clarity.ms/tag/"+i;
        y=l.getElementsByTagName(r)[0];y.parentNode.insertBefore(t,y);
    })(window, document, "clarity", "script", "zbbts8blws");
    /* 開過 /?internal=1 的裝置（psInternal 由上方 GA 區塊判斷）在 Clarity 標成 internal=1，
       看熱圖／錄影時用「自訂標記 internal」篩掉 */
    if (window.psInternal) clarity('set', 'internal', '1');
  </script>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${attr(title)}</title>
  <link rel="icon" type="image/png" href="/images/favicon/favicon-96x96.png" sizes="96x96">
  <link rel="icon" type="image/svg+xml" href="/images/favicon/favicon.svg">
  <link rel="shortcut icon" href="/images/favicon/favicon.ico">
  <link rel="apple-touch-icon" sizes="180x180" href="/images/favicon/apple-touch-icon.png">
  <meta name="apple-mobile-web-app-title" content="${attr(SITE_NAME)}">
  <link rel="manifest" href="/images/favicon/site.webmanifest">
  <meta name="description" content="${attr(desc)}">
  <link rel="canonical" href="${attr(url)}">
  <meta property="og:type" content="product">
  <meta property="og:site_name" content="${attr(SITE_NAME)}">
  <meta property="og:title" content="${attr(title)}">
  <meta property="og:description" content="${attr(desc)}">
  <meta property="og:url" content="${attr(url)}">
  <meta property="og:image" content="${attr(ogImage)}">
  <meta property="og:locale" content="zh_TW">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="${attr(title)}">
  <meta name="twitter:description" content="${attr(desc)}">
  <meta name="twitter:image" content="${attr(ogImage)}">
  <script type="application/ld+json">${JSON.stringify(ld)}</script>${breadcrumbLdTag}
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link
    href="https://fonts.googleapis.com/css2?family=Montserrat:ital,wght@0,100..900;1,100..900&family=Noto+Sans+TC:wght@300;400;500;700&family=Noto+Serif+TC:wght@400;500;600;700&display=swap"
    rel="stylesheet">
  <link rel="stylesheet" href="/css/main.css">
  <!-- Meta Pixel Code -->
  <script>
  !function(f,b,e,v,n,t,s)
  {if(f.fbq)return;n=f.fbq=function(){n.callMethod?
  n.callMethod.apply(n,arguments):n.queue.push(arguments)};
  if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';
  n.queue=[];t=b.createElement(e);t.async=!0;
  t.src=v;s=b.getElementsByTagName(e)[0];
  s.parentNode.insertBefore(t,s)}(window, document,'script',
  'https://connect.facebook.net/en_US/fbevents.js');
  fbq('init', '1249860667334241');
  fbq('track', 'PageView');
  </script>
  <noscript><img height="1" width="1" style="display:none"
  src="https://www.facebook.com/tr?id=1249860667334241&ev=PageView&noscript=1"
  /></noscript>
  <!-- End Meta Pixel Code -->
</head>

<body data-page="products">

  <div id="site-header"></div>

  <!-- 本頁由 scripts/build-pages.mjs 依 content/products.json 產生，請勿直接編輯 -->
  <main id="product-detail">${detailHTML(products, next)}</main>

  <div id="site-footer"></div>

  <script src="/js/components.js"></script>
  <script src="/js/shop.js"></script>
  <script src="/js/main.js"></script>
</body>

</html>
`;
}

/* ---- 商品頁底部「下一個商品」的輪替順序 ----
   V、S 單獨頁（依 CMS 順序）→ V+S 組合 → 胺立曼，最後一個接回第一個。
   （2026-12-21 起 /products 的卡片改成組合在上、V、S 在下，這裡的輪替順序沒有跟著改）
   名稱與 products.html 卡片標題一致。path 是 null 的商品還沒有頁面，輪替時跳過；
   胺立曼的介紹頁做好後，把 path 填上（例如 '/products/anymen-soothing-mist'）就會自動加入。 */
function productNav(products) {
  return products.map((p) => ({ path: singlePathOf(p), name: p.en + ' ' + p.name })).concat([
    { path: PAGE_PATH, name: '沛素 V+S雙精華組' },
    { path: null, name: '【預購】沛素 胺立曼舒緩噴霧' }
  ]);
}
function nextOf(nav, path) {
  const live = nav.filter((n) => n.path);
  const i = live.findIndex((n) => n.path === path);
  if (i < 0) throw new Error('商品輪替順序裡找不到 ' + path);
  return live[(i + 1) % live.length];
}

/* ---- sitemap ---- */
const STATIC_PAGES = [
  { path: '/', files: ['index.html', 'content/home.json', 'content/home-hero.json', 'content/products.json'] },
  { path: '/about', files: ['about.html', 'content/about-sections.json'] },
  { path: '/products', files: ['products.html', 'content/products.json'] },
  { path: '/faq', files: ['faq.html', 'content/faq.json'] },
  { path: '/contact', files: ['contact.html', 'content/contact-channels.json', 'content/settings-contact.json'] },
  { path: '/returns', files: ['returns.html'] },
  { path: '/privacy', files: ['privacy.html'] }
];

/* lastmod 取相關檔案最後一次 commit 的日期（Google 只在日期可信時才採用，
   changefreq／priority 已不被採用所以不輸出）。取不到（淺層 clone、非 git 環境）就省略。 */
function lastmodOf(files) {
  try {
    const out = execFileSync('git', ['log', '-1', '--format=%cs', '--', ...files], { cwd: ROOT, encoding: 'utf8' }).trim();
    return out || null;
  } catch { return null; }
}

/* video 擴充的子標籤有固定順序，對調會驗證失敗。attr() 逸出的字元
   （& < > "）對 XML 文字節點也夠用，不另外寫一份逸出函式。 */
function videoXML(v) {
  if (!v) return '';
  return '    <video:video>\n'
    + '      <video:thumbnail_loc>' + attr(v.thumbnail) + '</video:thumbnail_loc>\n'
    + '      <video:title>' + attr(v.title) + '</video:title>\n'
    + '      <video:description>' + attr(v.description) + '</video:description>\n'
    + (v.contentUrl ? '      <video:content_loc>' + attr(v.contentUrl) + '</video:content_loc>\n' : '')
    + (v.playerUrl ? '      <video:player_loc>' + attr(v.playerUrl) + '</video:player_loc>\n' : '')
    + '      <video:publication_date>' + VIDEO_PUBLISHED + '</video:publication_date>\n'
    + '    </video:video>\n';
}

function sitemapXML(products) {
  /* /products 原本掛一支綜合介紹影片，2026-11-28 從頁面拿掉，sitemap 也不再宣告。
     單獨商品頁嵌的 YouTube 影片照舊用 video 擴充宣告 */
  const entries = STATIC_PAGES.concat(
    [{ path: PAGE_PATH, files: ['products/' + PAGE_SLUG + '.html', 'content/products.json'] }],
    products.map((p) => ({ path: singlePathOf(p), files: ['products/' + slugOf(p) + '.html', 'content/products.json'], video: productVideo(p) }))
  );
  return '<?xml version="1.0" encoding="UTF-8"?>\n'
    + '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"\n'
    + '        xmlns:video="http://www.google.com/schemas/sitemap-video/1.1">\n'
    + entries.map((e) => '  <url>\n'
      + '    <loc>' + SITE_URL + e.path + '</loc>\n'
      + (lastmodOf(e.files) ? '    <lastmod>' + lastmodOf(e.files) + '</lastmod>\n' : '')
      + videoXML(e.video)
      + '  </url>\n').join('')
    + '</urlset>\n';
}

/* ---- 執行 ---- */
const products = JSON.parse(readFileSync(join(ROOT, 'content/products.json'), 'utf8')).items || [];
if (!products.length) {
  console.error('content/products.json 沒有任何產品，中止建置。');
  process.exit(1);
}

/* 組合名稱、內容與售價缺漏或同名不一致時中止建置（單獨商品頁的購買方式表格用） */
const offers = purchaseOffers(products);
console.log('  ✓ content/shop-catalog.json（' + writeShopCatalog(ROOT, offers) + ' 種商品）');

const seen = new Set([PAGE_SLUG]);
for (const p of products) {
  const slug = slugOf(p);
  if (seen.has(slug)) {
    console.error('產品代稱重複：' + p.id + '（網址會互相覆蓋，請在 CMS 改掉其中一個）');
    process.exit(1);
  }
  seen.add(slug);
}

mkdirSync(OUT_DIR, { recursive: true });

const pageProducts = ordered(products);
const nav = productNav(products);
writeFileSync(join(OUT_DIR, PAGE_SLUG + '.html'), pageHTML(pageProducts, nextOf(nav, PAGE_PATH)));
console.log('  ✓ products/' + PAGE_SLUG + '.html  →  ' + PAGE_PATH + '（' + pageProducts.map((p) => p.en).join('、') + '）');

/* V、S 單獨商品頁（頁尾的「下一個商品」見 productNav） */
products.forEach((p) => {
  writeFileSync(join(OUT_DIR, slugOf(p) + '.html'), singleProductPageHTML(p, nextOf(nav, singlePathOf(p))));
  console.log('  ✓ products/' + slugOf(p) + '.html  →  ' + singlePathOf(p));
});

/* CMS 刪掉產品後，殘留的舊頁面會繼續被 Google 收錄，一併清掉 */
for (const name of readdirSync(OUT_DIR)) {
  if (!name.endsWith('.html') || seen.has(name.slice(0, -5))) continue;
  rmSync(join(OUT_DIR, name));
  console.log('  ✗ 移除已不存在的產品頁 products/' + name);
}

writeFileSync(join(ROOT, 'sitemap.xml'), sitemapXML(products));
console.log('  ✓ sitemap.xml（' + (STATIC_PAGES.length + 1 + products.length) + ' 筆）');

/* 預渲染首頁／產品總覽／關於／FAQ 的內文（見 prerender-pages.mjs） */
await import('./prerender-pages.mjs');

/* 共用頁尾必須寫進每個公開頁面的 HTML，任何資料缺漏都會中止建置。 */
console.log('  ✓ ' + writeFooters(ROOT) + ' 個公開頁面產生並驗證靜態頁尾');
