/* Capture Chrome's real installation event; never advertise an unavailable prompt. */
(()=>{
  const standalone=()=>matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;
  const mobile=()=>matchMedia('(max-width:860px) and (pointer:coarse)').matches;
  const ios=/iPad|iPhone|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
  const android=/Android/i.test(navigator.userAgent);
  let deferred,card,timer,installing=false;
  const key='rdl-install-dismissed-v2';
  const recent=()=>{try{return Date.now()-Number(localStorage.getItem(key)||0)<7*86400000;}catch{return false;}};
  const dismiss=()=>{try{localStorage.setItem(key,String(Date.now()));}catch{} card?.remove();card=null;window.dispatchEvent?.(new Event('rdl:install-card-closed'));};
  const syncButton=()=>{
    if(!card)return;
    const button=card.querySelector('.rdl-pwa-primary');
    button.disabled=installing;
    button.textContent=installing?'Opening Chrome…':deferred?'Install RDL App':ios?'How to install on iPhone':'Installation help';
    if(deferred&&!installing)card.querySelector('.rdl-pwa-instructions').innerHTML='';
  };
  const help=(current,failed=false)=>{
    current.querySelector('.rdl-pwa-instructions').innerHTML=ios?
      '<ol><li>Open this page in Safari and tap Share.</li><li>Select Add to Home Screen.</li><li>If shown, enable Open as Web App, then tap Add.</li></ol>':
      (failed?'<p role="status">Chrome did not complete the installation. Try reloading this page to request a new installation.</p>':'<p role="status">Chrome has not made its direct installation prompt available yet.</p>')+
      '<ol><li>Use an up-to-date Chrome browser (not Incognito).</li><li>Reload this page, or choose Install app in Chrome’s ⋮ menu.</li></ol>';
  };
  const show=()=>{
    if(!mobile()||standalone()||recent()||card||document.querySelector('.rdl-pwa-card'))return;
    if(!ios&&!android&&!deferred)return;
    card=document.createElement('div');card.className='rdl-pwa-card';card.setAttribute('aria-label','Install RDL');
    card.innerHTML='<div class="rdl-pwa-head"><img src="/portal/icon-192.png" alt=""><strong>Install RDL</strong></div><p>Open your member dashboard and receive notifications directly on your phone.</p><div class="rdl-pwa-instructions" aria-live="polite"></div><button type="button" class="rdl-pwa-primary"></button><button type="button" class="rdl-pwa-secondary">Maybe later</button>';
    const current=card;
    current.querySelector('.rdl-pwa-secondary').onclick=dismiss;
    current.querySelector('.rdl-pwa-primary').onclick=async()=>{
      if(installing)return;
      if(!deferred){help(current);return;}
      const prompt=deferred;deferred=null;installing=true;syncButton();
      try{
        // Call synchronously in the user gesture, before any asynchronous work.
        await prompt.prompt();
        const choice=await prompt.userChoice;
        if(card!==current)return;
        if(choice?.outcome==='dismissed'){dismiss();return;}
        // Acceptance is not proof that the OS finished installing the app.
        current.querySelector('.rdl-pwa-instructions').innerHTML='<p role="status">Installation requested in Chrome. If it does not finish, reload and try again.</p>';
      }catch(error){
        if(card===current)help(current,true);
        console.warn('RDL installation prompt unavailable',error?.name||'Error');
      }finally{installing=false;if(card===current)syncButton();}
    };
    document.body.append(card);syncButton();
  };
  window.addEventListener('beforeinstallprompt',event=>{
    if(!mobile()||standalone()||recent())return;
    event.preventDefault();deferred=event;
    clearTimeout(timer);
    show();syncButton();
  });
  window.addEventListener('appinstalled',()=>{
    dismiss();deferred=null;
    if(android&&mobile()&&'Notification' in window&&Notification.permission==='default'){
      Notification.requestPermission().then(()=>window.dispatchEvent(new Event('rdl:push-card-closed'))).catch(()=>{});
    }
  });
  window.addEventListener('rdl:push-card-closed',()=>{if(!standalone())show();});
  if('serviceWorker' in navigator&&window.isSecureContext)
    navigator.serviceWorker.register('/sw.js',{scope:'/'}).catch(error=>console.warn('RDL service worker could not register',error?.name||'Error'));
  if(mobile()&&!standalone())timer=setTimeout(show,1800);
})();

(()=>{
 if(typeof MutationObserver==='undefined')return;
 const link=document.querySelector('.mast-inner > .members-dashboard');
 if(!link)return;
 const media=matchMedia('(max-width: 760px)');
 const logo=document.querySelector(".mast .brand img");
 if(logo?.srcset&&!logo.srcset.includes("534w"))logo.srcset+=", /assets/10171a2c5898.png 534w";
 link.addEventListener('click',()=>{try{sessionStorage.setItem('rdl-return-from-portal','1');}catch{}});
 const label=()=>{link.textContent=media.matches?'Dashboard':'Members Dashboard';};
 label();media.addEventListener?.('change',label);
 const menu=document.querySelector('#all-pages');
 if(!menu)return;
 let leaving=false;
 menu.addEventListener('click',event=>{const a=event.target.closest('a[href]');if(!a||a.target==='_blank'||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;leaving=true;if(new URL(a.href,location.href).pathname==='/dashboard')try{sessionStorage.setItem('rdl-return-from-portal','1');}catch{}},true);
 window.addEventListener('pagehide',()=>{leaving=true;},true);
 new MutationObserver(()=>{
   if(leaving)return;
   if(menu.open&&!history.state?.rdlMenu)history.pushState({rdlMenu:true},'',location.href);
   else if(!menu.open&&history.state?.rdlMenu)history.back();
 }).observe(menu,{attributes:true,attributeFilter:['open']});
 window.addEventListener('popstate',()=>{if(menu.open&&!history.state?.rdlMenu)menu.querySelector('button').click();});
 window.addEventListener('pageshow',()=>{leaving=false;if(history.state?.rdlMenu&&!menu.open)history.replaceState(null,'',location.href);});
})();
