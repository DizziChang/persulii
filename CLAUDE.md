# CLAUDE.md

## 分支規則（必須遵守）

- 所有修改的 PR 都指向 `dev`，不可以指向或推到 `master`。
- `master` 是正式網站的版本，只有網站負責人能決定什麼時候從 `dev` 合併上去。
- GitHub 的預設分支是 `master`，開 PR 時要記得手動把 base 設成 `dev`。
- 開始工作前，先把最新的 `dev` 合併進目前的工作分支，避免改到舊版本。

## 網站部署注意

- `assets.directory` 是 repo 根目錄，所有檔案預設都會公開。不該對外的檔案（草稿、規劃文件）要加進 `.assetsignore`。
- 改了 CSS／JS 之後要執行 `node scripts/stamp-assets.mjs` 更新快取版本號。
