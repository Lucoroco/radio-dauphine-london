// Respect the device setting, with an explicit per-browser override for users
// who want to enable the full animations.
const motionParameter = new URLSearchParams(location.search).get('animations');
let motionPreference = motionParameter === 'on' ? 'on' : null;
try {
  if (motionParameter === 'on') localStorage.setItem('rdl-animations', 'on');
  if (motionParameter === 'auto') localStorage.removeItem('rdl-animations');
  motionPreference = localStorage.getItem('rdl-animations');
} catch { /* Motion still follows the device or the explicit URL preference. */ }
document.documentElement.dataset.rdlMotion =
  motionPreference === 'on' || !matchMedia('(prefers-reduced-motion: reduce)').matches
    ? 'full' : 'reduced';

const menu = document.getElementById('all-pages');
const opener = document.getElementById('open-pages');
const closer = menu.querySelector('button');
const panel = menu.querySelector('nav');
const bars = closer.querySelector('.rdl-bars');
const links = [...panel.querySelectorAll('a')];
const fullMotion = document.documentElement.dataset.rdlMotion === 'full';
let closing = false;
let menuAnimations = [];

function cancelAnimations() {
  menuAnimations.forEach(animation => animation.cancel());
  menuAnimations = [];
}

function play(element, frames, options) {
  const animation = element.animate(frames, {
    easing: 'cubic-bezier(.22,.68,.15,1)',
    fill: 'both',
    ...options
  });
  menuAnimations.push(animation);
  return animation;
}

opener.addEventListener('click', () => {
  if (menu.open) return;
  const rect = opener.getBoundingClientRect();
  menu.style.setProperty('--button-top', rect.top + 'px');
  menu.style.setProperty('--button-left', rect.left + 'px');
  closer.style.width = rect.width + 'px';
  closer.style.height = rect.height + 'px';
  cancelAnimations();
  menu.showModal();
  opener.setAttribute('aria-expanded', 'true');
  menu.classList.add('visible');
  // Some browsers offset fixed elements in the modal top layer when a
  // scrollbar gutter is reserved. Align the replacement to the actual opener.
  const displayed = closer.getBoundingClientRect();
  const leftCorrection = rect.left - displayed.left;
  const topCorrection = rect.top - displayed.top;
  menu.style.setProperty('--button-left', (rect.left + leftCorrection) + 'px');
  menu.style.setProperty('--button-top', (rect.top + topCorrection) + 'px');

  if (!Element.prototype.animate) return;
  play(panel, fullMotion
    ? [{transform:'translateX(100%)'}, {transform:'translateX(0)'}]
    : [{opacity:0}, {opacity:1}], {duration: fullMotion ? 520 : 180});
  play(bars, fullMotion
    ? [{transform:'rotate(0deg)'}, {transform:'rotate(90deg)'}]
    : [{opacity:.3}, {opacity:1}], {duration: fullMotion ? 460 : 180});
  if (fullMotion) {
    play(closer, [
      {boxShadow:'0 0 0 0 #173ad188'},
      {boxShadow:'0 0 0 14px #173ad100'}
    ], {duration:580});
  }
  links.forEach((link, index) => play(link, fullMotion
    ? [{opacity:0,transform:'translateX(24px)'}, {opacity:1,transform:'none'}]
    : [{opacity:0},{opacity:1}], {
      duration: fullMotion ? 340 : 180,
      delay: fullMotion ? 110 + Math.min(index,8)*55 : 0
    }));
});

async function closeMenu() {
  if (closing || !menu.open) return;
  closing = true;
  const panelStyle = getComputedStyle(panel);
  const startTransform = panelStyle.transform;
  const startOpacity = panelStyle.opacity;
  const barsTransform = getComputedStyle(bars).transform;
  cancelAnimations();
  if (Element.prototype.animate) {
    const exit = play(panel, fullMotion
      ? [{transform:startTransform}, {transform:'translateX(100%)'}]
      : [{opacity:startOpacity}, {opacity:0}], {duration: fullMotion ? 390 : 160});
    play(bars, fullMotion
      ? [{transform:barsTransform},{transform:'rotate(0deg)'}]
      : [{opacity:1},{opacity:0}], {duration: fullMotion ? 350 : 160});
    await Promise.allSettled([exit.finished]);
  }
  menu.close();
  menu.classList.remove('visible');
  cancelAnimations();
  opener.setAttribute('aria-expanded', 'false');
  closing = false;
  opener.focus({preventScroll:true});
}

closer.addEventListener('click', closeMenu);
menu.addEventListener('cancel', event => {
  event.preventDefault();
  closeMenu();
});
menu.addEventListener('click', event => {
  if (event.target === menu) closeMenu();
});
window.addEventListener('pagehide', () => {
  cancelAnimations();
  menu.classList.remove('visible');
  if (menu.open) menu.close();
  opener.setAttribute('aria-expanded','false');
  closing = false;
});
