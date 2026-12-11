(() => {
  const fullMotion = document.documentElement.dataset.rdlMotion !== 'reduced';
  const footer = document.querySelector('.station-footer');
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
      {transformOrigin:'top left', transform:`translate(${start.left-end.left}px, ${start.top-end.top}px) scale(${start.width/end.width}, ${start.height/end.height})`, opacity:.8, borderRadius:'50px'},
      {transformOrigin:'top left', transform:'none', opacity:1, borderRadius:'20px'}
    ] : [{opacity:0},{opacity:1}], {
      duration:fullMotion ? 540 : 180, easing:'cubic-bezier(.22,.75,.2,1)'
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
  const position = () => {
    frame = 0;
    const footerTop = footer.getBoundingClientRect().top;
    const headerBottom = document.querySelector('.mast')?.getBoundingClientRect().bottom || 0;
    const height = trigger.offsetHeight || 45;
    const lift = Math.max(0, window.innerHeight - footerTop);
    trigger.style.transform = `translateY(-${lift}px)`;
    trigger.hidden = footerTop < headerBottom + height + 24;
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
    trigger.classList.add('rdl-intro-hidden');
    let timer, done = false;
    const events = ['wheel','touchstart','keydown','pagehide'];
    const stop = () => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      overlay.remove();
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
      },1100);
      return;
    }
    backdrop.animate([
      {opacity:0,backdropFilter:'blur(0px)'},
      {opacity:1,backdropFilter:'blur(12px)'}
    ],{duration:250,easing:'ease-out',fill:'both'});
    card.animate([{opacity:0,transform:'scale(.94)'},{opacity:1,transform:'scale(1)'}],
      {duration:300,easing:'cubic-bezier(.2,.8,.2,1)',fill:'both'});
    timer=setTimeout(() => {
      if (done || trigger.hidden) {stop();return;}
      const destination=trigger.getBoundingClientRect();
      const buttonStyle=getComputedStyle(trigger);
      const labelStyle=getComputedStyle(trigger.querySelector('span'));
      const label=copy.querySelector('.rdl-contact-intro-label');
      const icon=card.querySelector('svg');
      const pace={duration:1150,easing:'cubic-bezier(.65,.04,.22,1)',fill:'both'};
      // All geometry and the backdrop release share exactly the same timing curve.
      const flight=card.animate([
        {...rectFrame(initial),borderRadius:'30px',backgroundColor:getComputedStyle(card).backgroundColor,boxShadow:'0 18px 60px #0f1b4755',gap:getComputedStyle(card).gap,padding:getComputedStyle(card).padding},
        {...rectFrame(destination),borderRadius:buttonStyle.borderRadius,backgroundColor:buttonStyle.backgroundColor,boxShadow:buttonStyle.boxShadow,gap:buttonStyle.gap,padding:buttonStyle.padding}
      ],pace);
      backdrop.animate([{opacity:1,backdropFilter:'blur(12px)'},{opacity:0,backdropFilter:'blur(0px)'}],pace);
      label.animate([{fontSize:getComputedStyle(label).fontSize,fontWeight:800,color:getComputedStyle(label).color},{fontSize:labelStyle.fontSize,fontWeight:labelStyle.fontWeight,color:buttonStyle.color}],pace);
      icon.animate([{width:getComputedStyle(icon).width,height:getComputedStyle(icon).height,color:getComputedStyle(icon).color},{width:'21px',height:'21px',color:buttonStyle.color}],pace);
      copy.animate([{transform:'translateY(9px)'},{transform:'translateY(0)'}],pace);
      copy.querySelector('.rdl-contact-intro-prefix').animate([{opacity:1},{opacity:0,offset:.53},{opacity:0}],pace);
      copy.querySelector('.rdl-contact-intro-punct').animate([{opacity:1,maxWidth:'20px'},{opacity:0,maxWidth:'0px',offset:.65},{opacity:0,maxWidth:'0px'}],pace);
      flight.finished.then(() => {
        if (done) return;
        stop();
        if (!trigger.hidden) trigger.animate([
          {boxShadow: '0 5px 20px #173ad140, 0 0 0 0 #173ad166'},
          {boxShadow: '0 5px 20px #173ad140, 0 0 0 15px #173ad100'}
        ], {duration:600,easing:'ease-out'});
      },stop);
    },1150);
  }
  if (document.hidden) document.addEventListener('visibilitychange', welcome, {once:true});
  else welcome();
  if (!delivery) { send.disabled=true;send.textContent='Email delivery pending';setStatus('The contact service is being activated. Please check back shortly.'); }
})();
