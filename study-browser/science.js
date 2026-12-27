// Numerical models shared by the planner, board and tests. No model-supplied code.
const scienceModels = {
  launch: { title: 'Projectile range', pattern: /\b(?:projectile(?:s| motion)?|parabolic (?:motion|trajectory)|ballistic trajectory|angle of projection)\b/i,
    knobs: [['Launch speed','m/s',5,30,14],['Elevation','°',5,85,30]], output:'Range', unit:'m',
    equation:'R = v² sin(2θ) / g', note:'Level landing, no air drag. The launch point is the origin.',
    hint:'With speed fixed, which angle gives the longest flight across the field?',
    value:(v,a,g) => v*v*Math.sin(a*Math.PI/90)/g },
  mix: { title:'Neutralization', pattern:/\b(?:acids?(?:\s+(?:and|&)\s+|\s*[,/–—-]\s*)bases?|neutrali[sz]ation|pH (?:scale|indicator|of a solution)|strong acid|strong base|titration)\b/i,
    knobs:[['Acid · HCl','mL',0,60,25],['Base · NaOH','mL',0,60,0]], output:'pH',unit:'',
    equation:'H⁺ + OH⁻ → H₂O', note:'Virtual indicator at 25 °C. Ideal strong solutions, additive volumes. Color is illustrative.',
    hint:'Balance the amount of H⁺ and OH⁻. Compare concentration times volume for each solution.',
    value:(acid,base,c) => {
      if (!(acid+base)) return NaN;
      const excess = (acid*c-base*0.1)/(acid+base);
      const p = -Math.log10((Math.abs(excess)+Math.hypot(excess,2e-7))/2);
      return excess >= 0 ? p : 14-p;
    } },
  dilute: { title:'Dilution bench', pattern:/\b(?:dilution|dilut(?:e|ing) (?:a )?solution|molarity|molar concentration|concentration of (?:a )?solution)\b/i,
    knobs:[['Stock solution','mL',5,60,20,5],['Water','mL',0,100,15,5]], output:'Concentration',unit:'mol/L',
    equation:'C₂ = C₁V₁ / (V₁ + Vwater)', note:'Only water is added to the stock. Solute amount is conserved and volumes add.',
    hint:'What happens to concentration when the final volume doubles?',value:(v,w,c)=>c*v/(v+w) },
  gas: { title:'Gas piston',pattern:/\b(?:boyle['’]?s law|ideal gas(?: law)?|gas laws?|pressure.volume relationship)\b/i,
    knobs:[['Volume','L',1,12,8],['Temperature','K',200,500,300,10]],output:'Pressure',unit:'kPa',
    equation:'P = nRT / V',note:'One mole of ideal gas. Hold one control steady to isolate the other variable.',
    hint:'At constant temperature, how does reducing volume affect pressure?',value:(v,t)=>8.314*t/v },
  circuit: { title:'Circuit bench',pattern:/\b(?:ohm['’]?s law|electric(?:al)? resistance|voltage and current|current and voltage|resistor circuit)\b/i,
    knobs:[['Battery','V',1,24,6],['Resistance','Ω',1,20,5]],output:'Current',unit:'A',
    equation:'I = V / R',note:'One ideal DC source and a single ohmic resistor.',
    hint:'Try doubling the voltage while keeping resistance constant.',value:(v,r)=>v/r },
  spring: { title:'Spring balance',pattern:/\b(?:hooke['’]?s law|spring constant|spring extension|restoring force)\b/i,
    knobs:[['Stiffness','N/m',10,100,40,5],['Extension','cm',1,30,10]],output:'Force magnitude',unit:'N',
    equation:'|F| = k Δx',note:'An ideal spring in its elastic range. Convert centimetres to metres.',
    hint:'At fixed stiffness, how does force scale with extension?',value:(k,x)=>k*x/100 },
  wave: { title:'Wave tank',pattern:/\b(?:wave speed|wavelength|frequency of (?:a )?wave|transverse waves?)\b/i,
    knobs:[['Wavelength','m',1,12,4],['Frequency','Hz',1,10,2]],output:'Wave speed',unit:'m/s',
    equation:'v = λ f', note:'Compare waves in different media. The animation is slowed for visibility.',
    hint:'How far does one crest move during one period?',value:(l,f)=>l*f },
  pendulum: { title:'Pendulum clock',pattern:/\b(?:simple pendulum|pendulum (?:motion|period)|period of a pendulum)\b/i,
    knobs:[['Length','cm',10,200,80,5]],output:'Period',unit:'s',equation:'T = 2π √(L / g)',
    note:'Small swing angle, negligible friction. Length is measured to the centre of the bob.',
    hint:'Try increasing length fourfold. How does the period change?',value:(l,_,g)=>2*Math.PI*Math.sqrt(l/100/g) },
  density: { title:'Density tank',pattern:/\b(?:mass density|density of (?:a |an )?(?:object|material|substance|liquid)|density\s*=|buoyancy|float or sink)\b/i,
    knobs:[['Mass','g',10,200,40,5],['Volume','cm³',10,200,50,5]],output:'Density',unit:'g/cm³',
    equation:'ρ = m / V',note:'Compare a uniform block with water at 1 g/cm³. Ignore surface tension.',
    hint:'Compare the mass of the block with the mass of an equal volume of water.',value:(m,v)=>m/v },
  cart: { title:'Force track',pattern:/\b(?:newton['’]?s (?:second|2nd|three) law|force and acceleration|net force|f\s*=\s*m\s*\*?\s*a\b)/i,
    knobs:[['Net force','N',1,30,4],['Mass','kg',1,10,2]],output:'Acceleration',unit:'m/s²',
    equation:'a = F / m',note:'Cart starts at rest. The horizontal net force is constant.',
    hint:'Try the same push with two different masses.',value:(f,m)=>f/m },
  energy: { title:'Kinetic energy track',pattern:/\bkinetic energy\b/i,
    knobs:[['Mass','kg',1,10,2],['Speed','m/s',1,20,4]],output:'Kinetic energy',unit:'J',
    equation:'K = ½ m v²', note:'Translational energy of a moving cart.',
    hint:'Compare doubling speed with doubling mass.',value:(m,v)=>m*v*v/2 },
  heat: { title:'Calorimeter',pattern:/\b(?:calorimetry|thermal equilibrium|mixing (?:hot|warm) and cold water|heat exchange)\b/i,
    knobs:[['Warm water · 60 °C','g',10,100,20,10],['Cool water · 20 °C','g',10,100,60,10]],output:'Final temperature',unit:'°C',
    equation:'T = (m₁T₁ + m₂T₂) / (m₁ + m₂)',note:'Insulated cup, identical specific heat, negligible heat absorbed by the cup.',
    hint:'Which water sample contributes more to the final temperature?',value:(a,b)=>(60*a+20*b)/(a+b) },
};

function scienceFormat(value) { return Number(value.toPrecision(5)).toString(); }

const scienceReasoning={
  launch:'A faster launch gives the projectile more horizontal speed and more time in the air at the same angle. On level ground, 45° gives the longest range for a fixed speed in this model.',
  mix:'The acid supplies hydrogen ions and the base supplies hydroxide ions. At neutralization the amounts match. Compare concentration times volume for each solution, since equal volumes work only for equal concentrations here.',
  dilute:'Water increases the volume without adding solute. Doubling the total volume halves the concentration.',
  gas:'At the same temperature, a smaller volume means more frequent impacts on the walls per unit area. Halving the volume doubles the pressure.',
  circuit:'A larger voltage drives more current through the same resistor. Doubling the resistance at the same voltage halves the current.',
  spring:'Each extra centimetre stretches the ideal spring by the same amount. Twice the extension means twice the restoring force.',
  wave:'One wavelength passes a point during each cycle. Multiply the length of a cycle by the number of cycles each second to get the speed.',
  pendulum:'A longer pendulum swings more slowly. Its period depends on the square root of length, so four times the length gives twice the period.',
  density:'The same mass spread over a larger volume has a lower density. A block less dense than the surrounding water floats.',
  cart:'The same force produces less acceleration in a heavier cart. Double the mass and you halve the acceleration.',
  energy:'Speed is squared in the energy formula. At fixed mass, twice the speed gives four times the kinetic energy.',
  heat:'The larger water sample contributes more to the final temperature. Equal masses settle halfway between their starting temperatures in this insulated cup.'
};

function scienceLab(reading, context = {}, limit = 2) {
  const {focus='', title='', source='reading'} = context;
  if (/\b(?:code|implement|programming|python|javascript|typescript|proof|derive|poem|poetry|html|css|history)\b/i.test(focus)) return null;
  const all = Object.entries(scienceModels);
  const explicit = all.some(([,m])=>m.pattern.test(focus));
  if (focus && !explicit && !/\b(?:physics|chemistry|experiment|simulat\w*|interactive|motion|mix\w*|forces?|electricity|acids?|bases?|waves?|pH)\b/i.test(focus)) return null;
  const matches = [];
  for (const [id,m] of all) {
    if (explicit && !m.pattern.test(focus)) continue;
    const hits = [...reading.matchAll(new RegExp(m.pattern,'gi'))];
    if (!hits.length) continue;
    const hit = hits.at(-1);
    const evidence = reading.slice(Math.max(0,hit.index-120), hit.index+hit[0].length+260).trim();
    if (!explicit && hits.length === 1 && !m.pattern.test(title) && reading.length>600 &&
        !/\b(?:motion|force|gravity|velocity|mass|energy|temperature|pressure|volume|concentration|reaction|current|resistance|frequency|period|acid|base|pH|heat|charge|angle|speed)\b/i.test(evidence.replace(m.pattern,''))) continue;
    matches.push({id,m,evidence,position:hit.index,score:(m.pattern.test(title)?6:0)+Math.min(4,hits.length)+hit.index/reading.length});
  }
  if (!matches.length) return null;
  const trials = matches.sort((a,b)=>b.score-a.score).slice(0,limit).map(({id,m,evidence,position})=>{
    const gravity = Number(evidence.match(/(?:\bg|gravity)\s*(?:=|is|of|:)\s*(\d+(?:\.\d+)?)\s*m\s*\/\s*s/i)?.[1]);
    const constant = id==='mix' ? (Math.random()<.5 ? .05 : .1) : id==='dilute' ? 1 :
      gravity>0 && gravity<=30 ? gravity : 9.81;
    const initial = m.knobs.map(k=>k[4]);
    const pick = ([,,min,max,,step=1])=>min+step*Math.floor(Math.random()*(1+(max-min)/step));
    let target;
    if (id==='mix') target=7;
    else if(id==='launch') target=m.value(20+Math.floor(Math.random()*10),25+Math.floor(Math.random()*36),constant);
    else {
      const alternative = m.knobs.map(k=>k[3]);
      for (let n=0;n<25;n++) {
        const [a,b]=n===24?alternative:m.knobs.map(pick);
        target = m.value(a,b,constant);
        if (Math.abs(target-m.value(initial[0],initial[1],constant))>Math.abs(target)*.1) break;
      }
    }
    if(id==='launch')target=Math.round(target*10)/10;
    const tolerance = id==='launch' ? Math.max(.5,Math.round(target*.35)/10) : id==='mix' ? .05 : Math.max(.00001,target*.01);
    const goal = scienceFormat(target)+' '+m.unit;
    const controls=m.knobs.map(k=>k[0].split(' · ')[0].toLowerCase()).join(' and ');
    const situation = id==='mix'?'Can you reach a neutral pH of 7? Set the volumes of acid and base, then mix them and check the indicator.':
      id==='launch'?'The flag is '+goal.trim()+' away. Can you land within '+scienceFormat(tolerance)+' m of it? Set the speed and angle, then fire the cannon.':
      'Can you make '+m.output.toLowerCase()+' reach '+goal.trim()+'? Adjust '+controls+', then '+(id==='heat'?'mix the water':id==='dilute'?'mix the solutions':'run a trial')+'. Aim to get within 1% of the target.';
    return { kind:'science',condition:m.title, situation, source, evidence, generated:true,position,
      tool:{id,constant,target,tolerance},hint:m.hint,explanation:scienceReasoning[id]+' '+m.equation+'.', outcome:goal.trim() };
  });
  return {practical:true,title:trials.map(t=>t.condition).join(' · '),mission:'Change the setup, run a trial and use the measurements to reach your target.',
    nextTopic:'Hold one variable fixed and predict the effect of doubling another.',trials};
}
if (typeof module !== 'undefined') module.exports = {scienceModels, scienceLab, scienceFormat};
