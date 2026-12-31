(async function () {
  'use strict';
  const svg = body => '<svg xmlns="http://www.w3.org/2000/svg">' + body + '</svg>';
  const optimize = (body, options) => VectorTrim.optimize(svg(body), options);
  function expect(value, message = 'Assertion failed') { if (!value) throw new Error(message); }
  function throws(fn) { let failed = false; try { fn(); } catch { failed = true; } expect(failed, 'Expected input to be rejected'); }
  function svgDocument(source) { return new DOMParser().parseFromString(source, 'image/svg+xml'); }
  async function render(source) {
    const url = URL.createObjectURL(new Blob([source], { type: 'image/svg+xml' }));
    try {
      const img = new Image();
      await new Promise((resolve, reject) => { img.onload = resolve; img.onerror = reject; img.src = url; });
      return img;
    } finally { URL.revokeObjectURL(url); }
  }
  // Original fixture models class-heavy design-tool output without using private artwork.
  const design = '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180" viewBox="0 0 320 180"><style>\n:root { --ink: #101010; }\n.bg { fill:#f4f2ee; }\n.headline { fill:var(--ink); font:700 26px Arial; }\n.copy { fill:#495052; font-family:Arial; font-size:11px; }\n.line { stroke:#85a047; stroke-width:2; }\n</style><rect class="bg" width="320" height="180"/><path class="line" d="M20 25H300"/><text class="headline" x="20" y="80">VECTOR STUDIO</text><text class="copy" x="20" y="102" style="font:12px Arial;font-kerning:normal;font-variant-ligatures:none">Safe class styles stay intact.</text><rect x="20" y="125" width="80" height="25" style="fill:#bcfc49;isolation:isolate"/></svg>';
  const tests = [
    ['Removes comments and metadata', () => { const r = optimize('<!--hello--><metadata>meta</metadata><rect width="12" height="12"/>'); expect(!r.output.includes('hello') && !r.output.includes('metadata')); expect(r.changes.comments === 1 && r.changes.metadata === 1); }],
    ['Optional comments and metadata can be retained', () => { const r = optimize('<!-- hello --><metadata>test</metadata>', { comments: false, metadata: false }); expect(r.output.includes('<!-- hello -->') && r.output.includes('<metadata>test</metadata>')); }],
    ['Preserves spaces inside text', () => expect(optimize('<text>Hello <tspan>world</tspan> !</text>').output.includes('Hello <tspan>world</tspan> !'))],
    ['Preserves local gradients', () => expect(optimize('<defs><linearGradient id="g"><stop offset="0"/></linearGradient></defs><rect fill="url(#g)"/>').output.includes('url(#g)'))],
    ['Preserves fragment href', () => expect(optimize('<path id="p" d="M0 0L1 1"/><use href="#p"/>').output.includes('href="#p"'))],
    ['Preserves original precision by default', () => expect(optimize('<rect width="12.3456789"/>').output.includes('12.3456789'))],
    ['Rounds only scalar numbers when requested', () => { const o = optimize('<rect width="12.3456789" x="0.00001"/><path d="M1.333 0L0 5"/>', { precision: 2 }).output; expect(o.includes('width="12.35"') && o.includes('x="0.00001"') && o.includes('M1.333 0L0 5')); }],
    ['Rejects malformed XML', () => throws(() => VectorTrim.optimize('<svg>'))],
    ['Rejects non-SVG roots', () => throws(() => VectorTrim.optimize('<html/>'))],
    ['Rejects DTDs and entities', () => throws(() => VectorTrim.optimize('<!DOCTYPE svg [<!ENTITY x "value">]>' + svg('&x;')))],
    ['Rejects oversized input', () => throws(() => VectorTrim.optimize(svg('x'.repeat(VectorTrim.MAX_BYTES))))],
    ['Removes scripts and event handlers', () => { const r = optimize('<script>alert(1)</script><rect onload="alert(1)"/>'); expect(!r.output.includes('script') && !r.output.includes('onload') && r.warnings.length > 0); }],
    ['Removes external references and foreign objects', () => { const r = optimize('<image href="https://example.com/a.png"/><foreignObject><div xmlns="http://www.w3.org/1999/xhtml">x</div></foreignObject><use href="//example.com/a.svg#x"/>'); expect(!r.output.includes('example.com') && !r.output.includes('foreignObject')); }],
    ['Retains local inline CSS and strips external CSS', () => { const r = optimize('<style>@import "https://example.com/a.css";.safe{fill:#fff}</style><rect style="fill:url(#g)"/><circle style="fill:url(https://example.com/x);stroke:red"/>'); const parsed=svgDocument(r.output); expect(!r.output.includes('example.com') && parsed.querySelector('rect').getAttribute('style').includes('#g')); expect(r.output.includes('.safe') && parsed.querySelector('circle').getAttribute('style').includes('stroke')); }],
    ['Parses CSS comments but rejects obfuscated external URLs', () => { const r = optimize('<rect style="fill:u\\72 l(//example.com)"/><circle style="fill:/* note */red"/>'); expect(!r.output.includes('example.com') && svgDocument(r.output).querySelector('circle').getAttribute('style').includes('red')); }],
    ['Preserves design-tool class rules and advanced typography', () => { const r = VectorTrim.optimize(design); const parsed = svgDocument(r.output); expect(parsed.querySelector('style').textContent.includes('.headline')); expect(parsed.querySelector('text.copy').getAttribute('style').includes('font-variant-ligatures')); expect(!r.warnings.length, r.warnings.join('; ')); }],
    ['Keeps font shorthands compact', () => { const r = VectorTrim.optimize(design); expect(r.optimizedBytes < r.originalBytes, 'CSS expanded to ' + r.optimizedBytes + ' bytes from ' + r.originalBytes); }],
    ['Preserves media and local gradient rules', () => { const r = optimize('<style>@media (min-width:10px){.a{fill:url(#grad)}}</style><defs><linearGradient id="grad"><stop offset="0" stop-color="pink"/></linearGradient></defs><rect class="a"/>'); expect(r.output.includes('@media') && r.output.includes('#grad')); }],
    ['Filters external CSS while retaining other declarations', () => { const r = optimize('<style>.a { fill: #f4f2ee; filter: url(https://example.com/a); } @font-face{font-family:X;src:url(https://example.com/font.woff2)}</style><rect class="a"/>'); expect(!r.output.includes('example.com') && r.output.includes('.a') && r.output.includes('fill')); expect(r.warnings.length); }],
    ['Matches rendered pixels for class-styled artwork', async () => { const output = VectorTrim.optimize(design).output; const a = await render(design), b = await render(output); const check = VectorTrim.compareImages(a,b); expect(check.differentPixels === 0, 'Visual difference: ' + check.percent.toFixed(2) + '%'); }],
    ['Visual check detects a blacked-out result', async () => { const original = await render(design); const black = await render('<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180"><rect width="320" height="180" fill="black"/></svg>'); expect(VectorTrim.compareImages(original,black).percent > 40); }],
    ['Removes XML processing instructions', () => expect(!VectorTrim.optimize('<?xml-stylesheet href="https://example.com/style.css"?>' + svg('<rect/>')).output.includes('stylesheet'))],
    ['Removes SVG animation', () => expect(!optimize('<animate attributeName="href" to="https://example.com/a"/>').output.includes('animate'))],
    ['Allows base64 raster images, not embedded SVG', () => { const r = optimize('<image href="data:image/png;base64,AAAA"/><image href="data:image/svg+xml;base64,AAAA"/>'); expect(r.output.includes('data:image/png;base64,AAAA') && !r.output.includes('data:image/svg+xml')); }],
    ['Preserves UTF-8 byte accounting', () => { const r = optimize('<text>नमस्ते 🌱</text>'); expect(r.optimizedBytes === new TextEncoder().encode(r.output).length); }],
    ['Output remains valid SVG XML', () => { const r = optimize('<g>   <rect width="1"/>   </g>'); expect(VectorTrim.optimize(r.output).output === r.output); }]
  ];
  let passed = 0;
  for (const [name, test] of tests) {
    const li = document.createElement('li');
    try { await test(); passed++; li.textContent = 'PASS: ' + name; }
    catch (e) { li.textContent = 'FAIL: ' + name + ' — ' + e.message; }
    document.getElementById('results').append(li);
  }
  document.getElementById('summary').textContent = passed + '/' + tests.length + ' tests passed';
  document.documentElement.dataset.testResult = passed === tests.length ? 'pass' : 'fail';
})();
