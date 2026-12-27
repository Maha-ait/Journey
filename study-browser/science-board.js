function renderScienceBoard(host,trial,state,complete) {
  const {id,constant,target,tolerance} = trial.tool;
  const model = scienceModels[id];
  const values = state.values ??= model.knobs.map(k=>k[4]);
  const log = state.log ??= [];
  const canvas = element('canvas','','science-scene');
  canvas.width = 1040; canvas.height = 460;
  canvas.setAttribute('role','img');
  canvas.setAttribute('aria-label',trial.condition);
  const setup = ['launch','pendulum'].includes(id)?'g = '+constant+' m/s². ':
    id==='mix'?'HCl '+constant+' M and NaOH 0.1 M. ':id==='dilute'?'Stock concentration '+constant+' M. ':'';
  host.append(canvas,element('p',setup+model.note,'caption'));
  const sliders = [];
  const reading = element('output','','instrument');
  const controls = element('div','','lab-stack');
  host.append(controls,reading);
  const caption = i=>model.knobs[i][0]+'  '+values[i]+' '+model.knobs[i][1];
  const run = button(id==='launch'?'Fire cannon':id==='heat'?'Mix water':['mix','dilute'].includes(id)?'Mix solutions':'Run trial','primary',start);
  run.id='lab-check';
  const reset=button('Reset setup','secondary',()=>{
    model.knobs.forEach((k,i)=>{ values[i]=k[4]; sliders[i].value=values[i]; });
    update();
  });
  for (const [i,[name,unit,min,max,,step]] of model.knobs.entries()) {
    const row = element('label','', 'bench-control');
    const label = element('span');
    const slider = element('input');
    slider.type='range'; slider.min=min; slider.max=max; slider.step=step||1; slider.value=values[i];
    slider.setAttribute('aria-label',name+' ('+unit+')');
    slider.oninput=()=>{values[i]=slider.valueAsNumber;update();};
    row.append(label,slider); controls.append(row); sliders.push(slider);
  }
  const actions=element('div','','action-row');
  actions.append(run,reset);
  const history = element('div','','bench-log');
  host.append(actions,history);
  function lock(busy) {
    [...sliders,reset,run].forEach(node=>node.disabled=busy || Boolean(state.solved));
    if (id==='mix' && !values.some(Boolean)) run.disabled=true;
  }
  function measure(){return model.value(values[0],values[1],constant);}
  function update(){
    sliders.forEach((s,i)=>s.previousSibling.textContent=caption(i));
    state.summary=values.map((_,i)=>caption(i)).join(', ');
    state.measured=false;
    reading.textContent=model.output+'   —   '+model.unit;
    lock(false);
    draw(0);
  }
  function showResult(){
    const value = measure();
    const result=model.output+'   '+scienceFormat(value)+' '+model.unit;
    const [v,a]=values;
    const extra=id==='launch'?' · Peak '+scienceFormat((v*Math.sin(a*Math.PI/180))**2/(2*constant))+' m · Flight '+scienceFormat(2*v*Math.sin(a*Math.PI/180)/constant)+' s':
      id==='mix'?' · '+(value<6.999?'Acidic':value>7.001?'Basic':'Neutral'):'';
    reading.textContent=result+extra;
    state.measured=true;
    history.replaceChildren(...log.slice(-4).reverse().map(line=>element('p',line,'caption')));
    state.summary=log.at(-1);
    draw(1); lock(false);
  }
  function start(){
    lock(true);
    const startTime = performance.now();
    const duration=matchMedia('(prefers-reduced-motion: reduce)').matches?0:id==='launch'?1250:850;
    function tick(t){
      if(!canvas.isConnected) return;
      const f=duration?Math.min(1,Math.max(0,(t-startTime)/duration)):1;
      draw(f);
      if(f<1) return requestAnimationFrame(tick);
      const value=measure();
      const diff=value-target;
      state.solved=Math.abs(diff)<=tolerance;
      log.push(values.map((_,i)=>caption(i)).join(' · ')+' → '+scienceFormat(value)+' '+model.unit);
      if(log.length>8)log.shift();
      showResult();
      complete(state.solved,state.solved?'Target reached. '+model.output+' measured '+scienceFormat(value)+' '+model.unit+'.':
        (id==='launch'?(diff>0?'Overshot':'Fell short'):diff>0?'Above target':'Below target')+' by '+scienceFormat(Math.abs(diff))+' '+model.unit+'. Adjust the setup and try again.');
    }
    requestAnimationFrame(tick);
  }
  function draw(f){
    const ctx=canvas.getContext('2d');
    const [a,b]=values;
    const value=measure();
    const ink='#203754', blue='#3285e6', gold='#ffbb47', teal='#0b9283', red='#bd3d55';
    ctx.setTransform(2,0,0,2,0,0);
    ctx.lineCap='round';ctx.lineJoin='round';
    const bg=ctx.createLinearGradient(0,0,0,230);
    bg.addColorStop(0,'#d6ecff'); bg.addColorStop(1,'#f8fbff');
    const rect=(x,y,w,h,c,r=0)=>{ctx.fillStyle=c;ctx.beginPath();ctx.roundRect(x,y,w,h,r);ctx.fill();};
    const dot=(x,y,r,c)=>{ctx.fillStyle=c;ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fill();};
    const line=(points,c=ink,w=3)=>{ctx.beginPath();for(const [x,y] of points)ctx.lineTo(x,y);ctx.strokeStyle=c;ctx.lineWidth=w;ctx.stroke();};
    const text=(s,x,y,c=ink)=>{ctx.fillStyle=c;ctx.font='600 15px system-ui';ctx.textAlign='center';ctx.fillText(s,x,y);};
    rect(0,0,520,230,bg);
    if(id==='launch'){
      const angle=b*Math.PI/180;
      const peak=(a*Math.sin(angle))**2/(2*constant);
      // Keep the aim point stationary as speed and angle change.
      const scale=420*constant/(model.knobs[0][3]**2);
      const x=55+scale*target;
      rect(0,189,520,41,'#99d5bc'); rect(0,188,520,4,teal);
      rect(x-Math.max(4,tolerance*scale),184,Math.max(8,2*tolerance*scale),10,gold,3);
      line([[x,184],[x,129]],ink,2);line([[x,131],[x+21,137],[x,142]],red,5);
      text(scienceFormat(target)+' m',Math.max(105,x),217);
      for(let i=0;i<4;i++){dot(100+i*12,45-(i%2)*5,11,'#ffffffba');}
      const point=t=>[55+scale*value*t,188-scale*4*peak*t*(1-t)];
      if(f>0){
        ctx.setLineDash([3,6]);
        line(Array.from({length:101},(_,i)=>point(f*i/100)),blue,3);
        ctx.setLineDash([]);
        dot(...point(f),7,red);
      }
      ctx.save();ctx.translate(55,188);ctx.rotate(-angle);
      rect(-17,-14,65,19,ink,5);rect(33,-17,12,25,'#435575',3);ctx.restore();
      dot(48,184,17,ink);dot(48,184,9,gold);dot(48,184,4,ink);
      text(b+'°',49,128);
    } else if(['mix','dilute','heat'].includes(id)){
      const vessel=(x,y,w,h,fill,c,label)=>{
        rect(x-w/2,y-h,w,h,'#ffffffbb',7);
        const level=(h-10)*fill;
        rect(x-w/2+4,y-4-level,w-8,level,c,3);
        line([[x-w/2,y-h],[x-w/2,y],[x+w/2,y],[x+w/2,y-h]],ink,3);
        for(let j=1;j<5;j++)line([[x-w/2,y-h*j/5],[x-w/2+10,y-h*j/5]],ink,1.5);
        text(label,x,y+23);
      };
      const left=id==='heat'?'60 °C':id==='mix'?'HCl':'Stock';
      const right=id==='heat'?'20 °C':id==='mix'?'NaOH':'Water';
      const color=id==='mix'?(value<6.99?'#f1816d':value>7.01?'#9180ef':'#4dc996'):
        id==='heat'?'hsl('+((60-value)*5.5)+' 80% 64%)':'rgba(32,114,227,'+(.15+.8*value/constant)+')';
      vessel(81,161,80,105,a/model.knobs[0][3]*(1-f),id==='dilute'?blue:'#fb9179',left);
      vessel(439,161,80,105,b/model.knobs[1][3]*(1-f),blue,right);
      vessel(260,179,145,148,(a+b)/(model.knobs[0][3]+model.knobs[1][3])*f,color,f?'Mixture':'Mixing vessel');
      if(f>0 && f<1) for(const dir of [-1,1])if(dir<0?a:b)dot(260+dir*140*(1-f),62-40*Math.sin(f*Math.PI)+60*f,6,dir<0?red:blue);
      if(id==='mix' && f===1) text('pH '+scienceFormat(value),260,58);
    } else if(id==='circuit'){
      line([[90,99],[90,54],[202,54],[212,39],[230,69],[248,39],[266,69],[284,39],[302,69],[312,54],[430,54],[430,175],[90,175],[90,133]],ink,5);
      line([[65,99],[115,99]],red,6);line([[76,133],[104,133]],ink,5);
      text(a+' V',45,120);text(b+' Ω',260,26);dot(260,174,27,ink);dot(260,174,23,'white');text('A',260,179);
      if (f)for(let i=0;i<10;i++)dot(92+((i/10+f*value*.3)%1)*336,175,5,gold);
    } else if(id==='wave'){
      line([[12,115],[508,115]],'#95bad7',2);
      line(Array.from({length:500},(_,i)=>[10+i,115-55*Math.sin(2*Math.PI*(i/(a*38)-f*b*.3))]),blue,4);
      line([[30,205],[30+a*38,205]],ink,2);text('λ = '+a+' m',30+a*19,193);
    } else if(id==='gas'){
      const x=80+30*a;
      rect(45,47,x-45,138,'#d1d5ff');line([[465,45],[44,45],[44,187],[465,187]],ink,5);
      rect(x,45,15,145,ink,3);rect(x+12,109,520-x,14,'#596984');
      for(let i=0;i<30;i++)dot(55+((i*61+f*b*(i%2?1:2))%(x-66)),62+((i*47+f*b)%110),4,b>350?red:blue);
      text(a+' L',260,213);
    } else if(id==='pendulum'){
      const angle=.16*Math.cos(2*Math.PI*f*2/value), length=50+Math.sqrt(a/200)*117;
      line([[210,21],[310,21]],ink,6);const x=260+length*Math.sin(angle),y=21+length*Math.cos(angle);
      line([[260,21],[x,y]],ink);dot(x,y,18,teal);text(a+' cm',355,95);
    } else if(id==='spring'){
      const length=100+b*8;
      rect(40,46,16,134,ink,3);
      line(Array.from({length:25},(_,i)=>[56+i*length/24,i===0||i===24?115:i%2?88:142]),blue,4);
      rect(56+length,78,65,74,teal,8);
      text('Δx = '+b+' cm',250,193);
    } else if(id==='density'){
      const size=85*Math.cbrt(b/200);
      rect(68,90,384,115,'#7dc6f9');line([[68,30],[68,205],[452,205],[452,30]],ink,4);
      rect(260-size/2,10+f*((value>1?205-size:90-size*(1-value))-10),size,size,gold,4);
    } else {
      const x=30+f*(id==='cart'?f*value/30:b/20)*340;
      rect(0,176,520,8,ink);
      rect(x,115,115,46,teal,9);dot(x+22,162,15,ink);dot(x+90,162,15,ink);
      text((id==='cart'?b:a)+' kg',x+57,144,'white');
      line([[x+15,90],[x+100,90],[x+85,80],[x+100,90],[x+85,100]],red,4);
      text(id==='cart'?a+' N':b+' m/s',x+57,64);
    }
  }
  const measured=state.measured;
  update();
  if(measured)showResult();
}
