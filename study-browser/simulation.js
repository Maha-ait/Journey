// This interpreter is shared by lesson validation and the offline renderer.
// A transition reads one snapshot, then commits every assignment together.
const simulationEngine = (() => {
  const arithmetic = typeof module !== 'undefined' ? require('./lab-checks.js').labNumber : labNumber;
  const number = n => Number.isFinite(n) && Math.abs(n)<=1e9;
  const round = n => Number(n.toPrecision(12));
  const equal = (a,b) => Math.abs(a-b)<=1e-10*Math.max(1,Math.abs(a),Math.abs(b));
  const calculate = (expression,state) => arithmetic(expression,undefined,state);
  const initial = tool => Object.fromEntries(tool.variables.map(v=>[v.id,v.start]));
  const measure = (tool,state) => calculate(tool.formula,state);
  const format = n => String(Number(n.toPrecision(7)));
  const display = (variable,n) => variable?.states?.[n] ?? format(n);
  const goalText = (tool,n) => display(tool.variables.find(v=>v.id===tool.formula),n);
  function allowed(guard,state){
    const a=calculate(guard.left,state),b=calculate(guard.right,state);
    if(!number(a)||!number(b))return false;
    switch(guard.op){
      case '>=': return a>b || equal(a,b);
      case '<=': return a<b || equal(a,b);
      case '>': return a>b && !equal(a,b);
      case '<': return a<b && !equal(a,b);
      case '!=': return !equal(a,b);
      case '==': return equal(a,b);
      default: return false;
    }
  }
  function transition(tool,state,action){
    if(!action.guards.every(g=>allowed(g,state)))return null;
    const next={...state};
    let changed=false;
    for(const {id,expression} of action.effects){
      const variable=tool.variables.find(v=>v.id===id);
      const value=calculate(expression,state);
      if(!variable || !number(value))return null;
      const n=round(value);
      if(n<variable.min || n>variable.max || (variable.states.length&&!Number.isInteger(n)))return null;
      if(!equal(n,state[id]))changed=true;
      next[id]=n;
    }
    return changed && number(measure(tool,next)) ? next : null;
  }

  // Bound the search regardless of the model's numbers. Only verified outcomes
  // can become targets. Never save a solution path next to the exercise.
  function explore(tool){
    const start=initial(tool);
    const baseline=measure(tool,start);
    if(!number(baseline))return null;
    const key=s=>tool.variables.map(v=>s[v.id]).join(',');
    const queue=[{state:start,depth:0}];
    const seen=new Set([key(start)]);
    const active=new Set();
    const goals=new Map();
    for(let i=0;i<queue.length && queue.length<480;i++){
      const {state,depth}=queue[i];
      if(depth>=12)continue;
      for(const action of tool.actions){
        const next=transition(tool,state,action);
        if(!next)continue;
        active.add(action);
        const id=key(next);
        if(seen.has(id))continue;
        seen.add(id);
        queue.push({state:next,depth:depth+1});
        const value=measure(tool,next);
        if(!equal(value,baseline) && format(value)!==format(baseline) && !goals.has(format(value))) {
          goals.set(format(value),{value,depth:depth+1});
        }
      }
    }
    const choices=[...goals.values()].filter(g=>g.depth<=7);
    const candidates=choices.length?choices:[...goals.values()];
    if(!candidates.length||!active.size)return null;
    const target=candidates.sort((a,b)=>b.depth-a.depth)[0];
    return {target:target.value,actions:tool.actions.filter(a=>active.has(a))};
  }
  return {initial,measure,transition,explore,format,display,goalText,equal,calculate};
})();
if(typeof module!=='undefined')module.exports=simulationEngine;
