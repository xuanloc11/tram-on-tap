const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const Mobile = require('../../dist/study-mobile');

// Small DOM doubles cover controller ownership and lifecycle. Native dialog trapping
// and viewport layout are checked by the separate real-browser regression suite.
class Hub {
  constructor() { this.listeners = new Map(); }
  addEventListener(type, listener, capture = false) {
    const listeners = this.listeners.get(type) || [];
    if (!listeners.some(entry => entry.listener === listener)) listeners.push({ listener, capture });
    this.listeners.set(type, listeners);
  }
  emit(type, input = {}) {
    const event = { target: this, button: 0, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; }, ...input };
    for (const { listener } of this.listeners.get(type) || []) listener(event);
    return event;
  }
}
class Element extends Hub {
  constructor(harness, attributes = {}, parent = null) {
    super(); this.harness = harness; this.ownerDocument = harness.document; this.parentElement = parent;
    this.attributes = new Map(Object.entries(attributes)); this.isConnected = true; this.hidden = false; this.disabled = false;
    this.dataset = {};
    for (const [key, value] of this.attributes) if (key.startsWith('data-')) this.dataset[key.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase())] = value;
  }
  getAttribute(name) { return this.attributes.get(name) ?? null; }
  setAttribute(name, value) { this.attributes.set(name, String(value)); }
  hasAttribute(name) { return this.attributes.has(name); }
  removeAttribute(name) { this.attributes.delete(name); if (name === 'open') this.open = false; }
  contains(node) { for (let item = node; item; item = item.parentElement) if (item === this) return true; return false; }
  closest(selector) {
    for (let item = this; item; item = item.parentElement) {
      if (selector === '[data-mobile-action]' && item.dataset.mobileAction) return item;
      if (selector === '.mobile-menu-link' && item.getAttribute('class')?.split(/\s+/).includes('mobile-menu-link')) return item;
    }
    return null;
  }
  getClientRects() {
    if (!this.isConnected || this.harness.media.matches && this.dataset.mobileEntry) return [];
    for (let item = this; item; item = item.parentElement) if (item.hidden || item.isDialog && !item.open) return [];
    return [{}];
  }
  focus() { assert(this.isConnected, 'Never focus a detached node'); this.ownerDocument.activeElement = this; this.focusCount = (this.focusCount || 0) + 1; }
}
class Dialog extends Element {
  constructor(harness, parent) { super(harness, { id: 'mobile-menu' }, parent); this.open = false; this.isDialog = true; this.opens = 0; }
  showModal() {
    if (this.harness.failOpen) throw Error('Dialog unavailable');
    this.nativeOpener = this.ownerDocument.activeElement; this.open = true; this.opens++;
    this.harness.nodes.close.focus();
  }
  close() {
    if (!this.open) return;
    this.open = false;
    if (this.nativeOpener?.isConnected) this.nativeOpener.focus();
    this.harness.closed.push(this);
  }
}
function harness({ desktop = false, legacyMedia = false, resizeFallback = false } = {}) {
  const h = { closed: [], mediaQueries: [], document: { activeElement: null }, failOpen: false };
  const classes = new Set();
  h.document.documentElement = { classList: { toggle(name, value) { if (value) classes.add(name); else classes.delete(name); }, contains: name => classes.has(name) } };
  const win = new Hub(), media = new Hub(); media.matches = desktop; h.media = media;
  win.innerWidth = desktop ? 1440 : 375;
  let hash = '#home'; h.historyWrites = 0;
  win.location = Object.defineProperty({}, 'hash', { get: () => hash, set: value => { h.historyWrites++; hash = value; } });
  for (const name of ['localStorage', 'sessionStorage', 'history']) Object.defineProperty(win, name, { get() { throw Error('Mobile UI must not access ' + name); } });
  if (!resizeFallback) win.matchMedia = query => { h.mediaQueries.push(query); return media; };
  if (legacyMedia) { media.addListener = listener => Hub.prototype.addEventListener.call(media, 'change', listener); media.addEventListener = undefined; }
  h.document.defaultView = win; h.window = win;
  h.root = new Element(h); h.root.querySelector = selector => ({ '#mobile-menu': h.nodes.menu, '#answer-sheet-panel': h.nodes.panel, '[data-mobile-action="sheet"]': h.nodes.toggle, 'main h1': h.nodes.heading })[selector] || null;
  h.root.querySelectorAll = selector => selector === '[data-mobile-action="open"]' ? [h.nodes.header, h.nodes.tabs] : [];
  h.replace = () => {
    if (h.nodes) for (const node of Object.values(h.nodes)) node.isConnected = false;
    const menu = new Dialog(h, h.root), panel = new Element(h, { id: 'answer-sheet-panel' }, h.root);
    h.nodes = {
      menu, panel,
      header: new Element(h, { 'data-mobile-action': 'open', 'data-mobile-entry': 'header', 'aria-controls': 'mobile-menu', 'aria-expanded': 'false' }, h.root),
      tabs: new Element(h, { 'data-mobile-action': 'open', 'data-mobile-entry': 'tabs', 'aria-controls': 'mobile-menu', 'aria-expanded': 'false' }, h.root),
      close: new Element(h, { 'data-mobile-action': 'close' }, menu),
      link: new Element(h, { class: 'mobile-menu-link', href: '#roadmap' }, menu),
      same: new Element(h, { class: 'mobile-menu-link', href: '#home' }, menu),
      heading: new Element(h, {}, h.root),
      toggle: new Element(h, { 'data-mobile-action': 'sheet', 'aria-controls': 'answer-sheet-panel', 'aria-expanded': 'false' }, h.root),
      answer: new Element(h, {}, panel), other: new Element(h, {}, h.root)
    };
  };
  h.flushClose = () => { for (const menu of h.closed.splice(0)) h.root.emit('close', { target: menu }); };
  h.click = target => h.root.emit('click', { target });
  h.resize = value => { media.matches = value; win.innerWidth = value ? 1440 : 375; if (resizeFallback) win.emit('resize'); else media.emit('change', { matches: value }); };
  h.locked = () => classes.has('mobile-menu-open');
  h.replace(); h.ui = Mobile.create({ root: h.root }); h.ui.mount(); h.ui.afterRender({ route: 'home', selected: 'home' });
  return h;
}

assert.deepEqual(Object.keys(Mobile), ['create']);
assert.throws(() => Mobile.create(), /phần tử gốc/);
const browserGlobal = {};
vm.runInNewContext(fs.readFileSync(require.resolve('../../dist/study-mobile'), 'utf8'), browserGlobal);
assert.equal(typeof browserGlobal.StudyMobile.create, 'function', 'UMD browser global');

// Binding is once per controller, including native close/cancel capture and breakpoint.
{
  const h = harness(); h.ui.mount(); h.ui.afterRender({ route: 'home' }); h.ui.afterRender({ route: 'home' });
  assert.deepEqual(h.mediaQueries, ['(min-width:1050px)']);
  for (const name of ['click', 'close', 'cancel']) assert.equal(h.root.listeners.get(name).length, 1);
  for (const name of ['close', 'cancel']) assert.equal(h.root.listeners.get(name)[0].capture, true);
  assert.equal(h.media.listeners.get('change').length, 1);
  assert.deepEqual(Object.keys(h.ui).sort(), ['afterRender', 'beforeRender', 'mount']);
}
// Both entry buttons reflect the same modal. Explicit close, backdrop and native
// Escape/cancel all release the lock and return to the connected opener.
{
  const h = harness();
  for (const [entry, dismiss] of [['header', 'close'], ['tabs', 'backdrop'], ['header', 'escape']]) {
    h.nodes[entry].focus(); h.click(h.nodes[entry]);
    assert.equal(h.nodes.menu.open, true); assert(h.locked());
    for (const key of ['header', 'tabs']) assert.equal(h.nodes[key].getAttribute('aria-expanded'), 'true');
    if (dismiss === 'escape') { const event = h.root.emit('cancel', { target: h.nodes.menu }); assert(event.defaultPrevented); }
    else h.click(h.nodes[dismiss === 'close' ? 'close' : 'menu']);
    assert.equal(h.nodes.menu.open, false); assert.equal(h.locked(), false);
    assert.equal(h.document.activeElement, h.nodes[entry]); h.flushClose();
    for (const key of ['header', 'tabs']) assert.equal(h.nodes[key].getAttribute('aria-expanded'), 'false');
  }
  h.nodes.header.disabled = true; h.click(h.nodes.header); assert.equal(h.nodes.menu.open, false);
}
// Real route changes keep the browser default and leave focus to the router.
// Same-hash navigation instead focuses main without adding history entries.
{
  const h = harness(); h.nodes.tabs.focus(); h.click(h.nodes.tabs);
  const changed = h.click(h.nodes.link); assert.equal(changed.defaultPrevented, false); assert.equal(h.nodes.menu.open, false); assert.equal(h.locked(), false);
  assert.notEqual(h.document.activeElement, h.nodes.heading, 'Do not race the router for changed hashes');
  h.nodes.heading.focus(); h.flushClose(); assert.equal(h.document.activeElement, h.nodes.heading, 'Queued close cannot steal router focus');
  h.nodes.header.focus(); h.click(h.nodes.header); const same = h.click(h.nodes.same);
  assert.equal(same.defaultPrevented, true); assert.equal(h.document.activeElement, h.nodes.heading); assert.equal(h.nodes.heading.getAttribute('tabindex'), '-1');
  assert.equal(h.historyWrites, 0); assert.equal(h.window.location.hash, '#home'); h.flushClose();
}
// Render replacement suppresses old focus restoration and stale native events.
{
  const h = harness(); h.nodes.header.focus(); h.click(h.nodes.header); const old = h.nodes;
  h.ui.beforeRender(); assert.equal(old.menu.open, false); assert.equal(h.locked(), false);
  h.replace(); h.ui.afterRender({ route: 'roadmap', selected: 'roadmap' }); h.nodes.heading.focus(); h.flushClose();
  assert.equal(h.document.activeElement, h.nodes.heading); assert.equal(old.header.focusCount, 2, 'Only native close restored old focus before replacement');
  h.nodes.tabs.focus(); h.click(h.nodes.tabs); assert.equal(h.nodes.menu.opens, 1, 'Delegation handles the current DOM');
  h.root.emit('close', { target: old.menu }); assert.equal(h.locked(), true, 'Old close does not unlock a new modal');
  h.ui.beforeRender(); h.ui.beforeRender(); assert.equal(h.locked(), false);
}
// A close event queued before reopening the same dialog is also obsolete.
{
  const h = harness(); h.nodes.header.focus(); h.click(h.nodes.header); h.click(h.nodes.close); h.click(h.nodes.header); h.flushClose();
  assert.equal(h.nodes.menu.open, true); assert.equal(h.locked(), true); h.ui.beforeRender();
}
// Breakpoint crossing closes the modal, reveals desktop navigation and clears
// hidden-control focus. Both modern and old MediaQueryList APIs are supported.
for (const options of [{}, { legacyMedia: true }, { resizeFallback: true }]) {
  const h = harness(options); h.nodes.tabs.focus(); h.click(h.nodes.tabs); h.resize(true);
  assert.equal(h.nodes.menu.open, false); assert.equal(h.locked(), false); assert.equal(h.document.activeElement, h.nodes.heading);
  h.flushClose(); assert.equal(h.document.activeElement, h.nodes.heading); h.click(h.nodes.header); assert.equal(h.nodes.menu.open, false);
  h.resize(false); h.click(h.nodes.header); assert.equal(h.nodes.menu.open, true); h.click(h.nodes.close);
}
// Answer sheet state survives question rerenders, resets when leaving exam,
// stays visible on desktop, and never leaves focus inside a collapsed panel.
{
  const h = harness(); h.ui.afterRender({ route: 'exam', selected: 'chapters' });
  assert.equal(h.nodes.panel.hidden, true); assert.equal(h.nodes.toggle.getAttribute('aria-expanded'), 'false');
  h.click(h.nodes.toggle); assert.equal(h.nodes.panel.hidden, false); assert.equal(h.nodes.toggle.getAttribute('aria-expanded'), 'true');
  h.ui.beforeRender(); h.replace(); h.ui.afterRender({ route: 'exam', selected: 'exams' }); assert.equal(h.nodes.panel.hidden, false);
  h.nodes.answer.focus(); h.click(h.nodes.toggle); assert.equal(h.nodes.panel.hidden, true); assert.equal(h.document.activeElement, h.nodes.toggle);
  h.resize(true); assert.equal(h.nodes.panel.hidden, false); assert.equal(h.nodes.toggle.getAttribute('aria-expanded'), 'true');
  h.nodes.answer.focus(); h.resize(false); assert.equal(h.nodes.panel.hidden, true); assert.equal(h.document.activeElement, h.nodes.toggle);
  h.click(h.nodes.toggle); h.ui.beforeRender(); h.replace(); h.ui.afterRender({ route: 'home' }); assert.equal(h.nodes.panel.hidden, false, 'Only mobile exam hides the answer panel');
  h.ui.beforeRender(); h.replace(); h.ui.afterRender({ route: 'exam' }); assert.equal(h.nodes.panel.hidden, true, 'New exam after leaving starts collapsed');
}
// A disconnected opener or failed native dialog cannot leave scroll locked.
{
  const h = harness(); h.failOpen = true; h.click(h.nodes.header); assert.equal(h.locked(), false);
  h.failOpen = false; h.nodes.header.focus(); h.click(h.nodes.header); h.nodes.header.isConnected = false; h.click(h.nodes.close);
  assert.equal(h.document.activeElement, h.nodes.heading); assert.equal(h.locked(), false);
}
console.log('PASS mobile controller: native-dialog lifecycle, delegated focus/cleanup, hash history, breakpoints and answer-sheet state; no storage or learning-state access.');
