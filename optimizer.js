/* VectorTrim: conservative, dependency-free SVG optimization for the browser. */
(function (global) {
  'use strict';
  const SVG = 'http://www.w3.org/2000/svg';
  const XLINK = 'http://www.w3.org/1999/xlink';
  const XML = 'http://www.w3.org/XML/1998/namespace';
  const XMLNS = 'http://www.w3.org/2000/xmlns/';
  const MAX_BYTES = 5 * 1024 * 1024;
  const allowed = new Set(('svg g defs style symbol use switch a path rect circle ellipse line polyline polygon text tspan textPath title desc metadata image clipPath mask pattern marker linearGradient radialGradient stop filter feBlend feColorMatrix feComponentTransfer feComposite feConvolveMatrix feDiffuseLighting feDisplacementMap feDistantLight feDropShadow feFlood feFuncA feFuncB feFuncG feFuncR feGaussianBlur feImage feMerge feMergeNode feMorphology feOffset fePointLight feSpecularLighting feSpotLight feTile feTurbulence view').split(' '));
  const textElements = new Set(['text', 'tspan', 'textPath', 'title', 'desc', 'metadata', 'style']);
  const numericAttributes = new Set(('x y x1 x2 y1 y2 cx cy r rx ry width height stroke-width stroke-miterlimit stroke-dashoffset opacity fill-opacity stroke-opacity stop-opacity offset font-size letter-spacing word-spacing stdDeviation dx dy').split(' '));
  // CSS exported by drawing tools often carries all visual styling in classes.
  // Keep presentation and typography properties, not arbitrary resource-loading CSS.
  const styleProperties = new Set(('fill stroke opacity color clip clip-path clip-rule mask filter marker marker-start marker-mid marker-end dominant-baseline alignment-baseline baseline-shift letter-spacing word-spacing visibility display vector-effect paint-order shape-rendering text-rendering image-rendering color-interpolation color-interpolation-filters transform transform-origin transform-box x y cx cy r rx ry d width height min-width max-width min-height max-height overflow overflow-x overflow-y white-space direction unicode-bidi writing-mode line-height vertical-align isolation mix-blend-mode blend-mode enable-background background background-color background-image background-size background-position background-repeat background-attachment background-origin background-clip cursor pointer-events flood-color flood-opacity lighting-color stop-color stop-opacity').split(' '));
  function allowedProperty(property) {
    return styleProperties.has(property) || /^(?:fill-|stroke-|font-|text-|mask-|marker-|background-|--)/.test(property) || property === 'font';
  }
  const defaults = Object.freeze({ comments: true, metadata: true, whitespace: true, editorData: true, precision: null });
  function bytes(value) { return new TextEncoder().encode(value).byteLength; }
  function parse(source) {
    if (typeof source !== 'string' || !source.trim()) throw new Error('Paste or open a non-empty SVG file.');
    if (bytes(source) > MAX_BYTES) throw new Error('SVG files must be 5 MB or smaller.');
    if (/<!\s*(?:DOCTYPE|ENTITY)\b/i.test(source)) throw new Error('SVG document types and entities are not supported.');
    const doc = new DOMParser().parseFromString(source, 'image/svg+xml');
    if (doc.getElementsByTagNameNS('*', 'parsererror').length) throw new Error('This is not valid SVG XML. Check for unclosed tags or invalid markup.');
    if (!doc.documentElement || doc.documentElement.localName !== 'svg' || doc.documentElement.namespaceURI !== SVG)
      throw new Error('A standard SVG root with xmlns="http://www.w3.org/2000/svg" is required.');
    return doc;
  }
  const internalRef = /^#[^\s"'<>\\()]+$/;
  const rasterData = /^data:image\/(?:png|jpeg|gif|webp|avif);base64,[A-Za-z0-9+/=\s]+$/i;
  function safeCssValue(value) {
    // Reject escapes and comments rather than guessing how a CSS parser will interpret them.
    if (/[\\<>@]/.test(value) || /\/\*|\*\/|expression\s*\(|(?:javascript|vbscript|file|https?|data)\s*:/i.test(value)) return false;
    const withoutUrls = value.replace(/url\(\s*(?:"(#[^"\s<>\\()]+)"|'(#[^'\s<>\\()]+)'|(#[^\s"'<>\\()]+))\s*\)/gi, '');
    return !/(?:url|image-set|src|paint|element|attr)\s*\(/i.test(withoutUrls);
  }
  // Retain the original compact spelling of ordinary safe declarations.
  // CSSOM's normalized serialization can expand a font shorthand when a
  // single component is overridden later. A small quote/parenthesis-aware
  // scanner checks the raw declarations before preserving them.
  function rawDeclarationsSafe(source) {
    if (!safeCssValue(source)) return false;
    let quote = '', depth = 0, start = 0;
    function valid(part) {
      if (!part.trim()) return true;
      const colon = part.indexOf(':');
      if (colon < 1) return false;
      const name = part.slice(0, colon).trim().toLowerCase();
      return /^[-a-z][a-z0-9-]*$/.test(name) && allowedProperty(name) && safeCssValue(part.slice(colon + 1));
    }
    for (let i = 0; i < source.length; i++) {
      const c = source[i];
      if (quote) { if (c === quote) quote = ''; continue; }
      if (c === '"' || c === "'") { quote = c; continue; }
      if (c === '(') depth++;
      else if (c === ')') { if (!depth) return false; depth--; }
      else if (c === '{' || c === '}') return false;
      else if (c === ';' && !depth) {
        if (!valid(source.slice(start, i))) return false;
        start = i + 1;
      }
    }
    return !quote && !depth && valid(source.slice(start));
  }
  function rawStylesheetSafe(source) {
    if (!safeCssValue(source)) return false;
    let quote = '', inBlock = false, start = 0, blocks = 0;
    for (let i = 0; i < source.length; i++) {
      const c = source[i];
      if (quote) { if (c === quote) quote = ''; continue; }
      if (c === '"' || c === "'") { quote = c; continue; }
      if (c === '{') {
        if (inBlock || !source.slice(start, i).trim()) return false;
        inBlock = true; start = i + 1;
      } else if (c === '}') {
        if (!inBlock || !rawDeclarationsSafe(source.slice(start, i))) return false;
        inBlock = false; start = i + 1; blocks++;
      }
    }
    return blocks > 0 && !quote && !inBlock && !source.slice(start).trim();
  }
  // Parse CSS without attaching it to the page or adopting the sheet. Rebuild
  // only recognized declarations/rules so obfuscated or invalid syntax cannot
  // be copied unexamined into the output. Local fragment URLs are supported.
  function cleanDeclarations(style) {
    const blocked = [];
    for (let i = 0; i < style.length; i++) {
      const key = style.item(i), value = style.getPropertyValue(key);
      if (!allowedProperty(key) || !safeCssValue(value)) blocked.push(key);
    }
    // Let CSSOM serialize the validated declarations as shorthands when
    // possible. Expanding font, background, etc. into their component
    // properties can make an otherwise small design SVG several times larger.
    // The declaration block is detached; never attach it to the app document.
    for (const key of blocked) style.removeProperty(key);
    return { css: style.cssText.trim().replace(/;$/, ''), blocked: blocked.length };
  }
  function cleanInline(value) {
    const style = document.createElement('span').style;
    style.cssText = value;
    const result = cleanDeclarations(style);
    // CSSOM may silently discard malformed declarations. Keep only its parsed
    // safe values; record an unsafe-looking input even if the parser dropped it.
    if (!safeCssValue(value) && result.blocked === 0) result.blocked++;
    if (result.css && !result.blocked && rawDeclarationsSafe(value)) result.css = value;
    return result;
  }
  function cleanStylesheet(value) {
    let blocked = 0;
    try {
      const sheet = new CSSStyleSheet();
      // replaceSync ignores @import; this detached sheet is never adopted.
      sheet.replaceSync(value);
      if (/\bimport\b/i.test(value) && /@/.test(value)) blocked++;
      function cleanRules(rules) {
        let css = '';
        for (const rule of rules) {
          if (rule.type === CSSRule.STYLE_RULE) {
            const declarations = cleanDeclarations(rule.style);
            blocked += declarations.blocked;
            const nested = rule.cssRules ? cleanRules(rule.cssRules) : '';
            if (declarations.css || nested) css += rule.selectorText + '{' + declarations.css + (declarations.css && nested ? ';' : '') + nested + '}';
          } else if (rule.type === CSSRule.MEDIA_RULE || rule.type === CSSRule.SUPPORTS_RULE) {
            // Conditions are serialized by CSSOM; they are never executed here.
            const nested = cleanRules(rule.cssRules);
            if (nested) css += (rule.type === CSSRule.MEDIA_RULE ? '@media ' : '@supports ') + rule.conditionText + '{' + nested + '}';
          } else if (rule.constructor.name === 'CSSLayerBlockRule') {
            const nested = cleanRules(rule.cssRules);
            if (nested) css += '@layer' + (rule.name ? ' ' + rule.name : '') + '{' + nested + '}';
          } else if (rule.constructor.name === 'CSSLayerStatementRule') {
            css += rule.cssText;
          } else {
            // No external stylesheets, font-face resources, keyframes, or
            // unsupported at-rules. Preserve ordinary class rules around them.
            blocked++;
          }
        }
        return css;
      }
      const css = cleanRules(sheet.cssRules);
      return { css: css && !blocked && rawStylesheetSafe(value) ? value.trim() : css, blocked };
    } catch {
      return { css: '', blocked: 1 };
    }
  }
  // Approximate visual regression check, using the actual isolated image render
  // rather than comparing SVG text. Transparent pixels are premultiplied.
  function compareImages(before, after, size = 384) {
    function pixels(image) {
      if (!image.naturalWidth || !image.naturalHeight) throw new Error('Preview unavailable');
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = size;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) throw new Error('Canvas unavailable');
      const scale = Math.min(size / image.naturalWidth, size / image.naturalHeight);
      const w = image.naturalWidth * scale, h = image.naturalHeight * scale;
      ctx.drawImage(image, (size - w) / 2, (size - h) / 2, w, h);
      return ctx.getImageData(0, 0, size, size).data;
    }
    const a = pixels(before), b = pixels(after);
    let count = 0;
    for (let i = 0; i < a.length; i += 4) {
      const aa = a[i + 3], ba = b[i + 3];
      if (Math.abs(aa - ba) > 8 || [0,1,2].some(j => Math.abs(a[i+j] * aa - b[i+j] * ba) / 255 > 8)) count++;
    }
    return { differentPixels: count, percent: count / (size * size) * 100, size };
  }
  function roundNumber(value, digits) {
    if (!/^[+-]?(?:\d*\.\d+|\d+\.?\d*)(?:e[+-]?\d+)?$/i.test(value)) return value;
    const num = Number(value);
    if (!Number.isFinite(num) || Math.abs(num) >= 1e21) return value;
    const rounded = Number(num.toFixed(digits));
    // Do not zero out tiny non-zero values, which can invalidate geometry.
    return rounded === 0 && num !== 0 ? value : String(rounded);
  }
  function optimize(source, options = {}) {
    const settings = { ...defaults, ...options };
    const precision = settings.precision;
    if (precision !== null && (!Number.isInteger(precision) || precision < 1 || precision > 8)) throw new Error('Precision must be between 1 and 8.');
    const doc = parse(source);
    const root = doc.documentElement;
    const changes = { elements: 0, attributes: 0, comments: 0, metadata: 0, whitespace: 0, numbers: 0, safety: 0 };
    const warnings = new Set();
    function remove(node, kind, warning) {
      node.remove(); changes[kind]++;
      if (warning) { changes.safety++; warnings.add(warning); }
    }
    // Do not retain external processing instructions (e.g. xml-stylesheet).
    for (const node of Array.from(doc.childNodes)) {
      if (node.nodeType === 7) remove(node, 'elements', 'Processing instructions were removed.');
      if (node.nodeType === 8 && settings.comments) remove(node, 'comments');
    }
    function walk(el, preserveText = false) {
      const name = el.localName;
      if (el.namespaceURI !== SVG || !allowed.has(name)) {
        if (el.namespaceURI !== SVG && settings.editorData) remove(el, 'elements');
        else remove(el, 'elements', 'Unsupported or active elements were removed (including animation and scripts).');
        return;
      }
      if (name === 'metadata' && settings.metadata) { remove(el, 'metadata'); return; }
      for (const attr of Array.from(el.attributes)) {
        const local = attr.localName;
        const lower = local.toLowerCase();
        const value = attr.value;
        let unsafe = false;
        let reason = 'Active or external attributes were removed.';
        if (attr.namespaceURI === XMLNS) {
          if (settings.editorData && ![SVG, XLINK, XML].includes(value)) { el.removeAttributeNode(attr); changes.attributes++; }
          continue;
        }
        if (/^on/i.test(local) || lower === 'src' || lower === 'base') unsafe = true;
        else if (attr.namespaceURI && ![XLINK, XML].includes(attr.namespaceURI)) {
          el.removeAttributeNode(attr); changes.attributes++;
          if (!settings.editorData) { changes.safety++; warnings.add('Non-SVG namespace attributes were removed.'); }
          continue;
        }
        else if (attr.namespaceURI === XML && !['lang','space'].includes(local)) unsafe = true;
        else if (attr.namespaceURI === XLINK && local !== 'href') unsafe = true;
        else if (lower === 'href') unsafe = name === 'a' || !(internalRef.test(value) || (name === 'image' && rasterData.test(value)));
        else if (lower === 'style') {
          const clean = cleanInline(value);
          if (clean.blocked) { changes.safety += clean.blocked; warnings.add('Some unsupported or unsafe inline CSS declarations were removed.'); }
          if (!clean.css) { el.removeAttributeNode(attr); changes.attributes++; }
          else if (clean.css !== value) attr.value = clean.css;
          continue;
        }
        else if (!safeCssValue(value)) { unsafe = true; reason = 'Unsafe CSS or external resource references were removed.'; }
        if (unsafe) { el.removeAttributeNode(attr); changes.attributes++; changes.safety++; warnings.add(reason); continue; }
        if (settings.editorData && (/^data-(?:inkscape|illustrator|editor|sketch)/i.test(local))) {
          el.removeAttributeNode(attr); changes.attributes++; continue;
        }
        if (precision !== null && numericAttributes.has(local)) {
          const next = roundNumber(value, precision);
          if (next !== value) { attr.value = next; changes.numbers++; }
        }
      }
      if (name === 'style') {
        const clean = cleanStylesheet(el.textContent);
        if (clean.blocked) { changes.safety += clean.blocked; warnings.add('Some unsafe or unsupported stylesheet rules/declarations were removed. Safe class styles were retained.'); }
        if (!clean.css) { remove(el, 'elements'); return; }
        el.textContent = clean.css;
        return;
      }
      const keepSpace = preserveText || textElements.has(name) || el.getAttributeNS(XML, 'space') === 'preserve';
      for (const child of Array.from(el.childNodes)) {
        if (child.nodeType === 1) walk(child, keepSpace);
        else if (child.nodeType === 7) remove(child, 'elements', 'Processing instructions were removed.');
        else if (child.nodeType === 8 && settings.comments) remove(child, 'comments');
        else if (child.nodeType === 3 && settings.whitespace && !keepSpace && !child.nodeValue.trim()) remove(child, 'whitespace');
      }
    }
    walk(root);
    // Serializing only the validated root also drops document-level declarations.
    const output = new XMLSerializer().serializeToString(root);
    const originalBytes = bytes(source), optimizedBytes = bytes(output);
    return { output, originalBytes, optimizedBytes, savedBytes: originalBytes - optimizedBytes,
      reduction: (originalBytes - optimizedBytes) / originalBytes * 100, changes, warnings: [...warnings] };
  }
  global.VectorTrim = Object.freeze({ optimize, bytes, defaults, MAX_BYTES, compareImages });
})(globalThis);
