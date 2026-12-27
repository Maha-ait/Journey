const {algorithmLab}=require('./algorithm-design.cjs');
const {scienceLab}=require('./science.js');
const {balanceLab}=require('./balance.js');
const {equationLab,readSimulation}=require('./simulation-plan.cjs');

const clean=s=>s.replace(/\s+/gu,' ').trim();
const normalized=s=>clean(s).normalize('NFKC').toLowerCase();
const keyTerms=s=>Array.from(new Set((s.match(/[\p{L}\p{N}][\p{L}\p{M}\p{N}’-]{2,29}/gu)||[])
  .filter(w=>!/^(?:the|and|for|this|that|has|have|when|where|what|how|you|with|from|are|into|than|which|they|can|your|not|will|both|each|their|then|its|while|also|use|one|our|these|there|being|such|was|were|but|does|may|must|should)$/i.test(w))));
const definition=/^(?:[•*-]\s*|\d+[.)]\s*)?([\p{L}\d][\p{L}\p{M}\d'’ -]{1,60}?)\s*(?::\s+|\s+(?:is|are|means|describes|refers to|measures|equals|uses|represents|converts|occurs|requires|determines|depends on|controls|causes|stores|defines|increases|decreases|allows|prevents|produces)\b)/iu;

function sectionsOf(text,source,offset=0){
  const pieces=[];
  const sentences=new Intl.Segmenter(undefined,{granularity:'sentence'});
  const seen=new Set();
  let part;
  function flush(){
    if(!part)return;
    const trimmed=part.text.trim();
    const key=normalized(trimmed);
    if(trimmed.length>=8 && !seen.has(key) && !/^(?:skip to|sign in|all rights reserved|cookie preferences|subscribe now|related articles|advertisement|copyright\b)/i.test(key)){
      seen.add(key);
      const terms=keyTerms(trimmed);
      if(terms.length||/\p{L}/u.test(trimmed))pieces.push({...part,text:trimmed,source,terms});
    }
    part=null;
  }
  for(const line of text.matchAll(/[^\r\n]+/gu)){
    const row=line[0].trim();
    if(!row || /^(?:https?:\/\/\S+|[^\p{L}\d]+)$/u.test(row))continue;
    const heading=row.length<55 && !/[.!?。]$/.test(row) && !/[=→]/.test(row);
    if(part && (part.text.length>=45 || heading || /[.!?。]$/.test(part.text)))flush();
    for(const {segment,index} of sentences.segment(line[0])){
      const sentence=segment.trim();
      if(!sentence)continue;
      const subject=sentence.match(definition)?.[1]?.trim();
      const independent=subject && !/^(?:it|this|that|there|they|these|the result|each|its|a|an)\b/i.test(subject);
      if(part && !part.heading && (part.text.length+sentence.length>490 ||
          (independent && part.text.length>=26 && normalized(subject)!==normalized(part.subject||''))))flush();
      if(!part)part={text:'',start:offset+line.index+index,subject:heading?row:subject,heading};
      else part.heading=false;
      part.text+=(part.text?(index===0?'\n':' '):'')+sentence;
      part.end=offset+line.index+index+segment.length;
    }
  }
  flush();
  return pieces;
}

function localLesson(text,context){
  const ctx={...context,coverage:true};
  const labs=[algorithmLab(text,ctx),scienceLab(text,ctx,Infinity)].filter(Boolean);
  if(/[→⟶]|->/.test(text)){
    for(const line of text.matchAll(/[^\r\n.!?]+(?:→|⟶|->)[^\r\n.!?]+/g)){
      const balance=balanceLab(line[0],ctx);
      if(balance){balance.trials[0].position+=line.index;labs.push(balance);}
    }
  }
  if(!labs.length)return null;
  const trials=labs.flatMap(l=>l.trials).sort((a,b)=>a.position-b.position);
  const unique=new Set();
  return {...labs[0],trials:trials.filter(t=>{
    const key=t.kind==='balance'?t.tool.species.join('|'):t.kind+' '+t.condition;
    if(unique.has(key))return false;
    unique.add(key);
    return true;
  })};
}

function simulationSet(raw,parts){
  const items=Array.isArray(raw?.simulations)?raw.simulations.slice(0,4):[raw];
  const labs=items.map(item=>readSimulation(item,parts)).filter(Boolean);
  if(!labs.length)return null;
  const seen=new Set();
  return {...labs[0],trials:labs.flatMap(l=>l.trials).filter(t=>{
    const key=normalized(t.condition)+' '+normalized(t.anchor);
    if(seen.has(key))return false;
    seen.add(key);return true;
  })};
}

function sectionActivity(part,index){
  if(part.text.includes('=')&&part.text.length<=115){
    const lab=equationLab([{id:1,text:part.text,source:part.source}]);
    if(lab)return lab.trials[0];
  }
  const terms=part.terms.slice(0,16);
  const subject=clean(part.subject||'').replace(/^(?:the|a|an)\s+/i,'');
  const topic=(subject&&subject.length<46 && subject.split(' ').length<=6?subject:terms.slice(0,2).join(' · ')) || 'Section '+(index+1);
  const condition=topic.charAt(0).toUpperCase()+topic.slice(1);
  return {kind:'map',condition,source:part.source,evidence:part.text,
    situation:'How does “'+condition+'” connect to another idea in this passage? Pick two terms and write a verb or phrase on the arrow to make a true statement.',
    hint:'Read your arrow aloud in both directions. Which direction does the passage support?',
    explanation:'Check the two terms and the direction of the link against the passage. Include any condition that must hold for your statement to be true.',
    tool:{terms,section:true},outcome:'A link supported by the passage'};
}

// Map every captured section to a practical task or a separate, source-led
// inquiry. Keep the outline and the excerpts out of saved lesson storage.
function coverLesson(lab,parts,focus){
  if(!lab?.practical||!parts.length)return lab;
  const covered=new Set(),ordered=[];
  const words=items=>new Set(items.map(w=>w.toLowerCase()));
  for(const trial of lab.trials){
    const keys=words(keyTerms([trial.condition,trial.situation,trial.anchor,...(trial.bases||[])].filter(Boolean).join(' ')));
    const anchor=normalized(trial.anchor||'');
    const excerpt=normalized(trial.evidence||'');
    let best=-1,score=-1;
    for(const [i,p] of parts.entries()){
      if(p.source!==trial.source)continue;
      const body=normalized(p.text);
      const exact=Number.isInteger(trial.position) && trial.position>=p.start && trial.position<p.end;
      const found=anchor&&body.includes(anchor);
      const overlap=p.terms.filter(w=>keys.has(w.toLowerCase())).length;
      const citation=excerpt && (excerpt.includes(body)||body.includes(excerpt));
      const rank=(exact?10000:0)+(found?5000:0)+(citation?1000:0)+overlap*10-(covered.has(i)?1:0);
      if(rank>score){best=i;score=rank;}
      if(trial.bases?.some(q=>body.includes(normalized(q))) || (citation && trial.kind==='poetry'))covered.add(i);
    }
    if(best!==-1){
      covered.add(best);
      if(Number.isInteger(trial.position))trial.evidence=parts[best].text;
      if(trial.kind==='simulation' && trial.anchor &&
          trial.bases?.every(q=>normalized(parts[best].text).includes(normalized(q))) &&
          normalized(parts[best].text).includes(anchor))trial.evidence=parts[best].text;
    }
    ordered.push({index:best,trial});
  }
  if(!focus){
    for(const [i,p] of parts.entries()){
      if(covered.has(i) || p.terms.length<2 || p.text.length<16 && !p.text.includes('='))continue;
      ordered.push({index:i,trial:sectionActivity(p,i)});
    }
  }
  lab.trials=ordered.sort((a,b)=>a.index-b.index).map(e=>e.trial);
  if(lab.trials.length>1){
    lab.title=lab.trials.length===2 ? lab.trials.map(t=>t.condition).join(' · ') : 'Practice across '+lab.trials.length+' activities';
    lab.mission='Predict, test and explain each idea in reading order.';
  }
  return lab;
}
module.exports={sectionsOf,localLesson,simulationSet,coverLesson};

