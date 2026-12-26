# Tabula

Extensión de Chrome (Manifest V3) que detecta tablas HTML, grids visuales y listados repetitivos, y los exporta a CSV, TSV o Excel.

## Desarrollo

```bash
npm install
npm run dev
```

WXT abre un Chromium con la extensión cargada. La carpeta de salida para carga manual es `.output/chrome-mv3`.

## Carga manual en Chrome

1. `npm run build`
2. Abre `chrome://extensions`
3. Activa **Modo de desarrollador**
4. **Cargar descomprimida** → elige `.output/chrome-mv3`
5. Abre una página web y pulsa el icono de Tabula

## Páginas de prueba locales

Las fixtures viven en `html-pruebas/` (ignorada por git).

```bash
npm run serve:pruebas
```

Luego abre `http://localhost:4173`.

Si prefieres abrir un `.html` con `file://`, activa **Permitir acceso a URL de archivo** en la ficha de la extensión.

## Canvas

En `http://localhost:4173/09-canvas` Tabula prueba, en este orden, el espejo de accesibilidad, el texto de las llamadas de dibujo y el OCR. Si abres la extensión después de que el canvas ya se pintó, puede mostrar una lectura aproximada y el aviso **Por favor recarga la página** con el botón **Recargar página**. Tras recargar, debería leer el texto exacto.

Si el canvas no tiene texto reconstruible, como en `09b-canvas-sin-texto`, aparece el mismo aviso de recarga.

## Avisar de una página que no se leyó

En el popup, el enlace **Esta página no se leyó bien** abre un [formulario de Google](https://docs.google.com/forms/d/e/1FAIpQLSdcoC6G66v1KlAPfEN7iyz1stzhc4rOf0QG3nmgsB4AjIlJrQ/viewform). Tabula no envía nada sola: precarga la URL sin query ni hash, el tipo de fallo y la versión, y el usuario confirma el envío. Hay un aviso por página y día, guardado solo en este navegador.

## Scripts

- `npm run dev` — modo desarrollo con recarga
- `npm run build` — build de producción
- `npm run compile` — comprobación de TypeScript
- `npm run serve:pruebas` — servidor estático de las fixtures
