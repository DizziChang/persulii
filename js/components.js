/* ============================================================
   components.js — header & footer 元件
   在每頁 <body> 結尾載入此檔即可自動注入 header 與 footer。

   使用方式：
     <body data-page="home">
       <div id="site-header"></div>
       <!-- 頁面內容 -->
       <div id="site-footer"></div>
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
      <a class="btn solid header-cta" href="https://lin.ee/ZiwmByI" target="_blank" rel="noopener" data-cta="NAV01" data-cta-loc="header">洽詢購買</a>
    </nav>
    <button class="burger mob" id="burger" type="button"
      aria-label="開啟選單" aria-expanded="false" aria-controls="mmenu">
      <img id="burger-icon" src="${IMG_ICON_HAMBURGER}" alt="">
    </button>
  </div>
  <nav class="mmenu" id="mmenu" aria-label="行動版導覽">
    <a href="/">首頁</a>
    <a href="/about">關於</a>
    <a href="/products">產品</a>
    <a href="/faq">常見問答</a>
    <a href="/contact">通路</a>
    <a class="btn solid header-cta" href="https://lin.ee/ZiwmByI" target="_blank" rel="noopener" data-cta="NAV01" data-cta-loc="header_mobile">洽詢購買</a>
  </nav>
</header>`;

  /* ---- Footer HTML（內容來自 content/settings-footer.json） ---- */
  function footerHTML(s) {
    var f = s.footer;
    return `
<footer class="ftr">
  <div class=" wrap">
   <div class="ftr-flex-item">
      <a href="/">首頁</a>
      <a href="/about">關於</a>
      <a href="/products">產品</a>
      <a href="/faq">問答</a>
      <a href="/contact">通路</a>
    </div>
    <div class="ftr-grid">
      <div class="ftr-flex-cert">
        <div class="ftr-logo">
          <img class="logo" src="${IMG_LOGO_GREY}" alt="per-sulii 沛素">
        </div>
        <p class="ftr-cert-sub">${f.tagline}</p>
        <span class="ftr-cert-chip">${f.cert_chip}</span>
      </div>
      <div class="ftr-actions">
        <a class="ftr-line-service" href="${f.social.line}" target="_blank" rel="noopener">
          <img class="ftr-line-qr" src="/images/persulii-lineoa_W.webp" width="120" height="120" alt="沛素官方 LINE 客服 QR code" loading="lazy">
          <span>沛素官方Line客服</span>
        </a>
      </div>
      <div class="ftr-company">
        <ul class="info">
          <li class="ftr-company-heading">
            <span>${f.company}</span>
        <div class="ftr-social">
              <a href="${f.social.facebook}" target="_blank" rel="noopener" aria-label="Facebook" title="Facebook">
                <svg viewBox="0 0 24 24" fill="currentColor"><path d="M24 12.07C24 5.44 18.63.07 12 .07S0 5.44 0 12.07c0 5.99 4.39 10.95 10.13 11.85v-8.38H7.08v-3.47h3.05V9.43c0-3.01 1.79-4.67 4.53-4.67 1.31 0 2.69.23 2.69.23v2.96H15.83c-1.49 0-1.96.92-1.96 1.87v2.25h3.33l-.53 3.47h-2.8v8.38C19.61 23.02 24 18.06 24 12.07z"/></svg>
              </a>
              <a href="${f.social.instagram}" target="_blank" rel="noopener" aria-label="Instagram" title="Instagram">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="2.5" y="2.5" width="19" height="19" rx="5.2"/><circle cx="12" cy="12" r="4.4"/><circle cx="17.4" cy="6.6" r="1.2" fill="currentColor" stroke="none"/></svg>
              </a>
        </div>
          </li>
          <li>${f.address}</li>
          <li>統一編號 ｜ ${f.tax_id}</li>
          ${f.phone ? `<li>聯絡電話 ｜ ${f.phone}</li>` : ''}
          <li>聯絡信箱 ｜ ${f.email}</li>
          <li><a href="/returns" class="ftr-returns">退貨政策</a></li>
        </ul>
      </div>
    </div>
    <div class="ftr-bottom">
    <span>${f.copyright}</span>
    </div>
  </div>
</footer>`;
  }

  /* ---- 注入 ---- */
  function inject() {
    var hp = document.getElementById('site-header');
    var fp = document.getElementById('site-footer');
    if (hp) hp.innerHTML = HEADER;
    if (fp) {
      fetch('/content/settings-footer.json').then(function (r) { return r.json(); }).then(function (s) {
        fp.innerHTML = footerHTML(s);
      }).catch(console.error);
    }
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
