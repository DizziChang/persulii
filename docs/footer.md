# 靜態頁尾維護

公司名稱、統編、地址、電話與 Email 統一維護在 `content/settings-footer.json`，
直接改這個檔案。版型只維護 `html/footer.html`。
不要手動修改各頁已產生的頁尾，也不要重新改成由瀏覽器下載 JSON 才顯示。

修改內容、版型或新增頁面後，執行：

```sh
node scripts/build-pages.mjs
node scripts/stamp-assets.mjs
node scripts/check-footer.mjs
```

`build-pages.mjs` 自動掃描所有公開 HTML（包含子目錄），寫入同一份完整頁尾。
新增頁面需要提供 `<div id="site-footer"></div>` 作為建置位置；忘記加會直接建置失敗。
訂單後台、內部版型與獨立的舊版敬請期待頁不在銷售頁檢查範圍。

建置會拒絕空白的必填欄位、錯誤的統編／電話／Email 格式，以及版型遺漏公司欄位。
`stamp-assets.mjs` 會再次核對每頁 HTML 是否與 `content/settings-footer.json` 及版型一致。
`wrangler.jsonc` 的 `build.command` 讓手動部署也執行相同流程；GitHub Actions
在對 dev／master 的 PR 與 push 時執行測試及建置。正式分支的合併仍由網站負責人決定。
若需要禁止跳過 PR 檢查，需另在 GitHub 分支保護設定將 `check-site` 設為必要檢查。

部署後，再對公開網址驗證一次 HTTP 原始 HTML（全程不執行網頁 JavaScript）：

```sh
node scripts/check-footer.mjs --url https://persulii.com.tw
```

此檢查逐頁核對完整頁尾，任何 HTTP 錯誤、空白頁尾或資料與此版本不一致都會失敗。
務必在同一部署版本的 checkout 執行，避免拿 dev 版型與尚未更新的正式站比較。
這能驗證公司資訊的呈現；綠界審核結果仍需以實際審核為準。
