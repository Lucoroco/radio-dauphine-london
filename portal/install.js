/* A single install suggestion per week; no forced install or permission prompts. */
(()=>{
  const standalone=()=>matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;
  const mobile=()=>matchMedia('(max-width:860px) and (pointer:coarse)').matches;
  const ios=/iPad|iPhone|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
  let deferred,card,timer;
  const key='rdl-install-dismissed';
  const recent=()=>{try{return Date.now()-Number(localStorage.getItem(key)||0)<7*86400000;}catch{return false;}};
  const dismiss=()=>{try{localStorage.setItem(key,String(Date.now()));}catch{} card?.remove();card=null;};
  const show=()=>{
    if(!mobile()||standalone()||recent()||card||document.querySelector('.rdl-pwa-card'))return;
    if(!ios&&!deferred&& !/Android/i.test(navigator.userAgent))return;
    card=document.createElement('aside');card.className='rdl-pwa-card';card.setAttribute('aria-label','Install RDL');
    card.innerHTML='<div class="rdl-pwa-head"><img src="/portal/icon-192.png" alt=""><strong>Install RDL</strong></div><p>Open your member dashboard and receive notifications directly on your phone.</p><div class="rdl-pwa-instructions"></div><button type="button" class="rdl-pwa-primary">Install RDL App</button><button type="button" class="rdl-pwa-secondary">Maybe later</button>';
    card.querySelector('.rdl-pwa-secondary').onclick=dismiss;
    card.querySelector('.rdl-pwa-primary').onclick=async()=>{
      if(deferred){
        const prompt=deferred;deferred=null;
        try{await prompt.prompt();await prompt.userChoice;dismiss();return;}catch{}
      }
      card.querySelector('.rdl-pwa-instructions').innerHTML=ios?
       '<ol><li>Open this page in Safari and tap Share.</li><li>Select Add to Home Screen.</li><li>If shown, enable Open as Web App, then tap Add.</li></ol>':
       '<ol><li>Open this page in Chrome.</li><li>Tap the browser menu (⋮).</li><li>Choose Install app or Add to Home screen.</li></ol>';
      card.querySelector('.rdl-pwa-primary').hidden=true;
    };
    document.body.append(card);
  };
  window.addEventListener('beforeinstallprompt',event=>{
    if(!mobile()||standalone())return;
    event.preventDefault();deferred=event;
    clearTimeout(timer);timer=setTimeout(show,800);
  });
  window.addEventListener('appinstalled',()=>{dismiss();deferred=null;});
  if('serviceWorker' in navigator&&window.isSecureContext)
    navigator.serviceWorker.register('/sw.js',{scope:'/'}).catch(()=>{});
  if(mobile()&&!standalone())timer=setTimeout(show,1800);
})();
