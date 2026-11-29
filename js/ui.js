'use strict';
/* =====================================================================
   FEEDBACK: toast, confirm dialog, focus trap, number count
   ===================================================================== */
function toast(msg, type) {
  const host = $('#toasts');
  const el = document.createElement('div');
  el.className = 'toast' + (type === 'error' ? ' error' : '');
  el.textContent = msg;
  host.appendChild(el);
  while (host.children.length > 3) host.removeChild(host.firstChild);
  setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 260); }, 3200);
}

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
function trapTab(container, e) {
  if (e.key !== 'Tab') return;
  const items = $$(FOCUSABLE, container).filter(el => el.offsetParent !== null || el === document.activeElement);
  if (!items.length) return;
  const first = items[0], last = items[items.length - 1];
  if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
  else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
}

/* In-page confirm (no window.confirm). Resolves true/false. */
let modalBackdrop = null;
function askConfirm(title, text, yesLabel) {
  return new Promise(resolve => {
    const m = $('#confirm');
    const prevFocus = document.activeElement;
    if (!modalBackdrop) { modalBackdrop = document.createElement('div'); modalBackdrop.className = 'backdrop open'; modalBackdrop.style.zIndex = '78'; document.body.appendChild(modalBackdrop); }
    modalBackdrop.hidden = false;
    $('#confirm-title').textContent = title;
    $('#confirm-text').textContent = text;
    $('#confirm-yes').textContent = yesLabel || 'أيوه';
    m.hidden = false;
    $('#confirm-no').focus();
    const done = val => {
      m.hidden = true; modalBackdrop.hidden = true;
      m.removeEventListener('keydown', onKey); $('#confirm-yes').onclick = null; $('#confirm-no').onclick = null; modalBackdrop.onclick = null;
      if (prevFocus && prevFocus.focus) prevFocus.focus();
      resolve(val);
    };
    const onKey = e => { if (e.key === 'Escape') { e.stopPropagation(); done(false); } else trapTab(m, e); };
    m.addEventListener('keydown', onKey);
    $('#confirm-yes').onclick = () => done(true);
    $('#confirm-no').onclick = () => done(false);
    modalBackdrop.onclick = () => done(false);
  });
}

/* Animated count for prices (text only, ~380ms, skipped with reduced motion). */
function countTo(el, value, suffix) {
  if (!el) return;
  const sfx = suffix == null ? ' ج.م' : suffix;
  const from = typeof el._val === 'number' ? el._val : value;
  el._val = value;
  if (el._raf) cancelAnimationFrame(el._raf);
  const paint = v => { el.textContent = Math.round(v).toLocaleString('en-US') + sfx; };
  if (reduceMotion || from === value) { paint(value); return; }
  const t0 = performance.now(), dur = 380;
  const step = now => {
    const k = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - k, 3);
    paint(from + (value - from) * e);
    if (k < 1) el._raf = requestAnimationFrame(step);
  };
  el._raf = requestAnimationFrame(step);
}

/* =====================================================================
   ROUTER — plain hashes only: #home (default), #design, #admin, and the
   info pages of pages.js (all drawn in #view-info)
   ===================================================================== */
const VIEWS = ['home', 'store', 'design', 'account', 'info', 'admin'];
let currentView = null;
let currentPage = null;       // the view, or the name of the info page inside it
let pendingScroll = null;
function route() {
  const hash = (location.hash || '').replace(/^#/, '');
  const info = isInfoPage(hash) ? hash : '';
  const v = info ? 'info' : (hash !== 'info' && VIEWS.indexOf(hash) !== -1 ? hash : 'home');
  const changed = (info || v) !== currentPage;
  currentPage = info || v;
  currentView = v;
  document.body.dataset.page = v;
  VIEWS.forEach(name => { $('#view-' + name).hidden = name !== v; });
  $$('[data-nav]').forEach(a => { if (a.dataset.nav === v) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
  closeMenu();
  if (v === 'store') renderStore();
  if (v === 'design') renderDesign();
  if (v === 'account') openAccount();
  if (v === 'info') renderInfo(info);
  if (v === 'admin') openAdmin();
  if (pendingScroll && v === 'home') {
    const id = pendingScroll; pendingScroll = null;
    requestAnimationFrame(() => scrollToSection(id));
  } else if (changed) {
    window.scrollTo(0, 0);
    if (didFirstRoute) $('#view-' + v).focus({ preventScroll: true });
  }
  // small slide-up when switching pages (transform only; content is never hidden)
  if (changed && didFirstRoute && !reduceMotion) {
    const el = $('#view-' + v);
    el.classList.remove('view-enter'); void el.offsetWidth; el.classList.add('view-enter');
  }
  didFirstRoute = true;
  heroSetVisible(v === 'home');
  if (typeof initContact === 'function') initContact();
  if (typeof onScroll === 'function') onScroll();
}
let didFirstRoute = false;
function scrollToSection(id) {
  const el = document.getElementById(id);
  if (!el) return;
  el.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' });
  el.focus({ preventScroll: true });
}
function goDesign() { if (location.hash === '#design') route(); else location.hash = 'design'; }

function closeMenu() { const b = $('#menu-btn'); b.setAttribute('aria-expanded', 'false'); b.setAttribute('aria-label', 'افتح القائمة'); $('#mobile-nav').hidden = true; }

