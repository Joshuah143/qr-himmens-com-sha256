# qr.himmens.com

**QR Codes should be free.**

A browser-based generator for static QR codes. Enter a URL, text, Wi-Fi credentials or a contact. Download a PNG or SVG, or copy a PNG to the clipboard. The image contains the payload itself. A printed code does not depend on this site staying online.

This project is [open source on GitHub](https://github.com/Joshuah143/qr-himmens-com) under the [MIT license](LICENSE). Vendored libraries and fonts retain their own licenses.

## Development

Use Node.js 22.18 or a newer supported release and npm. The lockfile pins the build tools. The application has no runtime package or CDN dependencies.

```sh
npm ci
npm run dev
```

Edit [why-i-made-this.txt](why-i-made-this.txt) to change the personal note. Leave a blank line between paragraphs. Saving the file refreshes the development page. The build includes the text in all three pages.

- `npm run check` checks strict TypeScript.
- `npm run build` checks types and builds the static site.
- `npm run preview` serves the production build locally.
- `npm test` builds and runs the Node tests.
- `npm run test:browser` runs the production assets in headless Chrome. Set `CHROME_BIN` to an alternative Chromium executable if needed.
- `npm run test:browser -- --prepare` prepares the same browser suite for interactive use. Open the printed local URL and look for “All checks passed”.

Use `npm run preview` to view the production build over HTTP. Opening `dist/index.html` directly from disk can prevent the browser from checking asset integrity. The disk-based test frame uses data URLs for the same JavaScript and CSS bytes. It first tries a deliberately incorrect script hash, then checks that the correct build runs. The first load should produce an integrity error in the developer console.

The browser tests capture the actual download blobs before they reach the file picker. They rasterize both formats, check black and white pixels and the quiet zone, and independently decode the image with jsQR. They cover Unicode, long URLs, capacity boundaries, escaped fields, keyboard focus, narrow screens and network activity. A test double verifies the image given to the clipboard API without changing the system clipboard. Real clipboard access depends on browser support, permission and a secure context.

## How it works

The initial HTML contains the form, headings, links and FAQ. Vite renders three entry points from the same template. Each URL has its own title, description, canonical URL and selected tool. Changing tabs updates the current page without fetching another document.

| URL | Initial tool |
| --- | --- |
| `/` | URL, with a plain text tab |
| `/wifi` | Wi-Fi |
| `/vcard` | Contact details |

- [ISO/IEC 18004:2024](https://www.iso.org/standard/83389.html) is the technical reference. The generator uses standard QR Code Model 2, versions 1–40. The smallest fitting version is selected at the requested error correction level (L, M, Q or H). M is the default.
- `src/content.ts` validates HTTP(S) addresses without normalizing them, escapes Wi-Fi fields and formats vCard 3.0 records with UTF-8-safe folding. The text tab preserves whitespace and accepts non-web payloads.
- `src/qr.ts` uses numeric or alphanumeric segments where possible and UTF-8 bytes with ECI 26 for non-ASCII text. PNG, SVG and the preview share a single vector path. Every edge has at least four white modules. PNG uses whole pixels per module.
- `src/main.ts` handles input, keyboard navigation, preview and export. `src/pages.ts` holds route metadata.

### Privacy

The site sends no payloads to a server, writes no browser storage and does not add analytics, shortened links or redirects. Only fixed tool paths and anchors enter browser history. Generation, tab changes and exports work after the initial page load with the network disabled. The production headers disallow outbound script connections. Development mode uses Vite’s live reload connection.

An image or clipboard copy contains the data in readable form. Anyone with the QR code can recover it, including a Wi-Fi password. A static code has no expiry, but a linked website can change, redirect or disappear. Test a real print at the intended size with the scanners that will use it.

## Verify a release

The footer shows the first 12 hexadecimal digits of the SHA-256 hash of the production JavaScript file. Follow it for the full checksums of the script, HTML, styles, font and other release files. This fingerprint identifies the generator. It never includes the contents of a QR code.

The HTML also uses [Subresource Integrity](https://developer.mozilla.org/en-US/docs/Web/Security/Defenses/Subresource_Integrity) for the script and stylesheet. A browser can reject altered assets when the HTML is intact. Anyone able to change the HTML could also change the displayed hash. For an independent check, use the [checksum file](SHA256SUMS.txt) from a trusted GitHub commit.

From a clean checkout of that commit, run these commands with the locked dependencies. The initial release was built with Node.js 26.15.0.

```sh
npm ci
npm test
cmp SHA256SUMS.txt dist/SHA256SUMS.txt
(cd dist && shasum -a 256 -c ../SHA256SUMS.txt)
```

To check a live copy, hash the bytes you receive and compare the full values to the same commit. For example, after deployment, run the following from the repository root.

```sh
script=$(awk '$2 ~ /^assets\/.*\.js$/ {print $2}' SHA256SUMS.txt)
curl -fsS "https://qr.himmens.com/$script" | shasum -a 256
grep -F "  $script" SHA256SUMS.txt
```

For each new release, review the changes, rebuild and copy `dist/SHA256SUMS.txt` to the repository root before committing. The build only writes the copy in `dist/` so an unexpected change cannot overwrite the reference.

## Deployment

The build produces `dist/` for static hosting and a matching assets-only Cloudflare Workers build in `.cloudflare/output/`. It includes a 404 page, security headers, immutable hashed assets, application icons, a social preview, a sitemap and crawler rules. There are no Worker scripts, bindings, domain mappings or credentials in the configuration.

Use the [Cloudflare CLI](https://developers.cloudflare.com/cf/projects/) with `cloudflare.config.ts`. The local packaging check uses `cf` 1.0.0-beta.28 and does not upload assets or provision resources.

```sh
npm run check:cloudflare
```

For a future Workers release, verify the intended account and run `cf deploy` from the project root. Configure the custom domain separately. For Cloudflare Pages, use `npm run build` and publish `dist`. Keep host-side Web Analytics, script injection and email obfuscation disabled. The app does not require those features.

### Post-deployment SEO checklist

- [ ] Confirm HTTPS on `qr.himmens.com` and a single canonical host. Check HTTP redirects and alternate preview hosts.
- [ ] Fetch `/`, `/wifi` and `/vcard` directly. Check for 200 responses, distinct titles and descriptions, the expected selected tab, a matching canonical URL and useful FAQ content in the HTML source.
- [ ] Verify that duplicate `.html` and trailing-slash URLs resolve to the preferred paths. A missing URL should return 404.
- [ ] Check `/robots.txt` and `/sitemap.xml`. Verify that all three pages and their assets are accessible without a login, bot challenge or indexing restriction.
- [ ] Confirm that `/preview.png` is served as a 1200 × 630 PNG and check the social preview, favicon and touch icon.
- [ ] Verify the domain in Google Search Console and Bing Webmaster Tools. Submit the sitemap and use URL inspection to check rendered pages and selected canonicals.
- [ ] Run a mobile performance and accessibility audit. Check font loading and layout stability. After load, disable the network and confirm all tools still work without requests.
- [ ] Recheck indexing and crawl errors after release. Search ranking and indexing are not guaranteed.

## Third-party software

The build uses checked-in copies of these assets. The identifiers below are upstream Git blob hashes before local changes.

| Component | Source and changes | License |
| --- | --- | --- |
| Project Nayuki QR Code generator | [TypeScript source](https://github.com/nayuki/QR-Code-generator/blob/master/typescript-javascript/qrcodegen.ts) · `e2ef90b2eede8b3ce36fc03dc21d9e4f66b06fdd` · added an ES module export | MIT |
| Inter | [Variable Latin webfont from VitePress](https://github.com/vuejs/vitepress/blob/main/src/client/theme-default/fonts/inter-roman-latin.woff2) · `3153aa8d4e0f96fc7722891ee524b89aacff7c92` | SIL OFL 1.1 |
| jsQR 1.4.0, tests only | [JavaScript distribution](https://github.com/cozmo/jsQR/blob/master/dist/jsQR.js) · `99ea9df26907009e5553233ffe03c529c1521739` · converted the wrapper to ESM and corrected the version 23 alignment center from 74 to 78, checked against [ZXing](https://github.com/zxing/zxing/blob/master/core/src/main/java/com/google/zxing/qrcode/decoder/Version.java) | Apache 2.0 |

See [third-party notices](THIRD_PARTY_NOTICES.txt) and the [test decoder license](tests/vendor/LICENSE.txt).

QR Code is a registered trademark of DENSO WAVE INCORPORATED. See the [inventor’s free use policy](https://www.qrcode.com/en/faq.html).
