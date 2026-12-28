/* RDL Web Push — the authenticated app and API always stay network-only. */
self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
const safeRoutes=new Set(['/dashboard','/dashboard?chat=1','/requests','/appointments','/equipment','/bookings','/notifications','/announcements']);
self.addEventListener('push',event=>{
  let payload={};
  try{payload=event.data?.json()||{};}catch{}
  const url=safeRoutes.has(payload.url)?payload.url:'/notifications';
  event.waitUntil(self.registration.showNotification(
    typeof payload.title==='string'?payload.title.slice(0,100):'Radio Dauphine London',
    {body:typeof payload.body==='string'?payload.body.slice(0,180):'Open RDL to view your update.',
      icon:'/portal/notification-icon.v1.png',badge:'/portal/notification-badge.v2.png',silent:payload.silent===true,
      tag:typeof payload.tag==='string'?payload.tag:'rdl-update',data:{url}}
  ));
});
self.addEventListener('notificationclick',event=>{
  const path=safeRoutes.has(event.notification.data?.url)?event.notification.data.url:'/notifications';
  const url=new URL(path,self.location.origin).href;
  event.notification.close();
  event.waitUntil((async()=>{
    // Focus first, while the notification tap still grants user activation.
    let windows=[];
    try{windows=await self.clients.matchAll({type:'window',includeUncontrolled:true});}catch{}
    const client=windows.find(c=>c.url===url)||windows.find(c=>{
      const current=new URL(c.url);
      return current.origin===self.location.origin&&(safeRoutes.has(current.pathname)||current.pathname==='/login'||current.pathname==='/resources'||current.pathname==='/groups'||current.pathname==='/admin'||current.pathname==='/settings'||current.pathname==='/analytics');
    });
    if(client){
      try{
        await client.focus();
        if(client.url===url){
          // Reopen the inbox even if the previous tap already consumed ?chat=1.
          if(path==='/dashboard?chat=1')client.postMessage({type:'RDL_NOTIFICATION_CLICK',path});
          return;
        }
        const navigated=await client.navigate(url);
        if(navigated){await navigated.focus();return;}
      }catch{}
    }
    // A discarded window, null navigation result, or unavailable focus must
    // never silently swallow the tap. Let the OS launch the installed PWA.
    await self.clients.openWindow(url);
  })());
});
