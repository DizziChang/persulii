-- 官網訂單（購物車結帳）。和會員系統共用 D1「persulii-members」，但用獨立的 shop_ 資料表，
-- 不動會員系統的 members／orders（0001 在 feature/membership 分支）。
-- *_enc 欄位是 AES-GCM 密文（worker/api/pii.js），金鑰在 Cloudflare Secret「PII_KEY」。

CREATE TABLE shop_orders (
  id             TEXT PRIMARY KEY,
  order_no       TEXT NOT NULL UNIQUE,      -- PS + 台灣日期 yymmdd + 4 碼隨機
  client_token   TEXT NOT NULL UNIQUE,      -- 前端產生；同一次送出重送時回傳原訂單，不會重複建單
  status         TEXT NOT NULL DEFAULT 'pending'
                 CHECK (status IN ('pending', 'paid', 'shipped', 'cancelled')),
  payment_method TEXT NOT NULL DEFAULT 'bank_transfer',
  total          INTEGER NOT NULL,
  name_enc       TEXT NOT NULL,
  phone_enc      TEXT NOT NULL,
  email_enc      TEXT,
  address_enc    TEXT NOT NULL,
  note_enc       TEXT,
  created_at     TEXT NOT NULL,
  paid_at        TEXT,
  shipped_at     TEXT,
  cancelled_at   TEXT,
  updated_by     TEXT                       -- 最後改狀態的管理員 email
);
CREATE INDEX idx_shop_orders_status ON shop_orders(status, created_at);

CREATE TABLE shop_order_items (
  order_id   TEXT NOT NULL REFERENCES shop_orders(id),
  sku        TEXT NOT NULL,
  name       TEXT NOT NULL,                 -- 下單當下的品名與售價，之後改價不影響舊單
  contents   TEXT NOT NULL,
  unit_price INTEGER NOT NULL,
  quantity   INTEGER NOT NULL,
  subtotal   INTEGER NOT NULL,
  PRIMARY KEY (order_id, sku)
);
