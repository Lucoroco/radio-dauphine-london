import {$,esc,avatar,button,field,form,submit,modal,select} from './ui.js';
let wizard;
const genders=['','Female','Male','Non-binary','Other','Prefer not to say'];
export function accountModal(user){
 modal('My profile',`<div class="profile-summary">${avatar(user)}<div><b>${esc(user.name)}</b><small>${esc(user.email)}</small></div></div><p>${esc([...user.roles,...user.teams,...user.shows].join(' · '))}</p><div class="actions">${button('editOwnProfile','Edit profile & photo','primary')}${button('changeOwnPassword','Change password')}${button('logout','Sign out','','logout')}</div>`);
}
export function passwordForm(admin,person){
 const pw=(name,label,autocomplete)=>`<label>${label}<span class="password-field"><input name="${name}" type="password" minlength="12" maxlength="256" autocomplete="${autocomplete}" required>${button('revealPassword','Show')}</span></label>`;
 return form(admin?'setTemporaryPassword:'+person.id:'changePassword',
 (admin?`<p>Set a temporary password for <b>${esc(person.name)}</b>. Existing sessions and invitation links will be revoked. The member must change this password on their next login. Share it privately.</p>`:'')+
 (admin?'':('<p>Choose a new password directly here. No reset email is needed.</p>'+pw('current','Current password','current-password')))+
 pw('password',admin?'Temporary password':'New password','new-password')+pw('repeat','Confirm password','new-password')+
 '<small>Use at least 12 characters. Existing passwords cannot be recovered or displayed.</small>',submit(admin?'Set temporary password':'Change password'));
}
export function profileWizard(user,onboarding){
 wizard={user,onboarding,step:onboarding?0:1,age:user.profile_age??'',gender:user.profile_gender??'',photo:user.profile_photo??'',initial:{age:user.profile_age??'',gender:user.profile_gender??'',photo:user.profile_photo??''}};
 if(onboarding)show();else showEditor();
}
function genderField(value){
 return `<label>Gender<select name="profileGender">${genders.map(v=>`<option value="${esc(v)}" ${value===v?'selected':''}>${esc(v||'Not specified')}</option>`).join('')}</select></label>`;
}
function showEditor(){
 const w=wizard;
 modal('Edit my profile',`<div class="wizard-photo">${avatar({...w.user,profile_photo:w.photo})}<label>Profile photo<input name="profilePhoto" type="file" accept="image/jpeg,image/png,image/webp"></label>${button('profileEditorRemove','Remove photo')}</div>
 <small>JPG, PNG or WebP. Your photo is resized automatically.</small>
 <div class="profile-fields">${field('profileAge','Age',w.age,'number','min="13" max="120" step="1" placeholder="Optional"')}${genderField(w.gender)}</div><p class="error" role="alert"></p>
 <div class="actions">${button('profileEditorSave','Save changes','primary')}${button('close','Cancel')}</div>`);
}
function show(){
 const w=wizard;
 const titles=['Complete your profile','Your age','Gender','Profile photo'];
 const contents=[
  `<div class="wizard-welcome">${avatar(w.user)}<h3>Welcome, ${esc(w.user.name.split(' ')[0])}!</h3><p>Make your RDL dashboard yours. All details are optional and can be changed later.</p></div>`,
  `<p>How old are you? This stays in your personal profile.</p>${field('profileAge','Age',w.age,'number','min="13" max="120" step="1" placeholder="Optional"')}`,
  `<p>Share your gender if you would like to.</p><label>Gender<select name="profileGender">${genders.map(v=>`<option value="${esc(v)}" ${w.gender===v?'selected':''}>${esc(v||'Not specified')}</option>`).join('')}</select></label>`,
  `<div class="wizard-photo">${avatar({...w.user,profile_photo:w.photo})}<label>Choose a photo<input name="profilePhoto" type="file" accept="image/jpeg,image/png,image/webp"></label>${w.photo?button('profileWizardRemove','Remove photo'):''}</div><p>JPG, PNG or WebP. Your photo is resized automatically.</p>`];
 modal(titles[w.step],`<div class="wizard-step"><div class="wizard-progress" aria-label="Step ${w.step+1} of 4">${titles.map((_,i)=>`<i class="${i<=w.step?'done':''}"></i>`).join('')}</div>${contents[w.step]}<p class="error" role="alert"></p><div class="actions">${w.step>1?button('profileWizardBack','Back'):''}${button('profileWizardNext',w.step===3?'Save profile':w.step===0?'Get started':'Continue','primary')}${w.step>0?button('profileWizardSkip','Skip this step'):''}${w.onboarding?button('profileWizardSkipAll','Skip for now'):''}</div></div>`);
 $('dialog').dataset.onboarding=String(w.onboarding);
}
function collect(){
 if(wizard.step===1){const input=$('[name=profileAge]');if(!input.checkValidity()){input.reportValidity();return false;}wizard.age=input.value;}
 if(wizard.step===2)wizard.gender=$('[name=profileGender]').value;
 return true;
}
export async function profileAction(action,save){
 const w=wizard;if(!w)return;
 if(action==='profileEditorRemove'){w.photo='';$('.wizard-photo .avatar').outerHTML=avatar({...w.user,profile_photo:''});$('[name=profilePhoto]').value='';return;}
 if(action==='profileEditorSave'){
   const input=$('[name=profileAge]');if(!input.checkValidity()){input.reportValidity();return;}
   await save({action:'saveProfile',age:input.value,gender:$('[name=profileGender]').value,photo:w.photo});return;
 }
 if(action==='profileWizardRemove'){w.photo='';return show();}
 if(action==='profileWizardBack'){if(!collect())return;w.step--;return show();}
 if(action==='profileWizardSkipAll'){await save({action:'saveProfile',...w.initial});return;}
 if(action==='profileWizardNext'&&!collect())return;
 if(action==='profileWizardSkip'){
   const prop=['','age','gender','photo'][w.step];if(prop)w[prop]=w.initial[prop];
 }
 if(w.step<3){w.step++;return show();}
 await save({action:'saveProfile',age:w.age,gender:w.gender,photo:w.photo});
}
export async function photoChange(input){
 const file=input.files[0];if(!file)return;
 if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>12*1024*1024)throw Error('Choose a JPG, PNG or WebP under 12 MB.');
 const w=wizard;
 const image=await createImageBitmap(file);
 try{
  const c=document.createElement('canvas');c.width=c.height=256;
  const ctx=c.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,256,256);
  const size=Math.min(image.width,image.height);
  ctx.drawImage(image,(image.width-size)/2,(image.height-size)/2,size,size,0,0,256,256);
  const photo=c.toDataURL('image/jpeg',.72);
  if(photo.length>48000)throw Error('Choose a smaller photo.');
  if(wizard===w&&$('dialog').open&&input.isConnected){
    w.photo=photo;
    if(w.onboarding&&w.step===3)show();
    else if(!w.onboarding)$('.wizard-photo .avatar').outerHTML=avatar({...w.user,profile_photo:photo});
  }
 }finally{image.close();}
}
