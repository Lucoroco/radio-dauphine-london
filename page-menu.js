const menu = document.getElementById('all-pages');
const opener = document.getElementById('open-pages');
const closer = menu.querySelector('button');
const panel = menu.querySelector('nav');
let closing = false;

opener.addEventListener('click', () => {
  const rect = opener.getBoundingClientRect();
  menu.style.setProperty('--button-top', rect.top + 'px');
  menu.style.setProperty('--button-left', rect.left + 'px');
  closer.style.width = rect.width + 'px';
  closer.style.height = rect.height + 'px';
  menu.showModal();
  opener.setAttribute('aria-expanded', 'true');
  panel.getBoundingClientRect();
  requestAnimationFrame(() => requestAnimationFrame(() => {
    if (menu.open && !closing) menu.classList.add('visible');
  }));
});

async function closeMenu() {
  if (closing) return;
  closing = true;
  menu.classList.remove('visible');
  await Promise.allSettled(panel.getAnimations().map(animation => animation.finished));
  menu.close();
  opener.setAttribute('aria-expanded', 'false');
  closing = false;
  opener.focus({preventScroll:true});
}
closer.addEventListener('click', closeMenu);
menu.addEventListener('cancel', event => {
  event.preventDefault();
  closeMenu();
});
window.addEventListener('pagehide', () => {
  menu.classList.remove('visible');
  if (menu.open) menu.close();
  opener.setAttribute('aria-expanded','false');
});
