/* ============================================================
   shop.js — 購物車、結帳、訂單完成頁
   每頁都載入（頁首的購物車數量、加入購物車按鈕），排在 components.js 之後。

   - 購物車存在瀏覽器 localStorage「ps_cart」：{ 代碼: 數量 }，不存價格
   - 商品、售價與配送方式讀 content/shop-catalog.json（建置時由 scripts/shop-catalog.mjs 產生）
   - 送出訂單：POST /api/orders（worker/api/orders.js），金額以伺服器計算為準
   ============================================================ */

(function () {
  var CART_KEY = 'ps_cart';
  var LAST_ORDER_KEY = 'ps_last_order';
  var DRAFT_KEY = 'ps_checkout'; /* 結帳填到一半的資料，只留在這個分頁 */
  var STORE_KEY = 'ps_store';    /* 剛選好的門市，由 worker/api/shipping.js 寫入 */
  var MAX_QTY = 10; /* 與 worker/api/orders.js 的 MAX_QTY 一致 */
  var LINE_URL = 'https://lin.ee/ZiwmByI';
  /* 新訂單通知信：與聯絡表單共用同一組 Web3Forms key（公開金鑰，只能寄到官方信箱） */
  var NOTIFY_KEY = 'c44f2510-388b-477e-a3ec-f2446b1304c2';

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function money(n) { return 'NT$ ' + Number(n).toLocaleString('en-US'); }
  function $(id) { return document.getElementById(id); }

  /* ---- 購物車資料 ---- */
  var memoryCart = {}; /* 無痕模式等無法使用 localStorage 時，至少在同一頁有效 */
  function readCart() {
    var raw;
    try { raw = JSON.parse(localStorage.getItem(CART_KEY) || '{}'); } catch (e) { raw = memoryCart; }
    var cart = {};
    Object.keys(raw || {}).forEach(function (sku) {
      var n = Math.floor(Number(raw[sku]));
      if (n > 0) cart[sku] = Math.min(n, MAX_QTY);
    });
    return cart;
  }
  function writeCart(cart) {
    memoryCart = cart;
    try { localStorage.setItem(CART_KEY, JSON.stringify(cart)); } catch (e) { /* 見 memoryCart */ }
    updateBadge();
  }
  function updateBadge() {
    var cart = readCart();
    var n = Object.keys(cart).reduce(function (sum, k) { return sum + cart[k]; }, 0);
    document.querySelectorAll('[data-cart-link]').forEach(function (a) {
      a.setAttribute('aria-label', '購物車，' + n + ' 件');
      var badge = a.querySelector('.cart-count');
      badge.textContent = n;
      badge.hidden = !n;
    });
  }

  var catalogPromise;
  function getCatalog() {
    if (!catalogPromise) {
      catalogPromise = fetch('/content/shop-catalog.json').then(function (r) {
        if (!r.ok) throw new Error('shop-catalog ' + r.status);
        return r.json();
      });
      catalogPromise.catch(function () { catalogPromise = null; });
    }
    return catalogPromise;
  }

  /* 購物車內容對上商品清單；已下架的商品順便從購物車移除 */
  function cartLines(catalog) {
    var cart = readCart();
    var lines = catalog.items.filter(function (p) { return cart[p.sku]; }).map(function (p) {
      return { sku: p.sku, name: p.name, contents: p.contents, price: p.price, unit: p.unit, preorder: p.preorder, img: p.img, url: p.url, quantity: cart[p.sku], subtotal: p.price * cart[p.sku] };
    });
    if (lines.length !== Object.keys(cart).length) {
      var clean = {};
      lines.forEach(function (l) { clean[l.sku] = l.quantity; });
      writeCart(clean);
    }
    return lines;
  }
  function totalOf(lines) { return lines.reduce(function (s, l) { return s + l.subtotal; }, 0); }

  /* ---- GA4 電商事件 ---- */
  function track(event, lines, extra) {
    if (typeof gtag !== 'function') return;
    var data = {
      currency: 'TWD',
      value: totalOf(lines),
      items: lines.map(function (l) { return { item_id: l.sku, item_name: l.name, price: l.price, quantity: l.quantity }; })
    };
    Object.keys(extra || {}).forEach(function (k) { data[k] = extra[k]; });
    gtag('event', event, data);
  }

  function preorderHTML(item) { return item.preorder ? '<span class="preorder-note">預購商品，' + esc(item.preorder) + '</span>' : ''; }

  /* 預購與其他商品一起買時分開寄送 */
  function splitShipHTML(items) {
    var preorders = items.filter(function (i) { return i.preorder; }).length;
    if (!preorders || preorders === items.length) return '';
    return '<p class="split-ship"><b>分開寄送</b>其他商品確認款項後先出貨，預購商品依預計日期寄出，不另收運費。</p>';
  }

  /* ---- 加入購物車、立即購買 ---- */
  var toastTimer;
  function toast(html) {
    var el = $('cart-toast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'cart-toast';
      el.className = 'cart-toast';
      el.setAttribute('role', 'status');
      document.body.appendChild(el);
      void el.offsetHeight; /* 先套用收起狀態，第一次出現才有滑入動畫 */
    }
    el.innerHTML = html;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('show'); }, 5000);
  }

  function addToCart(sku) {
    var cart = readCart();
    cart[sku] = (cart[sku] || 0) + 1;
    writeCart(cart);
    return getCatalog().then(function (catalog) {
      var p = catalog.items.find(function (c) { return c.sku === sku; });
      if (p) track('add_to_cart', [{ sku: sku, name: p.name, price: p.price, quantity: 1, subtotal: p.price }]);
    }).catch(console.error);
  }

  document.addEventListener('click', function (e) {
    var btn = e.target.closest && e.target.closest('[data-add-cart], [data-buy-now]');
    if (!btn) return;
    /* 立即購買：購物車已經有這項就沿用原本數量，不再加一，直接去結帳 */
    var buyNow = btn.dataset.buyNow;
    if (buyNow) {
      if (!readCart()[buyNow]) addToCart(buyNow);
      location.href = '/checkout';
      return;
    }
    var sku = btn.dataset.addCart;
    var full = (readCart()[sku] || 0) >= MAX_QTY;
    if (!full) addToCart(sku);
    toast('<p>' + (full
      ? '每種商品一次最多 ' + MAX_QTY + ' 件，大量訂購請洽<a href="' + LINE_URL + '" target="_blank" rel="noopener">官方 LINE</a>'
      : '已加入購物車<br><b>' + esc(btn.dataset.name) + '</b>') + '</p><a class="btn solid sm" href="/cart">查看購物車</a>');
  });

  /* ---- 購物車頁 ---- */
  function loadError(root) {
    root.innerHTML = '<div class="shop-empty"><p class="body">商品資料載入失敗，請重新整理頁面，或<a class="text-link" href="' + LINE_URL + '" target="_blank" rel="noopener">洽詢官方 LINE</a>。</p></div>';
  }
  var EMPTY_HTML = '<div class="shop-empty"><p class="body">購物車是空的</p><p class="mt24"><a class="btn solid" href="/products">選購商品</a></p></div>';

  function initCartPage(root) {
    getCatalog().then(function (catalog) {
      function render(focus) {
        var lines = cartLines(catalog);
        if (!lines.length) { root.innerHTML = EMPTY_HTML; return; }
        root.innerHTML = '<div class="shop-grid"><ul class="cart-lines">' + lines.map(function (l) {
          return '<li class="cart-line">'
            + '<a class="cart-img" href="' + esc(l.url) + '"><img src="' + esc(l.img) + '" alt="" width="96" height="96"></a>'
            + '<div class="cart-info"><a class="cart-name" href="' + esc(l.url) + '">' + esc(l.name) + '</a>'
            + '<p class="cart-contents">' + esc(l.contents) + '</p><p class="cart-unit">' + money(l.price) + '／' + esc(l.unit) + '</p>' + preorderHTML(l) + '</div>'
            + '<div class="cart-qty" role="group" aria-label="' + esc(l.name) + ' 數量">'
            + '<button type="button" data-qty="-1" data-sku="' + esc(l.sku) + '" aria-label="減少一' + esc(l.unit) + '"' + (l.quantity <= 1 ? ' disabled' : '') + '>−</button>'
            + '<span aria-live="polite">' + l.quantity + '</span>'
            + '<button type="button" data-qty="1" data-sku="' + esc(l.sku) + '" aria-label="增加一' + esc(l.unit) + '"' + (l.quantity >= MAX_QTY ? ' disabled' : '') + '>＋</button></div>'
            + '<p class="cart-sub">' + money(l.subtotal) + '</p>'
            + '<button type="button" class="cart-remove" data-remove="' + esc(l.sku) + '" aria-label="移除' + esc(l.name) + '">移除</button>'
            + '</li>';
        }).join('') + '</ul>'
          + '<aside class="shop-summary"><h2 class="shop-h">訂單金額</h2>' + totalsHTML(lines)
          + '<a class="btn solid shop-main-btn" href="/checkout">前往結帳</a>'
          + '<a class="shop-back" href="/products">繼續選購</a></aside></div>';
        if (focus) {
          var el = root.querySelector(focus);
          if (el && el.disabled) el = el.parentNode.querySelector('button:not(:disabled)');
          if (el) el.focus();
        }
      }
      root.addEventListener('click', function (e) {
        var b = e.target.closest('button');
        if (!b) return;
        var cart = readCart();
        if (b.dataset.remove) {
          delete cart[b.dataset.remove];
          writeCart(cart);
          render('.cart-remove, .btn');
        } else if (b.dataset.qty) {
          var next = (cart[b.dataset.sku] || 0) + Number(b.dataset.qty);
          if (next < 1 || next > MAX_QTY) return;
          cart[b.dataset.sku] = next;
          writeCart(cart);
          render('[data-sku="' + b.dataset.sku + '"][data-qty="' + b.dataset.qty + '"]');
        }
      });
      /* 另一個分頁改了購物車，或按上一頁回來（瀏覽器還原舊畫面）時重畫 */
      window.addEventListener('storage', function (e) { if (e.key === CART_KEY) render(); });
      window.addEventListener('pageshow', function (e) { if (e.persisted) render(); });
      render();
    }).catch(function (e) { console.error(e); loadError(root); });
  }

  function totalsHTML(lines) {
    return '<dl class="shop-totals"><div><dt>商品小計</dt><dd>' + money(totalOf(lines)) + '</dd></div>'
      + '<div><dt>運費</dt><dd>免運費</dd></div>'
      + '<div class="shop-total"><dt>總計</dt><dd>' + money(totalOf(lines)) + '</dd></div></dl>' + splitShipHTML(lines);
  }

  /* ---- 結帳頁 ---- */
  function initCheckoutPage(form) {
    var summary = $('checkout-summary');
    var status = $('checkout-status');
    var btn = $('checkout-submit');
    var catalog, lines, token, lastPayload, ship, shipId, skipDraft;
    var stores = {}; /* 各超商選好的門市，切換時不用重選 */
    var DRAFT_FIELDS = ['name', 'phone', 'email', 'address', 'note'];

    function renderSummary() {
      lines = cartLines(catalog);
      if (!lines.length) { $('checkout').innerHTML = EMPTY_HTML; return; }
      summary.innerHTML = '<ul class="summary-lines">' + lines.map(function (l) {
        return '<li><img src="' + esc(l.img) + '" alt="" width="56" height="56"><span class="summary-name">' + esc(l.name)
          + '<small>' + money(l.price) + ' × ' + l.quantity + '</small>' + preorderHTML(l) + '</span><span>' + money(l.subtotal) + '</span></li>';
      }).join('') + '</ul>' + totalsHTML(lines);
    }

    /* 離開頁面（選門市、回購物車）時保留填好的資料，回來再填回去；送出訂單後清掉 */
    function saveDraft() {
      if (!ship || skipDraft) return;
      var f = form.elements;
      var draft = { ship: shipId, stores: stores, agree: f.agree.checked };
      DRAFT_FIELDS.forEach(function (k) { draft[k] = f[k].value; });
      try { sessionStorage.setItem(DRAFT_KEY, JSON.stringify(draft)); } catch (e) { /* 只是要重填 */ }
    }
    function takeStored(key) {
      try {
        var v = JSON.parse(sessionStorage.getItem(key));
        sessionStorage.removeItem(key);
        return v;
      } catch (e) { return null; }
    }
    function restoreDraft() {
      var f = form.elements;
      var draft = takeStored(DRAFT_KEY);
      if (draft) {
        DRAFT_FIELDS.forEach(function (k) { f[k].value = draft[k]; });
        f.agree.checked = draft.agree;
        stores = draft.stores;
        shipId = draft.ship;
      }
      var picked = takeStored(STORE_KEY);
      if (picked) {
        stores[picked.ship] = { id: picked.id, name: picked.name, address: picked.address };
        shipId = picked.ship;
      }
    }
    window.addEventListener('pagehide', saveDraft);

    /* 超商取貨要有綠界的特店編號才能選門市，測試網址例外（worker/api/shipping.js 有同樣的判斷） */
    function availableMethods() {
      var testHost = /\.workers\.dev$|^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
      return catalog.shipping.filter(function (m) { return m.enabled && (!m.cvsType || catalog.cvsMerchantId || testHost); });
    }
    /* 超過金額上限的超商取貨不能選；原本選的方式還能用就保留 */
    function renderShipping() {
      var total = totalOf(lines);
      var methods = availableMethods();
      var usable = methods.filter(function (m) { return !m.maxTotal || total <= m.maxTotal; });
      var over = methods.filter(function (m) { return usable.indexOf(m) < 0; })[0];
      var selected = usable.find(function (m) { return m.id === shipId; }) || usable[0];
      $('ship-options').hidden = methods.length < 2;
      $('ship-options').innerHTML = methods.map(function (m) {
        return '<label class="ship-option"><input type="radio" name="ship" value="' + esc(m.id) + '"' + (m === selected ? ' checked' : '')
          + (usable.indexOf(m) < 0 ? ' disabled' : '') + '><span>' + esc(m.name) + '</span></label>';
      }).join('');
      $('ship-limit').hidden = !over;
      if (over) $('ship-limit').textContent = '超商取貨單筆上限 ' + money(over.maxTotal) + '，請' + (usable.length ? '改用宅配' : '減少數量') + '或分次下單。';
      selectShipping(selected);
    }
    function selectShipping(m) {
      var f = form.elements;
      [f.address, f.store].forEach(clearError);
      ship = m;
      shipId = m && m.id;
      $('ship-home').hidden = !m || !!m.cvsType;
      $('ship-store').hidden = !m || !m.cvsType;
      var store = stores[shipId];
      $('store-picked').hidden = !store;
      $('store-picked').innerHTML = store ? '<b>' + esc(store.name) + '（' + esc(store.id) + '）</b>' + esc(store.address) : '';
      f.store.textContent = store ? '重新選擇門市' : '選擇門市';
    }
    $('ship-options').addEventListener('change', function (e) {
      selectShipping(catalog.shipping.find(function (m) { return m.id === e.target.value; }));
    });
    /* 綠界規定用原視窗開啟地圖，iPhone 開新視窗會選不到門市 */
    form.elements.store.addEventListener('click', function () {
      saveDraft();
      location.href = '/api/store-map?ship=' + shipId;
    });

    function setError(name, msg) {
      var input = form.elements[name];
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
      return input;
    }
    function clearError(input) {
      var field = input.closest('.field');
      if (!field || !field.classList.contains('invalid')) return;
      field.classList.remove('invalid');
      field.querySelector('.field-error').remove();
      input.removeAttribute('aria-invalid');
      input.removeAttribute('aria-describedby');
    }
    /* 這裡先擋常見漏填，完整規則以 worker/api/orders.js 為準 */
    function validate() {
      var f = form.elements;
      var phone = f.phone.value.replace(/\D/g, '').replace(/^8860?/, '0'); /* 自動填入常帶 +886 */
      var name = f.name.value.trim();
      /* 超商物流的姓名限制：4～10 個半形字元，中文算 2 個 */
      var nameWidth = Array.from(name).reduce(function (n, c) { return n + (/[\x20-\x7e]/.test(c) ? 1 : 2); }, 0);
      var badCvsName = ship.cvsType && (nameWidth < 4 || nameWidth > 10 || !/^[\p{L}\p{M} .·‧]+$/u.test(name));
      var shipErrors = ship.cvsType
        ? [['store', stores[shipId] ? '' : '請選擇取貨門市']]
        : [['address', f.address.value.trim().length >= 8 ? '' : '請輸入完整的收件地址（縣市、路名、門牌）']];
      var errors = shipErrors.concat([
        ['name', !name ? '請輸入收件人姓名' : (badCvsName ? '超商取貨的姓名限中文 2～5 字或英文 4～10 字，不可有數字與符號' : '')],
        ['phone', !phone ? '請輸入手機號碼' : (/^09\d{8}$/.test(phone) ? '' : '請輸入 09 開頭、共 10 碼的手機號碼')],
        ['email', f.email.validity.typeMismatch ? 'Email 格式不正確，例如 name@example.com' : ''],
        ['agree', f.agree.checked ? '' : '請先閱讀並同意隱私權政策與退貨政策']
      ]).filter(function (e) { clearError(f[e[0]]); return e[1]; });
      var first = errors.map(function (e) { return setError(e[0], e[1]); })[0];
      if (first) first.focus();
      return !errors.length;
    }
    function showStatus(msg) {
      status.textContent = msg;
      status.hidden = !msg;
    }

    form.addEventListener('input', function (e) { clearError(e.target); });

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      showStatus('');
      if (!lines || btn.disabled) return;
      if (!ship) { showStatus($('ship-limit').textContent); return; }
      if (!validate()) return;
      var f = form.elements;
      var payload = {
        items: lines.map(function (l) { return { sku: l.sku, quantity: l.quantity }; }),
        expectedTotal: totalOf(lines),
        ship: shipId,
        address: ship.cvsType ? '' : f.address.value,
        store: ship.cvsType ? stores[shipId] : null,
        name: f.name.value, phone: f.phone.value, email: f.email.value, note: f.note.value,
        agree: f.agree.checked, website: f.website.value
      };
      /* 內容沒變就沿用同一個 token：網路斷線後重按送出，伺服器會認出是同一筆，不會重複建單 */
      var key = JSON.stringify(payload);
      if (key !== lastPayload) { lastPayload = key; token = crypto.randomUUID(); }
      payload.token = token;

      btn.disabled = true;
      btn.textContent = '送出中…';
      fetch('/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      }).then(function (r) {
        return r.json().then(function (d) { return { ok: r.ok, data: d }; });
      }).then(function (r) {
        if (!r.ok) {
          var code = String(r.data.error || '');
          var field = code.indexOf('field_') === 0 && form.elements[code.slice(6)];
          if (field) setError(code.slice(6), r.data.message).focus();
          else showStatus(r.data.message || '訂單送出失敗，請稍後再試，或改用官方 LINE 洽詢。');
          if (['price_changed', 'bad_item', 'bad_ship', 'ship_limit'].indexOf(code) >= 0) {
            /* 頁面開著時售價、品項或配送方式有更新：重新抓清單，讓客人確認後再送一次 */
            catalogPromise = null;
            return getCatalog().then(render);
          }
          return;
        }
        return finish(r.data);
      }).catch(function (err) {
        console.error(err);
        showStatus('連線失敗，訂單可能尚未送出。請確認網路後再按一次「送出訂單」，不會重複下單。');
      }).finally(function () {
        btn.disabled = false;
        btn.textContent = '送出訂單';
      });
    });

    function finish(order) {
      skipDraft = true;
      try { sessionStorage.setItem(LAST_ORDER_KEY, JSON.stringify(order)); } catch (e) { /* 完成頁會請客人洽 LINE */ }
      writeCart({});
      track('purchase', lines, { transaction_id: order.orderNo });
      /* 等通知信與 GA 送出再跳頁，最多等 1.5 秒；通知失敗不影響訂單，後台一樣看得到 */
      return Promise.race([
        notify(order).catch(console.error),
        new Promise(function (resolve) { setTimeout(resolve, 1500); })
      ]).then(function () { location.href = '/order-complete'; });
    }

    function render(c) {
      catalog = c;
      renderSummary();
      if (lines.length) renderShipping();
    }

    getCatalog().then(function (c) {
      restoreDraft();
      render(c);
      if (lines.length) track('begin_checkout', lines);
    }).catch(function (e) { console.error(e); loadError($('checkout')); });
    /* 用瀏覽器上一頁回來時重新載入；這一頁記得的是離開當時的資料，不可蓋掉之後選的門市 */
    window.addEventListener('pageshow', function (e) {
      if (!e.persisted) return;
      skipDraft = true;
      location.reload();
    });
  }

  /* 通知信只寫訂單內容與配送方式，姓名、電話、地址與取貨門市不經過第三方，請到後台看。本機測試不寄 */
  function notify(order) {
    if (/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname)) return Promise.resolve();
    return fetch('https://api.web3forms.com/submit', {
      method: 'POST',
      keepalive: true,
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        access_key: NOTIFY_KEY,
        subject: '官網新訂單 ' + order.orderNo + '（' + money(order.total) + '）',
        from_name: '沛素官網訂單',
        '訂單編號': order.orderNo,
        '商品': order.items.map(function (i) { return i.name + ' × ' + i.quantity; }).join('、'),
        '金額': money(order.total),
        '付款方式': '銀行轉帳',
        '配送方式': order.shipping.name,
        '查看收件資料': location.origin + '/admin/orders/'
      })
    });
  }

  /* ---- 訂單完成頁 ---- */
  function initCompletePage(root) {
    var order = null;
    try { order = JSON.parse(sessionStorage.getItem(LAST_ORDER_KEY) || 'null'); } catch (e) { /* 視為沒有資料 */ }
    root.hidden = false;
    if (!order) {
      root.innerHTML = '<div class="shop-empty"><h1 class="h2">找不到訂單資料</h1><p class="body mt16">這個頁面只在下單後的同一個分頁顯示。若需查詢訂單，請洽<a class="text-link" href="'
        + LINE_URL + '" target="_blank" rel="noopener">官方 LINE</a>。</p><p class="mt24"><a class="btn solid" href="/products">回到產品頁</a></p></div>';
      return;
    }
    var b = order.bank;
    $('done-no').textContent = order.orderNo;
    $('done-items').innerHTML = order.items.map(function (i) {
      return '<li><span class="summary-name">' + esc(i.name) + '<small>' + money(i.price) + ' × ' + i.quantity + '</small>' + preorderHTML(i) + '</span><span>' + money(i.price * i.quantity) + '</span></li>';
    }).join('');
    var store = order.shipping.store;
    $('done-shipping').textContent = order.shipping.name + (store ? '，' + store.name + '（' + store.id + '）' : '');
    $('done-total').textContent = money(order.total);
    $('done-ship').innerHTML = splitShipHTML(order.items);
    $('done-bank').innerHTML = b
      ? '<dl class="bank-info"><div><dt>銀行</dt><dd>' + esc(b.bank) + '</dd></div>'
        + '<div><dt>銀行代號</dt><dd><b>' + esc(b.code) + '</b></dd></div>'
        + '<div><dt>帳號</dt><dd><b>' + esc(b.account) + '</b><button type="button" class="btn ghost sm" id="copy-account">複製帳號</button></dd></div>'
        + '<div><dt>戶名</dt><dd>' + esc(b.holder) + '</dd></div>'
        + '<div><dt>匯款金額</dt><dd><b>' + money(order.total) + '</b></dd></div></dl>'
      : '<p class="body">請洽官方 LINE 並提供訂單編號，客服會提供匯款帳號。</p>';

    var copy = $('copy-account');
    if (copy) copy.addEventListener('click', function () {
      /* 網銀的帳號欄位多半只收數字，複製時去掉連字號 */
      navigator.clipboard.writeText(b.account.replace(/\D/g, '')).then(function () {
        copy.textContent = '已複製';
        setTimeout(function () { copy.textContent = '複製帳號'; }, 1800);
      }).catch(function () { copy.textContent = '請手動複製'; });
    });
  }

  /* ---- 初始化 ---- */
  function init() {
    updateBadge();
    if ($('cart-root')) initCartPage($('cart-root'));
    if ($('checkout-form')) initCheckoutPage($('checkout-form'));
    if ($('order-done')) initCompletePage($('order-done'));
  }
  window.addEventListener('storage', function (e) { if (e.key === CART_KEY) updateBadge(); });
  window.addEventListener('pageshow', function (e) { if (e.persisted) updateBadge(); });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
