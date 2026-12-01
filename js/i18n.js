'use strict';
/* =====================================================================
   LANGUAGE — Arabic is the source. In English mode this file translates
   what appears on screen, using the dictionary of i18n-en.js. It never
   changes values the server reads. Loads in <head>, before the page.
   Skipped: [data-no-i18n], the admin panel, SVG artwork and typed text.
   ===================================================================== */
(function () {
  const KEY = 'zayak-lang';
  let saved = null;
  try { saved = localStorage.getItem(KEY); } catch (e) { /* storage blocked: default language */ }
  const asked = new URLSearchParams(location.search).get('lang');
  const lang = (asked === 'en' || asked === 'ar') ? asked : (saved === 'en' ? 'en' : 'ar');
  const root = document.documentElement;
  root.lang = lang;
  root.dir = lang === 'en' ? 'ltr' : 'rtl';
  if (asked === lang) { try { localStorage.setItem(KEY, lang); } catch (e) { /* ignore */ } }

  /* the switch reloads the page: every view is drawn again in the chosen language */
  function switchLanguage() {
    const next = lang === 'en' ? 'ar' : 'en';
    try { localStorage.setItem(KEY, next); } catch (e) { /* the address below still carries the choice */ }
    const url = new URL(location.href);
    url.searchParams.set('lang', next);
    location.replace(url.href);
  }
  document.addEventListener('click', e => { if (e.target.closest && e.target.closest('[data-lang-switch]')) switchLanguage(); });

  const ARABIC = /[؀-ۿ]/;
  const squash = s => s.replace(/\s+/g, ' ').trim();
  const escapeRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  let exact = null, patterns = null;

  function prepare() {
    const dict = window.ZAYAK_EN;
    exact = new Map(Object.entries(dict.text));
    // "{}" is any text (translated too), "{=}" is text typed by a person (left as it is)
    patterns = dict.patterns.filter(([ar]) => ARABIC.test(ar)).map(([ar, en]) => ({
      raw: (ar.match(/\{=?\}/g) || []).map(h => h === '{=}'),
      re: new RegExp('^' + ar.split(/\{=?\}/).map(escapeRe).join('(.*?)') + '$'),
      en
    }));
  }

  /* English for one piece of text, or null when part of it is unknown. */
  function lookup(text, depth) {
    const key = squash(text);
    if (!key) return '';
    if (!ARABIC.test(key)) return key;
    if (exact.has(key)) return exact.get(key);
    if (depth > 4) return null;
    for (const p of patterns) {
      const m = key.match(p.re);
      if (!m) continue;
      const parts = m.slice(1).map((part, i) => (p.raw[i] ? part : lookup(part, depth + 1)));
      if (parts.every(part => part !== null)) { let i = 0; return p.en.replace(/\{\}/g, () => parts[i++]); }
    }
    for (const [mark, join] of [[' · ', ' · '], ['، ', ', '], [' + ', ' + '], [' / ', ' / '], [' – ', ' – ']]) {
      if (key.indexOf(mark) === -1) continue;
      const parts = key.split(mark).map(part => lookup(part, depth + 1));
      if (parts.every(part => part !== null)) return parts.join(join);
    }
    return compose(key);
  }

  /* Names built from known words ("هودي أسود"): longest known phrases first; a colour goes before the item. */
  function compose(key) {
    const words = key.split(' '), out = [];
    for (let i = 0; i < words.length;) {
      let j = words.length, found = null;
      for (; j > i; j--) {
        const phrase = words.slice(i, j).join(' ');
        if (!ARABIC.test(phrase)) { found = phrase; break; }
        if (exact.has(phrase)) { found = exact.get(phrase); break; }
      }
      if (found === null) return null;
      out.push({ ar: words.slice(i, j).join(' '), en: found });
      i = j;
    }
    if (out.length === 2 && window.ZAYAK_EN.colors.indexOf(out[1].ar) !== -1) out.reverse();
    return out.map(o => o.en).join(' ');
  }

  window.zayakTranslate = text => { if (!exact) prepare(); return lookup(String(text), 0); };
  if (lang !== 'en') return;

  const ATTRS = ['aria-label', 'title', 'placeholder', 'alt'];
  const SVG_LABELS = ['الصدر', 'الطول'];
  const skipped = el => !!(el && el.closest && el.closest('[data-no-i18n], #view-admin, script, style'));

  function translateText(node) {
    const value = node.nodeValue;
    if (!ARABIC.test(value)) return;
    const parent = node.parentElement;
    // what a person types in a textarea is theirs; its placeholder is still translated
    if (!parent || parent.tagName === 'TEXTAREA' || skipped(parent)) return;
    if (parent.namespaceURI === 'http://www.w3.org/2000/svg' && SVG_LABELS.indexOf(squash(value)) === -1) return;
    const english = window.zayakTranslate(value);
    if (english === null) return;
    // an <option> without a value sends its text: keep the Arabic as the value
    if (parent.tagName === 'OPTION' && !parent.hasAttribute('value')) parent.setAttribute('value', squash(value));
    const lead = /^\s/.test(value) ? ' ' : '', tail = /\s$/.test(value) ? ' ' : '';
    node.nodeValue = lead + english + tail;
  }
  function translateAttrs(el) {
    if (skipped(el)) return;
    ATTRS.forEach(name => {
      const value = el.getAttribute(name);
      if (!value || !ARABIC.test(value)) return;
      const english = window.zayakTranslate(value);
      if (english !== null) el.setAttribute(name, english);
    });
  }
  function translateTree(node) {
    if (node.nodeType === 3) { translateText(node); return; }
    if (node.nodeType !== 1) return;
    translateAttrs(node);
    node.childNodes.forEach(translateTree);
  }

  new MutationObserver(records => {
    if (!window.ZAYAK_EN) return;
    records.forEach(r => {
      if (r.type === 'childList') r.addedNodes.forEach(translateTree);
      else if (r.type === 'characterData') translateText(r.target);
      else translateAttrs(r.target);
    });
  }).observe(root, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
})();
