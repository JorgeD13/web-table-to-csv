export default defineBackground(() => {
  browser.runtime.onInstalled.addListener(() => {
    console.info('Tabula lista para extraer datos visibles.');
  });

  browser.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message?.type !== 'TABULA_CAPTURE_TAB') return;

    const windowId = sender.tab?.windowId;
    browser.tabs
      .captureVisibleTab(windowId, { format: 'png' })
      .then((dataUrl) => sendResponse({ dataUrl }))
      .catch((error: unknown) =>
        sendResponse({
          error: error instanceof Error ? error.message : 'No se pudo capturar la pestaña.',
        }),
      );
    return true;
  });
});
