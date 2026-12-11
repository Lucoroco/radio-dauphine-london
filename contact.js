(() => {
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
      <p class="rdl-contact-privacy">Messages are delivered to RDL via Web3Forms. Anonymous mode does not include an email address. Please avoid including sensitive personal information.</p>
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
  trigger.addEventListener('click', () => { if (!dialog.open) dialog.showModal(); });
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
  if (!delivery) { send.disabled=true;send.textContent='Email delivery pending';setStatus('The contact service is being activated. Please check back shortly.'); }
})();
