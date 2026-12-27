// Build the stage only from vetted primitives. Model strings enter text nodes,
// never HTML, event handlers, SVG markup or CSS expressions.
function renderSimulation(host,trial,state,complete) {
  const sim=simulationEngine;
  const tool=trial.tool;
  const history=state.history??=[{state:sim.initial(tool),action:'Start'}];
  const current=()=>history.at(-1).state;
  const label=id=>tool.variables.find(v=>v.id===id)?.label || id;
  const describe=expr=>expr.replace(/\b[a-z]\b/g,label);
  const display=(v,n)=>sim.display(v,n);
  const result=n=>sim.goalText(tool,n);
  const stage=element('div','','sim-stage');
  const top=element('div','','sim-header');
  const meter=element('div','','sim-measure');
  const live=element('strong');
  live.setAttribute('aria-live','polite');
  meter.append(element('span',tool.measure),live);
  const graph=element('canvas');
  graph.width=380; graph.height=106;
  graph.setAttribute('role','img');
  const goal=element('div','','sim-measure');
  goal.append(element('span','Target'),element('strong',result(tool.target)));
  top.append(meter,graph,goal);
  const deck=element('div','','sim-deck');
  const objects=tool.variables.map((v,i)=>{
    const box=element('div','','sim-object sim-color-'+i);
    const visual=element('div','','sim-art sim-'+v.view);
    const icon=element('span',v.icon,'sim-icon');
    const value=element('strong');
    const delta=element('span','','sim-delta');
    const header=element('div','','sim-name');
    header.append(icon,element('span',v.label));
    box.append(header,visual,value,delta); deck.append(box);
    const fill=element('div','','sim-fill');
    const marker=element('span',v.icon,'sim-marker');
    if(v.view==='tokens'){
      for(let i=0;i<20;i++)visual.append(element('span','','sim-token'));
    }else if(v.view==='switch' && v.states.length){
      for(const name of v.states)visual.append(element('span',name,'sim-state'));
    }else{
      visual.append(fill);
      if(v.view==='track')visual.append(marker);
    }
    return (snapshot,previous)=>{
      const n=snapshot[v.id];
      const ratio=(n-v.min)/(v.max-v.min);
      const change=previous?n-previous[v.id]:0;
      const percent=100*ratio+'%';
      value.textContent=display(v,n);
      delta.textContent=!change?'':v.states.length?'from '+display(v,previous[v.id]):(change>0?'+':'')+sim.format(change);
      box.classList.toggle('sim-changed',Boolean(change));
      if(v.view==='tokens'){
        const exact=v.min===0&&v.max<=20&&Number.isInteger(v.max)&&Number.isInteger(n);
        const count=exact?n:Math.round(ratio*20);
        Array.from(visual.children).forEach((dot,i)=>{
          dot.hidden=exact && i>=v.max;
          dot.classList.toggle('sim-on',i<count);
          dot.textContent=i<count && exact?v.icon:'';
        });
        visual.title=exact?'One symbol per unit':'Proportion of range';
      }else if(v.view==='switch'&&v.states.length){
        Array.from(visual.children).forEach((item,i)=>item.classList.toggle('sim-on',i===n));
      }else if(v.view==='tank')fill.style.height=percent;
      else if(v.view==='dial')visual.style.setProperty('--amount',percent);
      else {fill.style.width=percent;marker.style.left=percent;}
      visual.setAttribute('aria-label',v.label+' '+display(v,n));
    };
  });
  stage.append(top,deck);
  const readout=element('p','','sim-status');
  readout.setAttribute('role','status');
  const controls=element('div','','sim-actions');
  const controlsByAction=tool.actions.map(action=>{
    const btn=button(action.label,'secondary',()=>{
      const next=sim.transition(tool,current(),action);
      if(!next||state.solved||history.length>=101)return;
      history.push({state:next,action:action.label});
      draw();
    });
    controls.append(btn);
    return btn;
  });
  const footer=element('div','','action-row');
  const undo=button('Undo','secondary',()=>{if(history.length>1)history.pop();draw();});
  const reset=button('Reset','secondary',()=>{history.length=1;draw();});
  const check=button('Check target','primary',()=>{
    const reached=sim.equal(sim.measure(tool,current()),tool.target);
    if(reached){state.solved=true;draw();}
    complete(reached,reached?'Target reached in '+(history.length-1)+' moves.':
      'The current result is '+result(sim.measure(tool,current()))+'. Try another move or undo a step.');
  });
  check.id='lab-check';
  footer.append(undo,reset,check);
  const rules=element('details','','sim-rules');
  const ruleSummary=element('summary','Inspect rules and assumptions');
  rules.append(ruleSummary,element('p',tool.assumptions,'caption'),
    element('p',tool.measure+' = '+describe(tool.formula)));
  function explainGuard(g){
    return describe(g.left)+' '+g.op.replace('==','=').replace('>=','≥').replace('<=','≤')+' '+describe(g.right);
  }
  for(const [i,action] of tool.actions.entries()){
    const group=element('div','','sim-rule');
    group.append(element('strong',action.label+'  ['+action.passage+']'));
    if(action.guards.length)group.append(element('p','Requires '+action.guards.map(explainGuard).join(' and ')));
    for(const effect of action.effects)group.append(element('p',label(effect.id)+' ← '+describe(effect.expression)));
    if(trial.bases?.[i])group.append(element('blockquote',trial.bases[i],'lab-evidence'));
    rules.append(group);
  }
  const log=element('details','','sim-log');
  const logTitle=element('summary');
  const table=element('div','','sim-table');
  log.append(logTitle,table);
  host.append(stage,controls,readout,footer,
    element('p','Generated model. Check its rules and practice settings against the reading.','caption'),rules,log);

  function sparkline(){
    const values=history.map(h=>sim.measure(tool,h.state));
    const low=Math.min(tool.target,...values),high=Math.max(tool.target,...values);
    const y=n=>92-78*(n-low)/(high-low||1);
    const x=i=>10+i*360/Math.max(4,values.length-1);
    const c=graph.getContext('2d');
    c.clearRect(0,0,380,106);
    c.beginPath();c.moveTo(0,y(tool.target));c.lineTo(380,y(tool.target));
    c.setLineDash([7,8]);c.lineWidth=2;c.strokeStyle='#7bdccc';c.stroke();
    c.setLineDash([]);c.beginPath();
    values.forEach((n,i)=>c.lineTo(x(i),y(n)));
    c.lineWidth=4;c.strokeStyle='#d8caff';c.stroke();
    values.forEach((n,i)=>{
      c.beginPath();c.arc(x(i),y(n),i===values.length-1?7:4,0,Math.PI*2);
      c.fillStyle=i===values.length-1?'#fff':'#ac9bf8';c.fill();
    });
    graph.setAttribute('aria-label','Result by move, '+values.map(result).join(', '));
  }
  function draw(){
    const snapshot=current(),previous=history.at(-2)?.state;
    objects.forEach(update=>update(snapshot,previous));
    const outcome=sim.measure(tool,snapshot);
    live.textContent=result(outcome);
    sparkline();
    const blocked=[];
    controlsByAction.forEach((btn,i)=>{
      const action=tool.actions[i];
      const legal=Boolean(sim.transition(tool,snapshot,action));
      btn.disabled=Boolean(state.solved)||!legal||history.length>=101;
      if(!legal)blocked.push(action.label);
      btn.title=action.guards.map(explainGuard).join(' and ')||'Within the model limits';
    });
    const moves=history.length-1;
    readout.textContent=state.solved?'Challenge complete.':moves>=100?'Move limit reached. Undo or reset.':
      blocked.length===tool.actions.length?'No moves left. Undo or reset to take another path.':
      (moves?moves+' · '+history.at(-1).action:'Choose a move to begin.')+
      (blocked.length?'  Unavailable now · '+blocked.join(', '):'');
    check.disabled=undo.disabled=reset.disabled=Boolean(state.solved)||!moves;
    logTitle.textContent='Compare moves ('+moves+')';
    table.replaceChildren();
    const historyTable=element('table','','lab-log');
    const titles=element('tr');
    for(const text of ['Move',...tool.variables.map(v=>v.label),tool.measure])titles.append(element('th',text));
    historyTable.append(titles);
    for(const h of history.slice().reverse()){
      const row=element('tr');
      for(const value of [h.action,...tool.variables.map(v=>display(v,h.state[v.id])),result(sim.measure(tool,h.state))]){
        row.append(element('td',value));
      }
      historyTable.append(row);
    }
    table.append(historyTable);
    state.summary=history.slice(-6).map(h=>h.action+' · '+tool.variables.map(v=>v.label+' '+display(v,h.state[v.id])).join(', ')+
      ' · '+tool.measure+' '+result(sim.measure(tool,h.state))).join('\n');
  }
  draw();
}
