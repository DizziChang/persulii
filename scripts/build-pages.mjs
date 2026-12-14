#!/usr/bin/env node
/* ============================================================
   build-pages.mjs — 產品實體頁與 sitemap 產生器

   讀 content/products.json，每款產品輸出一個實體 HTML：
     content/products.json  →  products/v-essence.html  →  /products/v-essence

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
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { writeFooters } from './site-footer.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT_DIR = join(ROOT, 'products');
const seller = JSON.parse(readFileSync(join(ROOT, 'content/settings-footer.json'), 'utf8')).footer;

const SITE_URL = 'https://persulii.com.tw';
const SITE_NAME = 'per-sulii 沛素';
const GA_ID = 'G-LZB61GG4PM';
const DEFAULT_OG_IMAGE = SITE_URL + '/images/hbanner-homebeauty.webp';

/* 網址代稱：/products/v-essence。CMS 的 id 大小寫不拘，一律轉小寫 */
const slugOf = (p) => String(p.id).toLowerCase();
const pathOf = (p) => '/products/' + slugOf(p);

/* CMS 的 media_folder 是 images，存出來的路徑有 "images/x.webp" 也有 "/images/x.webp"，
   在子目錄頁面上相對路徑會解析錯，統一補成根絕對路徑 */
function asset(p) {
  if (!p) return p;
  return /^(https?:)?\/\//.test(p) ? p : '/' + String(p).replace(/^\/+/, '');
}

/* 只用於屬性值（meta content、alt、src…）；內文沿用 CMS 原樣輸出，與改版前一致 */
function attr(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/* 購買方式與首頁產品卡共用售價，禁止同名組合出現不同內容或金額。 */
function purchaseOffers(products) {
  const offers = new Map();
  for (const product of products) {
    for (const bundle of product.homeBundles || []) {
      if (!bundle.name?.trim() || !bundle.contents?.trim() || !/^(?:[1-9]\d*|[1-9]\d{0,2}(?:,\d{3})+)$/.test(bundle.price)) {
        throw new Error('商品組合缺少名稱、內容或有效售價：' + (bundle.name || product.id));
      }
      const previous = offers.get(bundle.name);
      if (previous && (previous.price !== bundle.price || previous.contents !== bundle.contents)) {
        throw new Error('同名商品組合的內容或售價不一致：' + bundle.name);
      }
      offers.set(bundle.name, bundle);
    }
  }
  if (!offers.size) throw new Error('缺少商品組合與售價');
  return [...offers.values()];
}

function purchaseSectionHTML(p) {
  const rows = purchaseOffers([p]).map((bundle) => '<tr><th scope="row">' + attr(bundle.name)
    + '</th><td>' + attr(bundle.contents) + '</td><td class="product-purchase-amount">NT$ '
    + attr(bundle.price) + '／組</td></tr>').join('');
  return '<section class="sec tight product-purchase" id="purchase" aria-labelledby="purchase-title"><div class="wrap">'
    + '<h2 class="h3" id="purchase-title">購買方式</h2>'
    + '<p class="body mt16">請透過官方 LINE 或<a class="text-link" href="/contact">沛素合作夥伴</a>洽詢訂購。 商品定價皆為含稅價，官方 LINE 訂購含免費寄送。</p>'
    + '<table class="product-purchase-table mt24"><caption class="sr-only">商品組合內容與每組售價</caption>'
    + '<thead><tr><th scope="col">商品組合</th><th scope="col">組合內容</th><th scope="col">每組售價</th></tr></thead>'
    + '<tbody>' + rows + '</tbody></table>'
    + '<div class="product-purchase-actions mt24"><a class="btn solid" href="' + attr(seller.social.line)
    + '" target="_blank" rel="noopener" data-cta="PRODUCT_PURCHASE_' + attr(p.code)
    + '" data-cta-loc="product_purchase">LINE 洽詢訂購</a>'
    + '<a class="tlink" href="/returns">退貨政策</a></div></div></section>';
}

/* 與全站靜態頁尾使用同一份已驗證的賣家資料。 */
function sellerSectionHTML() {
  const rows = [
    ['公司名稱', attr(seller.company)],
    ['統一編號', attr(seller.tax_id)],
    ['聯絡電話', '<a class="tlink" href="tel:' + attr(seller.phone) + '">' + attr(seller.phone) + '</a>'],
    ['聯絡信箱', '<a class="tlink" href="mailto:' + attr(seller.email) + '">' + attr(seller.email) + '</a>'],
    ['公司地址', attr(seller.address)]
  ].map(([label, value]) => '<tr><th scope="row">' + label + '</th><td>' + value + '</td></tr>').join('');
  return '<section class="sec tight product-seller" id="seller-info" aria-labelledby="seller-title"><div class="wrap">'
    + '<h2 class="h3" id="seller-title">賣家資訊</h2><table class="pspecs mt24">' + rows + '</table></div></section>';
}

/* 保養功效說明：\n 拆成多個 span 而非直接 <br>，手機版靠 CSS 把 span 疊成一行一個，
   桌面版維持 inline 原樣接在一起——同一份文字兩種斷行需求（見 main.css .benefit-line） */
function benefitBodyHTML(s) {
  return (s || '').split('\n').map((line) => '<span class="benefit-line">' + line + '</span>').join('');
}

/* ---- 影片 ----
   Google 要收錄影片需要兩件事：頁面上的 VideoObject 結構化資料，
   以及 sitemap 的 video 擴充。兩者的內容必須一致，所以共用下面這份定義。

   一支影片只掛一個頁面。首頁那三支（含 js/main.js 依 videoId 注入的 V／S
   短影片）與這裡宣告的是同一份內容，Google 一支影片只會挑一個網址收錄，
   兩邊都宣告等於自己跟自己搶，因此首頁刻意不宣告。 */

/* 影片沒有進 CMS，發佈時間統一用影片首次進版控的日期。
   換上新影片時要一併更新，否則 Google 拿到的是過期的發佈時間。 */
const VIDEO_PUBLISHED = '2026-08-01T00:00:00+08:00';

/* 縮圖是 VideoObject 的必填欄位，沒有就不會被收錄。用站內自製的 poster 圖，
   也就是影片本身的第一影格（同一張圖同時餵給 <video poster>）。

   不用 YouTube 的 maxresdefault：V／S 是直式 1080x1920，YouTube 一律輸出
   16:9，直式影片會被塞進信箱框，兩側補放大模糊的填充，真正的畫面只剩中間
   一條，當搜尋結果縮圖很吃虧。

   換影片時要重新抽圖（本機有 ffmpeg 的話）：
     ffmpeg -i video/persulii-vs-intro.mp4 -vframes 1 -q:v 2 images/video-vs-poster.webp */
const poster = (code) => SITE_URL + '/images/video-' + code + '-poster.webp';

/* /products 那支綜合介紹影片：檔案自架、沒有對應的 CMS 欄位，只能寫死。
   products.html 的 VideoObject 是手寫的，改這裡要記得同步過去。 */
const PRODUCTS_PAGE_VIDEO = {
  title: 'per-sulii 沛素 產品介紹影片',
  description: 'per-sulii 沛素 產品系列介紹：V-essence 精萃蜂胜肽PLUS精華與 S-essence 外泌體多胜肽養護精華，每天30秒在家養出好肌膚。',
  thumbnail: poster('vs'),
  contentUrl: SITE_URL + '/video/persulii-vs-intro.mp4'
};

/* 產品頁嵌的是 YouTube，所以給 player_loc／embedUrl 而非 content_loc；
   指向站內沒有的檔案會讓 Google 抓不到而整筆略過。 */
function productVideo(p) {
  if (!p.videoId) return null;
  return {
    title: p.en + ' ' + p.name + ' 介紹影片',
    description: p.en + ' ' + p.name + '介紹影片。' + descOf(p),
    thumbnail: poster(String(p.code).toLowerCase()),
    playerUrl: 'https://www.youtube.com/embed/' + p.videoId
  };
}

/* 摘要取自賣點＋簡介，過長則截斷，維持在搜尋結果不被切掉的長度 */
function descOf(p) {
  const d = (p.tagline || '').replace(/<br\s*\/?>/gi, ' ') + (p.intro ? ' ' + p.intro : '');
  return d.length > 120 ? d.slice(0, 117) + '...' : d;
}

const SHARE_ICON_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="18" cy="5" r="2.4"/><circle cx="6" cy="12" r="2.4"/><circle cx="18" cy="19" r="2.4"/><path d="M8.1 10.7l7.6-4.3M8.1 13.3l7.6 4.3"/></svg>';
function shareButtonHTML(url, title) {
  return '<div class="video-share-wrap">'
    + '<button type="button" class="btn ghost share-btn" data-share-url="' + attr(url) + '" data-share-title="' + attr(title || '') + '">'
    + SHARE_ICON_SVG + '<span class="share-btn-label">分享</span>'
    + '</button></div>';
}

/* ---- 產品內文（自 js/main.js 的 renderProductDetail 移植，版型未變） ---- */
function detailHTML(p, next) {
  /* 關鍵成分：多項成分以「甲 + 乙 ⇨ 丙」流程呈現 */
  const ing = (p.ingredients && p.ingredients.length > 1)
    ? (() => {
      const last = p.ingredients[p.ingredients.length - 1];
      const head = p.ingredients.slice(0, -1).map((c) => c.zh).join(' <span class="ingredient-flow-plus">+</span> ');
      return '<div class="ingredient-flow mt24">'
        + '<div class="ingredient-flow-terms">' + head + ' <span class="ingredient-flow-arrow">⇨</span> ' + last.zh + '</div>'
        + '</div>';
    })()
    : (p.ingredients || []).map((c, i) => (i > 0 ? '<hr class="divider mt24">' : '')
      + '<div class="mt24"><div class="eyebrow">' + c.en + '</div>'
      + '<h3 class="h3 mt8" style="font-size:20px">' + c.zh + '</h3></div>').join('');

  const use = (p.usage || []).map((s, i) => {
    const n = ('0' + (i + 1)).slice(-2);
    return '<p class="body ' + (i === 0 ? 'mt16' : 'mt8') + '">'
      + '<span class="num">' + n + '</span>　' + s + '</p>';
  }).join('');

  /* 產品特色：有功效資料時以功效卡呈現（左側預留縮圖），否則沿用單段文字；有影片時功效文字置左、影片置右 */
  const ZH_NUM = { 1: '一', 2: '二', 3: '三', 4: '四', 5: '五', 6: '六' };
  const benefitsHTML = (p.benefits && p.benefits.length)
    ? '<h2 class="h3">' + (ZH_NUM[p.benefits.length] || p.benefits.length) + '大保養功效</h2><div class="benefits-row' + (p.benefits.length === 3 ? ' cols-3' : '') + ' mt32">'
    + p.benefits.map((b) => '<div class="benefit-item">'
      + '<div class="benefit-thumb"' + (b.img ? ' style="background-image:url(\'' + asset(b.img) + '\');background-size:cover;background-position:center"' : '') + '></div>'
      + '<div><h3 class="h3" style="font-size: clamp(18px, 2.5vw, 20px);">' + b.title + '</h3>'
      + '<p class="small mt8">' + benefitBodyHTML(b.body) + '</p></div></div>').join('') + '</div>'
    : '<h2 class="h3">產品特色</h2><p class="body mt16">' + p.feature + '</p>';

  const featureSection = p.videoId
    ? '<div class="benefits-layout"><div>' + benefitsHTML + '</div>'
    + '<div class="benefit-video"><div class="video-frame"><iframe src="https://www.youtube.com/embed/' + attr(p.videoId) + '" title="' + attr(p.en) + ' 介紹影片" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowfullscreen loading="lazy"></iframe></div>'
    + shareButtonHTML(SITE_URL + pathOf(p), p.en + ' ' + p.name) + '</div>'
    + '</div>'
    : benefitsHTML;

  /* 適用族群／使用方式 左右並排 */
  const audienceUsageSection = (p.audience && p.audience.length)
    ? '<section class="sec tight" style="background:var(--bg)"><div class="wrap grid g2">'
    + '<div><h2 class="h3">適用族群</h2>'
    + '<ul class="checklist mt24">' + p.audience.map((a) => '<li>' + a + '</li>').join('') + '</ul>'
    + '</div>'
    + '<div><h2 class="h3">使用方式</h2>'
    + (p.usageTitle ? '<p class="body mt16">' + p.usageTitle + '</p>' : '')
    + use + '</div>'
    + '</div></section>'
    : '<section class="sec tight"><div class="wrap"><h2 class="h3">使用方式</h2>'
    + (p.usageTitle ? '<p class="body mt16">' + p.usageTitle + '</p>' : '')
    + use + '</div></section>';

  const reminderSection = p.reminder
    ? '<section class="sec tight"><div class="wrap"><h2 class="h3">注意事項</h2>'
    + '<ul class="checklist dot mt16">' + p.reminder.split(/\n{2,}/).map((r) => '<li>' + r + '</li>').join('') + '</ul>'
    + '</div></section>'
    : '';

  const inciSection = p.specs.inciList
    ? '<p class="body mt8">成分標示：</p>'
    + '<p class="body mt16" style="font-weight:500">' + p.specs.inciTitle + '</p>'
    + '<p class="small mt8 inci-text">' + p.specs.inciList + '</p>'
    + (p.specs.inciNote ? '<p class="small mt8">' + p.specs.inciNote + '</p>' : '')
    : '<p class="body mt8">成分標示：' + p.specs.inci + '</p>';

  const certList = (p.certifications && p.certifications.length)
    ? p.certifications.join(' ｜ ')
    : (p.bottleInfo && p.bottleInfo.cert ? p.bottleInfo.cert : '');

  const bottleRows = p.bottleInfo ? [
    p.bottleInfo.name ? '<tr><th>品名</th><td>' + p.bottleInfo.name + '</td></tr>' : '',
    p.bottleInfo.volume ? '<tr><th>容量</th><td>' + p.bottleInfo.volume + '</td></tr>' : '',
    p.bottleInfo.price ? '<tr><th>定價</th><td>' + p.bottleInfo.price + '</td></tr>' : '',
    p.bottleInfo.storage ? '<tr><th>保存方法</th><td>' + p.bottleInfo.storage + '</td></tr>' : '',
    p.bottleInfo.shelfLife ? '<tr><th>有效期限</th><td>' + p.bottleInfo.shelfLife + '</td></tr>' : '',
    p.bottleInfo.batchExpiry ? '<tr><th>保存期限與批號</th><td>' + p.bottleInfo.batchExpiry + '</td></tr>' : '',
    p.bottleInfo.manufacturer ? '<tr><th>製造業者</th><td>' + p.bottleInfo.manufacturer + '</td></tr>' : '',
    p.bottleInfo.phone ? '<tr><th>客服專線</th><td>' + p.bottleInfo.phone + '</td></tr>' : '',
    p.bottleInfo.address ? '<tr><th>地址</th><td>' + p.bottleInfo.address + '</td></tr>' : '',
  ].filter(Boolean).join('') : '';

  const bottleSection = p.bottleInfo
    ? '<section class="sec tight" style="background:var(--bg)"><div class="wrap">'
    + '<h2 class="h3">產品資訊</h2><table class="pspecs mt24">'
    + bottleRows
    + '</table>'
    + '<div class="mt24">' + inciSection + (certList ? '<p class="small mt8">' + certList + '</p>' : '') + '</div>'
    + '</div></section>'
    : '';

  const alt = attr(p.en + ' ' + p.name);
  return '<div class="wrap"><div class="crumb"><a href="/">首頁</a> / <a href="/products">產品</a> / ' + p.en + ' ' + p.name + '</div></div>'
    + (p.banner ? '<div class="pbanner-wrap"><img class="pbanner" src="' + asset(p.banner) + '" alt="' + alt + '"></div>' : '')
    + '<section class="sec tight"><div class="wrap split" style="align-items:flex-start">'
    + '<div class="media product" id="product-hero-media"' + (p.heroImg ? '' : ' data-mono="' + attr(p.code) + '"') + '>'
    + (p.heroImg ? '<img class="media-img" src="' + asset(p.heroImg) + '" alt="' + alt + '">' : '')
    + '</div>'
    + '<div>'
    + '<h1 class="h2 mt12">' + p.en + ' ' + p.name + '</h1>'
    + '<p class="lead mt16">' + p.tagline + '</p>'
    + '<p class="body">' + p.intro + '</p>'
    + (p.highlights && p.highlights.length ? '<div class="chips mt24">' + p.highlights.map((h) => '<span class="chip">' + h + '</span>').join('') + '</div>' : '')
    + '<div class="mt32"><a href="#purchase" class="btn solid">查看購買方式 ▸</a></div>'
    + '</div>'
    + '</div></section>'
    + '<section class="sec tight" id="product-feature-sec" style="background:var(--bg)"><div class="wrap">' + featureSection + '</div></section>'
    + '<section class="sec tight"><div class="wrap"><h2 class="h3">關鍵成分</h2>' + ing + '</div></section>'
    + audienceUsageSection
    + reminderSection
    + '' /* TODO: 暫時隱藏「規格與認證」區塊 */
    + bottleSection
    + sellerSectionHTML()
    + purchaseSectionHTML(p)
    + '<section class="sec tight"><div class="wrap">'
    + '<div class="pn mt56">'
    + '<a href="/products" class="pn-i"><div class="eyebrow">← 回到產品頁</div></a>'
    + '<a href="' + pathOf(next) + '" class="pn-i" style="text-align:right"><div class="eyebrow">下一個商品 →</div><div class="nm">' + next.en + ' ' + next.name + '</div></a>'
    + '</div></div></section>';
}

/* ---- 整頁 ---- */
function pageHTML(p, next) {
  const TITLES = {
    'V-essence': '蜂胜肽精華 V-essence｜淡化細紋・緊緻彈潤｜沛素 per-sulii',
    'S-essence': '外泌體精華 S-essence｜細緻毛孔・穩定膚況｜沛素 per-sulii',
  };
  const title = TITLES[p.en] || (p.en + ' ' + p.name + ' — ' + SITE_NAME);
  const url = SITE_URL + pathOf(p);
  const ogImage = p.banner ? (SITE_URL + asset(p.banner)) : DEFAULT_OG_IMAGE;

  const DESCS = {
    'S-essence': '沛素 S-essence 外泌體多胜肽養護精華，細緻毛孔、穩定膚況。使用合法優質外泌體結合多胜肽，調理肌膚，在家悄悄變美。',
  };
  const desc = DESCS[p.en] || descOf(p);

  const ld = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: p.en + ' ' + p.name,
    description: desc,
    image: ogImage,
    brand: { '@type': 'Brand', name: 'per-sulii 沛素' },
    url: url
  };

  /* Google 的 Product 複合式結果必須有 offers／review／aggregateRating 其一，
     這裡用 CMS 的定價（例如 "NT$ 3,800"）產生 offers；沒填定價就不輸出 */
  const price = String((p.bottleInfo && p.bottleInfo.price) || '').replace(/[^\d.]/g, '');
  if (price) {
    ld.offers = {
      '@type': 'Offer',
      price: price,
      priceCurrency: 'TWD',
      availability: 'https://schema.org/InStock',
      url: url
    };
  }

  const video = productVideo(p);
  const videoLd = video && {
    '@context': 'https://schema.org',
    '@type': 'VideoObject',
    name: video.title,
    description: video.description,
    thumbnailUrl: video.thumbnail,
    uploadDate: VIDEO_PUBLISHED,
    embedUrl: video.playerUrl
  };
  const videoLdTag = videoLd
    ? '\n  <script type="application/ld+json">' + JSON.stringify(videoLd) + '</script>'
    : '';

  const breadcrumbLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: '首頁', item: SITE_URL + '/' },
      { '@type': 'ListItem', position: 2, name: '產品', item: SITE_URL + '/products' },
      { '@type': 'ListItem', position: 3, name: p.en + ' ' + p.name, item: url }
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
  <script type="application/ld+json">${JSON.stringify(ld)}</script>${videoLdTag}${breadcrumbLdTag}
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
  <main id="product-detail">${detailHTML(p, next)}</main>

  <div id="site-footer"></div>

  <script src="/js/components.js"></script>
  <script src="/js/main.js"></script>
</body>

</html>
`;
}

/* ---- sitemap ---- */
const STATIC_PAGES = [
  { path: '/', files: ['index.html', 'content/home.json', 'content/home-hero.json', 'content/products.json'] },
  { path: '/about', files: ['about.html', 'content/about-sections.json'] },
  { path: '/products', files: ['products.html', 'content/products.json'] },
  { path: '/faq', files: ['faq.html', 'content/faq.json'] },
  { path: '/contact', files: ['contact.html', 'content/contact-channels.json', 'content/settings-contact.json'] },
  { path: '/returns', files: ['returns.html'] }
];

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

/* lastmod 取相關檔案最後一次 commit 的日期（Google 只在日期可信時才採用，
   changefreq／priority 已不被採用所以不輸出）。取不到（淺層 clone、非 git 環境）就省略。 */
function lastmodOf(files) {
  try {
    const out = execFileSync('git', ['log', '-1', '--format=%cs', '--', ...files], { cwd: ROOT, encoding: 'utf8' }).trim();
    return out || null;
  } catch { return null; }
}

function sitemapXML(products) {
  const entries = STATIC_PAGES.map((e) => (
    e.path === '/products' ? { ...e, video: PRODUCTS_PAGE_VIDEO } : e
  )).concat(
    products.map((p) => ({ path: pathOf(p), files: ['products/' + slugOf(p) + '.html', 'content/products.json'], video: productVideo(p) }))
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

purchaseOffers(products);

const seen = new Set();
for (const p of products) {
  const slug = slugOf(p);
  if (seen.has(slug)) {
    console.error('產品代稱重複：' + p.id + '（網址會互相覆蓋，請在 CMS 改掉其中一個）');
    process.exit(1);
  }
  seen.add(slug);
}

mkdirSync(OUT_DIR, { recursive: true });

products.forEach((p, i) => {
  const next = products[(i + 1) % products.length];
  writeFileSync(join(OUT_DIR, slugOf(p) + '.html'), pageHTML(p, next));
  console.log('  ✓ products/' + slugOf(p) + '.html  →  ' + pathOf(p));
});

/* CMS 刪掉產品後，殘留的舊頁面會繼續被 Google 收錄，一併清掉 */
if (existsSync(OUT_DIR)) {
  for (const name of readdirSync(OUT_DIR)) {
    if (!name.endsWith('.html')) continue;
    if (seen.has(name.slice(0, -5))) continue;
    rmSync(join(OUT_DIR, name));
    console.log('  ✗ 移除已不存在的產品頁 products/' + name);
  }
}

writeFileSync(join(ROOT, 'sitemap.xml'), sitemapXML(products));
console.log('  ✓ sitemap.xml（' + (STATIC_PAGES.length + products.length) + ' 筆）');

/* 預渲染首頁／產品總覽／關於／FAQ 的內文（見 prerender-pages.mjs） */
await import('./prerender-pages.mjs');

/* 共用頁尾必須寫進每個公開頁面的 HTML，任何資料缺漏都會中止建置。 */
console.log('  ✓ ' + writeFooters(ROOT) + ' 個公開頁面產生並驗證靜態頁尾');
