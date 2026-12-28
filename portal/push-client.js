let bound=null,card=null,boot=null,owner=null,state='idle';
const standalone=()=>matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;
const ios=()=>/iPad|iPhone|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
const mobile=()=>/Android|iPhone|iPad|iPod/i.test(navigator.userAgent)||matchMedia('(pointer:coarse)').matches;
const supported=()=>window.isSecureContext&&'serviceWorker' in navigator&&'PushManager' in window&&'Notification' in window;
const keyBytes=value=>Uint8Array.from(atob(value.replace(/-/g,'+').replace(/_/g,'/').padEnd(Math.ceil(value.length/4)*4,'=')),c=>c.charCodeAt(0));
const sameKey=(a,b)=>a&&b&&a.byteLength===b.byteLength&&new Uint8Array(a).every((v,i)=>v===b[i]);
const copy={idle:'Checking this device…',ready:'Enable notifications to receive new messages, announcements and booking updates even when RDL is closed.',connecting:'Connecting this device…',connected:'Notifications are active on this device.',ios:'On iPhone or iPad, add RDL to your Home Screen, open the app and enable notifications.',denied:'Notifications are blocked in your device or browser settings. Allow them there, then reopen RDL.',unsupported:'This browser does not support RDL notifications. Try an up-to-date Chrome or Safari.',error:'Notifications could not be connected. Please try again.'};
function updateUI(){
 const status=document.querySelector('[data-push-state]'),button=document.querySelector('[data-act="enablePush"]');
 if(status)status.textContent=copy[state];
 if(button)button.hidden=!['ready','error'].includes(state);
 if(card){const b=card.querySelector('.rdl-pwa-primary');b.disabled=state==='connecting';const s=card.querySelector('.rdl-pwa-status');s.hidden=state!=='error';s.textContent=copy[state];}
}
function setState(next){state=next;updateUI();}
function removeCard(){card?.remove();card=null;}
export function clearPushPrompt(){removeCard();bound=null;owner=null;boot=null;state='idle';}
function availability(){
 if(ios()&&!standalone())return 'ios';
 if(!supported())return 'unsupported';
 if(Notification.permission==='denied')return 'denied';
 return null;
}
export async function activatePush(api,user,isCurrent){
 const unavailable=availability();if(unavailable){setState(unavailable);return;}
 try{
   if(Notification.permission!=='granted'){
     // Permission must be requested directly from the user's tap.
     const permission=await Notification.requestPermission();
     if(!isCurrent())return;
     if(permission!=='granted'){removeCard();setState(permission==='denied'?'denied':'ready');return;}
   }
   await configurePush(api,user,isCurrent,true);
 }catch{if(isCurrent())setState('error');}
}
export async function configurePush(api,user,isCurrent,force=false){
 if(owner!==user.id){clearPushPrompt();owner=user.id;}
 const unavailable=availability();
 if(unavailable){removeCard();bound=null;setState(unavailable);return;}
 if(bound===user.id){setState('connected');return;}
 if(boot?.user===user.id){updateUI();return boot.promise;}
 if(Notification.permission!=='granted'){
   setState('ready');
   if(card||(!standalone()&&!mobile())||document.querySelector('.rdl-pwa-card'))return;
   const dismissedKey='rdl-push-dismissed-'+user.id;
   try{if(sessionStorage.getItem(dismissedKey))return;}catch{}
   card=document.createElement('aside');card.className='rdl-pwa-card';card.setAttribute('aria-label','Activate notifications');
   card.innerHTML='<div class="rdl-pwa-head"><img src="/portal/icon-192.png" alt=""><strong>Stay up to date</strong></div><p>Receive new messages, announcements and booking updates even when the RDL app is closed.</p><button type="button" class="rdl-pwa-primary">Enable notifications</button><button type="button" class="rdl-pwa-secondary">Not now</button><p class="rdl-pwa-status" role="status" hidden></p>';
   const el=card;
   el.querySelector('.rdl-pwa-secondary').onclick=()=>{try{sessionStorage.setItem(dismissedKey,'1');}catch{} removeCard();};
   el.querySelector('.rdl-pwa-primary').onclick=()=>activatePush(api,user,isCurrent);
   document.body.append(el);return;
 }
 if(state==='error'&&!force){updateUI();return;}
 setState('connecting');
 const job={user:user.id};
 boot=job;
 job.promise=(async()=>{
   try{
     await navigator.serviceWorker.register('/sw.js',{scope:'/'});
     const registration=await navigator.serviceWorker.ready;
     const {publicKey}=await api({action:'pushConfig'});
     if(boot!==job||!isCurrent())return;
     if(!publicKey)throw Error('Missing notification key');
     const serverKey=keyBytes(publicKey);
     let s=await registration.pushManager.getSubscription();
     if(s&&!sameKey(s.options.applicationServerKey,serverKey)){await s.unsubscribe();s=null;}
     if(!s)s=await registration.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:serverKey});
     if(boot!==job||!isCurrent())return;
     await api({action:'subscribePush',subscription:s.toJSON()});
     if(boot===job&&isCurrent()){bound=user.id;removeCard();setState('connected');}
   }catch{if(boot===job&&isCurrent())setState('error');}
   finally{if(boot===job)boot=null;}
 })();
 return job.promise;
}
export async function logoutPush(){
 clearPushPrompt();
 try{const registration=await navigator.serviceWorker?.getRegistration('/');const s=await registration?.pushManager.getSubscription();await s?.unsubscribe();}catch{}
}
