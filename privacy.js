(() => {
 'use strict';
 const KEY='rdl-privacy-v1';
 const read=()=>{try{const p=JSON.parse(localStorage.getItem(KEY)||'null');return p?.version===1?p:null;}catch{return null;}};
 let choice=read(),box=null;
 const home=['/','/index.html'].includes(location.pathname);
 const allowed=()=>choice?.diagnostics===true;
 window.RDLPrivacy={diagnostics:allowed,open:()=>show(true)};
 function save(diagnostics){
   choice={version:1,diagnostics,updated:Date.now()};
   try{localStorage.setItem(KEY,JSON.stringify(choice));}catch{}
   box?.remove();box=null;window.dispatchEvent(new Event('rdl-privacy-change'));
 }
 function show(settings=false){
   if(box){if(settings){box.querySelector('.privacy-options').hidden=false;box.querySelector('[data-privacy=custom]').hidden=true;}return;}
   box=document.createElement('section');box.className='rdl-privacy';box.setAttribute('role','region');box.setAttribute('aria-labelledby','rdl-privacy-title');
   box.innerHTML='<h2 id="rdl-privacy-title">Your privacy choices</h2><p>Essential storage keeps RDL working. Optional diagnostics help us improve the portal.</p><div class="privacy-buttons"><button type="button" class="privacy-accept" data-privacy="allow">I accept</button><button type="button" class="privacy-custom" data-privacy="custom" '+(settings?'hidden':'')+'>Choose my preferences</button></div><div class="privacy-options" '+(settings?'':'hidden')+'><label><input type="checkbox" checked disabled> Essential storage (always active)</label><label><input type="checkbox" name="diagnostics" '+(allowed()?'checked':'')+'> Optional interaction diagnostics</label><small>Optional diagnostics are off unless enabled. Records button types and page names, never messages or form contents.</small><button type="button" class="privacy-save" data-privacy="save">Save my preferences</button></div><a href="/privacy.html">Privacy & cookie policy</a>';

   box.addEventListener('click',e=>{const action=e.target.closest('[data-privacy]')?.dataset.privacy;if(action==='reject')save(false);if(action==='allow')save(true);if(action==='save')save(box.querySelector('[name=diagnostics]').checked);if(action==='custom'){box.querySelector('.privacy-options').hidden=false;e.target.hidden=true;box.querySelector('[name=diagnostics]').focus();}});
   document.body.append(box);
 }
 document.addEventListener('click',e=>{if(e.target.closest('[data-cookie-settings]')){e.preventDefault();show(true);}});
 window.addEventListener('storage',e=>{if(e.key===KEY){choice=read();window.dispatchEvent(new Event('rdl-privacy-change'));if(choice&&box){box.remove();box=null;}}});
 if(!choice&&home)show();
})();
