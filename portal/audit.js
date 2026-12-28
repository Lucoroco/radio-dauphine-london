export function configureAudit(api,getUser){
 let queue=[],owner=null,sending=false;
 const enabled=()=>!!window.RDLPrivacy?.diagnostics();
 const click=e=>{
   const user=getUser();
   if(!user||user.must_change_password||!enabled()||!e.isTrusted)return;
   if(owner!==user.id){queue=[];owner=user.id;}
   const b=e.target.closest('button,a[href],input[type=submit]');
   if(!b||b.closest('.rdl-privacy')||b.disabled)return;
   const page=location.pathname.slice(1)||'dashboard';
   if(!/^[a-z]{3,24}$/.test(page))return;
   const act=b.dataset.act?.split(':')[0]||b.closest('form')?.dataset.action?.split(':')[0]||
     (b.dataset.peer?'chatSelect':b.classList.contains('chat-launch')?'chatOpen':b.closest('.chat-compose')?'chatSend':b.matches('a[href]')?'navigate':'buttonClick');
   if(!/^[a-zA-Z][a-zA-Z0-9]{0,47}$/.test(act))return;
   if(queue.length<90)queue.push({event:act,page});
   if(queue.length>=20)flush();
 };
 async function flush(){
   const user=getUser();
   if(!enabled()||!user||user.id!==owner){queue=[];return;}
   if(sending||!queue.length||!navigator.onLine)return;
   sending=true;const batch=queue.splice(0,30),actor=owner;
   try{await api({action:'logInteractions',consent:true,events:batch});}
   catch{if(enabled()&&getUser()?.id===actor)queue=[...batch,...queue].slice(0,90);}
   finally{sending=false;}
 }
 document.addEventListener('click',click,true);
 document.addEventListener('visibilitychange',()=>{if(document.hidden)flush();});
 window.addEventListener('rdl-privacy-change',()=>{if(!enabled())queue=[];});
 setInterval(flush,15000);
}
