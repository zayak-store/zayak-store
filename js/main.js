'use strict';
function init() {
  loadCachedCatalog();
  heroInit();
  renderCats();
  renderFx(false);
  renderReady();
  renderWork();
  bindWorkClip();
  renderB2B();
  bindGlobal();
  bindDesign();
  bindStore();
  bindRail();
  bindDrawer();
  bindAdmin();
  updateBadge(false);
  window.addEventListener('hashchange', route);
  route();
  initContact();
  updateScrollFx();
  if (currentView === 'home') heroHeadlineEntrance();
  syncCatalog();
  initAccount();
}
init();
