'use strict';
/* =====================================================================
   ORDER DATA — pure: what is sent to place_order(), how stored orders
   are read back, and the words for both. No DOM, no network.
   ===================================================================== */
const STATUSES = [
  { id: 'new', name: 'جديد' }, { id: 'confirmed', name: 'متأكد' }, { id: 'deposit_paid', name: 'العربون وصل' },
  { id: 'in_production', name: 'بيتطبع' }, { id: 'ready', name: 'جاهز' }, { id: 'shipped', name: 'اتشحن' },
  { id: 'delivered', name: 'اتسلّم' }, { id: 'cancelled', name: 'ملغي' }, { id: 'returned', name: 'مرتجع' }
];
const PAY_LABEL = { cod: 'كاش عند الاستلام', deposit: 'عربون والباقي عند الاستلام', agreed: 'متفق عليه مع العميل' };
const orderNumber = n => 'ZK-' + n;

/** Random version-4 id; works without crypto.randomUUID (older phones). */
function newId() {
  const bytes = new Uint8Array(16);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) crypto.getRandomValues(bytes);
  else for (let i = 0; i < 16; i++) bytes[i] = Math.floor(Math.random() * 256);
  const hex = Array.from(bytes, (b, i) => {
    const v = i === 6 ? (b & 15) | 64 : i === 8 ? (b & 63) | 128 : b;
    return v.toString(16).padStart(2, '0');
  }).join('');
  return hex.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5');
}

/* Only what the database needs: never a preview, a picture or a price. */
function designPayload(d) {
  if (!d) return null;
  if (d.kind === 'library') return { kind: d.kind, id: d.id };
  if (d.kind === 'text') return { kind: d.kind, text: d.text, font: d.font, color: d.color };
  if (d.kind === 'upload') return { kind: d.kind, file: d.file };
  return { kind: d.kind };
}
function itemPayload(item) {
  const c = item.config;
  return {
    product: c.productId, fabric: c.fabricId, color: c.colorId, size: c.size, method: c.methodId,
    placements: c.placements, print_size: c.printSize, qty: c.qty,
    design: designPayload(item.design), layout: item.layout || {}
  };
}
function orderPayload(o) {
  return {
    request_id: o.requestId, items: o.items.map(itemPayload), customer: o.customer,
    coupon: o.coupon || '', payment: o.payment, expected_total: o.expectedTotal
  };
}

const DRAWABLE_DESIGNS = ['library', 'text', 'upload', 'manual'];
/** A stored order, as the admin page draws it. Anything unexpected is left blank. */
function readOrderRow(r) {
  const text = v => typeof v === 'string' ? v : '';
  const num = v => Number.isFinite(v) ? v : 0;
  return {
    uuid: text(r.id), number: orderNumber(num(r.order_no)), status: text(r.status),
    date: text(r.created_at).slice(0, 10), source: text(r.source), payment: text(r.payment), coupon: text(r.coupon_code),
    total: num(r.total), deposit: num(r.deposit_due),
    customer: { name: text(r.customer_name), phone: text(r.phone), gov: text(r.governorate), address: text(r.address), notes: text(r.notes) },
    items: (r.order_items || []).map(i => {
      const config = i.config || {};
      return {
        name: text(i.product_name), color: text(i.color_name), size: text(i.size), qty: num(i.qty), total: num(i.line_total),
        config: Object.assign({}, config, { placements: Array.isArray(config.placements) ? config.placements : [] }),
        design: i.design && DRAWABLE_DESIGNS.indexOf(i.design.kind) !== -1 ? i.design : { kind: 'manual' },
        layout: i.layout || {},
        print: Array.isArray(i.prints) && i.prints[0] ? i.prints[0] : {}
      };
    })
  };
}

/* Database refusals, in words the person ordering can act on. */
const ORDER_ERRORS = {
  price_changed: 'السعر اتغيّر من ساعة ما فتحت الصفحة. راجع الإجمالي ودوس تأكيد تاني.',
  bad_coupon: 'كود الخصم مبقاش شغال. ارجع للسلة وشيله.',
  unavailable: 'فيه قطعة في السلة بقت مش متاحة. شيلها واختار غيرها.',
  method_rule: 'طريقة الطباعة دي مبقتش تنفع للقطعة. شيلها من السلة واختارها تاني.',
  missing_file: 'ملف التصميم مش موجود. شيل القطعة وارفع الصورة تاني.',
  bad_design: 'التصميم ده مينفعش يتطلب. شيل القطعة واختار تصميم تاني.',
  bad_name: 'اكتب اسمك.', bad_phone: 'رقم الموبايل مش صحيح.', bad_governorate: 'اختار المحافظة.',
  bad_address: 'اكتب العنوان بالتفصيل (لحد 300 حرف).', bad_qty: 'الكمية من 1 لـ 500.',
  bad_items: 'الطلب الواحد لحد 30 قطعة مختلفة.',
  too_many: 'فيه طلبات كتير ورا بعض. استنى شوية أو كلّمنا على واتساب.'
};
/** True when the database answered and said no; false when no answer came. */
const orderRefusal = e => String((e && e.message) || '').split(':')[0] in ORDER_ERRORS;
function orderErrorText(e) {
  const [code, detail] = String((e && e.message) || '').split(':');
  const text = ORDER_ERRORS[code];
  if (!text) return 'الطلب ماوصلش. اتأكد من النت ودوس تأكيد تاني.';
  return detail ? text + ' (' + detail + ')' : text;
}

/** The language of the page the customer is reading: the message to the shop is written in it. */
const pageLanguage = () => (typeof document !== 'undefined' && document.documentElement.lang === 'en') ? 'en' : 'ar';

/** Arabic store text in the page's language (English when the visitor reads English and the text is known). */
function inPageLanguage(text) {
  if (pageLanguage() !== 'en' || typeof window === 'undefined' || !window.zayakTranslate) return text;
  const english = window.zayakTranslate(text);
  return english === null || english === undefined ? text : english;
}

/** o: { orderNo, name, total, deposit, lines: [text] }; lang: 'ar' or 'en' (default: the page's) */
function whatsappOrderText(o, lang) {
  const en = (lang || pageLanguage()) === 'en';
  const money = n => en ? 'EGP ' + n.toLocaleString('en-US') : n.toLocaleString('en-US') + ' ج.م';
  return (en
    ? ["Hi ZAYAK, I'm " + o.name + ' and I placed order ' + orderNumber(o.orderNo) + ':']
    : ['أهلاً زيّك، أنا ' + o.name + ' وعملت طلب رقم ' + orderNumber(o.orderNo) + ':'])
    .concat(o.lines.map(l => '- ' + l))
    .concat([(en ? 'Total: ' : 'الإجمالي: ') + money(o.total)])
    .concat(o.deposit ? [(en ? 'Deposit: ' : 'العربون: ') + money(o.deposit)] : [])
    .join('\n');
}
