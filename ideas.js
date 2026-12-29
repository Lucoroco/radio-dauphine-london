const ideaForm=document.querySelector('#idea-form');
const params=new URLSearchParams(location.search);
if(params.get('topic')==='Guest')ideaForm.elements.topic.value='Guest';
if(params.has('show'))ideaForm.elements.body.value=params.get('show').slice(0,100)+' - ';
ideaForm.onsubmit=async event=>{
 event.preventDefault();
 const status=ideaForm.querySelector('[role=status]'),button=ideaForm.querySelector('button');
 button.disabled=true;status.textContent='Sending…';
 try{
  const res=await fetch('/api/portal',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'idea',...Object.fromEntries(new FormData(ideaForm))})});
  if(!(await res.json()).ok)throw Error();
  ideaForm.reset();status.textContent='✓ Thank you. Your idea has been sent to RDL.';
 }catch{status.textContent='Unable to send. Check your suggestion and try again later.'}
 finally{button.disabled=false}
};
