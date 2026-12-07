const $ = (id) => document.getElementById(id);
const staticEdition = document.documentElement.dataset.edition === 'pages';
const storageKey = 'sciprog-practice-v1';
let storage = {};
try { storage = JSON.parse(localStorage.getItem(storageKey)) || {}; } catch {}
let problems = [];
let groups = {};
let selected;
let engine;
let busy = false;
const results = new Map();
const navItems = new Map();
const labels = {
  pass: 'ถูกต้อง', type: 'ชนิดข้อมูลต่างกัน', shape: 'ขนาดต่างกัน', value: 'ค่าต่างกัน',
  plotMissing: 'ไม่พบกราฟเส้น', plotData: 'ข้อมูลเส้นกราฟไม่ตรง', plotScale: 'สเกลแกน x ไม่ตรง',
  plotLabels: 'ตรวจชื่อกราฟและป้ายกำกับทั้งสองแกน', plotGrid: 'ตรวจ grid on', plotLegend: 'ไม่พบ legend'
};

function node(tag, content, className) {
  const element = document.createElement(tag);
  if (content !== undefined) element.textContent = content;
  if (className) element.className = className;
  return element;
}

async function api(url, options) {
  const response = await fetch(url, options);
  const data = await response.json();
  if (!response.ok) throw new Error(data.error);
  return data;
}

function save() {
  try {
    localStorage.setItem(storageKey, JSON.stringify(storage));
    $('save-status').textContent = 'บันทึกแล้ว';
  } catch {
    $('save-status').textContent = 'บันทึกในเบราว์เซอร์ไม่ได้';
  }
}

function refreshProgress() {
  let passed = 0;
  for (const problem of problems) {
    const record = storage[problem.id];
    const status = navItems.get(problem.id).lastElementChild;
    const checked = record && typeof record.code === 'string' && record.passedCode === record.code;
    if (checked) passed++;
    status.textContent = checked ? '✓ ผ่าน' : record ? 'กำลังทำ' : 'ยังไม่ทำ';
    status.classList.toggle('passed', Boolean(checked));
  }
  $('progress').value = passed;
  $('progress-text').textContent = `${passed} / ${problems.length} ข้อ`;
}

function syncLines() {
  const count = $('code').value.split('\n').length;
  $('line-numbers').textContent = Array.from({ length: count }, (_, i) => i + 1).join('\n');
  $('line-numbers').scrollTop = $('code').scrollTop;
}

function renderExamples(problem) {
  $('examples').replaceChildren(...problem.examples.map(example => {
    const block = node('div', undefined, 'example');
    block.append(node('code', example.call));
    for (const {name, value} of example.expected) block.append(node('code', `${name} = ${value}`, 'expected'));
    return block;
  }));
}

function select(problem) {
  selected = problem;
  history.replaceState(null, '', '#' + problem.id);
  for (const [id, button] of navItems) {
    if (id === problem.id) button.setAttribute('aria-current', 'true');
    else button.removeAttribute('aria-current');
  }
  $('group').textContent = [groups[problem.group], problem.reconstructed && 'โจทย์จำลอง', problem.topic].filter(Boolean).join(' · ');
  $('title').textContent = problem.title;
  const source = $('source');
  source.textContent = problem.source;
  if (problem.sourceUrl) {
    const link = node('a', 'ดูแหล่งที่มา');
    link.href = problem.sourceUrl;
    link.target = '_blank';
    link.rel = 'noopener';
    source.append(' · ', link);
  }
  $('prompt').textContent = problem.prompt;
  $('note').hidden = !problem.note;
  $('note').textContent = problem.note || '';
  $('problem-table').hidden = !problem.table;
  $('problem-table').replaceChildren(...(problem.table ?? []).map((row, i) => {
    const tr = node('tr');
    tr.append(...row.map(value => node(i ? 'td' : 'th', value)));
    return tr;
  }));
  renderExamples(problem);
  $('filename').textContent = problem.filename;
  $('code').value = storage[problem.id]?.code ?? problem.starter;
  $('code').scrollTop = 0;
  $('code').scrollLeft = 0;
  $('save-status').textContent = storage[problem.id] ? 'บันทึกแล้ว' : '';
  syncLines();
  document.querySelectorAll('.help details').forEach(details => { details.open = false; });
  $('hint1').textContent = problem.hints[0];
  $('hint2').textContent = problem.hints[1];
  $('solution-code').textContent = '';
  renderResults();
  updateButtons();
}

function renderNav() {
  for (const [id, title] of Object.entries(groups)) {
    const section = node('section');
    section.append(node('h2', title));
    for (const [index, problem] of problems.filter(item => item.group === id).entries()) {
      const button = node('button');
      button.type = 'button';
      const label = node('span', id === 'exam' ? `${index + 1}. ${problem.title}` : problem.title);
      if (problem.reconstructed) label.append(node('small', 'โจทย์จำลอง', 'problem-origin'));
      button.append(label, node('span', '', 'status'));
      button.addEventListener('click', () => {
        select(problem);
        if ($('problem-picker').open) {
          $('problem-picker').close();
          requestAnimationFrame(() => jumpTo('title'));
        }
      });
      section.append(button);
      navItems.set(problem.id, button);
    }
    $('problems').append(section);
  }
  $('progress').max = problems.length;
  refreshProgress();
}

const compactLayout = matchMedia('(max-width: 760px)');
const picker = $('problem-picker');
const editor = $('code');

function jumpTo(id) {
  const target = $(id);
  target.focus({ preventScroll: true });
  target.scrollIntoView({ block: 'start' });
}

function filterProblems() {
  const terms = $('search-problems').value.toLocaleLowerCase().trim().split(/\s+/);
  let matches = 0;
  for (const problem of problems) {
    const entry = [problem.title, problem.filename, problem.topic, groups[problem.group]].join(' ').toLocaleLowerCase();
    const show = terms.every(term => entry.includes(term));
    navItems.get(problem.id).hidden = !show;
    matches += Number(show);
  }
  for (const section of $('problems').children) section.hidden = !section.querySelector('button:not([hidden])');
  $('no-problems').hidden = matches > 0;
}

$('open-picker').addEventListener('click', () => {
  $('picker-body').append($('problem-list'));
  picker.showModal();
});
$('close-picker').addEventListener('click', () => picker.close());
picker.addEventListener('close', () => {
  document.querySelector('.sidebar').append($('problem-list'));
});
compactLayout.addEventListener('change', event => {
  if (!event.matches && picker.open) picker.close();
});
$('search-problems').addEventListener('input', filterProblems);
$('jump-editor').addEventListener('click', () => jumpTo('code'));
$('jump-hints').addEventListener('click', () => jumpTo('practice-help'));

function updateButtons() {
  const unavailable = !engine || (selected?.matlabOnly && engine.name !== 'MATLAB');
  $('run').disabled = unavailable || busy;
  $('check').disabled = unavailable || busy;
}

function renderResults() {
  const area = $('results');
  const record = results.get(selected.id);
  if (!record) {
    area.textContent = selected.matlabOnly && engine?.name === 'GNU Octave'
      ? 'ข้อนี้ต้องใช้ MATLAB เพื่อทดสอบชนิด string'
      : 'Run ใช้ตัวอย่างที่แสดง ส่วน Check ตรวจเคสเพิ่มเติม';
    return;
  }
  if (record.pending) {
    area.textContent = 'กำลังรันด้วย ' + (engine?.name ?? 'MATLAB') + '…';
    return;
  }
  area.replaceChildren();
  if (record.error) {
    area.append(node('pre', record.error, 'negative'));
    return;
  }
  const { data, mode } = record;
  const count = data.cases.filter(item => item.passed).length;
  const summary = (data.passed ? 'ผ่าน' : 'ยังไม่ผ่าน') + ` · ${count}/${data.cases.length} เคส · ${mode === 'run' ? 'Run' : 'Check'}`;
  area.append(node('strong', summary, data.passed ? 'positive' : 'negative'));
  if (record.code !== $('code').value) area.append(node('p', 'ผลนี้มาจากโค้ดก่อนแก้ไข กดรันใหม่เพื่อดูผลล่าสุด'));
  for (const rule of data.rules) area.append(node('p', rule, 'negative'));
  let hiddenNumber = 0;
  for (const [i, test] of data.cases.entries()) {
    const label = test.visible ? 'ตัวอย่าง ' + (i + 1) : 'เคสซ่อน ' + (++hiddenNumber);
    const row = node('div', undefined, 'result-row');
    row.append(node('strong', label + (test.passed ? ' · ผ่าน' : ' · ยังไม่ผ่าน'), test.passed ? 'positive' : 'negative'));
    if (test.kind === 'runtime') {
      row.append(test.error ? node('pre', test.error) : node('p', 'เกิดข้อผิดพลาดขณะรันในเคสซ่อน ลองทบทวนการเข้าถึงดัชนีและค่าขอบเงื่อนไข'));
    }
    for (const output of test.outputs ?? []) {
      if (!test.visible && output.kind === 'pass') continue;
      row.append(node('p', output.name + ' · ' + labels[output.kind]));
      if (test.visible) {
        row.append(node('pre', `ได้  ${output.actual}  (${output.actualType} ${output.actualSize})\nควรได้  ${output.expected}  (${output.expectedType} ${output.expectedSize})`));
      }
    }
    if (test.plotStatus) row.append(node('p', labels[test.plotStatus] || test.plotStatus));
    if (test.console?.trim()) {
      const details = node('details');
      details.append(node('summary', 'ข้อความจากตัวรัน'), node('pre', test.console));
      row.append(details);
    }
    area.append(row);
  }
  if (data.preview) {
    const image = node('img', undefined, 'plot');
    image.src = data.preview;
    image.alt = 'กราฟจากการรันตัวอย่าง';
    area.append(image);
  }
}

async function run(mode) {
  if (busy || !engine || !selected || (selected.matlabOnly && engine.name !== 'MATLAB')) return;
  const problem = selected;
  const code = $('code').value;
  busy = true;
  results.set(problem.id, { pending: true });
  renderResults();
  updateButtons();
  try {
    const data = await api('/api/run', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: problem.id, mode, code })
    });
    results.set(problem.id, { data, mode, code });
    if (mode === 'check' && data.passed) {
      storage[problem.id] ??= { code };
      storage[problem.id].passedCode = code;
      save();
      refreshProgress();
    }
  } catch (error) {
    results.set(problem.id, { error: error.message });
  } finally {
    busy = false;
    renderResults();
    updateButtons();
  }
}

async function loadStatus() {
  try {
    const status = await api('/api/status');
    if (status.probing) {
      setTimeout(loadStatus, 1200);
      return;
    }
    engine = status.engine;
    $('engine').classList.add(engine ? 'ready' : 'unavailable');
    $('engine').textContent = engine ? [engine.name, engine.version].join(' · ') : 'ตัวรันยังใช้ไม่ได้';
    $('engine-error').hidden = Boolean(engine);
    $('engine-error').textContent = status.error || '';
  } catch (error) {
    $('engine').textContent = 'เชื่อมต่อตัวรันไม่ได้';
    $('engine-error').hidden = false;
    $('engine-error').textContent = error.message;
  }
  updateButtons();
  if (selected) renderResults();
}

function updateCode() {
  const record = storage[selected.id] ??= {};
  record.code = $('code').value;
  save();
  syncLines();
  refreshProgress();
}

const indentStep = '    ';
const blockStarts = new Set(['if', 'for', 'parfor', 'while', 'switch', 'try', 'function', 'spmd']);
const branchParents = { elseif: 'if', else: 'if', case: 'switch', otherwise: 'switch', catch: 'try' };
const indentWidth = indent => indent.replaceAll('\t', indentStep).length;

function codeLines(value) {
  let inComment = false;
  return value.split('\n').map(line => {
    const indent = line.match(/^[ \t]*/)[0];
    if (line.trim() === '%{') inComment = true;
    const keyword = inComment ? '' : line.slice(indent.length).match(/^[a-z]+\b/)?.[0] ?? '';
    if (line.trim() === '%}') inComment = false;
    const continued = !inComment && !line.trimStart().startsWith('%') && /\.\.\.[ \t]*(?:%.*)?$/.test(line);
    const inlineEnd = /[,;][ \t]*end[ \t]*;?[ \t]*(?:%.*)?$/.test(line);
    return { keyword, indent, continued, opens: blockStarts.has(keyword) && !inlineEnd };
  });
}

function autoIndent(value, caret) {
  const prefix = value.slice(0, caret);
  const start = prefix.lastIndexOf('\n') + 1;
  const after = value.slice(caret);
  const endOfLine = after.indexOf('\n');
  const remainder = endOfLine < 0 ? after : after.slice(0, endOfLine);
  const linePrefix = prefix.slice(start);
  const before = codeLines(prefix);
  const current = before.pop();
  const stack = [];
  for (const line of before) {
    if (line.opens) stack.push(line);
    else if (line.keyword === 'end') stack.pop();
  }

  const originalIndent = current.indent;
  let indent = originalIndent;
  let nextIndent = indent;
  let closing = '';
  const parent = stack.at(-1);

  if (!remainder.trim() && !current.continued && !before.at(-1)?.continued) {
    if (current.opens) {
      if (parent && indentWidth(indent) <= indentWidth(parent.indent)) {
        indent = parent.indent + indentStep;
      }
      nextIndent = indent + indentStep;
      const following = endOfLine < 0 ? [] : codeLines(after.slice(endOfLine + 1));
      if (!alreadyClosed(following, indent)) closing = '\n' + indent + 'end';
    } else if (Object.hasOwn(branchParents, current.keyword)) {
      if (parent?.keyword === branchParents[current.keyword]) {
        indent = parent.indent + (parent.keyword === 'switch' ? indentStep : '');
      }
      nextIndent = indent + indentStep;
    } else if (current.keyword === 'end' && parent) {
      indent = parent.indent;
      nextIndent = indent;
    }
  }

  const whitespace = '\n' + nextIndent;
  if (indent === originalIndent) return { start: caret, text: whitespace + closing, caret: caret + whitespace.length };
  const header = indent + linePrefix.slice(originalIndent.length);
  return { start, text: header + whitespace + closing, caret: start + header.length + whitespace.length };
}

function alreadyClosed(lines, indent) {
  let depth = 0;
  for (const line of lines) {
    if (line.keyword === 'end') {
      if (indentWidth(line.indent) < indentWidth(indent)) return false;
      if (depth === 0) return true;
      depth--;
    } else if (line.opens) {
      depth++;
    }
  }
  return false;
}

$('code').addEventListener('input', updateCode);
$('code').addEventListener('scroll', () => { $('line-numbers').scrollTop = $('code').scrollTop; });
const editorKeys = document.querySelector('.editor-keys');
editorKeys.addEventListener('pointerdown', event => {
  if (event.target.closest('button') && document.activeElement === editor) event.preventDefault();
});
editorKeys.addEventListener('click', event => {
  const key = event.target.closest('button');
  if (!key) return;
  const { insert, close = '' } = key.dataset;
  const { selectionStart: start, selectionEnd: end } = editor;
  const selectedText = close ? editor.value.slice(start, end) : '';
  editor.focus({ preventScroll: true });
  replaceEditorText(start, end, insert + selectedText + close, start + insert.length + selectedText.length);
});

function replaceEditorText(start, end, text, caret) {
  editor.setSelectionRange(start, end);
  // Chromium's insertText preserves the textarea's native undo history.
  if (!document.execCommand('insertText', false, text)) {
    editor.setRangeText(text, start, end);
    updateCode();
  }
  editor.setSelectionRange(caret, caret);
}

$('code').addEventListener('beforeinput', event => {
  const end = editor.selectionEnd;
  if (event.inputType !== 'insertLineBreak' || event.isComposing || !event.cancelable || editor.selectionStart !== end) return;

  const edit = autoIndent(editor.value, end);
  if (edit.text === '\n') return;
  event.preventDefault();
  replaceEditorText(edit.start, end, edit.text, edit.caret);
});
$('code').addEventListener('keydown', event => {
  if (event.isComposing) return;
  if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
    event.preventDefault();
    run(event.shiftKey ? 'check' : 'run');
  } else if (event.key === 'Tab' && !event.shiftKey) {
    event.preventDefault();
    replaceEditorText(editor.selectionStart, editor.selectionEnd, indentStep, editor.selectionStart + indentStep.length);
  }
});
$('reset').addEventListener('click', () => {
  if ($('code').value !== selected.starter && !window.confirm('คืนโค้ดเริ่มต้นของข้อนี้หรือไม่')) return;
  $('code').value = selected.starter;
  delete storage[selected.id];
  results.delete(selected.id);
  save();
  syncLines();
  refreshProgress();
  renderResults();
});
$('run').addEventListener('click', () => run('run'));
$('check').addEventListener('click', () => run('check'));
$('download-code').addEventListener('click', () => {
  const url = URL.createObjectURL(new Blob([$('code').value], { type: 'text/plain;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = selected.filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});
$('solution').addEventListener('toggle', async () => {
  if (!$('solution').open || !selected) return;
  const id = selected.id;
  $('solution-code').textContent = 'กำลังโหลดเฉลย…';
  try {
    const code = staticEdition
      ? (await api('./solutions.json'))[id]
      : (await api('/api/solution?id=' + encodeURIComponent(id))).code;
    if (id === selected.id && $('solution').open) $('solution-code').textContent = code;
  } catch (error) {
    if (id === selected.id) $('solution-code').textContent = error.message;
  }
});
window.addEventListener('hashchange', () => {
  const problem = problems.find(item => '#' + item.id === location.hash);
  if (problem) select(problem);
});

if (staticEdition) {
  $('engine').textContent = 'ฝึกออนไลน์';
  $('engine-error').hidden = false;
  $('engine-error').textContent = 'เขียนและบันทึกโค้ดในหน้านี้ได้ หากต้องการรัน ให้ดาวน์โหลดไฟล์ .m แล้วอัปโหลดเข้า MATLAB Online เวอร์ชันนี้ไม่มีการตรวจเคสซ่อนอัตโนมัติ';
  $('local-controls').hidden = true;
  $('run-shortcut').hidden = true;
  $('local-results').hidden = true;
  $('online-controls').hidden = false;
} else {
  loadStatus();
}
try {
  const payload = await api(staticEdition ? './catalog.json' : '/api/problems');
  ({ problems, groups } = payload);
  $('source-gaps').querySelector('p').textContent = payload.sourceGaps;
  renderNav();
  filterProblems();
  select(problems.find(item => '#' + item.id === location.hash) || problems[0]);
  $('loading').hidden = true;
  $('practice').hidden = false;
  document.querySelector('.mobile-actions').hidden = false;
} catch (error) {
  $('loading').textContent = 'โหลดโจทย์ไม่ได้ · ' + error.message;
}
