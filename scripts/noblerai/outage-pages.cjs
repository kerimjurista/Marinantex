const { chromium } = require(process.cwd() + '/node_modules/playwright'),
  assert = require('node:assert/strict');
(async () => {
  const b = await chromium.launch();
  try {
    const p = await b.newPage({ baseURL: 'http://127.0.0.1:3197', viewport: { width: 390, height: 844 } });
    p.setDefaultTimeout(10000);
    const faults = [];
    p.on('pageerror', (e) => faults.push(e.message.slice(0, 120)));
    await p.route(/https?:\/\/([^/]+\.)?(googleapis|google|gstatic|googleusercontent)\.com\//, (r) =>
      r.abort(),
    );
    for (const path of [
      '/',
      '/login',
      '/dashboard',
      '/dashboard/tasks',
      '/dashboard/calendar',
      '/tools/hukuk-ai',
      '/dashboard/news',
    ]) {
      const res = await p.goto(path);
      assert.equal(res.status(), 200);
      assert.equal(new URL(p.url()).pathname, path);
      await p.waitForTimeout(400);
      if (path === '/') {
        await p.getByText('Tümünü Reddet').click();
        const fonts = await p.evaluate(async () =>
          Promise.all(
            ['Inter', 'Manrope', 'Source Serif 4'].map(
              async (n) => (await document.fonts.load('16px "' + n + '"', 'İşğöÇ')).length,
            ),
          ),
        );
        assert(fonts.every((n) => n > 0));
        console.log('local fonts loaded', fonts);
      }
      if (path === '/login') {
        await p.getByText('Üye olmadan devam et').waitFor();
        await p.getByText('E-posta bağlantısı', { exact: true }).click();
        await p.getByText('Giriş bağlantısı gönder').waitFor();
      }
      if (path === '/dashboard/tasks') await p.getByText('+ Görev Ekle').waitFor();
      if (path === '/tools/hukuk-ai') {
        await p.getByText('Kabul et ve devam et').click();
        await p.getByLabel('PDF oluştur').click();
        await p.getByLabel('PDF metni').fill('Türkçe belge');
        const pdf = p.waitForEvent('download');
        await p.getByText('PDF indir').click();
        assert(!(await (await pdf).failure()));
      }
      if (path === '/dashboard/news') await p.getByLabel('Resmî haber kaynakları').waitFor();
      console.log(path, 'ok');
    }
    assert.deepEqual(faults, []);
  } finally {
    await b.close();
  }
})();
