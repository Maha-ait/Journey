const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readSimulation}=require('./simulation-plan.cjs');
const engine=require('./simulation.js');
const {buildLab}=require('./text-lab.cjs');
const {lessonPlan,reviewDeck}=require('./lesson-practice.js');
const reading='An empty cart begins in the west. Push two stones east. The cart must return empty to the west.';
const parts=[{id:1,source:'visible section',text:reading}];
const stock=(id,label,start=0)=>({id,label,start,min:0,max:6,icon:'🔹',view:'tokens',states:''});
const transfer={title:'Moving stones',passage:1,quote:'An empty cart begins in the west.',
  variables:[stock('a','West',6),stock('b','East'),{...stock('c','Cart'),view:'track',states:'West|East',max:1}],
  actions:[{label:'Push',when:'a>=2 && c==0',change:'a=a-2;b=b+2;c=1',basis:'Push two stones east',passage:1},
    {label:'Return',when:'c==1',change:'c=0',basis:'return empty to the west',passage:1}],
  measure:'Stones delivered',formula:'b',assumptions:'Practice starts with six stones.',hint:'Where is the cart?',explanation:'The return carries no stones.'};

test('an unfamiliar mechanism performs simultaneous transfers and enforces return trips',()=>{
  const lab=readSimulation(transfer,parts);
  const {tool}=lab.trials[0];
  const [push,back]=tool.actions;
  let state=engine.initial(tool);
  assert.equal(engine.transition(tool,state,back),null);
  for(let i=0;i<3;i++){
    state=engine.transition(tool,state,push);
    assert.equal(state.a+state.b,6);
    assert.equal(engine.transition(tool,state,push),null);
    assert.equal(engine.goalText({...tool,formula:'c'},state.c),'East');
    state=engine.transition(tool,state,back);
    assert.equal(state.b,2*(i+1));
  }
  assert.equal(engine.transition(tool,state,push),null);
  assert.equal(engine.measure(tool,state),tool.target);
  assert.equal(lessonPlan(lab)[0].kind,'simulation');
});
test('the engine derives the result from the old snapshot for every expression',()=>{
  const tool=readSimulation(transfer,parts).trials[0].tool;
  const initial=engine.initial(tool);
  const next=engine.transition(tool,initial,{guards:[],effects:[{id:'a',expression:'b'},{id:'b',expression:'a'}]});
  assert.equal(next.a,0);assert.equal(next.b,6);
  assert.equal(initial.a,6);assert.equal(initial.b,0);
});
test('reject missing citations, unrelated quotes, unknown ids, impossible, malformed and non-finite models',()=>{
  for(const mutate of [
    r=>r.passage=8, r=>r.quote='fictional sentence', r=>r.actions[0].basis='invented consequence',
    r=>r.actions[1].passage=4, r=>r.variables[1].id='a', r=>r.variables[0].start=8, r=>r.variables[2].start=.25,
    r=>r.variables[2].states='one|two|three', r=>r.actions[0].when='a>99', r=>r.actions[0].change='c=1;c=0',
    r=>r.formula='globalThis.alert(1)', r=>r.formula='a+b', r=>r.formula='1/b', r=>r.formula='b+z',
    r=>r.actions[0].change='a=b;d=3',r=>r.actions[0].when='alert()',r=>r.actions[0].change='a=1/0',
    r=>r.actions.push(null),r=>r.variables.push(null),r=>r.variables=Array(6).fill(stock('x','x'))
  ]){
    const raw=structuredClone(transfer); mutate(raw);
    assert.equal(readSimulation(raw,parts),null,mutate.toString());
  }
});
test('saved activities keep validated mechanisms but omit quotes, arbitrary model fields and attempts',()=>{
  const raw=structuredClone(transfer);
  raw.actions[0].notes='DO NOT STORE';
  raw.variables[0].html='<img src=x>';
  const lab=readSimulation(raw,parts);
  const deck=reviewDeck(lab);
  assert.doesNotMatch(JSON.stringify(deck),/DO NOT STORE|img src|Push two stones east|An empty cart/);
  assert.deepEqual(engine.explore(deck.trials[0].tool).target,6);
  assert.equal(lab.trials[0].bases[0],'Push two stones east');
});
test('a new subject uses simulation planning by default and validates the responding provider’s source',async t=>{
  const calls=[];
  t.mock.method(global,'fetch',async(url,opt)=>{
    const body=JSON.parse(opt.body);
    calls.push(body);
    return Response.json({message:{content:JSON.stringify(transfer)}});
  });
  const result=await buildLab(reading,5,{},'These are supplementary notes.','visible');
  assert.equal(result.value.trials[0].kind,'simulation');
  assert.ok(calls[0].format.properties.actions);
  assert.equal(JSON.parse(calls[0].messages[1].content).passages[1].source,'pasted notes');
  assert.equal(calls.length,1);
});
test('simulation mode bypasses known topic boards and can recover after an invalid plan',async t=>{
  const raw=structuredClone(transfer);raw.actions[0].basis='not in the page';
  let calls=0;
  t.mock.method(global,'fetch',async()=>Response.json({message:{content:++calls===1?raw:transfer}}));
  const text='This lesson also mentions kinetic energy and binary search. '+reading;
  const result=await buildLab(text,5,{},'','selection',{simulate:true});
  assert.equal(calls,2);
  assert.equal(result.value.trials[0].kind,'simulation');
});
test('measures can depend on multiple variables and the app picks its own reachable challenge',()=>{
  const source='A cabinet uses shelves. Adjust shelf count and change the number of bins per shelf. Capacity equals shelves times bins.';
  const raw={...transfer,quote:'Capacity equals shelves times bins',variables:[stock('a','Shelves',1),stock('b','Bins',1)],
    actions:[{label:'Add shelf',basis:'Adjust shelf count',when:'',change:'a+=1',passage:1},
      {label:'Add bin to each shelf',basis:'change the number of bins',when:'',change:'b+=1',passage:1}],
    formula:'a*b',measure:'Capacity',target:123456};
  const tool=readSimulation(raw,[{...parts[0],text:source}]).trials[0].tool;
  assert.ok(tool.target>1 && tool.target<=36);
  assert.equal(engine.measure(tool,{a:3,b:4}),12);
});
test('literal equations can become simulations offline without a predefined subject',async t=>{
  const request=t.mock.method(global,'fetch',async()=>{throw new Error('unexpected provider call');});
  const result=await buildLab('Yield = baskets × units − waste',5,{},'','selection',{simulate:true});
  const t1=result.value.trials[0];
  assert.equal(request.mock.callCount(),0);
  assert.equal(t1.tool.variables.map(v=>v.label).join(','),'baskets,units,waste');
  assert.equal(engine.measure(t1.tool,{a:4,b:6,c:2}),22);
  assert.equal(t1.source,'highlighted text');
});
test('punctuation in numeric evidence cannot change the magnitude',()=>{
  const changed=[{...parts[0],text:reading+' Move 2.5 stones.'}];
  assert.equal(readSimulation({...transfer,quote:'Move 25 stones.'},changed),null);
});
