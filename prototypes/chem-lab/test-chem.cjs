const assert = require('node:assert/strict');
const {
  phForSolution, solutionReadings, classifyPH, titrationPH, equivalenceVolume,
  titrationCurve, indicatorColor, hydrolysisText,
} = require('./chem.js');

const close = (actual, expected, tolerance = 0.02) => {
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} differs from ${expected}`);
};

close(phForSolution('hcl', 0.1), 1);
close(phForSolution('naoh', 0.1), 13);
close(phForSolution('acetic', 0.1), 2.87);
close(phForSolution('ammonia', 0.1), 11.13);
close(phForSolution('nacl', 0.1), 7);
close(phForSolution('nh4cl', 0.1), 5.13);
close(phForSolution('naacetate', 0.1), 8.87);

assert.equal(classifyPH(phForSolution('hcl', 0.1)), 'Acidic');
assert.equal(classifyPH(phForSolution('naoh', 0.1)), 'Basic');
assert.equal(classifyPH(7), 'Neutral');

const acid = solutionReadings('hcl', 0.1);
close(acid.hydrogen, 0.1, 1e-6);
close(acid.hydroxide, 1e-13, 1e-15);

close(titrationPH({ acidId: 'hcl', acidConc: 0.1, acidVolume: 100, baseConc: 0.1, addedVolume: 0 }), 1);
close(titrationPH({ acidId: 'hcl', acidConc: 0.1, acidVolume: 100, baseConc: 0.1, addedVolume: 100 }), 7);
close(titrationPH({ acidId: 'acetic', acidConc: 0.1, acidVolume: 100, baseConc: 0.1, addedVolume: 0 }), 2.87);
assert.ok(titrationPH({ acidId: 'acetic', acidConc: 0.1, acidVolume: 100, baseConc: 0.1, addedVolume: 100 }) > 7.5);
assert.ok(titrationPH({ acidId: 'hcl', acidConc: 0.1, acidVolume: 100, baseConc: 0.1, addedVolume: 200 }) > 12);

close(equivalenceVolume({ acidConc: 0.1, acidVolume: 100, baseConc: 0.1 }), 100);
const curve = titrationCurve({ acidId: 'hcl', acidConc: 0.1, acidVolume: 100, baseConc: 0.1, maxVolume: 200, points: 80 });
assert.equal(curve.length, 81);
assert.ok(curve.every((point, index) => index === 0 || point.ph >= curve[index - 1].ph - 1e-9));

assert.notEqual(indicatorColor('phenolphthalein', 7), indicatorColor('phenolphthalein', 11));
assert.notEqual(indicatorColor('methylOrange', 2), indicatorColor('methylOrange', 6));
assert.notEqual(indicatorColor('bromothymol', 5), indicatorColor('bromothymol', 9));
assert.match(hydrolysisText('nh4cl'), /H₃O⁺/);
assert.match(hydrolysisText('naacetate'), /OH⁻/);
assert.match(hydrolysisText('nacl'), /do not react/);

console.log('Acid-base and salt model verified.');
