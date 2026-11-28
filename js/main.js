'use strict';
function init() {
  loadCachedCatalog();
  init3dDesigner();
  heroInit();
  marqueeInit();
  renderCats();
  renderFx(false);
  renderReady();
  renderB2B();
  revealInit();
  bindGlobal();
  bindDesign();
  bindDrawer();
  bindAdmin();
  updateBadge(false);
  window.addEventListener('hashchange', route);
  route();
  initContact();
  updateScrollFx();
  if (currentView === 'home') heroHeadlineEntrance();
  syncCatalog();
}
init();
