'use strict';
/* =====================================================================
   YOUTH ARTWORK — original designs, inner SVG for a 400x400 box.
   p = main ink, a = accent. Loads before core.js, which adds them to LIB.
   Ids are lower-case letters and digits (the database accepts only those).
   ===================================================================== */
const arabicText = (text, y, size, fill) =>
  `<text x="200" y="${y}" text-anchor="middle" direction="rtl" font-family="Alexandria, Tahoma, sans-serif" font-weight="900" font-size="${size}" fill="${fill}">${text}</text>`;
const spark = (x, y, r, fill) =>
  `<path d="M${x} ${y - r}L${x + r * 0.28} ${y - r * 0.28}L${x + r} ${y}L${x + r * 0.28} ${y + r * 0.28}L${x} ${y + r}L${x - r * 0.28} ${y + r * 0.28}L${x - r} ${y}L${x - r * 0.28} ${y - r * 0.28}Z" fill="${fill}"/>`;

const YOUTH_DESIGNS = [
  { id: 'rayek', name: 'رايق', ready: true, set: 'youth', svg: (p, a) =>
    `<path d="M72 190a128 128 0 0 1 256 0z" fill="${a}"/>` +
    [206, 230, 252].map((y, i) => `<rect x="${72 + i * 26}" y="${y}" width="${256 - i * 52}" height="${12 - i * 2}" rx="5" fill="${a}"/>`).join('') +
    arabicText('رايق', 350, 108, p) },
  { id: 'coffee', name: 'القهوة الأول', ready: true, set: 'youth', svg: (p, a) =>
    `<g fill="none" stroke="${a}" stroke-width="12" stroke-linecap="round"><path d="M158 96c-22-22 22-34 0-62"/><path d="M200 96c-22-22 22-34 0-62"/><path d="M242 96c-22-22 22-34 0-62"/></g>` +
    `<path d="M106 118h188v70a74 74 0 0 1-74 74h-40a74 74 0 0 1-74-74z" fill="${p}"/><path d="M294 134h14a36 36 0 0 1 0 72h-20" fill="none" stroke="${p}" stroke-width="16"/>` +
    `<rect x="96" y="274" width="208" height="14" rx="7" fill="${a}"/>` + arabicText('القهوة الأول', 352, 54, p) },
  { id: 'battery', name: 'محتاج شحن', ready: true, set: 'youth', svg: (p, a) =>
    `<rect x="72" y="92" width="232" height="124" rx="22" fill="none" stroke="${p}" stroke-width="16"/><rect x="314" y="128" width="26" height="52" rx="9" fill="${p}"/>` +
    `<rect x="98" y="118" width="40" height="72" rx="7" fill="${a}"/><path d="M222 112l-46 50h30l-14 40 52-56h-32z" fill="${a}"/>` +
    arabicText('محتاج شحن', 312, 62, p) },
  { id: 'sahran', name: 'سهران', ready: true, set: 'youth', svg: (p, a) =>
    `<path d="M236 44a104 104 0 1 0 74 164 86 86 0 0 1-74-164z" fill="${a}"/>` + spark(104, 92, 28, p) + spark(310, 100, 18, p) + spark(84, 208, 14, p) +
    arabicText('سهران', 344, 96, p) },
  { id: 'tape', name: 'شريط زمان', ready: true, set: 'youth', svg: (p, a) =>
    `<rect x="44" y="96" width="312" height="208" rx="20" fill="${p}"/><rect x="70" y="120" width="260" height="124" rx="10" fill="${a}"/>` +
    `<rect x="104" y="170" width="192" height="52" rx="26" fill="#0B0B0C"/><g fill="#FFFFFF"><circle cx="134" cy="196" r="17"/><circle cx="266" cy="196" r="17"/></g>` +
    `<g fill="#0B0B0C"><circle cx="134" cy="196" r="6"/><circle cx="266" cy="196" r="6"/></g>` +
    arabicText('ميكس زيّك', 154, 28, '#0B0B0C') +
    `<path d="M126 304l18-44h112l18 44z" fill="#0B0B0C" opacity=".55"/>` },
  { id: 'cat', name: 'قط مزاجنجي', ready: true, set: 'youth', svg: (p, a) =>
    `<path d="M98 140L92 56l70 44q38-12 76 0l70-44-6 84q22 34 22 74c0 70-56 112-124 112S76 284 76 214q0-40 22-74z" fill="${p}"/>` +
    `<path d="M62 214C52 84 348 84 338 214" fill="none" stroke="${a}" stroke-width="22" stroke-linecap="round"/><g fill="${a}"><rect x="42" y="192" width="48" height="86" rx="22"/><rect x="310" y="192" width="48" height="86" rx="22"/></g>` +
    `<g fill="none" stroke="#0B0B0C" stroke-width="11" stroke-linecap="round"><path d="M132 206q22 18 44 0"/><path d="M224 206q22 18 44 0"/><path d="M178 268q22 16 44 0"/></g><path d="M186 236h28l-14 16z" fill="#E4572E"/>` },
  { id: 'level', name: 'ليفل جديد', ready: true, set: 'youth', svg: (p, a) =>
    `<path d="M128 96h144c62 0 88 70 88 120 0 34-18 52-40 52-30 0-40-44-70-44h-100c-30 0-40 44-70 44-22 0-40-18-40-52 0-50 26-120 88-120z" fill="${p}"/>` +
    `<path d="M114 140h24v26h26v24h-26v26h-24v-26H88v-24h26z" fill="#0B0B0C"/><g fill="${a}" stroke="#0B0B0C" stroke-width="6"><circle cx="270" cy="148" r="16"/><circle cx="302" cy="178" r="16"/><circle cx="238" cy="178" r="16"/><circle cx="270" cy="208" r="16"/></g>` +
    arabicText('ليفل جديد', 344, 62, a) + spark(60, 66, 22, a) + spark(340, 66, 22, a) },
  { id: 'cairo', name: 'القاهرة بالليل', ready: true, set: 'youth', svg: (p, a) =>
    `<circle cx="200" cy="168" r="122" fill="${a}"/>` +
    `<path d="M40 262h42v-62h34v62h20v-40h36v40h12l8-176 8-22 8 22 8 176h14v-84h40v84h18v-52h30v52h42v18H40z" fill="${p}" stroke="#0B0B0C" stroke-width="5" stroke-linejoin="round"/>` +
    `<path d="M185 112h30M184 140h32M182 170h36M181 200h38M180 230h40" stroke="#0B0B0C" stroke-width="4"/>` + arabicText('القاهرة', 356, 70, p) },
  { id: 'mazagy', name: 'على مزاجي', ready: true, set: 'youth', svg: (p, a) =>
    arabicText('على', 140, 112, p) +
    `<g transform="rotate(-5 200 240)"><rect x="46" y="180" width="308" height="120" rx="16" fill="${a}"/>${arabicText('مزاجي', 270, 90, '#0B0B0C')}</g>` +
    spark(78, 90, 26, a) + spark(326, 350, 26, p) },
  { id: 'lotus', name: 'لوتس', ready: true, set: 'youth', svg: (p, a) =>
    `<path d="M200 62q54 74 0 188-54-114 0-188z" fill="${a}"/><path d="M96 112q92 22 98 142-100-24-98-142zM304 112q-92 22-98 142 100-24 98-142z" fill="${p}"/>` +
    `<path d="M40 190q106-8 148 74-110 26-148-74zM360 190q-106-8-148 74 110 26 148-74z" fill="${a}" opacity=".85"/>` +
    `<rect x="70" y="290" width="260" height="14" rx="7" fill="${p}"/><rect x="118" y="320" width="164" height="14" rx="7" fill="${p}"/>` }
];
