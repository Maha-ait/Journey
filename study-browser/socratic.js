// The questions live on the current round. Only the underlying activity and
// the learner's self-assessment count towards saved progress.
function inquiryPrompts(t) {
  const tool=t.tool;
  if(t.dialogue?.length===3)return t.dialogue.slice();
  if(t.kind==='science'){
    const model=scienceModels[tool.id];
    const [a,b]=model.knobs.map(k=>k[0].split(' · ')[0].toLowerCase());
    const quantity=model.output.toLowerCase();
    if(tool.id==='mix')return [
      'If you add a little base to the acid, which way should the pH move? Why?',
      'What did the indicator and the pH tell you about the amounts of acid and base at the end?',
      'Suppose you doubled the volume of acid at the same concentration. How would you change the amount of base to reach pH 7 again?'];
    if(tool.id==='launch')return [
      'At the same angle, where would a faster projectile land? What makes you think so?',
      'Which adjustment moved the landing point closer to the flag? Use the distance from one of your shots as evidence.',
      'If gravity were stronger, what would you change to hit the same flag? Explain your choice.'];
    return [
      'If you increase '+a+(b?' and keep '+b+' fixed':'')+', what do you expect to happen to '+quantity+'?',
      'How did your choice of '+a+' affect '+quantity+'? Use a measurement from your trial.',
      b?'Now keep '+a+' fixed. How would changing '+b+' affect '+quantity+', and why?':
        'What would happen to '+quantity+' if you doubled '+a+'? Use the relationship to justify your prediction.'];
  }
  if(t.kind==='simulation'){
    const move=tool.actions.find(a=>simulationEngine.transition(tool,simulationEngine.initial(tool),a));
    const name=move?.label || tool.actions[0].label;
    const variable=tool.variables.find(v=>v.id===move?.effects[0]?.id)||tool.variables[0];
    return [
      'If you choose “'+name+'” first, what will happen to '+variable.label+'? Which rule supports that prediction?',
      'Which move changed '+tool.measure+'? Compare the values before and after it. Why was the move allowed?',
      'Imagine you start with a different value for '+variable.label+'. How would your first move change?'];
  }
  if(t.kind==='algorithm'){
    const op=tool.operation;
    if(op==='binary')return [
      'Which box should you inspect first? What does its position let you rule out?',
      'Which comparison let you discard part of the array? Why could the target no longer be there?',
      'If the array were unsorted, which step would become unreliable? Give a small example.'];
    if(['bubble','quick','selection','merge','insertion'].includes(op))return [
      'In '+t.condition+', which values should you compare first? What decision will that comparison settle?',
      'Which part of the array was already in order after your first pass? Why could you rely on it?',
      'What would change if two values were equal? Trace one comparison with that input.'];
    return [
      'For '+t.condition+', which item should you visit or change first? Which rule tells you that?',
      'Pick one move from your trace. Why was it valid at that moment? What alternative did the rule exclude?',
      'Change one input to '+t.condition+'. Where would the new trace first differ from yours?'];
  }
  if(t.kind==='map' && tool.section){
    return [
      'What do you think “'+t.condition+'” helps explain? Choose a second term to test that connection.',
      'Where does the author support the link you made for “'+t.condition+'”? What would be wrong with reversing it?',
      'Think of a different situation involving “'+t.condition+'”. What detail would make your link hold or fail?'
    ];
  }
  const prompts={
    balance:['Which element looks unbalanced? Which coefficient would you change first?',
      'Why did changing one coefficient affect several atom counts?', 'What would happen if you doubled every coefficient? Would the equation still balance?'],
    math:['Which rule from the passage would you use first, and why?',
      'Which step in your working justifies the result? How could you check it independently?',
      'Change one number or condition in the problem. Would the same method work? Explain why.'],
    code:['What should the first part of your program do? Which example in the reading suggests that approach?',
      'Which line produced the result you observed? Explain how that line changed the output.',
      'Describe a different input or edit that could reveal a mistake. What result would you expect?'],
    poetry:['Which image stands out to you? What feeling do you expect it to convey?',
      'Which words support your interpretation? What other reading could those words allow?',
      'If you replaced one image with its opposite, how would the meaning of the poem change?'],
    experiment:['How should '+tool.output+' respond if you increase '+tool.input+'?',
      'Which two readings support your conclusion about '+tool.output+'?',
      'Pick a new value for '+tool.input+'. How could you predict '+tool.output+' without using the slider?'],
    sequence:['What has to happen first? Which detail gives that away?',
      'Choose two neighboring steps. Why does one need to come before the other?',
      'If the first step were delayed, which later step would be affected first?'],
    map:['Which two ideas in this passage belong together? What relationship do you expect to find?',
      'Which words in the passage support the direction of your arrow? Explain what the link means.',
      'Give a new example of this relationship. What would have to change for the example to stop working?'],
    response:['What claim or decision does the passage lead you toward? Why?',
      'Which detail from the reading most strongly supports your answer?',
      'Describe a case where you would change your conclusion. What new evidence would matter?']
  };
  return prompts[t.kind] || prompts.response;
}

function renderReading(panel,state,step,trial){
  const lab=state.result.value;
  const excerpt=step.kind==='transfer'?lab.transferEvidence:
    !lab.practical && ['connect','memory'].includes(step.kind)?
      [...new Set(lab.trials.map(t=>t.evidence).filter(Boolean))].join('\n'):trial?.evidence;
  const block=element('div','','reading-first');
  const header=element('div','','lab-row');
  const hasText=Boolean(excerpt)&&!state.offline;
  header.append(element('strong',state.offline?'Saved practice':hasText?'From your reading':'Practice context'),
    button('New lab','text-button',()=>leaveLab(true)));
  block.append(header);
  if(hasText){
    const passage=trial?.kind==='simulation'?excerpt.replace(/^\[\d+\] [^·\n]+ · /gm,''):excerpt;
    const quote=element('blockquote',passage,trial?.kind==='poetry'?'lab-evidence verse':'lab-evidence');
    if(excerpt.length>420){
      quote.classList.add('reading-scroll');
      quote.tabIndex=0;
      quote.setAttribute('aria-label','Reading excerpt');
    }
    block.append(quote);
  }else{
    block.append(element('p',state.offline?'Reopen the original reading to compare it with your work. Excerpts stay out of saved lessons.':
      'This example was generated for your selected topic.','caption'));
  }
  panel.append(block);
}

function renderLessonRoute(panel,state,step){
  const total=state.steps.length;
  const line=element('div','','lesson-location');
  line.append(element('h2',step.name));
  if(total>1){
    const list=element('details','','lesson-outline');
    const summary=element('summary','Activity '+(state.index+1)+' of '+total);
    summary.setAttribute('aria-label','Choose an activity. '+state.steps.filter(s=>s.finished).length+' of '+total+' complete');
    const items=element('ol');
    state.steps.forEach((s,i)=>{
      const row=element('li');
      const name=(i+1)+'. '+s.name;
      if(i===state.index){
        row.setAttribute('aria-current','step');
        row.textContent=name+' · Current';
      }else if(s.finished)row.textContent=name+(s.correct?' · Completed':' · Review');
      else{
        const jump=button(name,'text-button',()=>{
          if(state.asking||step.running)return;
          state.index=i;refreshLab(true);
        });
        jump.disabled=Boolean(state.asking||step.running);
        row.append(jump);
      }
      items.append(row);
    });
    list.append(summary,items);line.append(list);
  }
  panel.append(line);
}

function renderPrediction(box,step,trial){
  const block=element('div','','inquiry-intro');
  const question=inquiryPrompts(trial)[0];
  const label=element('label',question);
  label.htmlFor='lab-prediction';
  const input=element('textarea');
  input.id='lab-prediction';
  input.rows=1;
  input.maxLength=600;
  input.placeholder='Write a prediction or say it aloud before you try.';
  input.value=step.prediction||'';
  input.oninput=()=>{step.prediction=input.value;};
  block.append(element('strong','1 of 3 · Predict'),label,input);
  box.append(block);
}

function openReflection(state,step,success){
  step.practicalSuccess=success;
  step.dialogue=1;
  step.reflections??=['',''];
  if(step.reflectedAttempt!==step.attempts){
    step.reflectedAttempt=step.attempts;
    step.reflections=['',''];
    step.comparison='';
  }
  refreshLab(true);
}

function reflectionDraft(step){
  return [step.prediction, ...step.reflections||[]].filter(Boolean).join('\n');
}

function renderReflection(box,state,step,trial){
  const phase=step.dialogue;
  const prompts=inquiryPrompts(trial);
  const notes=step.reflections;
  const observation=step.board?.summary || step.feedback?.output ||
    (step.kind==='map'?step.links.join(' → '):step.kind==='math'?[step.working,step.draft].filter(Boolean).join('\n'):
      step.answers?.join('\n')||step.feedback?.message||step.draft);
  const revisit=element('div','','inquiry-recap');
  if(step.prediction?.trim())revisit.append(element('strong','Your prediction'),element('p',step.prediction));
  if(observation)revisit.append(element('strong','Your result'),element('p',String(observation).slice(-550)));
  if(!observation && !step.prediction)revisit.append(element('p',trial.situation));
  box.append(revisit);
  if(phase===1||phase===2){
    if(phase===2){
      if(notes[0])box.append(element('strong','Your reasoning'),element('p',notes[0],'inquiry-text'));
      box.append(element('strong','Compare your reasoning'),element('p',trial.explanation));
    }
    if(phase===1 && step.prediction?.trim()){
      const compare=element('div','','prediction-compare');
      compare.append(element('strong','Did the result match your prediction?'));
      const choices=element('div','','action-row');
      for(const [key,name] of [['yes','Yes'],['no','Something changed'],['unsure','I’m not sure']]){
        const pick=button(name,'secondary',()=>{step.comparison=key;refreshLab();});
        pick.setAttribute('aria-pressed',String(step.comparison===key));
        choices.append(pick);
      }
      compare.append(choices);box.append(compare);
    }
    if(phase===1 && step.comparison==='no')prompts[1]='What assumption would you change after seeing this result? Which part of the reading explains the difference?';
    if(phase===1 && step.comparison==='unsure')prompts[1]='Start with one detail from your result. What did you expect instead, and which sentence could help you decide why?';
    if(phase===1)step.reasonPrompt=prompts[1];
    const label=element('label',prompts[phase],'inquiry-question');
    label.htmlFor='lab-reflection';
    const field=element('textarea');
    field.id='lab-reflection';
    field.rows=3;field.maxLength=800;
    field.value=notes[phase-1];
    field.placeholder=phase===1?'Use an observation and a detail from the reading.':'Describe a new case and what you expect to happen.';
    const next=button(phase===1?'Compare my reasoning':'Review my answers','primary',()=>{
      step.dialogue++;refreshLab(true);
    });
    next.id='reason-next';
    field.oninput=()=>{notes[phase-1]=field.value;next.disabled=state.asking||!field.value.trim();};
    field.oninput();
    const aloud=button('I answered aloud','secondary',()=>{step.dialogue++;refreshLab(true);});
    aloud.id='reason-aloud';
    const actions=element('div','','action-row');
    actions.append(next,aloud);
    box.append(element('strong',phase===1?'2 of 3 · Explain':'3 of 3 · Apply'),label,field,actions);
  }else{
    for(const [index,answer] of notes.entries()){
      box.append(element('strong',index===0?step.reasonPrompt:prompts[2]),element('p',answer||'Answered aloud','inquiry-text'));
    }
    box.append(element('p',trial.explanation,'message'),
      element('strong','Can you explain your result and apply the same rule to a new example?'),
      element('p','You assess this reasoning yourself. Your lab result is recorded separately.','caption'));
    const choices=element('div','','action-row');
    function finish(confident){
      step.correct=Boolean(confident&&step.practicalSuccess);
      if(!step.correct&&!step.misses.includes(step.index))step.misses.push(step.index);
      step.finished=true;
      let pending=state.steps.findIndex((s,i)=>!s.finished&&i>state.index);
      if(pending===-1)pending=state.steps.findIndex(s=>!s.finished);
      state.index=pending===-1?state.steps.length:pending;
      refreshLab(true);
    }
    const last=state.steps.every(s=>s===step||s.finished);
    const yes=button(last?'Yes, finish lab':'Yes, next activity','primary',()=>finish(true));
    yes.id='reason-finish';
    const again=button('Mark for review','secondary',()=>finish(false));
    again.id='reason-review';choices.append(yes,again);box.append(choices);
  }
  const back=button(phase===1?'Back to my work':'Previous question','text-button',()=>{step.dialogue--;refreshLab(true);});
  box.append(back);
  if(state.asking)box.querySelectorAll('button').forEach(b=>b.disabled=true);
}
if(typeof module!=='undefined')module.exports={inquiryPrompts,reflectionDraft};
