import assert from 'node:assert/strict';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';
import test from 'node:test';
import { checkFooterHTML, checkFooters, renderFooter, writeFooters } from './site-footer.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const settings = JSON.parse(readFileSync(join(ROOT, 'content/settings-footer.json'), 'utf8'));
const page = '<!doctype html><html><body><main>商品</main><div id="site-footer"></div></body></html>';

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'persulii-footer-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const write = (path, content) => {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), content);
  };
  write('content/settings-footer.json', JSON.stringify(settings));
  write('html/footer.html', readFileSync(join(ROOT, 'html/footer.html'), 'utf8'));
  write('index.html', page);
  write('products/new-product.html', page);
  return { root, write };
}

test('所有公開頁面（包括新增的子目錄頁面）原始 HTML 都含公司資料，重複建置不會增加頁尾', (t) => {
  const { root, write } = fixture(t);
  write('admin/orders/index.html', '<html>訂單後台</html>');
  write('coming-soon.html', '<html>敬請期待</html>');
  assert.equal(writeFooters(root), 2);
  const first = readFileSync(join(root, 'products/new-product.html'), 'utf8');
  for (const key of ['company', 'tax_id', 'address', 'phone', 'email']) {
    assert.ok(first.includes(settings.footer[key]));
  }
  assert.equal(writeFooters(root), 2);
  assert.equal(readFileSync(join(root, 'products/new-product.html'), 'utf8'), first);
  assert.equal((first.match(/<footer\b/g) || []).length, 1);
  write('new-page.html', page);
  assert.equal(writeFooters(root), 3);
});

test('新頁面忘記頁尾位置會阻止建置，不能默默略過', (t) => {
  const { root, write } = fixture(t);
  write('products/forgotten.html', '<html><body>新商品</body></html>');
  assert.throws(() => writeFooters(root), /products\/forgotten.html.*頁尾位置/);
});

test('頁尾資料變更後舊頁尾無法通過檢查，重新建置會更新所有頁面', (t) => {
  const { root, write } = fixture(t);
  writeFooters(root);
  const changed = structuredClone(settings);
  changed.footer.email = 'new-contact@example.com';
  write('content/settings-footer.json', JSON.stringify(changed));
  assert.throws(() => checkFooters(root), /最新的靜態頁尾/);
  writeFooters(root);
  assert.equal(checkFooters(root), 2);
  assert.ok(readFileSync(join(root, 'products/new-product.html'), 'utf8').includes(changed.footer.email));
});

test('空白必填欄位與錯誤格式會阻止建置', (t) => {
  const { root, write } = fixture(t);
  for (const key of ['company', 'tax_id', 'address', 'phone', 'email']) {
    const changed = structuredClone(settings);
    changed.footer[key] = ' ';
    write('content/settings-footer.json', JSON.stringify(changed));
    assert.throws(() => writeFooters(root), new RegExp('footer\\.' + key));
  }
  for (const [key, value] of [['tax_id', '123'], ['email', 'invalid-email'], ['phone', 'call me']]) {
    const changed = structuredClone(settings);
    changed.footer[key] = value;
    write('content/settings-footer.json', JSON.stringify(changed));
    assert.throws(() => writeFooters(root), /統一編號|Email|電話/);
  }
});

test('版型改版刪掉公司欄位或只放在屬性內會阻止建置', (t) => {
  const { root, write } = fixture(t);
  const original = readFileSync(join(root, 'html/footer.html'), 'utf8');
  write('html/footer.html', original.replace('{{email}}', ''));
  assert.throws(() => writeFooters(root), /缺少可見欄位：email/);
  write('html/footer.html', original.replace('{{email}}', '<span data-email="{{email}}"></span>'));
  assert.throws(() => writeFooters(root), /缺少可見欄位：email/);
});

test('頁尾資料的特殊字元會正確跳脫，不會改變 HTML 結構', (t) => {
  const { root, write } = fixture(t);
  const changed = structuredClone(settings);
  changed.footer.company = '公司 & <品牌> "名稱"';
  write('content/settings-footer.json', JSON.stringify(changed));
  writeFooters(root);
  const html = readFileSync(join(root, 'index.html'), 'utf8');
  assert.ok(html.includes('公司 &amp; &lt;品牌&gt; &quot;名稱&quot;'));
  assert.equal(checkFooters(root), 2);
});

test('空白、重複、過期或藏在註解與 script 裡的頁尾均無法通過檢查', (t) => {
  const { root } = fixture(t);
  const footer = renderFooter(root);
  const valid = '<div id="site-footer">\n' + footer + '\n</div>';
  for (const invalid of [
    page, valid + valid, valid.replace(settings.footer.tax_id, '00000000'),
    '<!--' + valid + '-->', '<script type="application/ld+json">' + valid + '</script>',
    '<template>' + valid + '</template>', valid.replace('<div id="site-footer">', '<div id="site-footer" hidden>')
  ]) {
    assert.throws(() => checkFooterHTML(invalid, footer, '商品頁'));
  }
  assert.doesNotThrow(() => checkFooterHTML(page.replace('<div id="site-footer"></div>', valid), footer, '商品頁'));
});

test('部署流程的快取更新指令會在頁尾過期時回傳失敗', (t) => {
  const { root } = fixture(t);
  mkdirSync(join(root, 'scripts'));
  for (const file of ['stamp-assets.mjs', 'site-footer.mjs']) {
    cpSync(join(ROOT, 'scripts', file), join(root, 'scripts', file));
  }
  const result = spawnSync(process.execPath, ['scripts/stamp-assets.mjs'], { cwd: root, encoding: 'utf8' });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /缺少最新的靜態頁尾/);
});

test('瀏覽器執行元件程式時保留靜態頁尾，不因 JSON 下載失敗而消失', (t) => {
  const { root } = fixture(t);
  const footer = { innerHTML: renderFooter(root) };
  const before = footer.innerHTML;
  const context = {
    document: {
      readyState: 'complete', body: { dataset: { page: 'products' } },
      getElementById: (id) => id === 'site-footer' ? footer : null,
      querySelector: () => null, querySelectorAll: () => []
    },
    fetch: () => { throw new Error('Network unavailable'); }
  };
  assert.doesNotThrow(() => runInNewContext(readFileSync(join(ROOT, 'js/components.js'), 'utf8'), context));
  assert.equal(footer.innerHTML, before);
});
