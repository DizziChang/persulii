# 官網購物車與訂單

客人流程：商品頁「加入購物車」→ `/cart` → `/checkout`（卡片的「立即購買」直接到 `/checkout`） → `/order-complete`（顯示匯款帳號）。
付款方式目前只有銀行轉帳；綠界審核通過後再串信用卡。

| 要做的事 | 位置 |
| --- | --- |
| 改售價、組合內容 | CMS →「組合售價」（`content/products.json` 的 `homeBundles`），首頁、商品頁、購物車一起更新 |
| 看訂單、標示收款與出貨 | `https://persulii.com.tw/admin/orders/`（Cloudflare Access email 驗證碼登入） |
| 改匯款帳號 | 重新執行下方步驟 2 |
| 改胺立曼的品名、售價、內容、預計出貨日 | `scripts/shop-catalog.mjs` 的 `OTHER_ITEMS`（沒有進 CMS），產品頁與購物車一起更新 |
| 新增組合 | CMS 新增時填一個新的商品代碼，並在 `scripts/shop-catalog.mjs` 補縮圖；缺少時建置會失敗，網站維持舊版 |

預購（胺立曼）和其他商品同一筆訂單時分開寄：其他商品收款後先寄，預購到貨後再寄，兩件都寄出後才在後台按「標示已出貨」。

## 第一次上線（要在合併到 master 之前完成 1、2）

1. 建立訂單資料表（只新增 `shop_` 開頭的兩張表，不動會員資料）：
   `npx wrangler d1 migrations apply persulii-members --remote`
2. 設定匯款帳戶（repo 是公開的，帳號不可寫進程式或這份文件）：
   `npx wrangler secret put BANK_TRANSFER_INFO`
   貼上一行 JSON：`{"bank":"銀行與分行","code":"銀行代號","account":"帳號","holder":"戶名"}`
   沒設定也能下單，但完成頁會改成請客人洽官方 LINE 取得帳號。
3. 網站負責人把 `dev` 合併到 `master`。
4. 在正式網站下一筆測試訂單，確認：完成頁帳號正確、官方信箱收到「官網新訂單」通知、後台看得到訂單。測完在後台取消。
5. 回覆綠界重新審核。

加密個資用的 `PII_KEY` 已在 Cloudflare，請勿更換：換掉後舊訂單的姓名、電話、地址會無法解讀。

## 本機測試

`.dev.vars` 需要 `PII_KEY`、`DEV_AUTH=1`、`BANK_TRANSFER_INFO`，第一次先執行
`npx wrangler d1 migrations apply persulii-members --local`，再開 `npx wrangler dev`。
本機不寄通知信。Netlify 的 dev 預覽站沒有 Worker，只能看畫面，不能送出訂單。
