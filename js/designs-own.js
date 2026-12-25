'use strict';
/* =====================================================================
   PRINT SHOP ARTWORK — designs the shop really prints, as images
   (docs/marketing/new-data-2026-12-25/src/site-designs.py cuts them out).
   Loads after designs-art.js (artImage) and before core.js.
   texture: the picture looks stitched, beaded or furry but is a flat print;
   the quick view says so.
   ===================================================================== */
const OWN_DESIGNS = [
  { id: 'xmassanta', name: 'بابا نويل الروش', season: 'xmas' },
  { id: 'xmasdeer', name: 'غزال الكريسماس', season: 'xmas', texture: true },
  { id: 'xmasmerry', name: 'Merry Christmas', season: 'xmas', texture: true },
  { id: 'xmashoho', name: 'HO HO HO', season: 'xmas', texture: true },
  { id: 'own01', name: 'ورد بلدي', set: 'girls', texture: true },
  { id: 'own02', name: 'وردة حمرا', set: 'girls', texture: true },
  { id: 'own03', name: 'توليب', set: 'girls', texture: true },
  { id: 'own04', name: 'انفجار', set: 'youth' },
  { id: 'own05', name: 'على المزيكا', set: 'youth' },
  { id: 'own06', name: 'حياة', set: 'ar' },
  { id: 'own07', name: 'الغزال والقمر', set: 'art' }
].map(d => ({ ...d, ready: true, svg: p => artImage(d.id, p) }));
