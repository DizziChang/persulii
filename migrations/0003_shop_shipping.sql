-- 訂單的配送方式與超商取貨門市。只新增欄位，不動既有資料；原有訂單都是宅配。
-- 超商取貨的訂單沒有收件地址，address_enc 存空字串。

ALTER TABLE shop_orders ADD COLUMN ship_method TEXT NOT NULL DEFAULT 'home'; -- 代碼見 scripts/shop-catalog.mjs 的 SHIPPING
ALTER TABLE shop_orders ADD COLUMN store_enc TEXT;                           -- 取貨門市 {"id":"店號","name":"門市名稱","address":"門市地址"} 的密文
