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
      icon:'/portal/icon-192.png',badge:'/assets/rdl-favicon-64.v1.png',
      tag:typeof payload.tag==='string'?payload.tag:'rdl-update',data:{url}}
  ));
});
self.addEventListener('notificationclick',event=>{
  event.notification.close();
  const url=new URL(safeRoutes.has(event.notification.data?.url)?event.notification.data.url:'/notifications',self.location.origin).href;
  event.waitUntil((async()=>{
    const windows=await self.clients.matchAll({type:'window',includeUncontrolled:true});
    const client=windows.find(c=>new URL(c.url).origin===self.location.origin&&safeRoutes.has(new URL(c.url).pathname));
    if(client){try{await client.navigate(url);await client.focus();return;}catch{}}
    await self.clients.openWindow(url);
  })());
});
