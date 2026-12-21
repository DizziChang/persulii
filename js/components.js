/* ============================================================
   components.js — header 元件
   在每頁 <body> 結尾載入此檔即可自動注入 header。
   Footer 由 scripts/site-footer.mjs 在建置時寫入 HTML，不依賴 JS 或網路請求。

   使用方式：
     <body data-page="home">
       <div id="site-header"></div>
       <!-- 頁面內容 -->
       <div id="site-footer"></div>
       <!-- 新增頁面後執行 node scripts/build-pages.mjs，填入靜態頁尾 -->
       <script src="/js/components.js"></script>
     </body>

   data-page 值：home | about | products | contact
   ============================================================ */

(function () {

  /* ---- 圖片路徑（根絕對路徑，子目錄頁面如 /products/<slug> 才不會解析錯） ---- */
  var IMG_LOGO_GREY = '/images/per-sulii-logo-grayscale.webp';
  var IMG_LOGO_WHITE = '/images/per-sulii Logo-logo-whitepng.webp';
  var IMG_ICON_HAMBURGER = '/images/icon/hamburger.webp';
  var IMG_ICON_CLOSE = '/images/icon/close.webp';

  /* 購物車圖示與數量（數量由 js/shop.js 更新）。桌機放選單裡，手機放頁首右側 */
  var CART_LINK = function (cls) {
    return '<a class="cart-link ' + cls + '" href="/cart" data-cart-link aria-label="購物車"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 8h12l1 12H5L6 8z"/><path d="M9 10V7a3 3 0 0 1 6 0v3"/></svg><span class="cart-count" hidden></span></a>';
  };

  /* ---- Header HTML ---- */
  var HEADER = `
<header class="hdr">
  <div class="hdr-in" style="position:relative">
    <a href="/">
      <img class="logo" src="${IMG_LOGO_GREY}" alt="per-sulii 沛素">
    </a>
    <nav class="nav desk" aria-label="主要導覽">
      <a href="/"    data-page="home">首頁</a>
      <a href="/about"    data-page="about">關於</a>
      <a href="/products" data-page="products">產品</a>
      <a href="/faq"      data-page="faq">問答</a>
      <a href="/contact"  data-page="contact">通路</a>
      ${CART_LINK('')}
    </nav>
    <button class="burger mob" id="burger" type="button"
      aria-label="開啟選單" aria-expanded="false" aria-controls="mmenu">
      <img id="burger-icon" src="${IMG_ICON_HAMBURGER}" alt="">
    </button>
    ${CART_LINK('mob')}
  </div>
  <nav class="mmenu" id="mmenu" aria-label="行動版導覽">
    <a href="/">首頁</a>
    <a href="/about">關於</a>
    <a href="/products">產品</a>
    <a href="/faq">常見問答</a>
    <a href="/contact">通路</a>
  </nav>
</header>`;

  /* ---- 注入 ---- */
  function inject() {
    var hp = document.getElementById('site-header');
    if (hp) hp.innerHTML = HEADER;
    initHeaderScroll();

    /* active nav */
    var currentPage = document.body.dataset.page;
    document.querySelectorAll('.nav a[data-page]').forEach(function (a) {
      if (a.dataset.page === currentPage) {
        a.classList.add('on');
        a.setAttribute('aria-current', 'page');
      }
    });

    /* mobile menu */
    var burger = document.getElementById('burger');
    var burgerIcon = document.getElementById('burger-icon');
    var mmenu = document.getElementById('mmenu');
    if (burger && mmenu) {
      burger.addEventListener('click', function () {
        var open = mmenu.classList.toggle('open');
        burgerIcon.src = open ? IMG_ICON_CLOSE : IMG_ICON_HAMBURGER;
        burger.setAttribute('aria-expanded', open ? 'true' : 'false');
        burger.setAttribute('aria-label', open ? '關閉選單' : '開啟選單');
      });
      /* 點選行動選單連結後收起 */
      mmenu.querySelectorAll('a').forEach(function (a) {
        a.addEventListener('click', function () {
          mmenu.classList.remove('open');
          burgerIcon.src = IMG_ICON_HAMBURGER;
          burger.setAttribute('aria-expanded', 'false');
          burger.setAttribute('aria-label', '開啟選單');
        });
      });
    }
  }

  /* ---- 捲動方向控制 header logo 顯示 ---- */
  function initHeaderScroll() {
    var hdr = document.querySelector('.hdr');
    var holder = document.getElementById('site-header');
    if (!hdr || !holder) return;

    /* 固定佔位高度：logo 收合時文件高度不變，杜絕捲動抖動 */
    function lockHeight() {
      var wasHidden = hdr.classList.contains('logo-hidden');
      hdr.classList.add('no-anim');
      hdr.classList.remove('logo-hidden');
      holder.style.height = hdr.offsetHeight + 'px';
      if (wasHidden) hdr.classList.add('logo-hidden');
      void hdr.offsetHeight; /* 強制 reflow 後再恢復動畫 */
      hdr.classList.remove('no-anim');
    }
    lockHeight();
    window.addEventListener('resize', lockHeight);
    var lastY = window.scrollY;
    var ticking = false;
    var DELTA = 12; /* 捲動超過此距離才切換，避免高度變化造成的抖動 */
    function update() {
      var y = window.scrollY;
      var diff = y - lastY;
      if (Math.abs(diff) > DELTA) {
        if (diff > 0 && y > 120) {
          hdr.classList.add('logo-hidden');   /* 往下捲：隱藏 */
        } else if (diff < 0) {
          hdr.classList.remove('logo-hidden'); /* 往上捲：顯示 */
        }
        lastY = y;
      }
      ticking = false;
    }
    window.addEventListener('scroll', function () {
      if (!ticking) { ticking = true; requestAnimationFrame(update); }
    }, { passive: true });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', inject);
  } else {
    inject();
  }

})();
