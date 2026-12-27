const test=require('node:test');
const assert=require('node:assert/strict');
const {buildLab}=require('./text-lab.cjs');
const {sectionsOf,coverLesson}=require('./coverage.cjs');
const {lessonPlan,lessonResult,reviewDeck}=require('./lesson-practice.js');
const {inquiryPrompts}=require('./socratic.js');

test('a short session interleaves tools in reading order rather than stopping after one match',async t=>{
  const calls=t.mock.method(global,'fetch',async()=>{throw new Error('unexpected call');});
  const lines=[
    'Binary search repeatedly halves a sorted array.',
    'Kinetic energy depends on mass and speed.',
    'Linear search visits each element in the array.',
    'Projectile motion has horizontal and vertical components.',
    'Bubble sort swaps adjacent array elements.',
    'Ohm’s law connects resistance with voltage and current.',
    'The ideal gas law relates temperature and pressure.'
  ];
  const lab=(await buildLab(lines.join('\n'),5,{},'','selection')).value;
  assert.deepEqual(lab.trials.map(t=>t.tool.operation||t.tool.id),['binary','energy','linear','launch','bubble','circuit','gas']);
  assert.deepEqual(lab.trials.map(t=>t.evidence),lines);
  assert.equal(calls.mock.callCount(),0);
});

test('an additional concept and notes receive their own prompts with the correct source',async()=>{
  const lab=(await buildLab('Binary search halves an ordered array.\nAn invariant is a property that stays true before and after each iteration.',10,{},
    'A queue data structure uses FIFO.','visible')).value;
  assert.deepEqual(lab.trials.map(t=>t.kind),['algorithm','map','algorithm']);
  assert.match(lab.trials[1].evidence,/invariant/);
  assert.equal(lab.trials[1].source,'visible section');
  assert.equal(lab.trials[2].source,'pasted notes');
  assert.match(inquiryPrompts(lab.trials[1])[0],/Invariant/);
});

test('a requested focus does not mix in unrelated activities',async()=>{
  const lab=(await buildLab('Binary search halves an array. Linear search visits every element.\nKinetic energy changes with speed.',5,{},'','selection',{focus:'binary search'})).value;
  assert.deepEqual(lab.trials.map(t=>t.tool.operation),['binary']);
});

test('earlier captured concepts survive model input limits without sending a longer prompt',async()=>{
  const text='Projectile motion is affected by gravity and velocity.\n'+
    'The flight time depends on the initial conditions.\n'.repeat(240)+'Kinetic energy depends on speed.';
  const lab=(await buildLab(text,5,{})).value;
  assert.equal(lab.trials[0].tool.id,'launch');
  assert.equal(lab.trials.at(-1).tool.id,'energy');
  assert.ok(lab.trials.length<=4);
});

test('two different generated mechanisms get their own targets, source and questions',async t=>{
  const passages=['A wheel advances two spaces on each turn.','A lift rises one floor when the lever is pulled.'];
  const mechanisms=passages.map((quote,i)=>({
    quote,passage:1,title:i?'Lift':'Wheel',variables:[{id:'a',min:0,max:8,start:0,view:'track',label:i?'Floor':'Space',icon:'◆',states:''}],
    actions:[{label:i?'Pull':'Turn',when:'',change:i?'a=a+1':'a=a+2',passage:1,basis:quote}],
    measure:i?'Floor':'Space',formula:'a',
    dialogue:['What will happen when you '+(i?'pull the lever':'turn the wheel')+'?','Which rule explains this change?','What happens if you start at two?']
  }));
  let schema;
  t.mock.method(global,'fetch',async(url,options)=>{
    schema=JSON.parse(options.body).format;
    return Response.json({message:{content:JSON.stringify({simulations:mechanisms})}});
  });
  const lab=(await buildLab(passages.join('\n'),5,{},'','selection',{simulate:true})).value;
  assert.ok(schema.properties.simulations);
  assert.deepEqual(lab.trials.map(t=>t.condition),['Wheel','Lift']);
  assert.match(inquiryPrompts(lab.trials[1])[0],/lever/);
  assert.deepEqual(lab.trials.map(t=>t.tool.target),[8,7]);
  const steps=lessonPlan(lab);
  steps[0].prediction='My own prediction';
  steps[0].reflections=['first draft','second draft'];
  steps[1].correct=true;
  const record=lessonResult(lab,steps);
  assert.deepEqual(record.streaks,[0,1]);
  assert.doesNotMatch(JSON.stringify(record),/prediction|draft|A wheel advances|A lift rises/);
});
test('a poem keeps its line breaks and one task for the complete cited poem',()=>{
  const text='The tide turns at the harbour wall.\nA boat waits in the fog.';
  const parts=sectionsOf(text,'page so far');
  const lab=coverLesson({practical:true,trials:[{kind:'poetry',source:'page so far',condition:'Fog',situation:'Read the poem',evidence:text,tool:{}}]},parts);
  assert.equal(lab.trials.length,1);
  assert.equal(lab.trials[0].evidence,text);
  assert.equal(inquiryPrompts(reviewDeck(lab).trials[0]).length,3);
});
