// The catalog the site shipped before the real one (migration 0011): many fabrics, every print method.
// The 3D studio's price and rule tests compare JavaScript with SQL on a rich catalog, so they keep this copy.
export const LEGACY_OFFERS = { active: true, pct: 10, scope: 'hoodie' }

export const LEGACY_CATALOG = {
  products: [
    { id: 'tee', name: 'تيشرت عادي', base: 250, available: true, fabrics: ['light', 'heavy', 'poly'] },
    { id: 'oversize', name: 'تيشرت أوفرسايز', base: 320, available: true, fabrics: ['light', 'heavy', 'poly'] },
    { id: 'hoodie', name: 'هودي', base: 650, available: true, fabrics: ['melton', 'fur'] },
    { id: 'sweat', name: 'سويت شيرت', base: 520, available: true, fabrics: ['melton', 'fur'] },
  ],
  fabrics: [
    { id: 'light', name: 'قطن 100% خفيف', add: 0, available: true, polyester: false },
    { id: 'heavy', name: 'قطن تقيل', add: 60, available: true, polyester: false },
    { id: 'poly', name: 'بوليستر رياضي', add: 20, available: true, polyester: true },
    { id: 'melton', name: 'ميلتون', add: 0, available: true, polyester: false },
    { id: 'fur', name: 'ميلتون مبطن فرو', add: 120, available: true, polyester: false },
  ],
  colors: [
    { id: 'black', name: 'أسود', hex: '#17171A', light: false },
    { id: 'white', name: 'أبيض', hex: '#F6F6F3', light: true },
    { id: 'offwhite', name: 'أوف وايت', hex: '#ECE6D6', light: true },
    { id: 'grey', name: 'رمادي', hex: '#A3A3A8', light: true },
    { id: 'navy', name: 'كحلي', hex: '#1E2B47', light: false },
    { id: 'olive', name: 'زيتي', hex: '#4C5231', light: false },
    { id: 'beige', name: 'بيج', hex: '#D9C8A7', light: true },
  ],
  sizes: ['S', 'M', 'L', 'XL', 'XXL'],
  methods: [
    { id: 'dtf', name: 'DTF', price: 90, available: true, desc: '' },
    { id: 'rubber', name: 'رابر', price: 70, available: true, desc: '' },
    { id: 'vinyl', name: 'فينيل', price: 80, available: true, desc: '' },
    { id: 'foam', name: 'فوم', price: 120, available: true, desc: '' },
    { id: 'sub', name: 'سبليميشن', price: 60, available: true, desc: '' },
    { id: 'screen', name: 'سكرين', price: 45, available: true, desc: '' },
    { id: 'emb', name: 'تطريز', price: 150, available: true, desc: '' },
  ],
  printSizes: [
    { id: 'A6', mult: 0.5, box: 0.45 },
    { id: 'A5', mult: 0.7, box: 0.62 },
    { id: 'A4', mult: 1, box: 0.82 },
    { id: 'A3', mult: 1.5, box: 1 },
  ],
  placements: [
    { id: 'chest', name: 'صدر' },
    { id: 'back', name: 'ضهر' },
    { id: 'sleeve', name: 'كُم' },
  ],
  tiers: [
    { min: 1, pct: 0, label: '1–4' },
    { min: 5, pct: 7, label: '5–19' },
    { min: 20, pct: 15, label: '20–49' },
    { min: 50, pct: 22, label: '+50' },
  ],
  zones: { metro: 50, delta: 65, upper: 85, frontier: 110 },
  zoneNames: { metro: 'القاهرة الكبرى', delta: 'الدلتا والقناة', upper: 'الصعيد', frontier: 'المحافظات الحدودية' },
  screenMinQty: 20,
  bulkQty: 20,
}
