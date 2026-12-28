let bound=null,card=null,boot=null;
const standalone=()=>matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;
const keyBytes=value=>Uint8Array.from(atob(value.replace(/-/g,'+').replace(/_/g,'/').padEnd(Math.ceil(value.length/4)*4,'=')),c=>c.charCodeAt(0));
const sameKey=(a,b)=>a&&b&&a.byteLength===b.byteLength&&new Uint8Array(a).every((v,i)=>v===b[i]);
export function clearPushPrompt(){card?.remove();card=null;bound=null;}
export async function configurePush(api,user,isCurrent){
  if(!standalone()||!('serviceWorker' in navigator)||!('PushManager' in window)||!('Notification' in window)||Notification.permission==='denied')return;
  if(bound===user.id||boot===user.id)return;
  boot=user.id;
  try{
    const registration=await navigator.serviceWorker.register('/sw.js',{scope:'/'});
    await navigator.serviceWorker.ready;
    const {publicKey}=await api({action:'pushConfig'});
    if(!isCurrent()||!publicKey)return;
    const serverKey=keyBytes(publicKey);
    const bind=async()=>{
      if(!isCurrent())return;
      let s=await registration.pushManager.getSubscription();
      if(s&&!sameKey(s.options.applicationServerKey,serverKey)){await s.unsubscribe();s=null;}
      if(!s)s=await registration.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:serverKey});
      if(!isCurrent())return;
      await api({action:'subscribePush',subscription:s.toJSON()});
      if(isCurrent()){bound=user.id;card?.remove();card=null;}
    };
    if(Notification.permission==='granted'){
      await bind();
      return;
    }
    if(card)return;
    card=document.createElement('aside');card.className='rdl-pwa-card';card.setAttribute('aria-label','Activate notifications');
    card.innerHTML='<div class="rdl-pwa-head"><img src="/portal/icon-192.png" alt=""><strong>Stay up to date</strong></div><p>Enable notifications for bookings, appointments, RDL announcements and reminders.</p><button type="button" class="rdl-pwa-primary">Enable notifications</button><button type="button" class="rdl-pwa-secondary">Not now</button><p class="rdl-pwa-status" role="status" hidden></p>';
    const el=card;
    const dismissedKey='rdl-push-dismissed-'+user.id;
    try{if(sessionStorage.getItem(dismissedKey)){card=null;return;}}catch{}
    el.querySelector('.rdl-pwa-secondary').onclick=()=>{try{sessionStorage.setItem(dismissedKey,'1');}catch{} el.remove();card=null;};
    el.querySelector('.rdl-pwa-primary').onclick=async()=>{
      const btn=el.querySelector('.rdl-pwa-primary'),status=el.querySelector('.rdl-pwa-status');
      btn.disabled=true;
      try{
        // Call synchronously from the tap, before any asynchronous service work.
        if(await Notification.requestPermission()==='granted'){
          await bind();
          return;
        }
        try{sessionStorage.setItem(dismissedKey,'1');}catch{}
        el.remove();card=null;
      }catch{status.hidden=false;status.textContent='Notifications could not be connected. Please try again.';btn.disabled=false;}
    };
    document.body.append(el);
  }catch{ /* The portal remains usable when push is unavailable. */ }
  finally{if(boot===user.id)boot=null;}
}
export async function logoutPush(){
  clearPushPrompt();
  try{const registration=await navigator.serviceWorker?.getRegistration('/');const s=await registration?.pushManager.getSubscription();await s?.unsubscribe();}catch{}
}
