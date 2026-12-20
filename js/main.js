/* ============================================================
   main.js — 內容載入與互動邏輯
   所有可編輯內容存於 content/*.json（由 Sveltia CMS 管理）
   ============================================================ */

/* ---- JSON 載入器（含快取） ---- */
var __cache = {};
function getJSON(url) {
  if (!__cache[url]) {
    __cache[url] = fetch(url).then(function (r) {
      if (!r.ok) throw new Error(url + ' ' + r.status);
      return r.json();
    });
  }
  return __cache[url];
}

/* ---- SEO：JSON-LD ---- */
var SITE_URL = 'https://persulii.com.tw';
var SITE_NAME = 'per-sulii 沛素';

/* CMS 存出來的圖片路徑有 "images/x.webp" 也有 "/images/x.webp"，
   在 /products/<slug> 這種子目錄頁面上相對路徑會解析錯，統一補成根絕對路徑 */
function asset(p) {
  if (!p) return p;
  return /^(https?:)?\/\//.test(p) ? p : '/' + String(p).replace(/^\/+/, '');
}

/* 產品詳細頁的網址（實體頁由 scripts/build-pages.mjs 於建置時產生） */
/* V、S 各有單獨商品頁；另有 V+S 組合銷售頁 /products/vs-essences（見 scripts/build-pages.mjs） */
function productPath(p) { return '/products/' + String(p.id).toLowerCase(); }

function injectJSONLD(id, data) {
  var existing = document.getElementById(id);
  if (existing) existing.remove();
  var s = document.createElement('script');
  s.type = 'application/ld+json';
  s.id = id;
  s.textContent = JSON.stringify(data);
  document.head.appendChild(s);
}
function injectOrganizationLD(settings) {
  /* 首頁已在建置時寫入 Organization＋WebSite（scripts/prerender-pages.mjs），不覆蓋 */
  if (document.getElementById('ld-org')) return;
  var f = settings.footer || {};
  var c = settings.contact_page || {};
  injectJSONLD('ld-org', {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    name: SITE_NAME,
    legalName: f.company || c.company,
    url: SITE_URL + '/',
    logo: SITE_URL + '/images/per-sulii-logo-grayscale.webp',
    email: f.email,
    telephone: f.phone || c.phone,
    address: (c.address || f.address) ? { '@type': 'PostalAddress', streetAddress: c.address || f.address, addressCountry: 'TW' } : undefined,
    sameAs: [f.social && f.social.line, f.social && f.social.facebook, f.social && f.social.instagram].filter(Boolean)
  });
}

/* ---- 影片分享按鈕：Web Share API，不支援則複製連結（事件委派，涵蓋動態產生的按鈕） ---- */
function shareToggleHTML(url, title) {
  return '<button type="button" class="share-toggle share-btn" aria-label="分享"'
    + ' data-share-url="' + url + '" data-share-title="' + (title || '') + '">'
    + '<img src="/images/icon/social-media-w.webp" alt="">'
    + '</button>';
}
function initShareButtons() {
  document.addEventListener('click', function (e) {
    var btn = e.target.closest('.share-btn');
    if (!btn) return;
    var url = btn.dataset.shareUrl || window.location.href;
    var title = btn.dataset.shareTitle || document.title;
    /* 影片控制列上的分享鍵：直接開新分頁到 YouTube，讓使用者用 YouTube 自己的分享視窗 */
    if (btn.classList.contains('share-toggle')) {
      window.open(url, '_blank', 'noopener');
      return;
    }
    if (navigator.share) {
      navigator.share({ title: title, url: url }).catch(function () { });
      return;
    }
    if (navigator.clipboard) {
      navigator.clipboard.writeText(url).then(function () {
        var label = btn.querySelector('.share-btn-label');
        if (!label) return;
        var original = label.textContent;
        label.textContent = '已複製連結';
        setTimeout(function () { label.textContent = original; }, 1800);
      }).catch(function () { });
    }
  });
}

/* ---- 首頁全域音量控制：載入時詢問一次，之後固定在右下角控制全站影片聲音 ---- */
var GLOBAL_SOUND_ON = false;

function applyGlobalSound() {
  document.querySelectorAll('.video-frame video, .pfeature-video video').forEach(function (v) {
    v.muted = !GLOBAL_SOUND_ON;
  });
}

function updateGlobalSoundButton() {
  var btn = document.getElementById('global-sound-toggle');
  if (!btn) return;
  btn.classList.toggle('is-on', GLOBAL_SOUND_ON);
  btn.setAttribute('aria-pressed', GLOBAL_SOUND_ON ? 'true' : 'false');
  btn.setAttribute('aria-label', GLOBAL_SOUND_ON ? '關閉聲音' : '開啟聲音');
}

function setGlobalSound(on) {
  GLOBAL_SOUND_ON = on;
  applyGlobalSound();
  updateGlobalSoundButton();
}

function initGlobalSoundControl() {
  if (document.body.dataset.page !== 'home') return;

  var wrap = document.createElement('div');
  wrap.innerHTML =
    '<div class="sound-prompt-overlay" id="sound-prompt">'
    + '<div class="sound-prompt-box">'
    + '<p class="sound-prompt-text">要開啟影片聲音嗎？</p>'
    + '<div class="sound-prompt-actions">'
    + '<button type="button" class="btn solid" data-choice="on">開啟聲音</button>'
    + '<button type="button" class="btn ghost" data-choice="off">靜音瀏覽</button>'
    + '</div></div></div>'
    + '<button type="button" class="global-sound-toggle" id="global-sound-toggle" aria-label="開啟聲音" aria-pressed="false">'
    + '<svg class="icon-muted" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9v6h4l5 5V4L8 9H4z"/><path d="M16.5 8.5l5 7M21.5 8.5l-5 7"/></svg>'
    + '<svg class="icon-unmuted" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9v6h4l5 5V4L8 9H4z"/><path d="M16 8.5a5 5 0 0 1 0 7"/><path d="M18.5 6a8.5 8.5 0 0 1 0 12"/></svg>'
    + '</button>';
  while (wrap.firstChild) document.body.appendChild(wrap.firstChild);

  var prompt = document.getElementById('sound-prompt');
  prompt.querySelectorAll('button[data-choice]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      setGlobalSound(btn.dataset.choice === 'on');
      prompt.remove();
    });
  });

  document.getElementById('global-sound-toggle').addEventListener('click', function () {
    setGlobalSound(!GLOBAL_SOUND_ON);
  });
}

/* 統一設定一支影片的播放/暫停狀態（手動按鈕與捲動自動播放共用） */
function setVideoPlaying(wrap, playing) {
  var video = wrap.querySelector('video');
  var btn = wrap.querySelector('.play-toggle');
  if (!video) return;
  if (playing) {
    video.muted = !GLOBAL_SOUND_ON;
    video.play().catch(function () { });
  } else {
    video.pause();
  }
  if (btn) {
    btn.classList.toggle('is-paused', !playing);
    btn.setAttribute('aria-pressed', playing ? 'false' : 'true');
    btn.setAttribute('aria-label', playing ? '暫停' : '播放');
  }
  wrap.classList.toggle('is-playing', playing);
}

/* 影片播放/暫停切換：手動點擊
   .play-hit-area 是蓋在畫面正中央的大範圍點擊區，跟小按鈕共用同一組狀態 */
function initPlayToggles() {
  document.addEventListener('click', function (e) {
    var target = e.target.closest('.play-toggle, .play-hit-area');
    if (!target) return;
    var wrap = target.closest('.video-frame, .pfeature-video');
    if (!wrap) return;
    setVideoPlaying(wrap, !wrap.classList.contains('is-playing'));
  });
}

/* 捲動到哪支影片、該影片就自動播放，同一時間只播放一支 */
var scrollAutoplayIO = null;
var scrollAutoplayActive = null;
function initScrollAutoplay() {
  var containers = document.querySelectorAll('.video-frame, .pfeature-video');
  if (!('IntersectionObserver' in window)) {
    containers.forEach(function (c) { setVideoPlaying(c, true); });
    return;
  }
  if (!scrollAutoplayIO) {
    scrollAutoplayIO = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        var wrap = entry.target;
        var visible = entry.isIntersecting && entry.intersectionRatio >= 0.5;
        if (visible) {
          if (scrollAutoplayActive && scrollAutoplayActive !== wrap) setVideoPlaying(scrollAutoplayActive, false);
          scrollAutoplayActive = wrap;
          setVideoPlaying(wrap, true);
        } else if (wrap === scrollAutoplayActive) {
          setVideoPlaying(wrap, false);
          scrollAutoplayActive = null;
        }
      });
    }, { threshold: [0, 0.5, 1] });
  }
  containers.forEach(function (c) {
    if (c.dataset.autoplayBound) return;
    c.dataset.autoplayBound = '1';
    scrollAutoplayIO.observe(c);
  });
}

/* 換行字串 → 以 <br> 連接（不允許 HTML 注入以外的內容） */
function nl2br(s) { return (s || '').split('\n').join('<br>'); }
/* 雙換行 → 段落 */
function paragraphs(s, firstClass, restClass) {
  return (s || '').split(/\n{2,}/).map(function (p, i) {
    return '<p class="body ' + (i === 0 ? firstClass : restClass) + '">' + nl2br(p) + '</p>';
  }).join('');
}
function setText(id, v) { var el = document.getElementById(id); if (el && v != null) el.textContent = v; }
function setHTML(id, v) { var el = document.getElementById(id); if (el && v != null) el.innerHTML = v; }

/* ============ 產品 ============ */
function productCardHTML(p, mediaH, imgOverride, ctaText, isHome) {
  var h = mediaH ? (' style="height:' + mediaH + '"') : '';
  var img = imgOverride || p.img;
  var alt = p.en + ' ' + p.name;
  var bundles = isHome && p.homeBundles && p.homeBundles.length
    ? '<ul class="home-product-bundles">' + p.homeBundles.map(function (b) {
      return '<li><span>' + b.name + '</span><span class="home-product-price">售價NT$ ' + b.price + '</span></li>';
    }).join('') + '</ul>' : '';
  var cta = isHome
    ? '<a href="' + productPath(p) + '" class="btn ghost">了解更多</a>'
      + '<a href="https://lin.ee/ZiwmByI" class="btn home-product-buy" target="_blank" rel="noopener" data-cta="HOME_' + p.code + '" data-cta-loc="home_product">洽詢購買</a>'
    : (ctaText ? '<span class="btn ghost">' + ctaText + '</span>' : '<span class="tlink">了解更多 →</span>');
  return (isHome ? '<article class="pcard"><a href="' + productPath(p) + '">' : '<a href="' + productPath(p) + '" class="pcard">')
    + '<div class="media product"' + (img ? '' : ' data-mono="' + p.code + '"') + h + '>'
    + (img ? '<img class="media-img" src="' + asset(img) + '" alt="' + alt + '" loading="lazy">' : '')
    + (p.hoverImg ? '<div class="media-hover"><img src="' + asset(p.hoverImg) + '" alt="' + alt + ' 特寫" loading="lazy"></div>' : '')
    + (p.hoverTitle ? '<div class="media-cap"><span class="media-cap-t">' + p.hoverTitle + '</span><span class="media-cap-d">' + p.hoverDesc + '</span></div>' : '')
    + '</div>'
    + '<h3 class="h3 mt24">' + p.en + ' ' + p.name + '</h3>'
    + (isHome ? '</a>' : '')
    + '<p class="body mt8">' + (isHome ? nl2br(p.homeDescription || p.tagline) : p.tagline) + '</p>'
    + bundles
    + '<div class="' + (isHome ? 'home-product-actions ' : '') + 'mt16">' + cta + '</div>'
    + (isHome ? '</article>' : '</a>');
}

/* 自訂播放/暫停按鈕（取代被 controls=0 關掉的原生控制列） */
var PLAY_TOGGLE_HTML = '<button type="button" class="play-toggle" aria-label="暫停" aria-pressed="false">'
  + '<svg class="icon-pause" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="5" width="4" height="14"/><rect x="14" y="5" width="4" height="14"/></svg>'
  + '<svg class="icon-play" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>'
  + '</button>';

/* 播放/暫停的大範圍點擊區，涵蓋畫面正中央 70% */
var PLAY_HIT_AREA_HTML = '<div class="play-hit-area" aria-hidden="true"></div>';

/* 首頁產品短影片：本機影片檔，自動播放、靜音、循環；分享鍵整合在影片控制列裡，連到 YouTube */
function productVideoHTML(p) {
  if (!p.videoId) return '';
  var code = String(p.code).toLowerCase();
  var src = '/video/persulii-' + code + '-intro.mp4';
  /* poster 是影片的第一影格，靜態畫面直接銜接到動態，不影響自動播放；
     沒有它時影片 buffer 完成前那塊是空白框。換影片要一併換這張圖。 */
  var poster = '/images/' + code + '-video-cover.webp';
  return '<div class="media pfeature-video">'
    + '<video class="video-el" src="' + src + '" poster="' + poster + '" muted loop playsinline preload="auto"></video>'
    + PLAY_HIT_AREA_HTML
    + PLAY_TOGGLE_HTML
    + shareToggleHTML('https://youtu.be/' + p.videoId, p.en + ' ' + p.name + ' 短影片')
    + '</div>';
}

/* 首頁產品卡按鈕文案（取代通用的「了解更多」） */
var HOME_PRODUCT_CTA = {
  'V-essence': '我要淡化細紋 →',
  'S-essence': '我要細緻肌膚 →'
};

/* 首頁圖文並排：短影片一律在左、產品卡在右 */
var HOME_PRODUCT_ROW_CLASS = {
  'V-essence': 'pfeature-row-v',
  'S-essence': 'pfeature-row-s'
};

function homeProductRowHTML(p, videoFirst) {
  var card = productCardHTML(p, null, p.homeImg || p.img, null, true);
  var video = productVideoHTML(p);
  var rowClass = 'pfeature-row' + (HOME_PRODUCT_ROW_CLASS[p.id] ? ' ' + HOME_PRODUCT_ROW_CLASS[p.id] : '');
  return '<div class="' + rowClass + '">'
    + (videoFirst ? video + card : card + video)
    + '</div>';
}

function renderProducts(PRODUCTS) {
  var home = document.getElementById('home-products');
  /* 建置時已預渲染的內容就不覆蓋，避免影片被重設 */
  if (home && !home.firstElementChild) {
    var v = PRODUCTS.find(function (p) { return p.id === 'V-essence'; });
    var s = PRODUCTS.find(function (p) { return p.id === 'S-essence'; });
    var rows = [];
    if (v) rows.push(homeProductRowHTML(v, true));
    if (s) rows.push(homeProductRowHTML(s, true));
    home.innerHTML = rows.join('');
  }
  var list = document.getElementById('product-list');
  if (list && !list.firstElementChild) list.innerHTML = PRODUCTS.map(function (p) { return productCardHTML(p, null, null, HOME_PRODUCT_CTA[p.id]); }).join('');
}

/* ============ 首頁內容 ============ */
function renderHome(data) {
  if (document.body.dataset.page !== 'home') return;
  var s = data.science;
  setHTML('sci-title', nl2br(s.title));

  var mb = document.getElementById('sci-more-btn');
  if (mb) {
    if (s.btn_text) mb.textContent = s.btn_text;
    if (s.btn_link) mb.href = s.btn_link;
  }

  var simg = document.getElementById('sci-image');
  if (simg && s.image) {
    simg.src = asset(s.image);
  }

  setText('prods-eyebrow', data.products_section.eyebrow);
  setText('prods-title', data.products_section.title);

  var pt = data.partner;
  setText('partner-eyebrow', pt.eyebrow);
  setText('partner-title', pt.title);
  setHTML('partner-lead', pt.lead);
  var pb = document.getElementById('partner-btn');
  if (pb) { pb.textContent = pt.btn_text; pb.href = pt.btn_link; }
}


/* ---- Google 評論（手動維護 content/reviews.json；items 為空時區塊維持隱藏） ---- */
function escHTML(t) {
  return String(t).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
}

function stars(n) {
  var r = Math.round(n);
  return '<span class="stars" aria-label="' + n + ' 星">' + '★★★★★'.slice(0, r) + '<span class="stars-off">' + '★★★★★'.slice(r) + '</span></span>';
}

function renderReviews(d) {
  var sec = document.getElementById('reviews');
  if (!sec || !d || !d.items || !d.items.length) return;
  document.getElementById('reviews-summary').innerHTML =
    stars(d.rating) + ' <strong>' + escHTML(Number(d.rating).toFixed(1)) + '</strong>';
  document.getElementById('reviews-list').innerHTML = d.items.map(function (v) {
    return '<figure class="review">'
      + stars(v.rating)
      + '<figcaption class="review-head"><span class="review-name">' + escHTML(v.author) + '</span>'
      + (v.time ? '<span class="review-time">' + escHTML(v.time) + '</span>' : '') + '</figcaption>'
      + '<blockquote class="review-text">' + escHTML(v.text) + '</blockquote>'
      + '<button type="button" class="review-more" hidden aria-expanded="false">展開</button>'
      + '</figure>';
  }).join('');
  var more = document.getElementById('reviews-more');
  if (/^https:\/\//.test(d.link || '')) more.href = d.link; else more.hidden = true;
  sec.hidden = false;
  initReviewsCarousel();
}

/* 評論卡片在內容寬度內分頁並排，欄數由 CSS 決定。
   過長的評論先收合成固定行數，有溢出才顯示「展開」。
   展開時暫停自動播放；滑鼠移入、鍵盤聚焦、手指按住也會暫停；
   系統設定為減少動態時不自動播放。 */
function initReviewsCarousel() {
  if (document.body.dataset.page === 'home') return initHomeReviewsCarousel();
  var track = document.getElementById('reviews-list');
  if (!track) return;
  var cards = Array.prototype.slice.call(track.querySelectorAll('.review'));
  var dotsBox = document.getElementById('reviews-dots');
  var n = cards.length;
  if (!n) return;
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var cur = 0, timer = null, hover = false, focused = false;
  var perPage = 1, pages = 1;

  function opened() { return track.querySelector('.review.open'); }

  function collapse() {
    cards.forEach(function (c) {
      c.classList.remove('open');
      var b = c.querySelector('.review-more');
      b.textContent = '展開';
      b.setAttribute('aria-expanded', 'false');
    });
  }

  function layout() {
    perPage = parseInt(window.getComputedStyle(track).getPropertyValue('--review-cols'), 10) || 1;
    pages = Math.ceil(n / perPage);
    cur = Math.min(cur, pages - 1);
    cards.forEach(function (c, i) {
      var visible = i >= cur * perPage && i < (cur + 1) * perPage;
      c.hidden = !visible;
      c.setAttribute('aria-hidden', visible ? 'false' : 'true');
    });
    if (dotsBox.children.length !== pages) {
      dotsBox.innerHTML = Array.from({ length: pages }, function (_, i) {
        return '<button type="button" class="rc-dot" data-page="' + i + '" aria-label="第 ' + (i + 1) + ' 頁"></button>';
      }).join('');
    }
    dotsBox.querySelectorAll('.rc-dot').forEach(function (d, k) {
      d.classList.toggle('on', k === cur);
      if (k === cur) d.setAttribute('aria-current', 'true'); else d.removeAttribute('aria-current');
    });
    dotsBox.hidden = pages < 2;
    measure();
  }

  function go(i) {
    collapse();
    cur = ((i % pages) + pages) % pages;
    layout();
  }

  /* 只有被行數限制截斷的評論才需要「展開」；字型載入或視窗縮放後要重算 */
  function measure() {
    cards.forEach(function (c) {
      if (c.hidden || c.classList.contains('open')) return;
      var t = c.querySelector('.review-text');
      c.querySelector('.review-more').hidden = !(t.scrollHeight > t.clientHeight + 1);
    });
  }

  track.addEventListener('click', function (e) {
    var card = e.target.closest('.review');
    if (!card) return;
    var btn = e.target.closest('.review-more');
    if (btn) {
      var open = card.classList.toggle('open');
      btn.textContent = open ? '收合' : '展開';
      btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    }
  });

  var prev = document.getElementById('reviews-prev');
  var next = document.getElementById('reviews-next');
  prev.setAttribute('aria-label', '上一頁評論');
  next.setAttribute('aria-label', '下一頁評論');
  prev.addEventListener('click', function () { go(cur - 1); });
  next.addEventListener('click', function () { go(cur + 1); });
  dotsBox.addEventListener('click', function (e) {
    var dot = e.target.closest('.rc-dot');
    if (dot) go(Number(dot.dataset.page));
  });
  track.addEventListener('keydown', function (e) {
    if (e.key === 'ArrowLeft') { e.preventDefault(); go(cur - 1); }
    if (e.key === 'ArrowRight') { e.preventDefault(); go(cur + 1); }
  });

  /* 手指／滑鼠左右拖曳換張（垂直方向仍交給頁面捲動，見 CSS touch-action） */
  var sx = null;
  track.addEventListener('pointerdown', function (e) { sx = e.clientX; stop(); });
  track.addEventListener('pointerup', function (e) {
    if (sx === null) return;
    var dx = e.clientX - sx;
    sx = null;
    if (Math.abs(dx) > 50) go(cur + (dx < 0 ? 1 : -1));
    start();
  });
  track.addEventListener('pointercancel', function () { sx = null; start(); });

  function stop() { clearInterval(timer); timer = null; }
  function start() {
    if (reduce || timer || pages < 2 || hover || focused || opened()) return;
    timer = setInterval(function () { go(cur + 1); }, 6000);
  }
  var box = track.parentNode;
  box.addEventListener('mouseenter', function () { hover = true; stop(); });
  box.addEventListener('mouseleave', function () { hover = false; start(); });
  box.addEventListener('focusin', function () { focused = true; stop(); });
  box.addEventListener('focusout', function (e) { focused = box.contains(e.relatedTarget); start(); });
  /* 展開／收合後依狀態決定是否繼續播放 */
  track.addEventListener('click', function () { if (opened()) stop(); else start(); });

  window.addEventListener('resize', function () { collapse(); layout(); });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(measure);

  layout();
  start();
}

/* 首頁沿用 master 的疊放式評論輪播。 */
function initHomeReviewsCarousel() {
  var track = document.getElementById('reviews-list');
  if (!track) return;
  var cards = Array.prototype.slice.call(track.querySelectorAll('.review'));
  var dotsBox = document.getElementById('reviews-dots');
  var n = cards.length;
  if (!n || !dotsBox) return;
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var cur = 0, timer = null, hover = false;

  dotsBox.innerHTML = cards.map(function (_, i) {
    return '<button type="button" class="rc-dot" aria-label="第 ' + (i + 1) + ' 則"></button>';
  }).join('');
  var dots = dotsBox.querySelectorAll('.rc-dot');

  /* 環狀最短距離：最後一張在第一張左邊，輪播才會無縫繞回 */
  function offOf(i) {
    var d = (i - cur) % n;
    if (d > n / 2) d -= n;
    if (d < -n / 2) d += n;
    return d;
  }

  function opened() { return track.querySelector('.review.open'); }

  function fitStage() {
    var o = opened();
    track.style.height = o ? o.offsetHeight + 'px' : '';
  }

  function collapse() {
    var o = opened();
    if (!o) return;
    o.classList.remove('open');
    var b = o.querySelector('.review-more');
    b.textContent = '展開';
    b.setAttribute('aria-expanded', 'false');
    fitStage();
  }

  function layout() {
    cards.forEach(function (c, i) {
      var off = offOf(i), abs = Math.abs(off);
      c.style.setProperty('--off', off);
      c.style.setProperty('--abs', abs);
      c.style.zIndex = 10 - abs;
      c.classList.toggle('is-active', off === 0);
      c.classList.toggle('is-hidden', abs > 2);
      c.setAttribute('aria-hidden', off === 0 ? 'false' : 'true');
    });
    dots.forEach(function (d, k) { d.classList.toggle('on', k === cur); });
  }

  function go(i) {
    collapse();
    cur = ((i % n) + n) % n;
    layout();
  }

  /* 只有被行數限制截斷的評論才需要「展開」；字型載入或視窗縮放後要重算 */
  function measure() {
    cards.forEach(function (c) {
      if (c.classList.contains('open')) return;
      var t = c.querySelector('.review-text');
      c.querySelector('.review-more').hidden = !(t.scrollHeight > t.clientHeight + 1);
    });
  }

  track.addEventListener('click', function (e) {
    var card = e.target.closest('.review');
    if (!card) return;
    var btn = e.target.closest('.review-more');
    if (btn) {
      var open = card.classList.toggle('open');
      btn.textContent = open ? '收合' : '展開';
      btn.setAttribute('aria-expanded', open ? 'true' : 'false');
      fitStage();
      return;
    }
    if (!card.classList.contains('is-active')) go(cards.indexOf(card));
  });

  document.getElementById('reviews-prev').addEventListener('click', function () { go(cur - 1); });
  document.getElementById('reviews-next').addEventListener('click', function () { go(cur + 1); });
  dots.forEach(function (d, k) { d.addEventListener('click', function () { go(k); }); });
  track.addEventListener('keydown', function (e) {
    if (e.key === 'ArrowLeft') { e.preventDefault(); go(cur - 1); }
    if (e.key === 'ArrowRight') { e.preventDefault(); go(cur + 1); }
  });

  /* 手指／滑鼠左右拖曳換張（垂直方向仍交給頁面捲動，見 CSS touch-action） */
  var sx = null;
  track.addEventListener('pointerdown', function (e) { sx = e.clientX; });
  track.addEventListener('pointerup', function (e) {
    if (sx === null) return;
    var dx = e.clientX - sx;
    sx = null;
    if (Math.abs(dx) > 50) go(cur + (dx < 0 ? 1 : -1));
  });
  track.addEventListener('pointercancel', function () { sx = null; });

  function stop() { clearInterval(timer); timer = null; }
  function start() {
    if (reduce || timer || n < 2 || hover || opened()) return;
    timer = setInterval(function () { go(cur + 1); }, 6000);
  }
  var box = track.parentNode;
  box.addEventListener('mouseenter', function () { hover = true; stop(); });
  box.addEventListener('mouseleave', function () { hover = false; start(); });
  box.addEventListener('focusin', stop);
  box.addEventListener('focusout', start);
  /* 展開／收合後依狀態決定是否繼續播放 */
  track.addEventListener('click', function () { if (opened()) stop(); else start(); });

  window.addEventListener('resize', function () { measure(); fitStage(); });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(measure);

  layout();
  measure();
  start();
}

/* ---- Hero 輪播 ---- */
function initHeroCarousel(h) {
  var hero = document.querySelector('.hero');
  if (!hero) return;
  var slidesData = (h.images && h.images.length) ? h.images : [];
  if (!slidesData.length) return;
  var fallbackImg = hero.querySelector('.hero-fallback-img');
  if (fallbackImg) fallbackImg.style.display = 'none';
  var slideEls = slidesData.map(function (s, i) {
    var d = document.createElement('div');
    d.className = 'hero-slide' + (i === 0 ? ' active' : '');
    var img = document.createElement('img');
    img.className = 'hero-slide-img';
    img.src = asset(s.img || s);
    img.alt = s.eyebrow || (s.title ? s.title.replace(/\n/g, ' ') : '') || 'per-sulii 沛素';
    img.loading = i === 0 ? 'eager' : 'lazy';
    d.appendChild(img);
    hero.insertBefore(d, hero.firstChild);
    return d;
  });
  var cur = 0;
  setHeroText(slidesData[cur]);
  if (slideEls.length < 2) return;
  hero.classList.add('has-swipe');

  var dotsWrap = document.getElementById('hero-dots');
  var dotEls = [];
  if (dotsWrap) {
    dotsWrap.innerHTML = slidesData.map(function (s, i) {
      return '<button type="button" class="hero-dot' + (i === 0 ? ' active' : '') + '" data-i="' + i + '" aria-label="第 ' + (i + 1) + ' / ' + slidesData.length + ' 張"></button>';
    }).join('');
    dotEls = Array.prototype.slice.call(dotsWrap.querySelectorAll('.hero-dot'));
    dotEls.forEach(function (d) {
      d.addEventListener('click', function () {
        goTo(parseInt(d.dataset.i));
        startAuto();
      });
    });
  }

  function goTo(i) {
    slideEls[cur].classList.remove('active');
    if (dotEls[cur]) dotEls[cur].classList.remove('active');
    cur = (i + slideEls.length) % slideEls.length;
    slideEls[cur].classList.add('active');
    if (dotEls[cur]) dotEls[cur].classList.add('active');
    setHeroText(slidesData[cur]);
  }

  var prevBtn = document.createElement('button');
  prevBtn.type = 'button';
  prevBtn.className = 'hero-arrow prev';
  prevBtn.setAttribute('aria-label', '上一張');
  prevBtn.innerHTML = '<img src="/images/icon/left-chevron.svg" alt="">';
  prevBtn.addEventListener('click', function () { goTo(cur - 1); startAuto(); });
  hero.appendChild(prevBtn);

  var nextBtn = document.createElement('button');
  nextBtn.type = 'button';
  nextBtn.className = 'hero-arrow next';
  nextBtn.setAttribute('aria-label', '下一張');
  nextBtn.innerHTML = '<img src="/images/icon/right-arrow.svg" alt="">';
  nextBtn.addEventListener('click', function () { goTo(cur + 1); startAuto(); });
  hero.appendChild(nextBtn);

  var sec = Math.max(2, parseFloat(h.interval) || 2.5);
  var timer = null;
  function startAuto() {
    clearInterval(timer);
    timer = setInterval(function () { goTo(cur + 1); }, sec * 1000);
  }
  startAuto();

  /* 左右滑動切換（滑鼠拖曳／觸控滑動皆適用）
     圖片會跟著手指移動，拖曳超過門檻才換下一張，否則彈回原位 
     
     要調手感的話，在 main.js:429 附近：
    DRAG_RATIO = 0.22 — 調大變得更難換頁，調小更靈敏
    DRAG_MIN = 60 — 最少拖曳距離（小螢幕才會生效）
    SETTLE_MS = 450 — 放開後的動畫時間，要跟 main.css 的 .hero.settling .hero-slide 一起改
  */
  var DRAG_RATIO = 0.25;   // 需拖曳超過輪播寬度的比例
  var DRAG_MIN = 80;       // 最少要拖曳的距離（px）
  var SETTLE_MS = 600;     // 放開後回位／換頁的動畫時間，需與 CSS 一致

  var startX = 0, startY = 0, width = 1;
  var dragging = false, settling = false, axis = null;
  var offset = 0, peekIdx = -1;

  function wrapIdx(i) { return (i + slideEls.length) % slideEls.length; }

  function setPeek(i) {
    if (i === peekIdx) return;
    if (peekIdx > -1) slideEls[peekIdx].classList.remove('peek');
    peekIdx = i;
    slideEls[peekIdx].classList.add('peek');
  }

  function clearPeek() {
    if (peekIdx > -1) slideEls[peekIdx].classList.remove('peek');
    peekIdx = -1;
  }

  function moveTo(el, x) { el.style.transform = 'translateX(' + x + 'px)'; }

  function render(dx) {
    var dir = dx < 0 ? 1 : -1;                 // 往左拖＝下一張
    setPeek(wrapIdx(cur + dir));
    moveTo(slideEls[cur], dx);
    moveTo(slideEls[peekIdx], dx + dir * width);
  }

  function reset() {
    slideEls.forEach(function (el) { el.style.transform = ''; });
    clearPeek();
  }

  function endDrag() {
    if (!dragging) return;
    dragging = false;
    hero.classList.remove('dragging');

    if (!offset || peekIdx < 0) { reset(); startAuto(); return; }

    var dir = offset < 0 ? 1 : -1;
    var commit = Math.abs(offset) >= Math.max(DRAG_MIN, width * DRAG_RATIO);
    var target = peekIdx;

    settling = true;
    hero.classList.add('settling');
    moveTo(slideEls[cur], commit ? -dir * width : 0);
    moveTo(slideEls[target], commit ? 0 : dir * width);

    setTimeout(function () {
      // 拖曳換頁是「滑動」而非淡入淡出，先關掉轉場再交還給 goTo
      hero.classList.add('no-anim');
      if (commit) goTo(target);
      reset();
      hero.offsetHeight;                        // 強制 reflow，避免殘留動畫
      hero.classList.remove('no-anim', 'settling');
      settling = false;
      startAuto();
    }, SETTLE_MS);
  }

  hero.addEventListener('dragstart', function (e) { e.preventDefault(); });

  hero.addEventListener('pointerdown', function (e) {
    if (settling || e.button > 0) return;
    if (e.target.closest && e.target.closest('a, button')) return;   // 不干擾按鈕與連結
    dragging = true;
    axis = null;
    offset = 0;
    width = hero.getBoundingClientRect().width || 1;
    startX = e.clientX;
    startY = e.clientY;
    clearInterval(timer);                       // 拖曳期間暫停自動輪播
    hero.classList.add('dragging');
    if (hero.setPointerCapture) hero.setPointerCapture(e.pointerId);
  });

  hero.addEventListener('pointermove', function (e) {
    if (!dragging) return;
    var dx = e.clientX - startX, dy = e.clientY - startY;
    if (axis === null) {
      if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return;
      axis = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
      if (axis === 'y') { endDrag(); return; }  // 直向捲動交還給頁面
    }
    e.preventDefault();
    offset = dx;
    render(dx);
  });

  ['pointerup', 'pointercancel'].forEach(function (evt) {
    hero.addEventListener(evt, endDrag);
  });
}

/* 依當前輪播圖片顯示對應文字，未填寫的欄位則隱藏 */
function setHeroText(s) {
  s = s || {};
  setTextOrHide('hero-eyebrow', s.eyebrow);
  setTextOrHide('hero-lead', s.lead);
  var b1 = document.getElementById('hero-btn1'), b2 = document.getElementById('hero-btn2');
  if (b1) {
    if (s.btn1_text) { b1.textContent = s.btn1_text; b1.href = s.btn1_link || '#'; b1.style.display = ''; }
    else { b1.style.display = 'none'; }
  }
  if (b2) {
    if (s.btn2_text) { b2.textContent = s.btn2_text; b2.href = s.btn2_link || '#'; b2.style.display = ''; }
    else { b2.style.display = 'none'; }
  }
  var btnWrap = document.getElementById('hero-btns');
  if (btnWrap) btnWrap.style.display = (s.btn1_text || s.btn2_text) ? '' : 'none';
}

function setTextOrHide(id, text) {
  var el = document.getElementById(id);
  if (!el) return;
  if (text) { el.textContent = text; el.style.display = ''; }
  else { el.style.display = 'none'; }
}

/* ============ 關於頁 ============ */
function renderAbout(data) {
  if (document.body.dataset.page !== 'about') return;
  setHTML('about-title-1', nl2br(data.h1));
  data.sections.forEach(function (s, i) {
    var n = i + 1;
    setHTML('about-heading-' + n, nl2br(s.heading));
    setHTML('about-body-' + n, paragraphs(s.body, 'mt16', 'mt16').replace(/class="body /g, 'class="body '));
    if (s.image) {
      var img = document.getElementById('about-img-' + n);
      if (img) img.style.backgroundImage = "url('" + asset(s.image) + "')";
    }
  });
}

/* ============ 常見問答頁 ============ */
/* 問答直接呈現、不做收合，並輸出 FAQPage 結構化資料給搜尋引擎 */
function renderFAQ(data) {
  var list = document.getElementById('faq-list');
  if (!list) return;
  var items = data.faq || [];

  list.innerHTML = items.map(function (it) {
    return '<div class="faq-entry">'
      + '<h2 class="h3">' + it.q + '</h2>'
      + paragraphs(it.a, 'mt16', 'mt16')
      + '</div>';
  }).join('');

  injectJSONLD('ld-faq', {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: items.map(function (it) {
      return {
        '@type': 'Question',
        name: it.q,
        acceptedAnswer: {
          '@type': 'Answer',
          text: String(it.a || '').replace(/<[^>]+>/g, '')
        }
      };
    })
  });
}

/* ============ 通路頁：經銷資訊 ============ */
function renderChannels(data) {
  var c = data.channels;
  if (!c) return;
  setText('channels-heading', c.heading);
  var list = document.getElementById('channels-list');
  if (!list) return;
  var items = c.items || [];

  list.innerHTML = items.map(function (it) {
    /* 後台填網址時常漏掉 https://，沒有協定的連結會被當成站內相對路徑而 404 */
    if (it.url && !/^https?:\/\//i.test(it.url)) it.url = 'https://' + String(it.url).replace(/^\/+/, '');
    var qrContent = it.qr
      ? '<img src="' + asset(it.qr) + '" alt="' + it.name + ' Line QR Code" loading="lazy">'
      : '<span class="qr-placeholder">QR Code</span>';
    var qrElem = it.url
      ? '<a class="qr-box" href="' + it.url + '" target="_blank" rel="noopener" aria-label="' + it.name + ' Line QR Code">' + qrContent + '</a>'
      : '<div class="qr-box">' + qrContent + '</div>';

    var btnElem = it.url
      ? '<a class="btn ghost channel-btn" href="' + it.url + '" target="_blank" rel="noopener">加入 LINE 好友</a>'
      : '';

    return '<li class="channel-card" data-channel="' + it.name + '">'
      + '<div class="channel-info">'
      + '<h3 class="channel-name">' + it.name + '</h3>'
      + '<span class="channel-id">LINE ID: ' + it.id + '</span>'
      + '</div>'
      + qrElem
      + (btnElem ? '<div class="channel-action">' + btnElem + '</div>' : '')
      + '</li>';
  }).join('');
}

/*洽詢表單：送出至 Web3Forms，轉寄到信箱 */
function initContactForm() {
  var form = document.getElementById('contact-form');
  if (!form) return;
  var btn = document.getElementById('contact-submit-btn');
  var status = document.getElementById('contact-form-status');
  var captchaInput = document.getElementById('f-captcha');
  var captchaCanvas = document.getElementById('captcha-canvas');
  var captchaCode = '';

  /* 四位數驗證碼：畫在 canvas 上（加旋轉與干擾線），只在前端比對，不送給 Web3Forms */
  function refreshCaptcha() {
    captchaCode = '';
    for (var i = 0; i < 4; i++) captchaCode += Math.floor(Math.random() * 10);
    captchaInput.value = '';

    var ctx = captchaCanvas.getContext('2d');
    var w = captchaCanvas.width, h = captchaCanvas.height;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#f4f1ec';
    ctx.fillRect(0, 0, w, h);

    for (var l = 0; l < 4; l++) {
      ctx.strokeStyle = 'rgba(90,80,70,' + (0.25 + Math.random() * 0.25) + ')';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(Math.random() * w, Math.random() * h);
      ctx.lineTo(Math.random() * w, Math.random() * h);
      ctx.stroke();
    }

    ctx.font = 'bold 26px Georgia, serif';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    for (var d = 0; d < 4; d++) {
      ctx.save();
      ctx.translate(20 + d * 27, h / 2 + (Math.random() * 8 - 4));
      ctx.rotate((Math.random() * 30 - 15) * Math.PI / 180);
      ctx.fillStyle = 'rgb(' + (40 + Math.floor(Math.random() * 50)) + ',' + (35 + Math.floor(Math.random() * 40)) + ',' + (30 + Math.floor(Math.random() * 40)) + ')';
      ctx.fillText(captchaCode[d], 0, 0);
      ctx.restore();
    }

    for (var p = 0; p < 30; p++) {
      ctx.fillStyle = 'rgba(90,80,70,0.35)';
      ctx.fillRect(Math.random() * w, Math.random() * h, 1.5, 1.5);
    }
  }

  refreshCaptcha();
  captchaCanvas.addEventListener('click', refreshCaptcha);
  document.getElementById('captcha-refresh').addEventListener('click', refreshCaptcha);

  /* 欄位驗證：表單加了 novalidate，改由這裡顯示繁中提示（瀏覽器內建訊息會跟著系統語言變成英文） */
  function setFieldError(input, msg) {
    var field = input.closest('.field');
    var err = field.querySelector('.field-error');
    if (!err) {
      err = document.createElement('p');
      err.className = 'field-error';
      err.id = input.id + '-error';
      field.appendChild(err);
    }
    err.textContent = msg;
    field.classList.add('invalid');
    input.setAttribute('aria-invalid', 'true');
    input.setAttribute('aria-describedby', err.id);
  }

  function clearFieldError(input) {
    var field = input.closest('.field');
    var err = field.querySelector('.field-error');
    if (err) err.remove();
    field.classList.remove('invalid');
    input.removeAttribute('aria-invalid');
    input.removeAttribute('aria-describedby');
  }

  function validate() {
    var name = form.elements.contact;
    var phone = form.elements.phone;
    var email = form.elements.email;
    var errors = [];

    if (!name.value.trim()) errors.push([name, '請輸入姓名']);

    var phoneVal = phone.value.trim();
    if (!phoneVal) errors.push([phone, '請輸入電話']);
    else if (!/^[0-9+\-()#\s]+$/.test(phoneVal) || phoneVal.replace(/\D/g, '').length < 8) {
      errors.push([phone, '電話格式不正確，請輸入至少 8 碼數字']);
    }

    if (email.value.trim() && email.validity.typeMismatch) {
      errors.push([email, 'Email 格式不正確，例如 name@example.com']);
    }

    var code = captchaInput.value.trim();
    if (!code) errors.push([captchaInput, '請輸入驗證碼']);
    else if (code !== captchaCode) errors.push([captchaInput, '驗證碼錯誤，請重新輸入']);

    [name, phone, email, captchaInput].forEach(clearFieldError);
    errors.forEach(function (e) { setFieldError(e[0], e[1]); });
    return errors;
  }

  /* 使用者開始修改就拿掉該欄的錯誤提示 */
  form.addEventListener('input', function (e) {
    if (e.target.closest('.field.invalid')) clearFieldError(e.target);
  });

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var errors = validate();
    if (errors.length) {
      status.style.display = 'none';
      /* 驗證碼答錯就換一組，避免被反覆猜 */
      if (captchaInput.value.trim() && captchaInput.value.trim() !== captchaCode) refreshCaptcha();
      errors[0][0].focus();
      return;
    }
    btn.disabled = true;
    btn.textContent = '送出中...';
    status.style.display = 'none';

    fetch('https://api.web3forms.com/submit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(Object.fromEntries(new FormData(form)))
    })
      .then(function (res) { return res.json(); })
      .then(function (data) {
        if (data.success) {
          form.reset();
          /* GA4 轉換只在 Web3Forms 回報成功時送一次，送完才導向感謝頁。
             以前放在感謝頁載入時送，重新整理、按上一頁、直接打網址都會重複計算。
             event_callback 等事件送出再跳頁；GA 被擋（廣告攔截）時 1.5 秒後照樣跳。 */
          var go = function () { if (!go.done) { go.done = true; window.location.href = '/thank-you'; } };
          if (typeof gtag === 'function') {
            gtag('event', 'generate_lead', { form_name: 'contact', event_callback: go, event_timeout: 1500 });
          }
          setTimeout(go, 1500);
          return;
        } else {
          status.textContent = '送出失敗，請稍後再試一次。';
        }
        status.style.display = '';
      })
      .catch(function () {
        status.textContent = '送出失敗，請稍後再試一次。';
        status.style.display = '';
      })
      .finally(function () {
        btn.disabled = false;
        btn.textContent = '送出';
        /* 送出失敗時換一組，避免同一組碼被重複使用 */
        refreshCaptcha();
      });
  });
}

/* ---- Hero 捲動漸變 ---- */
function initHeroScroll() {
  var hero = document.querySelector('.hero');
  if (!hero) return;
  var ticking = false;
  function update() {
    var p = Math.min(Math.max(window.scrollY / 300, 0), 1);
    hero.style.setProperty('--hero-p', p);
    ticking = false;
  }
  window.addEventListener('scroll', function () {
    if (!ticking) { ticking = true; requestAnimationFrame(update); }
  }, { passive: true });
  update();
}

/* ---- 首頁「關於我們」圖片：圖片進入畫面 ENTER_PX 後開始，
   用滑鼠滾輪捲動這段期間刻意調慢速度（其他捲動方式如觸控／鍵盤不受影響，
   照實際捲動距離同步視覺），背景／前景兩層一開始是錯開的，
   隨捲動逐漸「歸位」到完全對齊；捲完 SLOW_PX 這段等效距離後恢復正常速度，
   兩層剛好完全對齊、不再變化（LAYER_SCALE=1，終點對齊時零裁切） ---- */
function initAboutImgPin() {
  var wrap = document.getElementById('sci-image-wrap');
  var bg = document.getElementById('sci-image-bg');
  var top = document.getElementById('sci-image-top');
  if (!wrap || !bg || !top) return;

  var ENTER_PX = 300;      // 圖片進入畫面多少 px 後開始觸發
  var SLOW_PX = 300;       // 觸發後，正常等效捲動這麼多 px 才算走完效果
  var SLOW_FACTOR = 0.35;  // 效果進行中，滑鼠滾輪的實際捲動速度縮小到這個比例
  var LAYER_SCALE = 1;     // 不放大，兩層在終點（完全對齊）時零裁切
  var BG_START = -10;      // 背景層一開始的位移（px），隨捲動歸位到 0
  var TOP_START = 30;      // 前景層一開始的位移（px），隨捲動歸位到 0

  var progressPx = 0;      // 0..SLOW_PX，效果已經「消耗」掉多少捲動量
  var lastScrollY = window.scrollY;

  function isEntered() {
    return wrap.getBoundingClientRect().top <= window.innerHeight - ENTER_PX;
  }

  function applyVisual() {
    var p = Math.min(Math.max(progressPx / SLOW_PX, 0), 1);
    bg.style.transform = 'scale(' + LAYER_SCALE + ') translateY(' + (BG_START * (1 - p)) + 'px)';
    top.style.transform = 'scale(' + LAYER_SCALE + ') translateY(' + (TOP_START * (1 - p)) + 'px)';
  }

  function onScroll() {
    var entered = isEntered();
    var dy = window.scrollY - lastScrollY;
    lastScrollY = window.scrollY;
    /* 用實際捲動距離推進效果，滑鼠滾輪被下面的 wheel 監聽器調慢後，
       這裡量到的距離自然也跟著變小，兩邊天生同步，不用另外對帳 */
    progressPx = entered ? Math.min(Math.max(progressPx + dy, 0), SLOW_PX) : 0;
    applyVisual();
  }

  var ticking = false;
  window.addEventListener('scroll', function () {
    if (!ticking) { ticking = true; requestAnimationFrame(function () { onScroll(); ticking = false; }); }
  }, { passive: true });

  /* 只攔截滑鼠滾輪：進場後、效果還沒走完前，把每次滾動量縮小成 SLOW_FACTOR，
     製造「變慢」的手感；效果走完（或還沒進場）就不攔截，滾輪恢復正常速度 */
  window.addEventListener('wheel', function (e) {
    if (isEntered() && progressPx < SLOW_PX) {
      e.preventDefault();
      /* 明確指定 instant：全站 scroll-behavior:smooth 若套用在這裡，
         連續滾輪事件會疊加多個平滑捲動動畫，手感會卡頓、不跟手 */
      window.scrollBy({ top: e.deltaY * SLOW_FACTOR, left: 0, behavior: 'instant' });
    }
  }, { passive: false });

  applyVisual();
}

/* ---- 使用前後對比拉桿（[data-ba]，V+S 頁「前後對比」那張圖上的四格） ----
   --pos 是分隔線位置：左邊顯示使用後、右邊顯示使用前，往右拉，使用後的範圍變大（「使用前／後」字樣在照片上）。
   滑鼠按下就跳到該位置；觸控要先往左右滑才開始拖曳，上下滑仍然是捲動頁面。
   鍵盤用隱藏的 range（左右鍵）。格子在畫面中時，拉桿每隔約 3.5 秒自己往右拉一點、再彈回中間，提示可以拖曳；
   使用者拖過或按過那一格之後、或開了「減少動態效果」就不再播。 */
function initBeforeAfter() {
  var els = document.querySelectorAll('[data-ba]');
  if (!els.length) return;
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  els.forEach(function (el) {
    var range = el.querySelector('.vs-ba-range');
    var drag = null;

    function set(v) {
      v = Math.max(0, Math.min(100, v));
      el.style.setProperty('--pos', v + '%');
      if (range) range.value = String(Math.round(v));
    }
    function fromX(x) {
      var r = el.getBoundingClientRect();
      set((x - r.left) / r.width * 100);
    }
    function stopHint() { el._baTouched = true; }
    el._baSet = set;

    el.addEventListener('pointerdown', function (e) {
      if (e.button) return;
      stopHint();
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY, on: e.pointerType !== 'touch' };
      if (drag.on) {
        try { el.setPointerCapture(e.pointerId); } catch (err) { /* 指標已結束 */ }
        fromX(e.clientX);
        e.preventDefault();
      }
    });
    el.addEventListener('pointermove', function (e) {
      if (!drag || drag.id !== e.pointerId) return;
      if (!drag.on) {
        var dx = Math.abs(e.clientX - drag.x), dy = Math.abs(e.clientY - drag.y);
        if (dx < 6 || dx < dy) return;
        drag.on = true;
        try { el.setPointerCapture(e.pointerId); } catch (err) { /* 指標已結束 */ }
      }
      fromX(e.clientX);
    });
    ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(function (t) {
      el.addEventListener(t, function () { drag = null; });
    });
    if (range) range.addEventListener('input', function () { stopHint(); set(+range.value); });

  });

  /* 提示動作：四格用同一個節奏一起動。有任一格在畫面中時，每隔一段時間把還沒被動過的拉桿
     往右拉一點（越拉越吃力），放開後像彈簧一樣被拉回中間，晃一兩下才停 */
  if (reduce || !('IntersectionObserver' in window)) return;
  var shown = new Set(), raf = 0, timer = 0;
  function idle() { return Array.prototype.filter.call(els, function (el) { return !el._baTouched; }); }
  function cycle() {
    timer = 0;
    if (!shown.size || !idle().length) return;
    var start = 0, pull = 520, spring = 900, peak = 7;
    function frame(t) {
      if (!start) start = t;
      var e = t - start, v, done = false;
      if (e < pull) v = 50 + peak * (1 - Math.pow(1 - e / pull, 3));
      else if (e < pull + spring) {
        var s2 = e - pull;
        v = 50 + peak * Math.exp(-s2 / 170) * Math.cos(2 * Math.PI * s2 / 400);
      } else { v = 50; done = true; }
      var list = idle();
      list.forEach(function (el) { el._baSet(v); });
      if (done || !list.length) { raf = 0; if (list.length) timer = setTimeout(cycle, 2200); return; }
      raf = requestAnimationFrame(frame);
    }
    raf = requestAnimationFrame(frame);
  }
  var io = new IntersectionObserver(function (entries) {
    entries.forEach(function (en) {
      if (en.isIntersecting) shown.add(en.target); else shown.delete(en.target);
    });
    if (shown.size && !raf && !timer) timer = setTimeout(cycle, 300);
  }, { threshold: 0.5 });
  els.forEach(function (el) { io.observe(el); });
}

/* ---- 手寫標語動畫（img[data-handwrite]，目前用在 V+S 頁 banner 的手寫標語） ----
   標語是一張去背圖，沒有筆畫資料，所以在瀏覽器裡現算：
   1. 把有墨跡的像素分成一塊塊相連的筆畫，依「先上排後下排、由左而右、字內先左上」排出書寫順序；
   2. 每一筆從左上角的起筆點沿著筆畫往外推進（測地距離），算出每個像素「被寫到」的時間；
   3. 用 canvas 逐格把已寫到的像素顯示出來，寫完再換回原本的 <img>。
   沒有 JS、或使用者開了「減少動態效果」時，直接顯示完整標語（見 main.css 的 .pbanner-slogan）。 */
function initHandwriting() {
  var imgs = document.querySelectorAll('img[data-handwrite]');
  if (!imgs.length) return;
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  imgs.forEach(function (img) {
    /* CSS 的保險動畫已經讓標語出現（JS 太晚才執行），就不要再藏起來重寫 */
    if (reduce || !window.requestAnimationFrame || parseFloat(getComputedStyle(img).opacity) > 0.01) {
      img.classList.add('hw-done');
      return;
    }
    img.classList.add('hw-ready');
    var bg = img.parentNode.querySelector('.pbanner');
    var fail = function () { img.classList.remove('hw-ready'); img.classList.add('hw-done'); };

    whenLoaded(img, function () {
      whenLoaded(bg, function () {
        whenVisible(img, function () {
          setTimeout(function () {
            try { writeOut(img); } catch (e) { console.error(e); fail(); }
          }, 350);
        });
      });
    }, fail);
  });

  function whenLoaded(el, cb, onError) {
    if (!el || (el.complete && el.naturalWidth)) { cb(); return; }
    el.addEventListener('load', cb, { once: true });
    el.addEventListener('error', onError || cb, { once: true });
  }

  function whenVisible(el, cb) {
    if (!('IntersectionObserver' in window)) { cb(); return; }
    var io = new IntersectionObserver(function (entries) {
      if (entries.some(function (e) { return e.isIntersecting; })) { io.disconnect(); cb(); }
    }, { threshold: 0.3 });
    io.observe(el);
  }

  function writeOut(img) {
    var W = img.naturalWidth, H = img.naturalHeight, N = W * H;
    var cv = document.createElement('canvas');
    cv.width = W; cv.height = H;
    cv.className = 'pbanner-hw';
    cv.setAttribute('aria-hidden', 'true');
    cv.style.left = img.style.left; cv.style.top = img.style.top; cv.style.width = img.style.width;
    var ctx = cv.getContext('2d');
    ctx.drawImage(img, 0, 0);
    var src = ctx.getImageData(0, 0, W, H).data;
    var A = new Uint8Array(N), i;
    for (i = 0; i < N; i++) A[i] = src[i * 4 + 3];

    /* 1. 相連墨跡分塊（8 方向） */
    var label = new Int32Array(N).fill(-1), queue = new Int32Array(N), comps = [];
    for (i = 0; i < N; i++) {
      if (A[i] < 8 || label[i] >= 0) continue;
      var c = { id: comps.length, px: [], minX: W, maxX: 0, minY: H, maxY: 0 };
      var head = 0, tail = 0;
      queue[tail++] = i; label[i] = c.id;
      while (head < tail) {
        var p = queue[head++], x = p % W, y = (p - x) / W;
        c.px.push(p);
        if (x < c.minX) c.minX = x; if (x > c.maxX) c.maxX = x;
        if (y < c.minY) c.minY = y; if (y > c.maxY) c.maxY = y;
        for (var dy = -1; dy <= 1; dy++) for (var dx = -1; dx <= 1; dx++) {
          var nx = x + dx, ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
          var q = ny * W + nx;
          if (A[q] >= 8 && label[q] < 0) { label[q] = c.id; queue[tail++] = q; }
        }
      }
      comps.push(c);
    }

    /* 2. 分行：在中段找墨跡最少的那一列當行距 */
    var rowInk = new Uint32Array(H), y0;
    for (i = 0; i < N; i++) if (A[i] >= 60) rowInk[(i / W) | 0]++;
    var split = H, best = Infinity, peak = 0;
    for (y0 = 0; y0 < H; y0++) peak = Math.max(peak, rowInk[y0]);
    for (y0 = Math.round(H * 0.3); y0 < Math.round(H * 0.7); y0++) if (rowInk[y0] < best) { best = rowInk[y0]; split = y0; }
    if (best > peak * 0.2) split = H; /* 中間沒有明顯行距 → 當成一行 */

    /* 3. 排書寫順序：行 → 字（欄位重疊的筆畫算同一個字）→ 字內左上先寫 */
    var lines = [[], []];
    comps.forEach(function (c) { lines[(c.minY + c.maxY) / 2 < split ? 0 : 1].push(c); });
    var order = [];
    lines.forEach(function (line, li) {
      line.sort(function (a, b) { return a.minX - b.minX; });
      var chars = [];
      line.forEach(function (c) {
        var ch = chars[chars.length - 1];
        if (ch && c.minX <= ch.maxX + 2) { ch.comps.push(c); ch.maxX = Math.max(ch.maxX, c.maxX); }
        else chars.push({ comps: [c], maxX: c.maxX });
      });
      chars.forEach(function (ch, ci) {
        ch.comps.sort(function (a, b) { return (a.minY + a.minX * 0.5) - (b.minY + b.minX * 0.5); });
        ch.comps.forEach(function (c, k) { c.gap = k ? 'stroke' : (ci ? 'char' : (li ? 'line' : 'start')); order.push(c); });
      });
    });

    /* 4. 每一筆從左上起筆點往外推進，記錄距離 */
    var dist = new Float32Array(N), seen = new Uint8Array(N);
    order.forEach(function (c) {
      var start = c.px[0], bestK = Infinity;
      c.px.forEach(function (p) {
        if (A[p] < 60) return;
        var x = p % W, k = x + (p - x) / W;
        if (k < bestK) { bestK = k; start = p; }
      });
      var head = 0, tail = 0;
      queue[tail++] = start; seen[start] = 1; dist[start] = 0; c.len = 0;
      while (head < tail) {
        var p = queue[head++], x = p % W, y = (p - x) / W;
        for (var dy = -1; dy <= 1; dy++) for (var dx = -1; dx <= 1; dx++) {
          var nx = x + dx, ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
          var q = ny * W + nx;
          if (seen[q] || label[q] !== c.id) continue;
          seen[q] = 1; dist[q] = dist[p] + 1; queue[tail++] = q;
          if (dist[q] > c.len) c.len = dist[q];
        }
      }
    });

    /* 5. 換算成時間，整段長度固定在 TOTAL 毫秒 */
    var MSPX = 4, GAP = { start: 0, stroke: 60, char: 130, line: 320 }, TOTAL = 3600, FEATHER = 90;
    var t = 0;
    order.forEach(function (c) { t += GAP[c.gap]; c.t0 = t; t += c.len * MSPX; });
    var scale = TOTAL / Math.max(t, 1);
    var ink = [], T = [];
    order.forEach(function (c) {
      c.px.forEach(function (p) { ink.push(p); T.push((c.t0 + dist[p] * MSPX) * scale); });
    });
    var n = ink.length, inkIdx = Int32Array.from(ink), when = Float32Array.from(T);

    var out = ctx.createImageData(W, H), od = out.data;
    for (i = 0; i < N; i++) { od[i * 4] = src[i * 4]; od[i * 4 + 1] = src[i * 4 + 1]; od[i * 4 + 2] = src[i * 4 + 2]; od[i * 4 + 3] = 0; }
    ctx.clearRect(0, 0, W, H);
    img.parentNode.insertBefore(cv, img.nextSibling);

    var t0 = null;
    function frame(now) {
      if (t0 === null) t0 = now;
      var el = now - t0;
      for (var j = 0; j < n; j++) {
        var f = (el - when[j]) / FEATHER;
        var p = inkIdx[j];
        od[p * 4 + 3] = f <= 0 ? 0 : f >= 1 ? A[p] : A[p] * f;
      }
      ctx.putImageData(out, 0, 0);
      if (el < TOTAL + FEATHER) { requestAnimationFrame(frame); return; }
      img.classList.remove('hw-ready');
      img.classList.add('hw-done');
      requestAnimationFrame(function () { cv.remove(); });
    }
    requestAnimationFrame(frame);
  }
}

/* ---- 標題捲動載入動畫（含日後動態插入的標題） ---- */
function initScrollReveal() {
  var SELECTOR = 'h1, h2, h3, .pfeature-row, .pcard';

  function reveal(el) { el.classList.add('in-view'); }

  if (!('IntersectionObserver' in window)) {
    document.querySelectorAll(SELECTOR).forEach(reveal);
    return;
  }

  var io = new IntersectionObserver(function (entries) {
    entries.forEach(function (entry) {
      if (entry.isIntersecting) {
        reveal(entry.target);
        io.unobserve(entry.target);
      }
    });
  }, { threshold: 0.15, rootMargin: '0px 0px -10% 0px' });

  function observe(el) {
    if (el.dataset.revealBound) return;
    el.dataset.revealBound = '1';
    io.observe(el);
  }

  document.querySelectorAll(SELECTOR).forEach(observe);

  var mo = new MutationObserver(function (mutations) {
    mutations.forEach(function (m) {
      m.addedNodes.forEach(function (node) {
        if (node.nodeType !== 1) return;
        if (node.matches && node.matches(SELECTOR)) observe(node);
        if (node.querySelectorAll) node.querySelectorAll(SELECTOR).forEach(observe);
      });
    });
  });
  mo.observe(document.body, { childList: true, subtree: true });
}

/* ---- GA4：經銷通路與 LINE 點擊 ----
   用事件委派掛在 document 上，之後才用 JS 產生的通路卡片、footer 也抓得到。
   - channel_click：通路頁經銷夥伴卡片（QR Code 或「加入 LINE 好友」按鈕），帶 channel_name
   - line_click：其他位置的官方 LINE 連結（例如 footer），帶 link_location
   兩者都到 GA4「管理 → 事件」標成關鍵事件。連結都是開新分頁，原頁不會被卸載，事件送得出去。 */
function initClickTracking() {
  document.addEventListener('click', function (e) {
    if (typeof gtag !== 'function') return;
    var a = e.target.closest && e.target.closest('a[href]');
    if (!a) return;
    /* LINE 購買 CTA：沿用 line_click（已是重要事件），link_location 標位置，cta_id 標按鈕辨識碼 */
    if (a.dataset.cta) {
      gtag('event', 'line_click', {
        link_location: a.dataset.ctaLoc || 'content',
        cta_id: a.dataset.cta,
        link_url: a.href
      });
      return;
    }
    var card = a.closest('.channel-card');
    if (card) {
      gtag('event', 'channel_click', {
        channel_name: card.dataset.channel || '',
        link_type: a.classList.contains('qr-box') ? 'qr_code' : 'button',
        link_url: a.href
      });
      return;
    }
    if (/^https?:\/\/(lin\.ee|line\.me|page\.line\.me)\//i.test(a.href)) {
      gtag('event', 'line_click', {
        link_location: a.closest('footer') ? 'footer' : (a.closest('header') ? 'header' : 'content'),
        link_url: a.href
      });
    }
  });
}

/* ---- 產品頁置底購買列 ----
   首屏的購買按鈕還看得到時不顯示（避免同一顆按鈕出現兩次）；
   捲過首屏按鈕後滑上來；捲到 footer 時收起，不擋頁尾資訊。 */
function initStickyCta() {
  /* 用捲動事件＋rAF 而非 IntersectionObserver：一口氣跳回頂端（iPhone 點狀態列）時
     按鈕從「在上方」直接變「在下方」、中間沒有交會，IO 不會觸發，列會卡在畫面上 */
  var bar = document.getElementById('line-cta-sticky');
  var hero = document.getElementById('product-hero-cta');
  if (!bar || !hero) return;
  var shown = null, ticking = false;
  function update() {
    ticking = false;
    var footer = document.querySelector('footer.ftr'); /* 由 components.js 稍後注入 */
    var show = hero.getBoundingClientRect().bottom < 0
      && !(footer && footer.getBoundingClientRect().top < window.innerHeight);
    if (show === shown) return;
    shown = show;
    bar.classList.toggle('show', show);
    bar.setAttribute('aria-hidden', show ? 'false' : 'true');
    /* 藏起來時不能被 Tab 鍵選到 */
    bar.querySelectorAll('a').forEach(function (a) { a.tabIndex = show ? 0 : -1; });
  }
  function onScroll() { if (!ticking) { ticking = true; requestAnimationFrame(update); } }
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', onScroll);
  update();
}

/* ---- 產品介紹頁：商品圖切換（/products/vs-essences 商品簡介） ---- */
function initVsGallery() {
  document.querySelectorAll('.vs-gallery').forEach(function (gallery) {
    var slides = gallery.querySelectorAll('.vs-gallery-slide');
    var thumbs = gallery.querySelectorAll('.vs-thumb');
    var strip = gallery.querySelector('.vs-gallery-thumbs');
    if (!slides.length || !thumbs.length || !strip) return;
    var current = 0;
    var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    function show(index) {
      current = ((index % slides.length) + slides.length) % slides.length;
      slides.forEach(function (s, i) {
        var on = i === current;
        s.classList.toggle('active', on);
        s.setAttribute('aria-hidden', on ? 'false' : 'true');
      });
      thumbs.forEach(function (x, i) {
        var on = i === current;
        x.classList.toggle('active', on);
        if (on) x.setAttribute('aria-current', 'true'); else x.removeAttribute('aria-current');
      });
      /* 只捲動縮圖列，讓選中的縮圖保持可見，頁面不會上下跳動。 */
      var thumbBounds = thumbs[current].getBoundingClientRect();
      var stripBounds = strip.getBoundingClientRect();
      var delta = thumbBounds.left < stripBounds.left ? thumbBounds.left - stripBounds.left
        : (thumbBounds.right > stripBounds.right ? thumbBounds.right - stripBounds.right : 0);
      if (delta) strip.scrollBy({ left: delta, behavior: reduce ? 'auto' : 'smooth' });
    }

    thumbs.forEach(function (t, i) {
      t.addEventListener('click', function () { show(i); });
    });
    var prev = gallery.querySelector('.vs-gallery-prev');
    var next = gallery.querySelector('.vs-gallery-next');
    if (prev) prev.addEventListener('click', function () { show(current - 1); });
    if (next) next.addEventListener('click', function () { show(current + 1); });
    gallery.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowLeft') { e.preventDefault(); show(current - 1); }
      if (e.key === 'ArrowRight') { e.preventDefault(); show(current + 1); }
    });
  });
}

/* ---- 初始化 ---- */
document.addEventListener('DOMContentLoaded', function () {
  initClickTracking();
  initStickyCta();
  initVsGallery();
  initScrollReveal();
  initHandwriting();
  initBeforeAfter();
  initHeroScroll();
  initAboutImgPin();
  initShareButtons();
  initContactForm();
  initGlobalSoundControl();
  initPlayToggles();
  initScrollAutoplay();

  var page = document.body.dataset.page;

  Promise.all([getJSON('/content/settings-footer.json'), getJSON('/content/settings-contact.json')])
    .then(function (r) { injectOrganizationLD(Object.assign({}, r[0], r[1])); })
    .catch(console.error);
  /* 產品詳細頁的內容已在建置時寫進 HTML，不需要再抓 products.json；
     只有首頁與產品列表頁要動態產生卡片 */
  if (document.getElementById('home-products') || document.getElementById('product-list')) {
    getJSON('/content/products.json').then(function (d) { renderProducts(d.items); applyGlobalSound(); initScrollAutoplay(); }).catch(console.error);
  }

  if (page === 'home') {
    getJSON('/content/home.json').then(renderHome).catch(console.error);
    getJSON('/content/home-hero.json').then(initHeroCarousel).catch(console.error);
  }
  /* Google 評論輪播：首頁與產品介紹頁（/products/vs-essences 的「使用心得」）共用 */
  if (document.getElementById('reviews')) {
    getJSON('/content/reviews.json').then(renderReviews).catch(console.error);
  }
  if (page === 'about') getJSON('/content/about-sections.json').then(renderAbout).catch(console.error);
  if (page === 'faq') getJSON('/content/faq.json').then(renderFAQ).catch(console.error);
  if (page === 'contact') getJSON('/content/contact-channels.json').then(renderChannels).catch(console.error);
});
