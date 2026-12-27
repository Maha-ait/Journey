function renderWorkshop(box,state,step,trial) {
  const board=step.board??={};
  const host=element('div','','lab-stack workshop');
  const feedback=element('div','','lab-stack');
  feedback.setAttribute('role','status');
  box.append(host,feedback);
  function show() {
    feedback.replaceChildren();
    if(!step.feedback)return;
    const {ok,message}=step.feedback;
    feedback.append(element('p',message,ok?'feedback good':'feedback bad'));
    if(ok) {
      const next=button('Explain my result','primary',()=>openReflection(state,step,true));
      next.id='lab-next';
      next.disabled=Boolean(state.asking);
      feedback.append(next);
    }else if(step.attempts>=2){
      feedback.append(element('p',trial.hint,'caption'));
    }
  }
  function checked(ok,message){
    if(!box.isConnected || state!==labState)return;
    step.attempts++;
    if(!ok)step.misses.push(step.index);
    step.feedback={ok,message};
    show();
  }
  const render={science:renderScienceBoard,algorithm:renderAlgorithmBoard,balance:renderBalanceBoard,simulation:renderSimulation}[step.kind];
  render(host,trial,board,checked);
  host.addEventListener('click',()=>{if(!step.feedback?.ok){step.feedback=null;show();}},true);
  host.addEventListener('input',()=>{if(!step.feedback?.ok){step.feedback=null;show();}});
  show();
}

function mapLab(box,step,trial,edit){
  const fields=step.links??=['','',''];
  const tray=element('div','','map-tray');
  const canvas=element('div','','map-nodes');
  box.append(tray,canvas);
  let active=0;
  const inputs=['First concept','Relationship','Second concept'].map((name,i)=>{
    const field=element('input');
    field.placeholder=name;
    field.setAttribute('aria-label',name);
    field.maxLength=100;
    field.value=fields[i];
    field.onfocus=()=>{active=i;};
    field.oninput=()=>{fields[i]=field.value;edit();};
    if(i)canvas.append(element('strong','↓'));
    canvas.append(field);
    return field;
  });
  for(const word of trial.tool.terms)tray.append(button(word,'secondary',()=>{
    const i=active;
    inputs[i].value=fields[i]=word;
    inputs[(i+1)%3].focus();
    edit();
  }));
  return {label:'Review my connection',ready:()=>fields.every(w=>w.trim()) && fields[0].trim()!==fields[2].trim(),
    check:()=>({manual:true,message:fields.join(' → ')})};
}

// Use a detached template for inspection. No learner nodes enter the application DOM.
function inspectMarkup(language,code,stdin) {
  const template=document.createElement('template');
  template.innerHTML=language==='css'?stdin:code;
  const nodes=template.content.querySelectorAll('*');
  const tags=Array.from(new Set(Array.from(nodes,n=>n.localName))).slice(0,10);
  const comments=[];
  if(template.content.querySelector('script,[onclick],[onload]'))comments.push('Scripts are disabled in this offline view.');
  if(template.content.querySelector('img:not([alt])'))comments.push('Add alt text to images.');
  if(nodes.length)comments.push(nodes.length+(nodes.length===1?' element · ':' elements · ')+tags.join(', '));
  const css=language==='css'?[code]:Array.from(template.content.querySelectorAll('style'),n=>n.textContent);
  if(css.length){
    const sheet=new CSSStyleSheet();
    sheet.replaceSync(css.join('\n'));
    const rules=Array.from(sheet.cssRules);
    comments.push(rules.length+' parsed CSS rules');
    for(const r of rules.slice(0,20)){
      if(!r.selectorText)continue;
      if(!r.style.length)comments.push(r.selectorText+' has no recognized declarations.');
      try {
        if(!template.content.querySelector(r.selectorText))comments.push('No current match for '+r.selectorText+'.');
      } catch { /* Pseudo-elements and nested rules may not be queryable. */ }
    }
  }
  return comments.slice(0,6).join(' · ') || 'No HTML elements yet.';
}

function liveMarkup(box,step,trial) {
  const {language,stdin}=trial.tool;
  const frame=element('iframe','','lab-preview');
  frame.title='Live offline preview';
  frame.setAttribute('sandbox','');
  const diagnostics=element('p','','caption');
  const width=element('select');
  width.setAttribute('aria-label','Preview width');
  for(const [value,name] of [['100%','Fit panel'],['375px','375 px'],['320px','320 px']]){
    const option=element('option',name);option.value=value;width.append(option);
  }
  width.value=step.previewWidth||'100%';
  width.onchange=()=>{frame.style.width=step.previewWidth=width.value;};
  width.onchange();
  const header=element('div','','lab-row');
  header.append(element('strong','Chromium · Live preview'),width);
  box.append(header,frame,diagnostics);
  function paint(){
    frame.srcdoc=previewDocument(language,step.draft,stdin);
    diagnostics.textContent=inspectMarkup(language,step.draft,stdin);
    if(language==='html'){
      const requested=new Set(Array.from(trial.situation.matchAll(/<([a-z][a-z0-9-]*)\b[^>]*>/gi),m=>m[1].toLowerCase()));
      const template=document.createElement('template');
      template.innerHTML=step.draft;
      const present=new Set(Array.from(template.content.querySelectorAll('*'),n=>n.localName));
      for(const name of requested){
        if(!['html','head','body'].includes(name))diagnostics.textContent+=' · <'+name+'> '+(present.has(name)?'present':'missing');
      }
    }
  }
  paint();
  let timer;
  return ()=>{clearTimeout(timer);timer=setTimeout(()=>{if(frame.isConnected)paint();},150);};
}
