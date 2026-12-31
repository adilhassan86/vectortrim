# VectorTrim

**A free, privacy-first SVG optimizer for designers and developers.**

VectorTrim is a small, dependency-free browser app for reducing markup in SVG exports, checking the visual result, and downloading clean vector files. No account, upload server, analytics, or build step is required.

## Features

- Drag and drop up to 30 SVGs (5 MB per file), select a local file, or paste SVG markup.
- Side-by-side original and optimized image previews.
- Live byte counts and percentage change; copy or download optimized source.
- Remove comments, metadata, editor-specific data, and insignificant whitespace.
- Preserve meaningful text spaces, safe CSS class and inline styles, and internal gradient, mask and clip-path references.
- Compare rendered previews automatically; export pauses if meaningful sampled pixel differences are detected or the visual check is unavailable.
- Optional numeric rounding of simple scalar attributes (original precision by default).
- Conservative filtering of active content, unsupported elements and external resource references.

## Run locally

Clone this repository and serve the root folder with any static file server.

```sh
git clone https://github.com/adilhassan86/vectortrim.git
cd vectortrim
python3 -m http.server 8000
```

Open http://localhost:8000 in a current browser. The app uses standard DOM APIs and does not require npm or a backend.

## What this optimizer does—and does not do

VectorTrim parses SVG as XML and works with the resulting tree. It intentionally avoids rewriting path geometry or merging shapes. By default, it retains original numeric precision. It can change output size and occasionally make output larger because XML serialization normalizes markup.

SVG is a powerful format with active content. VectorTrim removes unsupported/active elements, processing instructions, event handlers, non-local references, and unsafe CSS declarations or unsupported stylesheet rules, while preserving safe class-based and inline styles. Local fragment references and embedded base64 raster images are supported. External assets, unsupported CSS (such as remote font-face resources), animations, and foreign-object artwork may render differently or disappear. Always compare the preview before exporting. The automatic 384 px visual check is an additional guard, not a guarantee of pixel-perfect fidelity at full resolution.

The application previews files as images, not inserted SVG markup. Its Content Security Policy blocks network connections initiated by the app. The filtering is deliberately conservative, but **it is not an audited general-purpose SVG sanitizer or a guarantee that exported files are safe in every embedding context**. Do not embed arbitrary untrusted SVG inline in a privileged DOM. See [SECURITY.md](SECURITY.md).

## Project structure

- `index.html` — application shell and controls
- `styles.css` — responsive interface
- `optimizer.js` — optimization and conservative filtering
- `app.js` — file handling, previews and export
- `tests/` — browser regression tests

## Tests

With the local HTTP server running, open http://localhost:8000/tests/ to run the regression suite. The page reports each result. See [CONTRIBUTING.md](CONTRIBUTING.md) before implementing changes.

## Contributions

Issues and pull requests are welcome. Useful next steps include more SVG fixtures, batch exports, optional path-focused compression with visual regression coverage, and accessibility improvements. Please demonstrate the behavior with a reproducible fixture rather than submitting copyrighted client artwork.

## License

MIT. See [LICENSE](LICENSE).
