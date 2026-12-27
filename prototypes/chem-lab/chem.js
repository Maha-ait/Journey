(function (root) {
  const Kw = 1e-14;
  const ACETIC_KA = 1.8e-5;
  const AMMONIA_KB = 1.8e-5;

  const solutions = {
    hcl: {
      id: 'hcl', name: 'Hydrochloric acid', formula: 'HCl', kind: 'strongAcid',
      accent: '#b45309', note: 'A strong acid that dissociates completely in water.',
    },
    acetic: {
      id: 'acetic', name: 'Acetic acid', formula: 'CH₃COOH', kind: 'weakAcid', ka: ACETIC_KA,
      accent: '#9a3412', note: 'A weak acid; only a small fraction dissociates.',
    },
    naoh: {
      id: 'naoh', name: 'Sodium hydroxide', formula: 'NaOH', kind: 'strongBase',
      accent: '#0f766e', note: 'A strong base that dissociates completely in water.',
    },
    ammonia: {
      id: 'ammonia', name: 'Ammonia', formula: 'NH₃', kind: 'weakBase', kb: AMMONIA_KB,
      accent: '#0e7490', note: 'A weak base; it accepts a small fraction of protons from water.',
    },
    nacl: {
      id: 'nacl', name: 'Sodium chloride', formula: 'NaCl', kind: 'neutralSalt',
      accent: '#475569', note: 'The conjugate ions do not hydrolyse appreciably.',
    },
    nh4cl: {
      id: 'nh4cl', name: 'Ammonium chloride', formula: 'NH₄Cl', kind: 'acidicSalt',
      ka: Kw / AMMONIA_KB, accent: '#b91c1c',
      note: 'The ammonium ion is a weak acid, so the salt solution is acidic.',
    },
    naacetate: {
      id: 'naacetate', name: 'Sodium acetate', formula: 'CH₃COONa', kind: 'basicSalt',
      kb: Kw / ACETIC_KA, accent: '#7c3aed',
      note: 'The acetate ion is a weak base, so the salt solution is basic.',
    },
  };

  const indicators = {
    universal: { id: 'universal', name: 'Universal indicator' },
    phenolphthalein: { id: 'phenolphthalein', name: 'Phenolphthalein' },
    methylOrange: { id: 'methylOrange', name: 'Methyl orange' },
    bromothymol: { id: 'bromothymol', name: 'Bromothymol blue' },
  };

  const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
  const round = (value, digits = 2) => Number(value.toFixed(digits));

  function weakAcidPH(concentration, ka) {
    const c = Math.max(concentration, 1e-12);
    const x = (-ka + Math.sqrt(ka * ka + 4 * ka * c)) / 2;
    return clamp(-Math.log10(Math.max(x, 1e-14)), 0, 14);
  }

  function weakBasePH(concentration, kb) {
    const c = Math.max(concentration, 1e-12);
    const x = (-kb + Math.sqrt(kb * kb + 4 * kb * c)) / 2;
    return clamp(14 + Math.log10(Math.max(x, 1e-14)), 0, 14);
  }

  function strongAcidPH(concentration) {
    return clamp(-Math.log10(Math.max(concentration, 1e-14)), 0, 14);
  }

  function strongBasePH(concentration) {
    return clamp(14 + Math.log10(Math.max(concentration, 1e-14)), 0, 14);
  }

  function phForSolution(id, concentration) {
    const solution = solutions[id];
    if (!solution) throw new Error('Unknown solution: ' + id);
    const c = Math.max(Number(concentration) || 0, 0.000001);
    switch (solution.kind) {
      case 'strongAcid': return strongAcidPH(c);
      case 'weakAcid': return weakAcidPH(c, solution.ka);
      case 'strongBase': return strongBasePH(c);
      case 'weakBase': return weakBasePH(c, solution.kb);
      case 'acidicSalt': return weakAcidPH(c, solution.ka);
      case 'basicSalt': return weakBasePH(c, solution.kb);
      default: return 7;
    }
  }

  function solutionReadings(id, concentration) {
    const ph = phForSolution(id, concentration);
    const h = Math.pow(10, -ph);
    const oh = Kw / h;
    return {
      ph,
      pOH: 14 - ph,
      hydrogen: h,
      hydroxide: oh,
      acidic: ph < 6.95,
      basic: ph > 7.05,
      neutral: ph >= 6.95 && ph <= 7.05,
    };
  }

  function classifyPH(ph) {
    if (ph < 6.95) return 'Acidic';
    if (ph > 7.05) return 'Basic';
    return 'Neutral';
  }

  function indicatorColor(indicator, ph) {
    if (indicator === 'phenolphthalein') {
      if (ph < 8.2) return '#eef2f4';
      if (ph < 10) return '#f4a6c8';
      return '#d81b60';
    }
    if (indicator === 'methylOrange') {
      if (ph < 3.1) return '#d94841';
      if (ph < 4.4) return '#f59e0b';
      return '#facc15';
    }
    if (indicator === 'bromothymol') {
      if (ph < 6) return '#eab308';
      if (ph < 7.6) return '#22c55e';
      return '#2563eb';
    }
    if (ph < 3) return '#dc2626';
    if (ph < 5) return '#f97316';
    if (ph < 7) return '#facc15';
    if (ph < 9) return '#22c55e';
    if (ph < 11) return '#0ea5e9';
    return '#7c3aed';
  }

  function indicatorLabel(indicator, ph) {
    if (indicator === 'phenolphthalein') return ph < 8.2 ? 'Colourless' : ph < 10 ? 'Pale pink' : 'Deep pink';
    if (indicator === 'methylOrange') return ph < 3.1 ? 'Red' : ph < 4.4 ? 'Orange' : 'Yellow';
    if (indicator === 'bromothymol') return ph < 6 ? 'Yellow' : ph < 7.6 ? 'Green' : 'Blue';
    return classifyPH(ph) + ' range';
  }

  function titrationPH({ acidId, acidConc, acidVolume, baseConc, addedVolume }) {
    const acid = solutions[acidId];
    if (!acid || !['strongAcid', 'weakAcid'].includes(acid.kind)) {
      throw new Error('Titration supports a strong or weak acid against a strong base.');
    }
    const acidL = Math.max(acidVolume, 0) / 1000;
    const baseL = Math.max(addedVolume, 0) / 1000;
    const totalL = Math.max(acidL + baseL, 1e-9);
    const acidMoles = Math.max(acidConc, 0) * acidL;
    const baseMoles = Math.max(baseConc, 0) * baseL;
    const remainingAcid = acidMoles - baseMoles;

    if (acid.kind === 'strongAcid') {
      if (Math.abs(remainingAcid) < 1e-12) return 7;
      if (remainingAcid > 0) return clamp(-Math.log10(remainingAcid / totalL), 0, 14);
      return clamp(14 + Math.log10((baseMoles - acidMoles) / totalL), 0, 14);
    }

    if (baseMoles <= 0) return weakAcidPH(acidMoles / totalL, acid.ka);
    if (remainingAcid > 1e-12) {
      const pka = -Math.log10(acid.ka);
      return clamp(pka + Math.log10(baseMoles / remainingAcid), 0, 14);
    }
    if (Math.abs(remainingAcid) <= 1e-12) {
      return weakBasePH(acidMoles / totalL, Kw / acid.ka);
    }
    return clamp(14 + Math.log10((baseMoles - acidMoles) / totalL), 0, 14);
  }

  function equivalenceVolume({ acidConc, acidVolume, baseConc }) {
    if (!baseConc) return 0;
    return (acidConc * acidVolume) / baseConc;
  }

  function titrationCurve({ acidId, acidConc, acidVolume, baseConc, maxVolume = 50, points = 80 }) {
    const curve = [];
    for (let i = 0; i <= points; i++) {
      const addedVolume = (maxVolume * i) / points;
      curve.push({ volume: addedVolume, ph: titrationPH({ acidId, acidConc, acidVolume, baseConc, addedVolume }) });
    }
    return curve;
  }

  function hydrolysisText(id) {
    const solution = solutions[id];
    if (!solution) return '';
    if (solution.kind === 'acidicSalt') return 'NH₄⁺ + H₂O ⇌ NH₃ + H₃O⁺ — the cation releases H₃O⁺.';
    if (solution.kind === 'basicSalt') return 'CH₃COO⁻ + H₂O ⇌ CH₃COOH + OH⁻ — the anion releases OH⁻.';
    if (solution.kind === 'neutralSalt') return 'Na⁺ and Cl⁻ do not react appreciably with water.';
    if (solution.kind === 'weakAcid') return 'CH₃COOH ⇌ CH₃COO⁻ + H⁺ — partial dissociation.';
    if (solution.kind === 'weakBase') return 'NH₃ + H₂O ⇌ NH₄⁺ + OH⁻ — partial proton acceptance.';
    if (solution.kind === 'strongAcid') return 'HCl → H⁺ + Cl⁻ — complete dissociation.';
    if (solution.kind === 'strongBase') return 'NaOH → Na⁺ + OH⁻ — complete dissociation.';
    return '';
  }

  function explainBuiltIn({ solutionId, concentration, ph, mode, addedVolume }) {
    const solution = solutions[solutionId] || solutions.hcl;
    const readings = solutionReadings(solutionId, concentration);
    const kind = classifyPH(ph);
    const equation = hydrolysisText(solutionId);
    const lines = [
      `${solution.name} (${solution.formula}) at ${round(concentration, 3)} M gives pH ${round(ph, 2)}, so the solution is ${kind.toLowerCase()}.`,
      equation,
    ];
    if (mode === 'titration') {
      lines.push(`At ${round(addedVolume, 1)} mL of titrant, the measured pH is ${round(ph, 2)}. The equivalence point is where moles of acid equal moles of base; near that point the pH changes quickly.`);
    }
    if (solution.kind === 'acidicSalt') lines.push('A salt of a weak base and a strong acid is acidic because the cation is the conjugate acid of a weak base.');
    if (solution.kind === 'basicSalt') lines.push('A salt of a strong base and a weak acid is basic because the anion is the conjugate base of a weak acid.');
    if (solution.kind === 'neutralSalt') lines.push('A salt of a strong acid and a strong base is neutral because neither ion hydrolyses appreciably.');
    lines.push(`Check: [H⁺] ≈ ${readings.hydrogen.toExponential(2)} M and [OH⁻] ≈ ${readings.hydroxide.toExponential(2)} M.`);
    return lines.join(' ');
  }

  const api = {
    Kw, ACETIC_KA, AMMONIA_KB,
    solutions, indicators,
    phForSolution, solutionReadings, classifyPH,
    indicatorColor, indicatorLabel,
    titrationPH, equivalenceVolume, titrationCurve,
    hydrolysisText, explainBuiltIn,
    round, clamp,
  };

  root.ChemLab = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
