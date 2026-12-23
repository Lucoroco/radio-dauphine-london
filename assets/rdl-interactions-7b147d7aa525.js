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
const memberLink = document.createElement('a');
function showPortalLink() {
  const loggedIn = document.cookie.split('; ').includes('__Host-rdl-menu=1');
  memberLink.href = loggedIn ? '/dashboard' : '/members';
  memberLink.textContent = loggedIn ? 'My Dashboard' : 'Members Login';
}
memberLink.style.fontSize = '1rem';
showPortalLink();
window.addEventListener('pageshow', showPortalLink);
panel.insertBefore(memberLink, panel.querySelector('.social-links'));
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
    fill: 'backwards',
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
    : [{opacity:0}, {opacity:1}], {duration: fullMotion ? 360 : 160});
  play(bars, fullMotion
    ? [{transform:'rotate(0deg)'}, {transform:'rotate(90deg)'}]
    : [{opacity:.3}, {opacity:1}], {duration: fullMotion ? 320 : 160});
  links.forEach((link, index) => play(link, fullMotion
    ? [{opacity:0,transform:'translateX(24px)'}, {opacity:1,transform:'none'}]
    : [{opacity:0},{opacity:1}], {
      duration: fullMotion ? 230 : 160,
      delay: fullMotion ? 65 + Math.min(index,8)*30 : 0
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
      : [{opacity:startOpacity}, {opacity:0}], {duration: fullMotion ? 280 : 140, fill:'both'});
    play(bars, fullMotion
      ? [{transform:barsTransform},{transform:'rotate(0deg)'}]
      : [{opacity:1},{opacity:0}], {duration: fullMotion ? 260 : 140, fill:'both'});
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

;
// Web3Forms public form routing key; the recipient address is not exposed.
window.RDL_CONTACT_DELIVERY = Object.freeze({
  provider: 'web3forms',
  url: 'https://api.web3forms.com/submit',
  key: 'e5f116a5-55a3-4583-9f47-273456f7cd33'
});

;
(() => {
  const fullMotion = document.documentElement.dataset.rdlMotion !== 'reduced';
  const footer = document.querySelector('.station-footer');
  const header = document.querySelector('.mast');
  if (!footer) return;
  const trigger = document.createElement('button');
  trigger.type = 'button';
  trigger.className = 'rdl-contact-trigger';
  trigger.setAttribute('aria-haspopup', 'dialog');
  trigger.setAttribute('aria-controls', 'rdl-contact-dialog');
  trigger.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="M21 11.5a9 9 0 0 1-9 9 9.8 9.8 0 0 1-4.2-1L3 21l1.5-4.8A9 9 0 1 1 21 11.5Z"/><path d="M8 10h8M8 14h5"/></svg><span>Contact us</span>';
  const dialog = document.createElement('dialog');
  dialog.id = 'rdl-contact-dialog';
  dialog.className = 'rdl-contact-dialog';
  dialog.setAttribute('aria-labelledby','rdl-contact-title');
  dialog.innerHTML = `<button class="rdl-contact-close" type="button" aria-label="Close contact form">&times;</button>
    <h2 id="rdl-contact-title">Contact us</h2>
    <p>Questions, ideas or feedback? We'd love to hear from you.</p>
    <form class="rdl-contact-form">
      <label class="rdl-contact-mode"><span><strong>Send anonymously</strong><small id="rdl-contact-mode-help">Include your email so we can reply.</small></span><input type="checkbox" role="switch" aria-describedby="rdl-contact-mode-help" name="anonymous" aria-label="Send anonymously"></label>
      <div class="rdl-contact-email"><div><label>Email address<input type="email" name="email" autocomplete="email" required maxlength="254" placeholder="you@example.com"></label></div></div>
      <label>Your message<textarea name="message" required maxlength="3000" placeholder="Write your message here..."></textarea></label>
      <div class="rdl-contact-trap" aria-hidden="true"><label>Leave blank<input name="website" tabindex="-1" autocomplete="off"></label></div>
      <button class="rdl-contact-send" type="submit">Send message</button>
      <p class="rdl-contact-status" role="status" aria-live="polite"></p>
    </form>`;
  document.body.append(trigger, dialog);
  const form = dialog.querySelector('form');
  const delivery = window.RDL_CONTACT_DELIVERY || null;
  const anonymous = form.elements.anonymous;
  const email = form.elements.email;
  const emailWrap = dialog.querySelector('.rdl-contact-email');
  const help = dialog.querySelector('#rdl-contact-mode-help');
  const status = dialog.querySelector('.rdl-contact-status');
  const send = dialog.querySelector('.rdl-contact-send');
  const syncMode = () => {
    const active = anonymous.checked;
    emailWrap.classList.toggle('is-anonymous', active);
    emailWrap.inert = active;
    email.required = !active;
    email.disabled = active;
    if (active) email.value = '';
    help.textContent = active ? 'No email address will be sent.' : 'Include your email so we can reply.';
  };
  anonymous.addEventListener('change', syncMode);
  const setStatus = (message, error = false) => {
    status.textContent = message;
    status.dataset.error = String(error);
  };
  let sending = false;
  let openingAnimation;
  trigger.addEventListener('click', () => {
    if (dialog.open) return;
    const start = trigger.getBoundingClientRect();
    dialog.showModal();
    if (!Element.prototype.animate) return;
    openingAnimation?.cancel();
    const end = dialog.getBoundingClientRect();
    openingAnimation = dialog.animate(fullMotion ? [
      {transformOrigin:'top left', transform:`translate(${start.left-end.left}px, ${start.top-end.top}px) scale(${start.width/end.width}, ${start.height/end.height})`, opacity:.8},
      {transformOrigin:'top left', transform:'none', opacity:1}
    ] : [{opacity:0},{opacity:1}], {
      duration:fullMotion ? 380 : 180, easing:'cubic-bezier(.22,.75,.2,1)'
    });
  });
  dialog.querySelector('.rdl-contact-close').addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', e => { if (e.target === dialog) {
    const r = dialog.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) dialog.close();
  }});
  form.addEventListener('submit', async e => {
    e.preventDefault();
    if (sending || !delivery) return;
    const message = form.elements.message.value.trim();
    if (!message) { setStatus('Please write a message.', true); return; }
    sending = true; send.disabled = true; send.textContent = 'Sending…'; setStatus('');
    try {
      const data = {subject:'New message - Radio Dauphine London',from_name:'RDL website',anonymous:anonymous.checked?'Yes':'No',message,botcheck:!!form.elements.website.value};
      if(!anonymous.checked) data.email=email.value.trim();
      if(delivery.provider==='web3forms')data.access_key=delivery.key;
      else {data._subject=data.subject;data._honey=form.elements.website.value;delete data.botcheck;}
      const response = await fetch(delivery.url, {method:'POST',headers:{'Content-Type':'application/json','Accept':'application/json'},body:JSON.stringify(data),signal:AbortSignal.timeout(18000)});
      const result = await response.json();
      if (!response.ok || ![true,'true'].includes(result.success) || /activat|confirm/i.test(result.message||'')) throw new Error('Submission failed');
      form.reset(); syncMode(); setStatus('Thank you! Your message has been sent.');
    } catch {
      setStatus('Your message could not be sent. Please try again in a moment.',true);
    } finally { sending = false;send.disabled = false;send.textContent = 'Send message'; }
  });
  // Keep the floating button above the blue footer, and remove it once the page content has scrolled away.
  let frame = 0;
  let previousLift = null;
  const position = () => {
    frame = 0;
    const footerTop = footer.getBoundingClientRect().top;
    const headerBottom = header?.getBoundingClientRect().bottom || 0;
    const height = trigger.offsetHeight || 45;
    const lift = Math.max(0, window.innerHeight - footerTop);
    if (lift !== previousLift) {
      trigger.style.transform = `translateY(-${lift}px)`;
      previousLift = lift;
    }
    const hidden = footerTop < headerBottom + height + 24;
    if (trigger.hidden !== hidden) trigger.hidden = hidden;
  };
  const schedule = () => { if (!frame) frame = requestAnimationFrame(position); };
  window.addEventListener('scroll', schedule, {passive:true});
  window.addEventListener('resize', schedule, {passive:true});
  new ResizeObserver(schedule).observe(document.body);
  syncMode(); position();
  // Show the announcement on direct entry and reload, but not on routine internal navigation.
  const introKey = 'rdl-contact-welcome-v1';
  function welcome() {
    if (!delivery || trigger.hidden || document.hidden || dialog.open ||
        !Element.prototype.animate) return;
    try {
      const internalVisit = document.referrer && new URL(document.referrer).origin === location.origin;
      const reload = performance.getEntriesByType('navigation')[0]?.type === 'reload';
      if (internalVisit && !reload && sessionStorage.getItem(introKey)) return;
      sessionStorage.setItem(introKey, '1');
    } catch { /* The animation is still safe if session storage is unavailable. */ }
    const overlay = document.createElement('div');
    overlay.className = 'rdl-contact-intro';
    overlay.setAttribute('aria-hidden', 'true');
    const backdrop = document.createElement('div');
    backdrop.className = 'rdl-contact-intro-backdrop';
    const card = document.createElement('div');
    card.className = 'rdl-contact-intro-card';
    card.append(trigger.querySelector('svg').cloneNode(true));
    const copy = document.createElement('div');
    copy.className = 'rdl-contact-intro-copy';
    copy.innerHTML = '<span class="rdl-contact-intro-prefix">You can now</span><span class="rdl-contact-intro-label">Contact us<span class="rdl-contact-intro-punct">!</span></span>';
    card.append(copy);
    overlay.append(backdrop,card);
    document.body.append(overlay);
    document.documentElement.classList.add('rdl-intro-active');
    trigger.classList.add('rdl-intro-hidden');
    let timer, done = false;
    const events = ['wheel','touchstart','keydown','pagehide'];
    const stop = () => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      overlay.remove();
      document.documentElement.classList.remove('rdl-intro-active');
      trigger.classList.remove('rdl-intro-hidden');
      events.forEach(name => window.removeEventListener(name,stop));
      document.removeEventListener('visibilitychange',stop);
    };
    events.forEach(name => window.addEventListener(name,stop,{passive:true}));
    document.addEventListener('visibilitychange',stop);
    overlay.addEventListener('pointerdown',stop,{once:true});
    const initial = {left:(innerWidth-Math.min(374,innerWidth-32))/2,top:(innerHeight-112)/2,width:Math.min(374,innerWidth-32),height:112};
    const px = value => value+'px';
    const rectFrame = r => ({left:px(r.left),top:px(r.top),width:px(r.width),height:px(r.height)});
    Object.assign(card.style,rectFrame(initial));
    if (!fullMotion) {
      overlay.animate([{opacity:0},{opacity:1}], {duration:180,fill:'both'});
      timer = setTimeout(() => {
        overlay.animate([{opacity:1},{opacity:0}], {duration:200,fill:'both'}).finished.then(stop,stop);
      },800);
      return;
    }
    // Render the blur at a fixed radius and blend its layer with the live page.
    // Only transforms and opacity change during the flight, so the browser
    // need not recalculate layout or the blur radius on every frame.
    backdrop.animate([{opacity:0},{opacity:1}], {
      duration:180,easing:'ease-out',fill:'both'
    });
    const entrance = card.animate([
      {opacity:0,transform:'scale(.94)',transformOrigin:'center'},
      {opacity:1,transform:'scale(1)',transformOrigin:'center'}
    ], {duration:220,easing:'cubic-bezier(.2,.8,.2,1)',fill:'both'});

    timer = setTimeout(() => {
      if (done || trigger.hidden) { stop(); return; }
      entrance.cancel();
      const destination = trigger.getBoundingClientRect();
      const dx = destination.left - initial.left;
      const dy = destination.top - initial.top;
      const sx = destination.width / initial.width;
      const sy = destination.height / initial.height;
      const pace = {duration:780,easing:'cubic-bezier(.65,.04,.22,1)',fill:'both'};

      // A copy of the real button appears at the end of the morph, matching its
      // exact typography, icon, colour and corner radius at the landing point.
      const landing = trigger.cloneNode(true);
      landing.classList.remove('rdl-intro-hidden');
      landing.classList.add('rdl-intro-target');
      landing.removeAttribute('aria-controls');
      landing.setAttribute('aria-hidden','true');
      landing.tabIndex = -1;
      Object.assign(landing.style,rectFrame(destination),{right:'auto',bottom:'auto',opacity:'0'});
      overlay.append(landing);

      const flight = card.animate([
        {transform:'translate(0,0) scale(1,1)'},
        {transform:`translate(${dx}px,${dy}px) scale(${sx},${sy})`}
      ], pace);
      landing.animate([
        {transform:`translate(${-dx}px,${-dy}px) scale(${1/sx},${1/sy})`},
        {transform:'translate(0,0) scale(1,1)'}
      ], pace);
      card.animate([{opacity:1},{opacity:1,offset:.78},{opacity:0}],pace);
      landing.animate([{opacity:0},{opacity:0,offset:.78},{opacity:1}],pace);
      backdrop.animate([{opacity:1},{opacity:0}], pace);
      copy.animate([{transform:'translateY(9px)'},{transform:'translateY(0)'}],pace);
      copy.querySelector('.rdl-contact-intro-prefix').animate([
        {opacity:1},{opacity:0,offset:.53},{opacity:0}
      ],pace);
      copy.querySelector('.rdl-contact-intro-punct').animate([
        {opacity:1},{opacity:0,offset:.65},{opacity:0}
      ],pace);

      // Always release the page after the animation, including on slow devices.
      timer = setTimeout(stop, pace.duration + 300);
      flight.finished.then(() => {
        if (done) return;
        stop();
        if (!trigger.hidden) {
          trigger.classList.add('rdl-contact-landed');
          setTimeout(() => trigger.classList.remove('rdl-contact-landed'), 440);
        }
      },stop);
    },800);
  }
  if (document.hidden) document.addEventListener('visibilitychange', welcome, {once:true});
  else welcome();
  if (!delivery) { send.disabled=true;send.textContent='Email delivery pending';setStatus('The contact service is being activated. Please check back shortly.'); }
})();
