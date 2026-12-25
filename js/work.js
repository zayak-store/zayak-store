'use strict';
/* =====================================================================
   REAL WORK — photos of pieces we printed (assets/work) and a silent
   workshop clip. Each piece is asked for on WhatsApp.
   ===================================================================== */
const WORK_PIECES = [
  { image: 'hoodie-santa', name: 'هودي بابا نويل، طبعة على الضهر' },
  { image: 'mug-reindeer', name: 'مج الغزال' },
  { image: 'hoodie-reindeer', name: 'هودي الغزال، طبعة على الصدر' },
  { image: 'pouch-hoho', name: 'مقلمة قماش HO HO HO' },
  { image: 'mug-believe', name: 'مج Believe' }
];
const workPhoto = (image, small) => `assets/work/${image}${small ? '-s' : ''}.webp?v=1`;
function workTile(piece) {
  const href = whatsappLink('أهلاً زيّك، عايز زي ده: ' + piece.name + '. السعر كام؟');
  return `<li>
    <span class="work-pic"><img src="${workPhoto(piece.image)}" srcset="${workPhoto(piece.image, true)} 560w, ${workPhoto(piece.image)} 928w" sizes="(max-width: 759px) 46vw, 380px" alt="${esc(piece.name)}" width="928" height="1160" loading="lazy" decoding="async"></span>
    <h3>${esc(piece.name)}</h3>
    ${href ? `<a class="work-ask" href="${esc(href)}" target="_blank" rel="noopener" aria-label="عايز زيها: ${esc(piece.name)}">عايز زيها</a>` : ''}
  </li>`;
}
/* Drawn again when the WhatsApp number arrives; the clip keeps its place. */
function renderWork() {
  $$('#work-grid li:not(#work-clip)').forEach(li => li.remove());
  $('#work-clip').insertAdjacentHTML('afterend', WORK_PIECES.map(workTile).join(''));
}
/* The clip plays only while it is seen, never by itself with reduced motion, and the visitor can stop it. */
function bindWorkClip() {
  const video = $('#work-video'), button = $('#work-play');
  let stopped = reduceMotion, seen = false;
  const sync = () => {
    if (!seen || stopped || document.hidden) { video.pause(); return; }
    const started = video.play();
    if (started) started.catch(() => { /* the browser said no: the button still works */ });
  };
  const label = () => {
    button.setAttribute('aria-pressed', String(!video.paused));
    button.setAttribute('aria-label', video.paused ? 'شغّل الفيديو' : 'وقّف الفيديو');
  };
  video.addEventListener('play', label);
  video.addEventListener('pause', label);
  button.addEventListener('click', () => { stopped = !video.paused; seen = true; sync(); });
  document.addEventListener('visibilitychange', sync);
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(es => { seen = es[es.length - 1].isIntersecting; sync(); }, { threshold: 0.4 }).observe(video);
  }
}
