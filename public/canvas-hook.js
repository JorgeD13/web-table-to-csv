(() => {
  if (window.__tabulaCanvasHookInstalled) return;
  window.__tabulaCanvasHookInstalled = true;

  const records = [];
  const proto = CanvasRenderingContext2D.prototype;

  function remember(ctx, text, x, y) {
    if (text == null || text === '') return;
    const canvas = ctx && ctx.canvas;
    if (!canvas) return;
    records.push({
      canvas,
      text: String(text),
      x: Number(x) || 0,
      y: Number(y) || 0,
    });
  }

  const originalFillText = proto.fillText;
  proto.fillText = function fillText(text, x, y, maxWidth) {
    remember(this, text, x, y);
    return originalFillText.apply(this, arguments);
  };

  const originalStrokeText = proto.strokeText;
  proto.strokeText = function strokeText(text, x, y, maxWidth) {
    remember(this, text, x, y);
    return originalStrokeText.apply(this, arguments);
  };

  window.addEventListener('message', (event) => {
    if (event.source !== window) return;
    const data = event.data;
    if (!data || data.source !== 'tabula-isolated' || data.type !== 'TABULA_CANVAS_QUERY') {
      return;
    }

    const canvases = Array.from(document.querySelectorAll('canvas'));
    const payload = records
      .map((item) => ({
        canvasIndex: canvases.indexOf(item.canvas),
        text: item.text,
        x: item.x,
        y: item.y,
      }))
      .filter((item) => item.canvasIndex >= 0);

    window.postMessage(
      {
        source: 'tabula-main',
        type: 'TABULA_CANVAS_RESULT',
        hooked: true,
        records: payload,
      },
      '*',
    );
  });
})();
