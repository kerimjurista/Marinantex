const { chromium } = require(process.cwd() + '/node_modules/playwright'),
  assert = require('node:assert/strict');
(async () => {
  const b = await chromium.launch();
  try {
    for (const width of [390, 1366]) {
      const p = await b.newPage({ baseURL: 'http://127.0.0.1:3197', viewport: { width, height: 844 } });
      p.setDefaultTimeout(9000);
      const faults = [];
      p.on('pageerror', (e) => faults.push(e.message.slice(0, 120)));
      await p.route(/https?:\/\/([^/]+\.)?(googleapis|google|gstatic|googleusercontent)\.com\//, (r) =>
        r.abort(),
      );
      await p.goto('/');
      await p.getByText('Tümünü Reddet').click();
      const ready = async () => {
        await p.waitForResponse((res) => res.url().includes('/api/visitor/noblerai') && res.status() === 200);
        await p.waitForTimeout(350);
      };
      const ai = '/tools/hukuk-ai';
      const dialog = p.locator('dialog[open][aria-labelledby=permission-title]');
      const accept = p.getByText('Kabul et ve devam et');
      await p.goto(ai);
      await accept.waitFor();
      await dialog.getByText('Vazgeç').click();
      await p.waitForURL('**/dashboard');
      await p.goto(ai);
      await accept.waitFor();
      assert(!(await dialog.getByRole('checkbox').isChecked()));
      await accept.click();
      for (const choice of [false, true, false]) {
        await Promise.all([ready(), p.reload()]);
        assert.equal(await dialog.count(), 0);
        await p.getByText('Veri tercihleri').click();
        assert.equal(await dialog.getByRole('checkbox').isChecked(), choice);
        await dialog.getByRole('checkbox').setChecked(!choice);
        await accept.click();
      }
      await p.goto('/dashboard/tasks');
      await p.getByText('+ Görev Ekle').click();
      const title = 'Kesinti denemesi ' + width;
      await p.getByPlaceholder('Örn. Dilekçeyi kontrol et').fill(title);
      await p.getByText('Görevi kaydet').click();
      await p.reload();
      await p.getByText(title, { exact: true }).first().waitFor();
      await Promise.all([ready(), p.goto(ai)]);
      assert.equal(await dialog.count(), 0);
      if (width === 390) {
        const response = await p.request.post('/api/visitor/noblerai', { data: { action: 'list' } });
        const before = (await response.json()).used;
        const result = await p.request.post('/api/visitor/noblerai', {
          data: {
            action: 'ask',
            question: 'Sözleşme nedir?',
            mode: 'Hukuki soru sor',
            backup: true,
            anonymous: true,
          },
        });
        const after = (
          await (await p.request.post('/api/visitor/noblerai', { data: { action: 'list' } })).json()
        ).used;
        console.log('Google blocked / AI status', result.status(), 'counter', before, after);
        if (result.status() === 503) {
          assert.equal(before, after);
          console.error('Yedek yapay zekâ yanıt vermedi. Soru hakkı korundu.');
          process.exitCode = 1;
        } else {
          assert.equal(result.status(), 200);
          const content = await result.text();
          assert.match(content, /"state":"done"/);
          assert.match(content, /"token":"[^"]+/);
          assert.equal(after, before + 1);
        }
      }
      console.log(width, 'cancel, consent, backup on/off, 3 reloads, return navigation and saved task OK');
      assert.deepEqual(faults, []);
      await p.close();
    }
  } finally {
    await b.close();
  }
})();
