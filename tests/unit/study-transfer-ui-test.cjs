const assert = require('node:assert/strict');
const fs = require('node:fs');
const Transfer = require('../../dist/study-transfer');
global.StudyTransfer = Transfer;
const UI = require('../../dist/study-transfer-ui');
const initial = {
  version: 2,
  subjects: [{ id: 'alpha', name: 'Môn <A>', chapters: [{ id: 1, title: 'Chương <một>' }] }, { id: 'beta', name: 'Môn B', chapters: [{ id: 2, title: 'Chương hai' }] }],
  questions: [], exams: [], materials: []
};
const csv = 'question,A,B,C,D,answer\n"<img src=x onerror=alert(1)>",Một,Hai,Ba,Bốn,A';
const clone = value => JSON.parse(JSON.stringify(value));
const settle = async () => { for (let i = 0; i < 8; i++) await Promise.resolve(); };

// Focused DOM doubles exercise ownership and persistence guards. A separate
// native-browser suite checks file inputs, rendering and viewport geometry.
function harness(kind = 'questions') {
  const h = { library: clone(initial), selected: 'alpha', saves: 0, refreshes: 0, toasts: [], nodes: {} };
  class Node {
    constructor(role, section) { this.role = role; this.section = section; this.dataset = {}; this.disabled = false; this.hidden = false; this.value = ''; this.checked = false; this.innerHTML = ''; this.textContent = ''; }
    closest(selector) {
      if (selector === '[data-transfer-subject]') return this.section;
      if (selector === '#transfer-questions') return this.section?.kind === 'questions' ? this.section : null;
      if (selector === '[data-transfer-action]') return this.dataset.transferAction ? this : null;
      if (selector === '[data-transfer-form]') return this.role === 'form' ? this : this.form || null;
      if (selector === '[data-transfer-form="questions"]') return this.section?.kind === 'questions' ? (this.role === 'form' ? this : this.form || null) : null;
      return null;
    }
    focus() { this.focused = true; }
    setAttribute(name, value) { this[name] = value; }
  }
  h.listeners = new Map();
  h.app = {
    addEventListener(name, fn) { if (!h.listeners.has(name)) h.listeners.set(name, []); h.listeners.get(name).push(fn); },
    querySelector(selector) { return selector === '#transfer-' + (kind === 'questions' ? 'questions' : 'course') ? h.section : null; },
    querySelectorAll(selector) { return selector === '.transfer-section' ? [h.section] : []; },
    contains(node) { return node === h.section || node.section === h.section; }
  };
  h.saver = async next => { h.library = next; };
  h.ui = UI.create({
    getLibrary: () => h.library,
    getSubject: () => h.library.subjects.find(subject => subject.id === h.selected),
    saveLibrary: async next => { h.saves++; return h.saver(next); },
    refresh: () => { h.refreshes++; }, toast: text => h.toasts.push(text)
  });
  h.rebind = () => {
    const section = new Node('section'); section.section = section; section.kind = kind;
    section.id = kind === 'questions' ? 'transfer-questions' : 'transfer-course'; section.dataset.transferSubject = h.selected;
    h.section = section;
    for (const name of ['error', 'status', 'preview', 'fieldset', 'analyze', 'help']) h.nodes[name] = new Node(name, section);
    const form = new Node('form', section); form.dataset.transferForm = kind; h.nodes.form = form;
    h.fields = {};
    for (const name of ['transferText', 'transferDelimiter', 'transferChapter', 'transferSkipDuplicates', 'transferAllowPartial']) { h.fields[name] = new Node('input', section); h.fields[name].form = form; }
    h.fields.transferText.value = csv; h.fields.transferDelimiter.value = 'auto'; h.fields.transferChapter.value = h.selected === 'alpha' ? '1' : '2'; h.fields.transferSkipDuplicates.checked = true;
    form.elements = { namedItem: name => h.fields[name] };
    h.nodes.file = new Node('file', section); h.nodes.file.id = kind === 'questions' ? 'transfer-question-file' : 'transfer-course-file'; h.nodes.file.type = 'file'; h.nodes.file.form = form;
    h.nodes.apply = new Node('apply', section); h.nodes.apply.dataset.transferAction = kind === 'questions' ? 'import-questions' : 'import-course';
    h.nodes.duplicate = new Node('duplicate', section); h.nodes.duplicate.dataset.transferAction = 'duplicate-course';
    section.querySelector = selector => ({ '[data-transfer-error]': h.nodes.error, '[data-transfer-status]': h.nodes.status, '[data-transfer-preview]': h.nodes.preview, '[data-transfer-analyze]': h.nodes.analyze, '[data-transfer-form="questions"]': form, '#transfer-question-text': h.fields.transferText, '#transfer-question-file-help': h.nodes.help, '#transfer-course-file-help': h.nodes.help })[selector] || null;
    section.querySelectorAll = selector => selector === 'fieldset' ? [h.nodes.fieldset] : selector === '[data-transfer-save]' ? [h.nodes.apply, ...(kind === 'course' ? [h.nodes.duplicate] : [])] : [];
  };
  h.rebind();
  h.emit = (name, target) => {
    const event = { target, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; } };
    for (const fn of h.listeners.get(name) || []) fn(event);
    return event;
  };
  h.render = () => h.ui.render(kind === 'questions' ? 'manage-questions' : 'manage-data');
  h.render(); h.ui.mount(h.app); h.ui.mount(h.app);
  return h;
}

(async () => {
  const h = harness();
  const markup = h.render();
  assert.doesNotMatch(markup, /<h1\b/, 'Embedded section preserves the page h1');
  assert.match(markup, /Môn &lt;A&gt;/, 'Course names are escaped');
  assert.match(markup, /name="transferSkipDuplicates" checked/);
  assert.doesNotMatch(markup, /name="transferAllowPartial" checked/);
  assert.equal(h.ui.render('materials'), '');
  assert.equal(h.listeners.get('click').length, 1, 'Mount is idempotent');
  assert.equal(h.emit('click', { closest: () => null }).defaultPrevented, false, 'Unrelated clicks remain owned by existing controllers');
  assert.equal(h.emit('submit', h.nodes.form).defaultPrevented, true);
  assert.equal(h.saves, 0, 'Preview never writes');
  assert.match(h.nodes.preview.innerHTML, /&lt;img src=x onerror=alert\(1\)&gt;/);
  assert.doesNotMatch(h.nodes.preview.innerHTML, /<img\b/);
  assert.equal(h.nodes.apply.disabled, false);
  const textarea = h.fields.transferText; textarea.selectionStart = 16;
  textarea.value += '\n"Câu mới",Một,Hai,Ba,Bốn,B';
  h.emit('input', textarea);
  assert.equal(h.fields.transferText, textarea, 'Invalidation does not replace the editing control');
  assert.equal(textarea.selectionStart, 16, 'Invalidation preserves the cursor');
  assert.equal(h.nodes.apply.disabled, true);
  h.emit('submit', h.nodes.form);
  h.fields.transferAllowPartial.checked = true; h.emit('change', h.fields.transferAllowPartial);
  assert.equal(h.nodes.apply.disabled, true, 'Changing options invalidates preview');
  h.emit('submit', h.nodes.form);
  h.library.subjects[0].description = 'Changed after preview';
  h.emit('click', h.nodes.apply); await settle();
  assert.equal(h.saves, 0, 'Changed library snapshot cannot be committed');
  assert.match(h.nodes.error.textContent, /xem trước/);
  assert.equal(h.nodes.apply.disabled, true);
  h.emit('submit', h.nodes.form);
  h.saver = async () => { throw Error('Bộ nhớ đã đầy / quota'); };
  h.emit('click', h.nodes.apply); await settle();
  assert.equal(h.saves, 1);
  assert.match(h.nodes.error.textContent, /quota/);
  assert.match(h.nodes.preview.innerHTML, /Bản xem trước/);
  assert.equal(h.nodes.apply.disabled, false, 'Failure allows retry of the retained fresh preview');
  assert.equal(textarea.value.includes('Câu mới'), true);
  let finish;
  h.saver = next => new Promise(resolve => { finish = () => { h.library = next; resolve(); }; });
  h.emit('click', h.nodes.apply); h.emit('click', h.nodes.apply);
  assert.equal(h.saves, 2, 'Two clicks initiate only one pending save');
  assert.equal(h.nodes.apply.disabled, true);
  finish(); await settle();
  assert.equal(h.library.questions.length, 2);
  assert.equal(h.nodes.apply.disabled, true, 'Successful import consumes preview');
  assert.equal(h.selected, 'alpha');
  const before = textarea.value;
  h.nodes.file.files = [{ size: 2, name: 'bad.csv', arrayBuffer: async () => Uint8Array.from([255, 255]).buffer }];
  h.emit('change', h.nodes.file); await settle();
  assert.equal(textarea.value, before, 'Failed UTF-8 read retains pasted content');
  assert.match(h.nodes.error.textContent, /UTF-8/);
  h.selected = 'beta'; assert.doesNotMatch(h.render(), /Câu mới/);
  h.selected = 'alpha'; assert.match(h.render(), /Câu mới/, 'Draft stays with its original course');
  assert.doesNotMatch(h.render(), /data-transfer-action="import-questions"/, 'Course change clears its prior preview');

  const lineEndings = harness(), rawCsv = 'question,A,B,C,D,answer\r\n"First\r\nSecond",One,Two,Three,Four,A\r\n';
  let displayedText = lineEndings.fields.transferText.value;
  Object.defineProperty(lineEndings.fields.transferText, 'value', { get: () => displayedText, set: value => { displayedText = value.replace(/\r\n?/g, '\n'); } });
  const rawBytes = Buffer.from(rawCsv);
  lineEndings.nodes.file.files = [{ size: rawBytes.length, name: 'crlf.csv', arrayBuffer: async () => rawBytes.buffer.slice(rawBytes.byteOffset, rawBytes.byteOffset + rawBytes.byteLength) }];
  lineEndings.emit('change', lineEndings.nodes.file); await settle();
  assert.equal(displayedText.includes('\r'), false, 'Native-textarea double normalizes display line endings');
  lineEndings.render();
  lineEndings.fields.transferSkipDuplicates.checked = false; lineEndings.emit('change', lineEndings.fields.transferSkipDuplicates);
  lineEndings.emit('submit', lineEndings.nodes.form); lineEndings.emit('click', lineEndings.nodes.apply); await settle();
  assert.equal(lineEndings.library.questions[0].question, 'First\r\nSecond', 'Unedited UTF-8 file preserves embedded CRLF through preview and option changes');
  const savedURL = global.URL, savedDocument = global.document, savedTimeout = global.setTimeout;
  let downloadedBlob, downloadName;
  global.URL = { createObjectURL: blob => { downloadedBlob = blob; return 'blob:local-test'; }, revokeObjectURL: () => {} };
  global.document = { body: { appendChild() {} }, createElement: () => ({ click() { downloadName = this.download; }, remove() {} }) };
  global.setTimeout = fn => fn();
  try {
    const exportForm = Object.assign(Object.create(Object.getPrototypeOf(lineEndings.nodes.form)), lineEndings.nodes.form, { dataset: { transferForm: 'export-questions' }, elements: { namedItem: name => name === 'transferExportChapter' ? { value: '1' } : null } });
    lineEndings.emit('submit', exportForm);
    assert.equal(downloadName, 'tram-on-tap-alpha-cau-hoi-chuong-1.csv');
    const bytes = new Uint8Array(await downloadedBlob.arrayBuffer());
    assert.deepEqual(Array.from(bytes.slice(0, 3)), [239, 187, 191], 'Question CSV download retains its UTF-8 BOM');
    assert.match(new TextDecoder().decode(bytes), /First\r\nSecond/);
    assert.equal(lineEndings.saves, 1, 'CSV export does not write the library');
  } finally { global.URL = savedURL; global.document = savedDocument; global.setTimeout = savedTimeout; }

  const course = harness('course'), packText = JSON.stringify(Transfer.exportCourse(initial, 'beta'));
  const bytes = Buffer.from(packText);
  course.nodes.file.files = [{ size: bytes.length, name: 'mon.json', arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) }];
  course.emit('change', course.nodes.file); await settle(); course.emit('submit', course.nodes.form);
  assert.match(course.nodes.preview.innerHTML, /Môn B/);
  course.emit('click', course.nodes.apply); await settle();
  assert.equal(course.library.subjects.length, 3); assert.equal(course.selected, 'alpha');
  assert.equal(course.library.subjects[2].name, 'Môn B');
  assert.match(course.render(), /Thư viện hiện có 3 môn/);
  course.emit('click', course.nodes.duplicate); await settle();
  assert.equal(course.library.subjects.length, 4);
  assert.equal(course.library.subjects[3].name, 'Môn <A> (bản sao)');
  assert.notEqual(course.library.subjects[3].id, 'alpha');
  assert.equal(course.selected, 'alpha');

  const css = fs.readFileSync(require.resolve('../../dist/study-transfer.css'), 'utf8');
  assert.match(css, /min-width: 650px/); assert.match(css, /min-width: 1050px/);
  assert.doesNotMatch(css, /@media\s*\(max-width/);
  assert.match(css, /data-toolkit-reading="large"/);
  assert.match(css, /prefers-reduced-motion/);
  assert.match(css, /font-size: 1rem/);
  console.log('study-transfer UI targeted tests passed');
})().catch(error => { console.error(error); process.exitCode = 1; });
