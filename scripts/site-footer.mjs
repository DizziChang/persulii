/* 共用靜態頁尾：所有頁面都從同一份 content/settings-footer.json 與 HTML 版型產生。 */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';

const REQUIRED = ['company', 'tax_id', 'address', 'phone', 'email'];
const SKIP_DIRS = new Set(['admin', 'html', 'scripts', 'worker', 'node_modules']);
// 獨立的舊版敬請期待頁沒有銷售內容，也不使用共用頁尾。
const EXEMPT_PAGES = new Set(['coming-soon.html']);
const FOOTER_SLOT = /<div id="site-footer">\s*(?:<footer\b[^>]*>[\s\S]*?<\/footer>\s*)?<\/div>/g;

function escapeHTML(value) {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

export function renderFooter(root) {
  const { footer } = JSON.parse(readFileSync(join(root, 'content/settings-footer.json'), 'utf8'));
  for (const key of REQUIRED) {
    if (typeof footer?.[key] !== 'string' || !footer[key].trim()) {
      throw new Error('頁尾必填資料缺漏：footer.' + key);
    }
  }
  if (!/^\d{8}$/.test(footer.tax_id)) throw new Error('頁尾統一編號必須是 8 碼數字');
  if (!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(footer.email)) throw new Error('頁尾 Email 格式不正確');
  if (!/^[+\d][\d() -]{6,}$/.test(footer.phone)) throw new Error('頁尾電話格式不正確');

  const template = readFileSync(join(root, 'html/footer.html'), 'utf8')
    .replace(/<!--[\s\S]*?-->/g, '').trim();
  // 防止未來改版刪掉欄位，導致「產生器和檢查器都認為空白版型正確」。
  const visibleTemplate = template.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '').replace(/<[^>]*>/g, '');
  for (const key of REQUIRED) {
    if (!visibleTemplate.includes('{{' + key + '}}')) {
      throw new Error('頁尾版型缺少可見欄位：' + key);
    }
  }

  return template.replace(/\{\{([a-z_.]+)\}\}/g, (_, key) => {
    const value = key.split('.').reduce((obj, part) => obj?.[part], footer);
    if (typeof value !== 'string' || !value.trim()) throw new Error('頁尾版型資料缺漏：footer.' + key);
    if (key.startsWith('social.') && !/^https:\/\//.test(value)) {
      throw new Error('頁尾社群連結必須使用 HTTPS：' + key);
    }
    return escapeHTML(value);
  });
}

export function publicPages(root, dir = root) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (entry.name.startsWith('.') || SKIP_DIRS.has(entry.name)) return [];
    const file = join(dir, entry.name);
    if (entry.isDirectory()) return publicPages(root, file);
    return entry.name.endsWith('.html') && !EXEMPT_PAGES.has(relative(root, file)) ? [file] : [];
  }).sort();
}

function footerSlot(html, name) {
  const matches = [...html.matchAll(FOOTER_SLOT)];
  const ids = html.match(/\bid\s*=\s*["']site-footer["']/g) || [];
  if (matches.length !== 1 || ids.length !== 1) {
    throw new Error(name + ' 必須有且只有一個 <div id="site-footer"> 頁尾位置');
  }
  return matches[0][0];
}

export function checkFooterHTML(html, footer, name) {
  // 不接受藏在 JSON-LD、註解、noscript 或 template 中的假頁尾。
  const visibleHTML = html.replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<(script|style|template|noscript)\b[^>]*>[\s\S]*?<\/\1>/gi, '');
  if (footerSlot(visibleHTML, name) !== '<div id="site-footer">\n' + footer + '\n</div>') {
    throw new Error(name + ' 缺少最新的靜態頁尾，請執行 node scripts/build-pages.mjs');
  }
}

export function checkFooters(root) {
  const footer = renderFooter(root);
  const pages = publicPages(root);
  if (!pages.length) throw new Error('找不到需要檢查的公開 HTML 頁面');
  for (const file of pages) checkFooterHTML(readFileSync(file, 'utf8'), footer, relative(root, file));
  return pages.length;
}

export function writeFooters(root) {
  const footer = renderFooter(root);
  const pages = publicPages(root);
  for (const file of pages) {
    const html = readFileSync(file, 'utf8');
    footerSlot(html, relative(root, file));
    const out = html.replace(FOOTER_SLOT, () => '<div id="site-footer">\n' + footer + '\n</div>');
    if (out !== html) writeFileSync(file, out);
  }
  return checkFooters(root);
}
