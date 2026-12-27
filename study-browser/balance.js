// Read small molecular equations literally. Unsupported notation stays with the
// normal planner. Never invent products, change subscripts or run a reaction.
function moleculeCounts(formula) {
  const atoms={};
  const tokens=formula.match(/[A-Z][a-z]?\d*/g);
  if(!tokens || tokens.join('')!==formula || formula.length>28)return null;
  for(const token of tokens){
    const [,symbol,n]=token.match(/^([A-Z][a-z]?)(\d*)$/);
    const count=n?Number(n):1;
    if(!count || count>99)return null;
    atoms[symbol]=(atoms[symbol]||0)+count;
  }
  return atoms;
}
function inventory(tool,coeffs){
  const totals={};
  tool.species.forEach((s,i)=>{
    for(const [atom,n] of Object.entries(moleculeCounts(s))){
      totals[atom]??=[0,0];
      totals[atom][i<tool.split?0:1]+=n*coeffs[i];
    }
  });
  return totals;
}
function balanceLab(reading,{focus='',source='reading'}={}){
  if(focus && !/balanc|chemistry|chemical equation|stoichiometr|conservation of mass/i.test(focus))return null;
  const plain=reading.replace(/[₀-₉]/g,s=>String(s.charCodeAt(0)-8320));
  const pattern=/(?<![\w()+-])(?:\d*\s*[A-Z][A-Za-z0-9]*\s*\+\s*)*\d*\s*[A-Z][A-Za-z0-9]*\s*(?:→|->|⟶)\s*\d*\s*[A-Z][A-Za-z0-9]*(?:\s*\+\s*\d*\s*[A-Z][A-Za-z0-9]*)*(?![\w()⁺⁻+-])/g;
  for(const hit of plain.matchAll(pattern)){
    const sides=hit[0].split(/→|->|⟶/).map(side=>side.split('+').map(x=>x.trim().replace(/^\d+\s*/,'')));
    const species=sides.flat();
    if(species.length<3||species.length>5||!species.some(x=>/\d/.test(x))||!species.every(moleculeCounts))continue;
    const tool={species,split:sides[0].length};
    const counts=species.map(()=>1);
    const totals=Object.values(inventory(tool,counts));
    if(totals.some(([a,b])=>!a||!b))continue;
    const balanced=()=>Object.values(inventory(tool,counts)).every(([a,b])=>a===b);
    // Only offer goals with a reachable solution. Bound work even on a noisy page.
    let nodes=0;
    function solve(i){
      if(++nodes>40000)return false;
      if(i===counts.length)return balanced();
      for(let n=1;n<=8;n++){counts[i]=n;if(solve(i+1))return true;}
      return false;
    }
    if(!solve(0))return null;
    const evidence=reading.slice(Math.max(0,hit.index-60),hit.index+hit[0].length+100).trim();
    return {practical:true,title:'Reaction balance',mission:'Conserve every element on both sides of the equation.',
      nextTopic:'Use the balanced coefficients to compare amounts.',trials:[{kind:'balance',tool,source,evidence,
      position:hit.index,condition:'Balance the equation',situation:'Change the coefficients until each element has the same number of atoms on both sides.',
      hint:'Start with an element found in just one compound on each side.',
      explanation:'Coefficients multiply every atom in the molecule. Changing a subscript would change the substance.',
      outcome:counts.join(' : ')}]};
  }
  return null;
}
function renderBalanceBoard(host,trial,state,complete){
  const tool=trial.tool;
  const counts=state.counts??=tool.species.map((_,i)=>i===0?2:1);
  const inputs=[];
  const balance=element('div','','lab-stack');
  const check=button('Check atom counts','primary',()=>{
    const ok=Object.values(inventory(tool,counts)).every(([a,b])=>a===b);
    if(ok){state.solved=true;draw();}
    complete(ok,ok?trial.explanation:'Compare the highlighted counts. Change a coefficient and watch all its elements.');
  });
  check.id='lab-check';
  const sides=element('div','','graph-fields');
  for(let side=0;side<2;side++){
    const col=element('div','','lab-stack');
    col.append(element('strong',side?'Products':'Reactants'));
    tool.species.forEach((name,i)=>{
      if(Number(i>=tool.split)!==side)return;
      const row=element('label','', 'lab-row');
      const input=element('input');
      input.type='number';input.min=1;input.max=8;input.value=counts[i];
      input.oninput=()=>{counts[i]=input.valueAsNumber;draw();};
      inputs.push(input);
      row.append(element('span',name),input);col.append(row);
    });
    sides.append(col);
  }
  function draw(){
    balance.replaceChildren();
    inputs.forEach(input=>input.disabled=Boolean(state.solved));
    const valid=counts.every(n=>Number.isInteger(n)&&n>=1&&n<=8);
    check.disabled=!valid||Boolean(state.solved);
    if(!valid){balance.append(element('p','Use whole numbers from 1 through 8.'));return;}
    for(const [atom,[a,b]] of Object.entries(inventory(tool,counts))){
      const row=element('div','',a===b?'feedback good':'feedback bad');
      const title=element('div','','lab-row');
      title.append(element('strong',atom+'   '+a),element('span',a===b?'Equal':'Unequal'),element('strong',String(b)));
      row.append(title);
      for(const n of [a,b]){
        const bar=element('meter');
        bar.max=Math.max(a,b);bar.value=n;bar.style.width='100%';bar.setAttribute('aria-label',atom+' atoms');
        row.append(bar);
      }
      balance.append(row);
    }
    state.summary=tool.species.map((s,i)=>(i===tool.split?' → ':i?' + ':'')+counts[i]+s).join('');
  }
  host.append(sides,balance,check);draw();
}
if(typeof module!=='undefined')module.exports={balanceLab,moleculeCounts,inventory};
