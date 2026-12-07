'use strict';
/* =====================================================================
   INFO PAGES — #privacy, #shipping, #returns, #contact. Plain facts about
   how the store works today; change them here when the way of working changes.
   ===================================================================== */
const whatsappNumber = () => String(CONTACT.whatsapp || '').replace(/\D/g, '');
/* A WhatsApp link with the message already written; '' while there is no number. */
function whatsappLink(message) {
  const n = whatsappNumber();
  return n ? 'https://wa.me/' + n + (message ? '?text=' + encodeURIComponent(message) : '') : '';
}
function whatsappButton(label, message) {
  const href = whatsappLink(message);
  return href ? `<p><a class="btn btn-volt" href="${esc(href)}" target="_blank" rel="noopener">${esc(label)}</a></p>` : '';
}

function shippingTable() {
  const c = cat();
  const rows = Object.keys(c.zones).map(zone => {
    const places = GOVERNORATES.filter(g => g[1] === zone).map(g => g[0]).join('، ');
    return `<tr><th scope="row">${esc(c.zoneNames[zone])}<span class="places">${esc(places)}</span></th><td class="num">${fmt(c.zones[zone])}</td></tr>`;
  }).join('');
  return `<div class="table-wrap"><table><caption class="visually-hidden">سعر الشحن حسب المنطقة</caption>
    <thead><tr><th scope="col">المنطقة والمحافظات</th><th scope="col">الشحن</th></tr></thead><tbody>${rows}</tbody></table></div>`;
}

const INFO_PAGES = {
  privacy: {
    title: 'الخصوصية',
    body: () => `
      <p>بنجمع أقل بيانات تخلّي طلبك يوصلك.</p>
      <h2>بنجمع إيه</h2>
      <ul>
        <li>لما تطلب: الاسم، رقم الموبايل، المحافظة، العنوان، الملاحظات اللي كتبتها، وتفاصيل القطع.</li>
        <li>لما تضيف للسلة قطعة بصورة من جهازك: الصورة الأصلية بتترفع في مكان خاص، حتى لو ماكملتش الطلب.</li>
        <li>لو دخلت بحساب جوجل: اسمك وإيميلك وصورة حسابك اللي جوجل بيبعتها، وربط طلباتك بالحساب. مابنشوفش كلمة السر. الدخول اختياري.</li>
        <li>على جهازك انت: محتوى السلة، اختيار الوضع الفاتح أو الغامق، ونسخة من الأسعار علشان الموقع يفتح أسرع، وجلسة الدخول لو دخلت. تقدر تمسحهم من إعدادات المتصفح.</li>
      </ul>
      <h2>مين بيشوفها</h2>
      <ul>
        <li>فريق زيّك، علشان يأكد الطلب ويطبعه.</li>
        <li>شركة الشحن: الاسم والموبايل والعنوان، علشان التوصيل.</li>
        <li>ملفات التصميم اللي بترفعها مابتظهرش لأي زائر تاني.</li>
      </ul>
      <h2>بتتحفظ فين</h2>
      <p>قاعدة البيانات والملفات عند خدمة Supabase، على سيرفرات في أوروبا. الموقع بيحمّل خطوط من Google Fonts ومكتبة حركة من cdnjs، والخدمتين دول بيوصلهم عنوان الإنترنت بتاعك زي أي موقع بيستخدمهم.</p>
      <p>مفيش على الموقع دلوقتي أدوات تتبع إعلانية، ومابنبيعش بياناتك لحد.</p>
      <h2>تمسح بياناتك</h2>
      <p>ابعت لنا من نفس رقم الموبايل اللي طلبت بيه، أو بإيميل حسابك، ونمسح بياناتك وصورك وحسابك، إلا اللي لازم نحتفظ بيه علشان طلب لسه ماخلصش أو حسابات المتجر.</p>
      ${whatsappButton('اطلب مسح بياناتك', 'أهلاً زيّك، عايز أمسح بياناتي.')}`
  },
  shipping: {
    title: 'الشحن والدفع',
    body: () => `
      <p>بنشحن لكل محافظات مصر. سعر الشحن بيظهر في السلة حسب محافظتك قبل ما تأكد الطلب.</p>
      <h2>أسعار الشحن</h2>
      ${shippingTable()}
      <h2>الطلب بيوصل إمتى</h2>
      <p>المدة بتختلف حسب نوع الطباعة والكمية والمحافظة. بنقولك المدة على واتساب مع تأكيد الطلب، قبل ما تدفع أي حاجة.</p>
      <h2>الدفع</h2>
      <ul>
        <li><b>التصميمات الجاهزة:</b> كاش عند الاستلام، أو عربون بقيمة مصاريف الشحن لو تحب.</li>
        <li><b>التصميم المرفوع أو المكتوب:</b> عربون بقيمة تمن الطباعة + مصاريف الشحن، بإنستاباي أو محفظة، والباقي عند الاستلام.</li>
        <li><b>الكميات:</b> للفرق والشركات بنتفق على سعر خاص على واتساب.</li>
      </ul>
      <p>بيانات التحويل بنبعتهالك على واتساب بعد تأكيد الطلب. ماتحوّلش لأي رقم وصلك من حد تاني.</p>`
  },
  returns: {
    title: 'الاستبدال والاسترجاع',
    body: () => `
      <h2>القطع بتصميمات جاهزة</h2>
      <p>تقدر تستبدل أو ترجّع خلال 14 يوم من الاستلام، بشرط القطعة ماتكونش اتلبست أو اتغسلت وبحالتها.</p>
      <h2>القطع المعمولة مخصوص ليك</h2>
      <p>القطعة اللي عليها صورتك أو النص اللي كتبته بتتعمل ليك انت بس، فمابتترجعش ولا بتتبدل إلا لو فيها عيب أو الغلط من عندنا.</p>
      <h2>لو فيه عيب أو غلط من عندنا</h2>
      <p>عيب في الطباعة أو القماش، أو مقاس ولون غير اللي طلبته: كلّمنا خلال 30 يوم من الاستلام بصورة للقطعة، ونبدّلها أو نرجّع فلوسك.</p>
      ${whatsappButton('بلّغ عن مشكلة في طلب', 'أهلاً زيّك، عندي مشكلة في طلب رقم ZK-')}`
  },
  contact: {
    title: 'تواصل معانا',
    body: () => {
      const n = whatsappNumber();
      return `
      <p>زيّك متجر أونلاين بس. أسرع طريقة توصلنا بيها هي واتساب.</p>
      ${n ? `<p>رقم الواتساب: <b class="num" dir="ltr">+${esc(n)}</b></p>` : ''}
      ${whatsappButton('كلّمنا على واتساب', 'أهلاً زيّك، عندي سؤال.')}
      <h2>علشان نرد عليك أسرع</h2>
      <p>لو بتسأل عن طلب، ابعت رقم الطلب (بيبدأ بـ ZK).</p>`;
    }
  }
};
const isInfoPage = name => Object.prototype.hasOwnProperty.call(INFO_PAGES, name);

let shownInfoPage = 'privacy';
function renderInfo(name) {
  shownInfoPage = isInfoPage(name) ? name : shownInfoPage;
  const page = INFO_PAGES[shownInfoPage];
  const links = Object.keys(INFO_PAGES).map(key =>
    `<a href="#${key}"${key === shownInfoPage ? ' aria-current="page"' : ''}>${esc(INFO_PAGES[key].title)}</a>`).join('');
  $('#view-info').innerHTML = `<div class="wrap info">
    <nav class="info-nav" aria-label="صفحات المساعدة">${links}</nav>
    <h1>${esc(page.title)}</h1>
    ${page.body()}
  </div>`;
}
