# Security

## Reporting

If you find a vulnerability, use GitHub's private vulnerability reporting if available on the repository. If private reporting is unavailable, open an issue asking for a private contact channel without including exploit details, personal data, or affected artwork.

Please include a minimal reproducible test case, expected impact, browser version, and suggested mitigation where possible. Avoid testing on third-party systems without permission.

## Scope and limitations

VectorTrim is a client-side utility, not a security-reviewed sanitizer. The app rejects DTDs, bounds individual input size, validates XML, filters active or unsupported content and external resource references, parses and rebuilds safe CSS from detached rules and declarations, and previews via image object URLs instead of injecting SVG into the page. SVG complexity can still cause performance issues, and conservative filtering may change rendering. Always review output and use appropriate isolation for untrusted SVG in downstream applications.
