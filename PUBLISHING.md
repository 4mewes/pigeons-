# Chrome Web Store Packaging

## Build and validate

Run the complete local packaging workflow:

```sh
npm run prepare:store
```

The individual commands are:

```sh
npm run build
npm run validate:extension
npm run zip:extension
```

The unpacked extension is created at `dist/extension`.

## Test locally

1. Open `chrome://extensions` in Chrome.
2. Enable **Developer mode**.
3. Click **Load unpacked** and select `dist/extension`.
4. Open an HTTP or HTTPS page and confirm pigeons appear.
5. Open the extension popup and test population, renderer, zones, and the extension-enabled toggle.
6. Click pages to confirm bread crumbs appear and pigeons interact with them.

Chrome GUI testing is still required because the CLI checks cannot execute the extension inside Chrome.

## Upload package

The final upload package is:

`release/pigeons-1.0.zip`

Upload that ZIP in the Chrome Web Store Developer Dashboard. Its `manifest.json` is located directly at the ZIP root.
