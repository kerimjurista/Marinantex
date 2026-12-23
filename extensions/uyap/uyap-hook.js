// UYAP sayfasının kendi evrak listesi yanıtını okur. Yeni istek göndermez, sayfayı değiştirmez.
(() => {
  const LIST = /\/list_dosya_evraklar\.ajx/;

  function report(url, body, text) {
    if (!LIST.test(String(url)) || typeof text !== 'string') return;
    try {
      const request = JSON.parse(body);
      window.postMessage({ source: 'lexlieu-uyap-list', dosyaId: request.dosyaId, page: request.pageNumber, data: JSON.parse(text) }, location.origin);
    } catch {
      // Beklenmeyen biçim: portal normal çalışmaya devam eder.
    }
  }

  const { open, send } = XMLHttpRequest.prototype;
  XMLHttpRequest.prototype.open = function (method, url, ...rest) {
    this.lexlieuUrl = url;
    return open.call(this, method, url, ...rest);
  };
  XMLHttpRequest.prototype.send = function (body) {
    if (LIST.test(String(this.lexlieuUrl))) {
      this.addEventListener('load', () => {
        const text = this.responseType === 'json' ? JSON.stringify(this.response) : ['', 'text'].includes(this.responseType) ? this.responseText : null;
        report(this.lexlieuUrl, body, text);
      });
    }
    return send.call(this, body);
  };

  const originalFetch = window.fetch;
  window.fetch = async function (input, init) {
    const response = await originalFetch.call(this, input, init);
    const url = input instanceof Request ? input.url : input;
    if (LIST.test(String(url))) {
      response.clone().text().then((text) => report(url, init?.body, text), () => {});
    }
    return response;
  };
})();
