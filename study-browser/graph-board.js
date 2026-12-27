// Graphs share the numeric grammar with grading. No eval or executable model output.
function graphExpression(value) {
  return value.trim().toLowerCase().replace(/^(?:y|f\(x\))\s*=\s*/,'')
    .replace(/(\d|\)|π)\s*(?=x|\(|pi|sin|cos|tan|abs|sqrt|ln|log)/g,'$1*')
    .replace(/x\s*\(/g,'x*(');
}
function graphSeed(task) {
  const expr = /(?:-?\s*(?:\d+(?:\.\d+)?\s*[*×]?\s*)?x(?:[²³]|\s*\^\s*\d+)?|(?:sin|cos|tan|ln|log|sqrt|abs)\(x\))(?:\s*[+−-]\s*(?:\d+(?:\.\d+)?x?|x)(?:[²³]|\^\d+)?)*/i;
  const match=[...task.matchAll(new RegExp(expr,'gi'))].find(m=>
    !/[a-z]/i.test(task[m.index+m[0].length-m[0].trimStart().length-1]||'') &&
    !/[a-z]/i.test(task[m.index+m[0].length]||''));
  if(!match)return ['',''];
  const rhs=task.slice(match.index+match[0].length).match(/^\s*=\s*(-?\d+(?:\.\d+)?(?:\/\d+)?)/);
  return [graphExpression(match[0]),rhs?.[1]||''];
}
function graphBoard(box,step,trial){
  const experiment=trial.kind==='experiment';
  const seed=experiment?[trial.tool.formula,'']:graphSeed(trial.situation);
  const s=step.graph??={f:seed[0],g:seed[1],cursor:0,zoom:1,mode:'trace',open:Boolean(seed[0]||trial.tool.practiceOnly)};
  const details=element('details','','graph-details');
  details.open=s.open;
  details.ontoggle=()=>s.open=details.open;
  details.append(element('summary','Graph studio · Compare curves, slopes and area'));
  const panel=element('div','','lab-stack');
  details.append(panel);box.append(details);
  const row=element('div','','graph-fields');
  panel.append(row);
  for(const key of ['f','g']){
    const label=element('label',key+'(x)');
    const field=element('input');
    field.value=s[key]; field.placeholder=key==='f'?'x² − 4':'2x + 1';
    field.setAttribute('aria-label',key+'(x)');
    field.oninput=()=>{s[key]=field.value;draw();};
    label.append(field);row.append(label);
  }
  const controls=element('div','','action-row graph-tools');
  const select=element('select');
  select.setAttribute('aria-label','Graph tool');
  for(const [mode,name] of [['trace','Trace'],['slope','Tangent'],['area','Signed area'],['intersect','Intersections']]){
    const opt=element('option',name);opt.value=mode;select.append(opt);
  }
  select.value=s.mode;
  select.onchange=()=>{s.mode=select.value;draw();};
  controls.append(select);
  for(const [name,k] of [['Zoom in',.5],['Zoom out',2],['Reset',0]])controls.append(button(name,'secondary',()=>{
    s.zoom=k?Math.min(64,Math.max(1/64,s.zoom*k)):1;
    if(!k)s.cursor=0;
    draw();
  }));
  const presets=element('select');
  presets.setAttribute('aria-label','Graph examples');
  for(const [name,f] of [['Try a graph…',''],['Line','2x+1'],['Parabola','x^2-4'],['Cubic','x^3-3x'],['Sine wave','sin(x)'],['Exponential','2^x'],['Logarithm','ln(x)'],['Reciprocal','1/x'],['Absolute value','abs(x)']]){
    const option=element('option',name);option.value=f;presets.append(option);
  }
  presets.onchange=()=>{if(presets.value){s.f=presets.value;row.querySelector('input').value=s.f;s.zoom=1;draw();presets.value='';}};
  const plot=element('canvas','','graph-plot');
  plot.width=1040;plot.height=570;
  plot.setAttribute('aria-label','Graph of f and g. Use the slider to trace the horizontal axis.');
  const slider=element('input');slider.type='range';slider.min=-500;slider.max=500;slider.value=s.cursor;
  slider.setAttribute('aria-label','Trace x');
  slider.oninput=()=>{s.cursor=slider.valueAsNumber;draw();};
  const report=element('output','','instrument');
  panel.append(presets,controls,plot,slider,report,element('p','Use x, ^, sqrt, abs, exp, ln, log (base 10), sin, cos or tan in radians. Values are numerical estimates.','caption'));
  const ctx=plot.getContext('2d');
  const fmt=v=>Number.isFinite(v)?String(Number(v.toPrecision(5))):'undefined';
  plot.onpointerdown=e=>{plot.setPointerCapture(e.pointerId);move(e);};
  plot.onpointermove=e=>{if(plot.hasPointerCapture(e.pointerId))move(e);};
  function move(e){
    const r=plot.getBoundingClientRect();
    slider.value=((e.clientX-r.left)/r.width*520-270)*500/230;
    slider.oninput();
  }
  function draw(){
    slider.value=s.cursor;
    const f=graphExpression(s.f),g=graphExpression(s.g);
    const center=experiment?(trial.tool.max+trial.tool.min)/2:0;
    const radius=(experiment?(trial.tool.max-trial.tool.min)/2:6)*s.zoom;
    const min=center-radius,max=center+radius;
    const xAt=i=>min+2*radius*i/400;
    const xx=x=>270+230*(x-center)/radius;
    const values=[f,g].map(fn=>Array.from({length:401},(_,i)=>fn?labNumber(fn,xAt(i)):NaN));
    const finite=values.flat().filter(Number.isFinite).sort((a,b)=>a-b);
    const extent=Math.max(.01,Math.abs(finite[Math.floor(finite.length*.03)]||0),Math.abs(finite[Math.floor(finite.length*.97)]||0))*1.14;
    const yy=y=>134-114*y/extent;
    const x=center+s.cursor*radius/500, y=labNumber(f,x);
    ctx.setTransform(2,0,0,2,0,0);
    ctx.fillStyle='#fff';ctx.fillRect(0,0,520,285);
    ctx.font='13px system-ui';ctx.textAlign='center';
    function line(x1,y1,x2,y2,c,w=1){
      ctx.beginPath();ctx.moveTo(x1,y1);ctx.lineTo(x2,y2);ctx.strokeStyle=c;ctx.lineWidth=w;ctx.stroke();
    }
    for(let i=-2;i<=2;i++){
      const u=center+radius*i/2,v=extent*i/2;
      line(xx(u),20,xx(u),248,u===0?'#8695ad':'#e1e8f4');
      line(40,yy(v),500,yy(v),i?'#e1e8f4':'#8695ad');
      ctx.fillStyle='#435573';
      ctx.fillText(fmt(u),xx(u),271,58);
      ctx.fillText(fmt(v),21,yy(v)+5,38);
    }
    let status='x ≈ '+fmt(x)+'   ·   f ≈ '+fmt(y)+(g?'   ·   g ≈ '+fmt(labNumber(g,x)):'');
    const valid=values.map(v=>v.some(Number.isFinite));
    if(!valid[0] || (g&&!valid[1])) status=!valid[0]?'Enter a function defined in this window or choose an example.':'Check g(x) and its domain.';
    ctx.save();ctx.beginPath();ctx.rect(40,20,460,228);ctx.clip();
    if(s.mode==='area' && valid[0]){
      let area=0;
      const start=experiment?min:0,h=(x-start)/300;
      for(let i=0;i<300;i++){
        const u=start+(i+.5)*h,v=labNumber(f,u);
        if(!Number.isFinite(v)||Math.abs(v)>extent*20){area=NaN;break;}
        area+=v*h;
        line(xx(u),134,xx(u),yy(v),'#b8d8f8',Math.abs(xx(u+h)-xx(u))+1);
      }
      status+='   ·   Area '+fmt(start)+' → '+fmt(x)+' ≈ '+fmt(area);
    }
    for(const [j,curve] of values.entries()){
      for(let i=1;i<=400;i++){
        const a=curve[i-1],b=curve[i];
        if(!Number.isFinite(a)||!Number.isFinite(b)||Math.abs(a-b)>extent*2)continue;
        line(xx(xAt(i-1)),yy(a),xx(xAt(i)),yy(b),j?'#00836e':'#5142c4',2.6);
      }
    }
    if(s.mode==='slope' && Number.isFinite(y)){
      const h=radius/100000;
      const left=(y-labNumber(f,x-h))/h,right=(labNumber(f,x+h)-y)/h;
      const slope=Math.abs(left-right)<.001*Math.max(1,Math.abs(left),Math.abs(right))?(left+right)/2:NaN;
      if(Number.isFinite(slope))line(40,yy(y+slope*(min-x)),500,yy(y+slope*(max-x)),'#ca4c28',2);
      status+='   ·   Slope ≈ '+fmt(slope);
    }
    if(s.mode==='intersect' && valid[0] && (!g||valid[1])){
      const diff=u=>labNumber(f,u)-(g?labNumber(g,u):0);
      const roots=[];
      for(let i=1;i<=400;i++){
        let l=xAt(i-1),r=xAt(i),d=diff(l);
        if(!(d*diff(r)<=0))continue;
        for(let n=0;n<32;n++){
          const mid=(l+r)/2;
          if(d*diff(mid)<=0)r=mid;else l=mid;
        }
        if(Math.abs(diff(r))>1e-6 || !Number.isFinite(diff(r)) || roots.length>=10)continue;
        if(!roots.length||Math.abs(roots.at(-1)-r)>1e-6){
          roots.push(Math.abs(r)<1e-9?0:r);
          ctx.beginPath();ctx.arc(xx(r),yy(labNumber(f,r)),5,0,Math.PI*2);ctx.fillStyle='#ca4c28';ctx.fill();
        }
      }
      status=(g?'f = g':'f = 0')+' · Detected crossings at x ≈ '+(roots.map(fmt).join(', ')||'none in view')+'. Tangencies may be missed.';
    }
    line(xx(x),20,xx(x),248,'#9ba5b4');
    if(Number.isFinite(y)){ctx.fillStyle='#392794';ctx.beginPath();ctx.arc(xx(x),yy(y),5,0,Math.PI*2);ctx.fill();}
    ctx.restore();
    report.textContent=status;
  }
  draw();
}
if(typeof module!=='undefined')module.exports={graphExpression,graphSeed};

