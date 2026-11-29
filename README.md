# زيّك ستور (ZAYAK)

نسخة تجريبية من متجر زيّك: لبس وطباعة على الطلب في مصر.

**الموقع:** https://zayak-store.github.io/zayak-store/

- من غير framework ولا build: `index.html` + `css/styles.css` + ملفات `js/` (بتتحمّل بالترتيب؛ حساب السعر في `js/pure.js`).
- الـ 3D معمول بـ Three.js r128 (`vendor/three.min.js`، رخصة MIT). لو المتصفح مافيهوش WebGL بيرجع للعرض المسطح.
- فاتح بشكل افتراضي، وفيه زرار للوضع الغامق.
- الأسعار والخامات والألوان والعروض والكوبونات والشحن في قاعدة البيانات (`js/api.js` و `js/remote.js`). لسه أرقام تجريبية. الطلبات بيحسبها ويحفظها `place_order()` في قاعدة البيانات، والتصميمات المرفوعة في مكان خاص. المخزون لسه (المرحلة 4).
- الصفحات: `#home` الرئيسية، `#design` المصمم، `#admin` لوحة الأدمن (بتسجيل دخول)، و`#privacy` `#shipping` `#returns` `#contact` (نصها في `js/pages.js`).
- قاعدة البيانات والاختبارات: `app/supabase/migrations` و `app/tests` (`npm test` جوه `app`).
- الاختبارات فيها رحلة الشرا والأدمن والموبايل في متصفح حقيقي (`app/tests/e2e`). محتاجة Chrome أو Edge متثبت (أو `ZAYAK_BROWSER`)، ومابتتصلش بقاعدة البيانات الحقيقية.
- أي تعديل في ملفات `js/` أو `css/` لازم معاه رقم `?v=` جديد في `index.html`.
- `#store` المتجر (`js/store.js`)، و`#account` حساب العميل بجوجل و"طلباتي" (`js/account.js`، الزرار بيظهر لما جوجل يتفعل في Supabase).
- صور `assets/` بيطلّعها `node app/scripts/site-images.mjs` من فولدر `photos/` المحلي. لو الصور اتغيرت غيّر `IMAGE_VERSION` في `js/store.js`.
- التصميمات في `js/core.js` و`js/designs.js`.

ماتلبسش زي حد. البس زيّك.
