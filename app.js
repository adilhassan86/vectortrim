(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const settingsIds = ['comments', 'metadata', 'whitespace', 'editorData', 'precision'];
  const state = { files: [], selected: -1, result: null, urls: [], background: 0, view: 'preview', loadId: 0, renderId: 0, visual: "none" };
  const sample = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 240">
  <!-- VectorTrim demo / an original vector illustration -->
  <title>Vector landscape</title>
  <desc>A bright lime sun over dark geometric mountains.</desc>
  <metadata>Created as the VectorTrim demonstration artwork.</metadata>
  <style>
    .sky { fill: url(#sky); }
    .sun { fill: #bcfc49; }
    .mountain { fill: #47694b; }
    .foreground { fill: #0d2014; }
  </style>
  <defs>
    <linearGradient id="sky" x1="0" x2="0" y1="0" y2="1">
      <stop offset="0" stop-color="#293c30"/>
      <stop offset="1" stop-color="#111c16"/>
    </linearGradient>
  </defs>
  <rect x="10.000000" y="10.000000" width="300.000000" height="220.000000" rx="24" class="sky"/>
  <!-- Sun -->
  <circle cx="227.000000" cy="77.000000" r="43.000000" class="sun"/>
  <!-- Mountain shapes -->
  <path d="M10 181L104 81L171 150L205 115L310 211V206Q310 230 286 230H34Q10 230 10 206Z" class="mountain"/>
  <path d="M10 203L85 137L148 195L233 143L310 207V206Q310 230 286 230H34Q10 230 10 206Z" class="foreground"/>
  <path d="M115 105L140 131L119 130L103 144L90 139Z" fill="#c5f0ab"/>
  <circle cx="50" cy="56" r="4" fill="#e0fbc7"/>
  <circle cx="78" cy="39" r="2" fill="#e0fbc7"/>
  <circle cx="165" cy="50" r="3" fill="#e0fbc7"/>
</svg>`;
  const formats = ['B', 'KB', 'MB'];
  function formatBytes(n) {
    if (n === 0) return '0 B';
    const units = Math.max(0, Math.min(2, Math.floor(Math.log(Math.abs(n)) / Math.log(1024))));
    return (n / 1024 ** units).toFixed(units ? 2 : 0) + ' ' + formats[units];
  }
  function show(message, error = false) {
    $('message').textContent = message; $('message').classList.toggle('error', error);
  }
  function getSettings() {
    const options = {};
    for (const id of settingsIds) options[id] = id === 'precision' ? ($('precision').value === '' ? null : Number($('precision').value)) : $(id).checked;
    return options;
  }
  function revoke() {
    for (const url of state.urls) URL.revokeObjectURL(url);
    state.urls = [];
  }
  function updateImage(id, code, renderId) {
    const img = $(id + '-image'), empty = $(id + '-empty');
    img.onload = img.onerror = null;
    if (!code) { img.hidden = true; img.removeAttribute('src'); empty.hidden = false; empty.textContent = id === 'before' ? 'No artwork' : 'Output appears here'; return Promise.resolve(null); }
    const url = URL.createObjectURL(new Blob([code], { type: 'image/svg+xml;charset=utf-8' }));
    state.urls.push(url);
    return new Promise(resolve => {
      img.onload = () => {
        if (renderId !== state.renderId || img.src !== url) { resolve(null); return; }
        img.hidden = false; empty.hidden = true; resolve(img);
      };
      img.onerror = () => {
        if (renderId === state.renderId) { img.hidden = true; empty.hidden = false; empty.textContent = 'This SVG could not be rendered.'; }
        resolve(null);
      };
      img.hidden = true; empty.hidden = false; empty.textContent = 'Rendering…'; img.src = url;
    });
  }
  function canExport() {
    return Boolean(state.result && (state.visual === 'match' || (['difference', 'unavailable'].includes(state.visual) && $('export-override').checked)));
  }
  function updateExportControls() {
    $('copy').disabled = $('download').disabled = !canExport();
  }
  function visualStatus(kind, message) {
    state.visual = kind;
    $('visual-status').textContent = message;
    $('visual-status').classList.toggle('visual-warning', ['difference', 'unavailable'].includes(kind));
    $('export-override-row').hidden = !['difference', 'unavailable'].includes(kind);
    updateExportControls();
  }
  async function checkPreviews(before, after, id) {
    const [original, optimized] = await Promise.all([before, after]);
    if (id !== state.renderId || !state.result) return;
    if (!original || !optimized) { visualStatus('unavailable', 'Visual check unavailable: a preview did not render. Review before exporting.'); return; }
    try {
      const comparison = VectorTrim.compareImages(original, optimized);
      if (!comparison.differentPixels) visualStatus('match', 'Visual check: no significant pixel difference detected at 384 px.');
      else {
        const percent = comparison.percent < 0.01 ? 'less than 0.01%' : comparison.percent.toFixed(2) + '%';
        visualStatus('difference', 'Visual change detected in ' + percent + ' of sampled pixels. Export is paused until you confirm.');
      }
    } catch {
      visualStatus('unavailable', 'Automatic visual comparison is unavailable for this SVG. Inspect both previews before exporting.');
    }
  }
  function renderFiles() {
    const selector = $('file-select');
    selector.replaceChildren();
    if (!state.files.length) selector.add(new Option('No file loaded'));
    state.files.forEach((file, index) => selector.add(new Option(file.name, String(index))));
    selector.disabled = state.files.length < 2;
    if (state.selected >= 0) selector.value = String(state.selected);
    $('file-count').textContent = state.files.length ? (state.files.length === 1 ? '1 file loaded' : state.files.length + ' files loaded · choose above') : 'Add SVG files to begin';
    $('optimize').disabled = state.selected < 0;
  }
  function renderResult(file, result) {
    state.result = result; const renderId = ++state.renderId; revoke();
    $('export-override').checked = false;
    visualStatus(result ? 'pending' : 'none', result ? 'Checking the rendered previews…' : '');
    const before = updateImage('before', file?.code, renderId);
    const after = updateImage('after', result?.output, renderId);
    $('before-code').value = file?.code || '';
    $('after-code').value = result?.output || '';
    $('original-size').textContent = file ? formatBytes(VectorTrim.bytes(file.code)) : '—';
    $('optimized-size').textContent = result ? formatBytes(result.optimizedBytes) : '—';
    $('reduction').textContent = result ? result.reduction.toFixed(1) + '%' : '—';
    $('saved-bytes').textContent = result ? (result.savedBytes >= 0 ? formatBytes(result.savedBytes) + ' saved' : formatBytes(-result.savedBytes) + ' added') : '';
    updateExportControls();
    $('details').hidden = !result;
    $('warnings').replaceChildren();
    if (!result) return;
    const c = result.changes;
    $('change-summary').textContent = [c.comments && c.comments + ' comments', c.metadata && c.metadata + ' metadata blocks', c.whitespace && c.whitespace + ' whitespace nodes', c.attributes && c.attributes + ' attributes', c.elements && c.elements + ' elements', c.numbers && c.numbers + ' numbers rounded'].filter(Boolean).join(' · ') || 'No removable markup found.';
    for (const warning of result.warnings) { const li = document.createElement('li'); li.textContent = warning; $('warnings').append(li); }
    checkPreviews(before, after, renderId);
  }
  function optimize() {
    const file = state.files[state.selected];
    if (!file) return;
    try {
      const result = VectorTrim.optimize(file.code, getSettings());
      renderResult(file, result);
      show(result.warnings.length ? 'Optimized with safety changes. Inspect the preview and warnings.' : 'Optimized successfully. Compare both previews before exporting.');
    } catch (e) {
      renderResult(null, null);
      $('before-code').value = file.code;
      $('original-size').textContent = formatBytes(VectorTrim.bytes(file.code));
      show(e.message, true);
    }
  }
  function setFiles(files, note = '') {
    state.files = files; state.selected = files.length ? 0 : -1; renderFiles();
    if (files.length) { optimize(); if (note) show(note + ' ' + $('message').textContent); }
    else { renderResult(null, null); show(note || 'No SVG files were loaded.', true); }
  }
  async function loadFiles(fileList) {
    const loadId = ++state.loadId;
    const list = Array.from(fileList);
    if (!list.length) return;
    if (list.length > 30) { show('Choose up to 30 SVG files at a time.', true); return; }
    show('Reading files…');
    const files = [], skipped = [];
    for (const file of list) {
      if (file.size > VectorTrim.MAX_BYTES || !/\.svg$/i.test(file.name)) { skipped.push(file.name); continue; }
      try { files.push({ name: file.name, code: await file.text() }); }
      catch { skipped.push(file.name); }
    }
    if (loadId !== state.loadId) return;
    setFiles(files, skipped.length ? skipped.length + ' file(s) skipped (SVG only, max 5 MB each).' : '');
  }
  function safeName(name) {
    return (name.replace(/\.svg$/i, '').replace(/[\\/:*?"<>|\x00-\x1f]/g, '-').slice(0, 120) || 'vector') + '.optimized.svg';
  }
  function download() {
    if (!canExport()) return;
    const url = URL.createObjectURL(new Blob([state.result.output], { type: 'image/svg+xml;charset=utf-8' }));
    const a = document.createElement('a'); a.href = url; a.download = safeName(state.files[state.selected].name); document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000); show('Download requested.');
  }
  async function copy() {
    if (!canExport()) return;
    try { await navigator.clipboard.writeText(state.result.output); show('Optimized SVG copied.'); }
    catch { setView('source'); $('after-code').focus(); $('after-code').select(); show('Clipboard access unavailable. Press Ctrl+C or ⌘C to copy.', true); }
  }
  function setView(view) {
    state.view = view;
    for (const name of ['preview', 'source']) $(name).hidden = name !== view;
    $('preview-tab').setAttribute('aria-pressed', String(view === 'preview'));
    $('code-tab').setAttribute('aria-pressed', String(view === 'source'));
  }
  $('open').addEventListener('click', () => $('file').click());
  $('file').addEventListener('change', event => { loadFiles(event.target.files); event.target.value = ''; });
  $('file-select').addEventListener('change', event => { state.selected = Number(event.target.value); optimize(); });
  $('sample').addEventListener('click', () => { state.loadId++; setFiles([{ name: 'landscape-demo.svg', code: sample }]); });
  $('paste').addEventListener('click', () => { $('paste-error').textContent = ''; $('paste-dialog').showModal(); $('paste-input').focus(); });
  $('paste-submit').addEventListener('click', () => {
    const code = $('paste-input').value;
    try {
      VectorTrim.optimize(code, getSettings());
      state.loadId++; $('paste-dialog').close(); $('paste-input').value = '';
      setFiles([{ name: 'pasted-vector.svg', code }]);
    } catch (e) { $('paste-error').textContent = e.message; }
  });
  $('dropzone').addEventListener('click', () => $('file').click());
  $('dropzone').addEventListener('keydown', event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); $('file').click(); } });
  $('dropzone').addEventListener('dragover', event => { event.preventDefault(); $('dropzone').classList.add('dragover'); });
  $('dropzone').addEventListener('dragleave', () => $('dropzone').classList.remove('dragover'));
  $('dropzone').addEventListener('drop', event => { event.preventDefault(); $('dropzone').classList.remove('dragover'); loadFiles(event.dataTransfer.files); });
  document.addEventListener('dragover', event => { if (event.dataTransfer.types.includes('Files')) event.preventDefault(); });
  document.addEventListener('drop', event => event.preventDefault());
  for (const id of settingsIds) $(id).addEventListener('change', optimize);
  $('reset').addEventListener('click', () => {
    for (const id of settingsIds) { if (id === 'precision') $(id).value = ''; else $(id).checked = VectorTrim.defaults[id]; }
    optimize();
  });
  $('optimize').addEventListener('click', optimize);
  $('export-override').addEventListener('change', updateExportControls);
  $('download').addEventListener('click', download);
  $('copy').addEventListener('click', copy);
  $('preview-tab').addEventListener('click', () => setView('preview'));
  $('code-tab').addEventListener('click', () => setView('source'));
  $('background').addEventListener('click', () => {
    const backgrounds = ['grid', 'light', 'dark'];
    state.background = (state.background + 1) % 3;
    const bg = backgrounds[state.background];
    for (const id of ['before-canvas', 'after-canvas']) $(id).className = 'canvas ' + bg;
    $('background').textContent = 'Background: ' + bg;
  });
  window.addEventListener('pagehide', revoke);
})();
