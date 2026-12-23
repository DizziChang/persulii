# 官網購物車與訂單

客人流程：商品頁「加入購物車」→ `/cart` → `/checkout`（卡片的「立即購買」直接到 `/checkout`） → `/order-complete`（顯示匯款帳號）。
付款方式目前只有銀行轉帳；綠界審核通過後再串信用卡。

網站沒有內容後台（2026-12-23 移除 CMS）。內容都在 `content/` 的 JSON 檔，在 `dev` 修改並推送，測試網址確認後再由網站負責人合併到 `master`。

| 要做的事 | 位置 |
| --- | --- |
| 改售價、組合內容 | `content/products.json` 的 `homeBundles`，首頁、商品頁、購物車一起更新。V+S 在 V、S 兩款產品底下各有一筆，要一起改，不一致時建置會失敗 |
| 看訂單、標示收款與出貨 | `https://persulii.com.tw/admin/orders/`（Cloudflare Access email 驗證碼登入） |
| 改匯款帳號 | 重新執行下方步驟 2 |
| 改胺立曼的品名、售價、內容、預計出貨日 | `scripts/shop-catalog.mjs` 的 `OTHER_ITEMS`，產品頁與購物車一起更新 |
| 開關宅配、7-ELEVEN、全家、萊爾富取貨 | `content/settings-shipping.json`（`true` 開、`false` 關，至少要開一種） |
| 改綠界的物流類型（C2C／B2C）、超商金額上限 | `scripts/shop-catalog.mjs` 的 `SHIPPING` |
| 新增組合 | 在 `homeBundles` 新增一筆並填新的商品代碼（`sku`），再到 `scripts/shop-catalog.mjs` 補縮圖；缺少時建置會失敗，網站維持舊版 |

預購（胺立曼）和其他商品同一筆訂單時分開寄：其他商品收款後先寄，預購到貨後再寄，兩件都寄出後才在後台按「標示已出貨」。

## 超商取貨

客人選超商後按「選擇門市」，在同一個視窗開啟該超商的電子地圖（綠界提供，https://developers.ecpay.com.tw/8795/ ），
選好後自動回到結帳頁，已填的資料會保留。程式在 `worker/api/shipping.js`。

| 網址 | 沒填特店編號 | 已填特店編號 |
| --- | --- | --- |
| 正式網站 | 不出現超商取貨，只有宅配 | 開啟真正的門市地圖 |
| `dev` 測試網址、本機 | 綠界測試環境：沒有地圖，固定帶回一間測試門市 | 開啟真正的門市地圖 |

開放步驟：

1. 在綠界申請物流服務，開通 7-ELEVEN、全家、萊爾富的「C2C 店到店」。若申請的是 B2C 大宗寄倉，要先改 `scripts/shop-catalog.mjs` 的 `cvsType`。
2. 在 `dev` 的 `content/settings-shipping.json` 填入綠界特店編號（`ecpay_merchant_id`）並推送。沒開通的超商改成 `false`，否則客人按下去會看到綠界的錯誤頁。
3. 在 `dev` 測試網址把每一家都實際選一次門市。
4. `dev` 合併到 `master` 時，編號會一起帶上正式網站，不用重新設定。之後要開關某一家超商，同樣改這個檔案，先在 `dev` 確認。

運費一律免費。超商取貨的訂單總額上限 NT$ 20,000，超過時結帳頁只能選宅配。
收件人姓名依綠界規定限中文 2～5 字或英文 4～10 字，不可有數字與符號。

後台的訂單會顯示門市名稱、店號與地址，寄件單目前是人工建立。之後可以串綠界「門市訂單建立」自動產生（https://developers.ecpay.com.tw/8809/ ）：
需要 HashKey 與 HashIV（只能放 Cloudflare secret），店號對應 `ReceiverStoreID`。

## 第一次上線（要在合併到 master 之前完成 1、2）

1. 建立訂單資料表（只動 `shop_` 開頭的兩張表，不動會員資料）：
   `npx wrangler d1 migrations apply persulii-members --remote`
   2026-12-22 已建立資料表，2026-12-23 已加上配送方式的欄位（`0003_shop_shipping.sql`）。之後 `migrations/` 有新檔案時，要在推送 `dev` 之前再執行一次，否則無法下單。
2. 設定匯款帳戶（repo 是公開的，帳號不可寫進程式或這份文件）：
   `npx wrangler versions secret put BANK_TRANSFER_INFO`
   貼上一行 JSON：`{"bank":"銀行與分行","code":"銀行代號","account":"帳號","holder":"戶名"}`
   這個指令只建立新版本，不會更新正式網站；設定後要再推一次 `dev`，測試網址才會顯示帳號。
   不要改用 `wrangler secret put` 或接著執行 `wrangler versions deploy`：最新版本是還沒上線的 `dev`，會被一起發佈。
   沒設定也能下單，但完成頁會改成請客人洽官方 LINE 取得帳號。
3. 網站負責人把 `dev` 合併到 `master`。
4. 清掉 `dev` 測試網址留下的訂單（和正式網站共用同一個資料庫），再在正式網站下一筆測試訂單，確認：完成頁帳號正確、官方信箱收到「官網新訂單」通知、後台看得到訂單。測完在後台取消。
5. 回覆綠界重新審核。

加密個資用的 `PII_KEY` 已在 Cloudflare，請勿更換：換掉後舊訂單的姓名、電話、地址會無法解讀。

## 本機測試

`.dev.vars` 需要 `PII_KEY`、`DEV_AUTH=1`、`BANK_TRANSFER_INFO`，第一次先執行
`npx wrangler d1 migrations apply persulii-members --local`，再開 `npx wrangler dev`。
本機不寄通知信。

`dev` 推送後的測試網址是 https://dev-persulii.dizzistasks.workers.dev ，可以下單，會寄通知信，訂單寫進正式資料庫；
訂單後台只能從正式網址登入。Netlify 的 dev 預覽站沒有 Worker，只能看畫面，不能送出訂單。
