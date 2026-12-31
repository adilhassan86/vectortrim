# Contributing to VectorTrim

Thanks for helping make vector exports easier to work with.

1. Check the issue tracker for existing reports or ideas.
2. Fork the repository, clone your fork, and make a focused branch.
3. Run `python3 -m http.server 8000` from the repository root.
4. Open the app and the browser test suite at `/tests/`. Add a minimal, original SVG fixture covering your change.
5. Verify the original and optimized preview on desktop and mobile, and check that no network requests are introduced.
6. Submit a pull request describing the behavior, test result, known limitations and any intentional rendering changes.

## Priorities

- Preserve visual appearance by default.
- Keep processing on-device and dependency-free.
- Treat uploaded markup as untrusted input: avoid assigning it to `innerHTML`, avoid installing it into the live page, preserve the CSP, and do not expand the supported element set without reviewing safety.
- Favor accessible controls, responsive layouts and clear feedback.
- Do not include personal or proprietary artwork in tests.

Please keep discussions respectful and constructive.
