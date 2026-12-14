#!/usr/bin/env node
/* 檢查實體檔案；--url 可在部署後逐頁驗證 HTTP 回應，不執行 JavaScript。 */
import { relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkFooterHTML, checkFooters, publicPages, renderFooter } from './site-footer.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
try {
  const args = process.argv.slice(2);
  if (!args.length) {
    console.log('  ✓ ' + checkFooters(ROOT) + ' 個公開頁面的原始 HTML 都有完整且一致的靜態頁尾');
  } else if (args.length === 2 && args[0] === '--url') {
    const base = new URL(args[1]);
    const footer = renderFooter(ROOT);
    for (const file of publicPages(ROOT)) {
      const path = relative(ROOT, file).split('\\').join('/').replace(/index\.html$/, '').replace(/\.html$/, '');
      const url = new URL('/' + path, base);
      const response = await fetch(url, { signal: AbortSignal.timeout(15000), headers: { 'User-Agent': 'Mozilla/5.0 (per-sulii footer check)' } });
      if (!response.ok) throw new Error(url + ' 回應 HTTP ' + response.status);
      checkFooterHTML(await response.text(), footer, url.toString());
      console.log('  ✓ ' + url);
    }
  } else {
    throw new Error('用法：node scripts/check-footer.mjs [--url https://persulii.com.tw]');
  }
} catch (error) {
  console.error('頁尾檢查失敗：' + error.message);
  process.exitCode = 1;
}
