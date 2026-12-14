(function (host) {
  'use strict';
  function create({ root } = {}) {
    if (!root || typeof root.querySelector !== 'function' || typeof root.addEventListener !== 'function') throw new Error('Cần phần tử gốc để khởi tạo giao diện di động.');
    const doc = root.ownerDocument || host.document, win = doc?.defaultView || host;
    const media = typeof win.matchMedia === 'function' ? win.matchMedia('(min-width:1050px)') : null;
    let mounted = false, menu = null, opener = null, opened = false, route = '', sheetExpanded = false;
    let sidebarTop = 0, menuTop = 0, selected = '';
    const desktop = () => media ? media.matches : Number(win.innerWidth) >= 1050;
    const controls = () => Array.from(root.querySelectorAll('[data-mobile-action="open"]'));
    const findMenu = () => root.querySelector('#mobile-menu');
    const sheet = () => root.querySelector('#answer-sheet-panel');
    const sheetToggle = () => root.querySelector('[data-mobile-action="sheet"]');
    const connected = element => Boolean(element && element.isConnected !== false && root.contains(element));
    const visible = element => connected(element) && !element.hidden && !element.disabled && (typeof element.getClientRects !== 'function' || element.getClientRects().length > 0);
    function focus(element) {
      if (!visible(element) || typeof element.focus !== 'function') return false;
      element.focus({ preventScroll: true }); return true;
    }
    function focusMain() {
      const heading = root.querySelector('main h1');
      if (heading && !heading.hasAttribute('tabindex')) heading.setAttribute('tabindex', '-1');
      focus(heading);
    }
    // The shell replaces both navigation lists on render. Restore each list
    // independently, without scrolling the document or moving a visible link.
    function restoreList(list, top, reveal) {
      if (!list) return;
      list.scrollTop = top;
      const active = reveal && list.querySelector('[aria-current="page"]');
      if (!active) return;
      const bounds = list.getBoundingClientRect(), item = active.getBoundingClientRect();
      if (item.top < bounds.top || item.bottom > bounds.bottom) {
        list.scrollTop += item.top - bounds.top - (list.clientHeight - item.height) / 2;
      }
      return active;
    }
    function expanded(value) {
      for (const control of controls()) control.setAttribute('aria-expanded', String(value));
      doc?.documentElement?.classList.toggle('mobile-menu-open', value);
    }
    function finishClose(restore) {
      const previous = opener; opener = null; opened = false; expanded(false);
      if (restore && !focus(previous)) focusMain();
    }
    function closeMenu(restore = true) {
      if (menu?.open) {
        menuTop = root.querySelector('.mobile-menu-body')?.scrollTop || 0;
        try { menu.close(); }
        catch (_) { menu.removeAttribute('open'); }
      }
      finishClose(restore);
    }
    function openMenu(control) {
      if (desktop() || control.disabled) return;
      const current = findMenu();
      if (menu !== current) { closeMenu(false); menu = current; }
      if (!connected(menu) || typeof menu.showModal !== 'function' || typeof menu.close !== 'function') return;
      if (menu.open) return;
      opener = control;
      try { menu.showModal(); opened = true; expanded(true); }
      catch (_) { finishClose(false); return; }
      focus(restoreList(root.querySelector('.mobile-menu-body'), menuTop, true));
    }
    function updateSheet() {
      const panel = sheet(), toggle = sheetToggle(); if (!panel) return;
      const hide = !desktop() && route === 'exam' && !sheetExpanded;
      if (hide && panel.contains(doc.activeElement)) focus(toggle);
      panel.hidden = hide;
      if (toggle) toggle.setAttribute('aria-expanded', String(!hide));
    }
    function toggleSheet() {
      if (desktop() || route !== 'exam' || !sheet()) return;
      sheetExpanded = !sheetExpanded; updateSheet();
    }
    function onClick(event) {
      const target = event.target?.closest?.('[data-mobile-action]');
      if (target && root.contains(target)) {
        const action = target.dataset.mobileAction;
        if (action === 'open') { event.preventDefault(); openMenu(target); return; }
        if (action === 'close' && menu?.contains(target)) { event.preventDefault(); closeMenu(true); return; }
        if (action === 'sheet') { event.preventDefault(); toggleSheet(); return; }
      }
      if (!menu?.open) return;
      if (event.target === menu) { closeMenu(true); return; }
      const link = event.target?.closest?.('.mobile-menu-link');
      if (!link || !menu.contains(link) || event.defaultPrevented || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button > 0) return;
      const hash = link.getAttribute('href');
      closeMenu(false);
      // A real hash change belongs to the app router. Same-route links need no history entry.
      if (hash === (win.location?.hash || '#home')) { event.preventDefault(); focusMain(); }
    }
    function onClose(event) {
      // A queued close from an old render, or a menu reopened before that event, is obsolete.
      if (event.target !== menu || menu.open) return;
      finishClose(opened);
    }
    function onCancel(event) {
      if (event.target !== menu || event.defaultPrevented) return;
      event.preventDefault(); closeMenu(true);
    }
    function onBreakpoint() {
      if (desktop()) {
        const previous = opener, wasOpen = opened || Boolean(menu?.open), active = doc.activeElement;
        const hiddenControl = controls().includes(active) && !visible(active);
        if (wasOpen) { closeMenu(false); if (!focus(previous)) focusMain(); }
        else { expanded(false); if (hiddenControl) focusMain(); }
        const sidebar = root.querySelector('.sidebar');
        restoreList(sidebar, sidebar?.scrollTop || sidebarTop, true);
      }
      updateSheet();
    }
    function mount() {
      if (mounted) return; mounted = true;
      root.addEventListener('click', onClick);
      root.addEventListener('close', onClose, true);
      root.addEventListener('cancel', onCancel, true);
      if (typeof media?.addEventListener === 'function') media.addEventListener('change', onBreakpoint);
      else if (typeof media?.addListener === 'function') media.addListener(onBreakpoint);
      else if (typeof win.addEventListener === 'function') win.addEventListener('resize', onBreakpoint);
    }
    function beforeRender() {
      if (desktop()) sidebarTop = root.querySelector('.sidebar')?.scrollTop || 0;
      closeMenu(false); menu = null;
    }
    function afterRender(options = {}) {
      const current = findMenu();
      if (menu !== current) { closeMenu(false); menu = current; }
      if (typeof options.route === 'string') route = options.route;
      if (route !== 'exam') sheetExpanded = false;
      if (desktop() && (opened || menu?.open)) closeMenu(false);
      else expanded(opened && Boolean(menu?.open));
      updateSheet();
      if (desktop()) restoreList(root.querySelector('.sidebar'), sidebarTop, selected !== options.selected);
      selected = options.selected;
    }
    return { mount, beforeRender, afterRender };
  }
  const api = { create };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else host.StudyMobile = api;
})(globalThis);
