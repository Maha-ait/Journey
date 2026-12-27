const test=require('node:test');
const assert=require('node:assert/strict');
const {buildLab}=require('./text-lab.cjs');
const {scienceLab,scienceModels}=require('./science.js');
const {balanceLab,inventory}=require('./balance.js');
const {labNumber}=require('./lab-checks.js');
const {graphExpression,graphSeed}=require('./graph-board.js');
const {reviewDeck}=require('./lesson-practice.js');

const passage='Algebra uses the same operation on each side of a linear equation. Solve for x.';
const valid={title:'Solve',mission:'Practice balancing both sides.',nextTopic:'Fractions',activities:[
  {kind:'math',label:'Solve',task:'Solve 4x + 1 = 3',passage:1,hint:'What should you undo first?',explanation:'Use inverse operations.',
    answer:'1/2',work:['Subtract one.','Divide by four.']}]};
function simulate(t,...replies){
  const requests=[];
  t.mock.method(global,'fetch',async (url,options)=>{
    requests.push(JSON.parse(options.body));
    const response=replies.shift();
    return response instanceof Response?response:Response.json({message:{content:response}});
  });
  return requests;
}
test('repair wrappers, trailing comma, quoted ids and a broken sibling without a second call',async t=>{
  const raw=structuredClone(valid);
  raw.activities[0].passage='1';
  raw.activities.push({...raw.activities[0],passage:123});
  const calls=simulate(t,'Here is the lab.\n~~~json\n'+JSON.stringify(raw).slice(0,-1)+',}\n~~~');
  const result=await buildLab(passage,10,{});
  assert.equal(calls.length,1);
  assert.equal(result.value.trials.length,1);
  assert.equal(result.value.trials[0].evidence,passage);
});
test('invalid local JSON envelope and empty model text trigger one bounded retry',async t=>{
  for(const malformed of [new Response('not JSON'),'']){
    const calls=simulate(t,malformed,JSON.stringify(valid));
    const result=await buildLab(passage,5,{});
    assert.equal(result.provider,'Ollama');
    assert.equal(calls.length,2);
    assert.equal(calls[1].messages[1].content,calls[0].messages[1].content);
    assert.match(calls[1].messages[0].content,/Rebuild/);
    t.mock.restoreAll();
  }
});
test('a bad id cannot become evidence, even on retry',async t=>{
  const bad=structuredClone(valid);
  bad.activities[0].passage=5;
  const calls=simulate(t,bad,bad);
  const result=await buildLab('The harbor connects a rail line to warehouses by a new bridge.',10,{});
  assert.equal(calls.length,2);
  const trial=result.value.trials[0];
  assert.equal(trial.kind,'map');
  assert.ok(trial.tool.terms.includes('harbor'));
  assert.equal(reviewDeck(result.value).trials[0].evidence,undefined);
  assert.doesNotMatch(JSON.stringify(result),/unusable|4x/);
});
test('specific boards are local, with no provider request, and save no evidence',async t=>{
  const calls=simulate(t);
  for(const [text,kind] of [['Projectile motion and range','science'],['Binary search on a sorted array','algorithm'],['Fe + O2 -> Fe2O3','balance']]){
    const result=await buildLab(text,5,{},'','selection');
    const trial=result.value.trials[0];
    assert.equal(trial.kind,kind);
    assert.ok(text.includes(trial.evidence));
    assert.equal(reviewDeck(result.value).trials[0].evidence,undefined);
  }
  assert.equal(calls.length,0);
});
test('science inputs have reachable targets, support focus and use stated gravity',()=>{
  const names=['projectile motion','acids and bases','dilution','ideal gas law','Ohm’s law','Hooke’s law','wavelength','simple pendulum','buoyancy','net force','kinetic energy','thermal equilibrium'];
  assert.equal(names.length,Object.keys(scienceModels).length);
  for(const name of names){
    const {id,target,tolerance,constant}=scienceLab(name).trials[0].tool;
    const m=scienceModels[id];
    const [a,b=[null,null,0,0]]=m.knobs;
    let found=false;
    for(let x=a[2];x<=a[3];x+=a[5]||1)for(let y=b[2];y<=b[3];y+=b[5]||1)
      if(Math.abs(m.value(x,y,constant)-target)<=tolerance)found=true;
    assert.ok(found,name);
  }
  assert.equal(scienceLab('Projectiles under gravity. g = 10 m/s²').trials[0].tool.constant,10);
  assert.equal(scienceLab('Projectile motion',{focus:'Implement this in Python'}),null);
  assert.equal(scienceLab('Acids, Bases and Salts').trials[0].tool.id,'mix');
  assert.equal(scienceLab('A paper on states of matter.',{title:'Projectile motion'}),null);
});
test('science models produce expected values and respect units',()=>{
  const m=scienceModels;
  assert.equal(m.launch.value(20,45,10),40);
  assert.equal(m.mix.value(10,10,.1),7);
  assert.equal(m.mix.value(20,10,.05),7);
  assert.ok(m.mix.value(10,5,.1)<7 && m.mix.value(5,10,.1)>7);
  assert.equal(m.dilute.value(10,30,1),.25);
  assert.equal(m.heat.value(10,10),40);
  assert.equal(m.spring.value(50,10),5);
  assert.equal(m.circuit.value(10,5),2);
  assert.equal(m.cart.value(4,2),2);
  assert.equal(m.energy.value(2,4),16);
});
test('balance board counts subscripts, rejects impossible equations and handles multiple species',()=>{
  const t=balanceLab('C₃H₈ + 5O₂ → 3CO₂ + 4H₂O').trials[0];
  assert.deepEqual(inventory(t.tool,[1,5,3,4]),{C:[3,3],H:[8,8],O:[10,10]});
  assert.equal(balanceLab('H2 + O2 -> CO2'),null);
  assert.equal(balanceLab('Blue → Green + Red'),null);
});
test('graph functions share the restricted arithmetic grammar',()=>{
  assert.deepEqual(graphSeed('Example: Solve 4x + 1 = 3'),['4*x + 1','3']);
  assert.equal(labNumber(graphExpression('y = 2x² + 1'),3),19);
  assert.equal(labNumber('sin(pi/2)+ln(exp(2))+abs(-1)+log(10)'),5);
  assert.ok(Number.isNaN(labNumber('ln(-1)')));
  assert.ok(Number.isNaN(labNumber('Math.sin(x)',1)));
});
test('recover missing or inconsistent linear answers without changing symbolic tasks',async t=>{
  const raw=structuredClone(valid);
  raw.activities[0].task='Solve the equation 5x + 8 = 23 by subtracting 8 from both sides and then dividing by 5. Provide the value of x.';
  raw.activities[0].answer='';
  simulate(t,raw);
  const result=await buildLab(passage,5,{});
  assert.equal(result.value.trials[0].tool.answer,'3');
});
test('a complete HTML solution is never used as a visible target',async t=>{
  const raw=structuredClone(valid);
  raw.activities=[{...raw.activities[0],kind:'code',language:'html',task:'Build a heading using <h1>.',
    expected:'<!doctype html><h1>Full solution</h1>'}];
  simulate(t,raw);
  const result=await buildLab('HTML headings describe the topic of each section.',5,{});
  assert.equal(result.value.trials[0].kind,'code');
  assert.doesNotMatch(JSON.stringify(result.value),/Full solution/);
});
test('an acid chapter with a reaction gets both a mixing bench and an equation board',async()=>{
  const lab=await buildLab('Acids, Bases and Salts. HCl + NaOH → NaCl + H₂O.',10,{});
  assert.deepEqual(lab.value.trials.map(t=>t.kind),['science','balance']);
});
test('two malformed coding or math responses preserve the relevant local workspace',async t=>{
  for(const [reading,kind] of [[passage,'math'],['HTML uses a heading element to describe the next section.','code']]){
    simulate(t,'null','{}');
    const trial=(await buildLab(reading,5,{})).value.trials[0];
    assert.equal(trial.kind,kind);
    assert.ok(trial.tool.practiceOnly);
    t.mock.restoreAll();
  }
});
