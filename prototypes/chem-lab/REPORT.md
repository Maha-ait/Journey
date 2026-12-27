# Bench Chemistry Lab — Research and Decision Report

## 1. What was built

A small standalone acid–base and salts lab:

- seven solutions: HCl, CH₃COOH, NaOH, NH₃, NaCl, NH₄Cl, CH₃COONa
- pH, pOH, [H⁺], [OH⁻]
- indicator colours: universal, phenolphthalein, methyl orange, bromothymol blue
- titration mode with a live pH curve and equivalence point
- predict-before-measure active recall
- AI-built lesson, checks, hints, and salt cards
- optional AI tutor
- deterministic chemistry model and tests

Run:

```bash
cd prototypes/chem-lab
npm start
```

Open `http://127.0.0.1:4173`.

## 2. How labs are generally made

The common structure across PhET, Gizmos, Labster, ChemCollective, H5P, and Google Learning Interactives is:

1. **Learning objective** — one concept, not a whole unit.
2. **Phenomenon** — something observable: colour, pH, motion, data, a failed result.
3. **Prediction or commitment** — the learner commits before seeing the answer.
4. **Manipulation** — change a variable, add a reagent, set a parameter.
5. **Observation** — a reading, graph, colour, or state change.
6. **Evidence record** — a value, table, sketch, or explanation.
7. **Explanation** — the learner connects the observation to a model.
8. **Transfer** — apply the idea to a new case.

Technically, good labs separate:

- **model** — the chemistry/physics rules
- **state** — current values
- **controls** — what the learner can change
- **view** — the beaker, graph, meter
- **feedback** — what happened and why
- **validation** — does the model agree with the expected result?

This project follows that separation:

- `chem.js` is the model.
- `app.js` is state and controls.
- `index.html` / `styles.css` are the view.
- `test-chem.cjs` validates the model.
- `server.cjs` adds an optional explanation layer.

## 3. Skills research and selection

### `sf-skills` — rejected

`forcedotcom/sf-skills` is a Salesforce app-building skill library. It is excellent for Salesforce metadata, Apex, LWC, Flow, and deployment. It has no chemistry model and assumes a Salesforce org/CLI. Using it would add deployment complexity without helping the acid–base lab.

### `edu-chem-reaction` from `wy51ai/edulab` — selected as the chemistry pattern

Repo: https://github.com/wy51ai/edulab

Skill: `skills/edu-chem-reaction`

Why it was useful:

- self-contained interactive chemistry page
- deterministic kernel instead of hand-waving
- sympy-driven balancing and conservation checks
- data-driven template
- explicit self-check step
- three entry points: text, image, random

What was **not** copied:

- the 3D molecular morph animation
- the reaction-balancing template
- the specific reaction registry

Why not copy them:

- Acid–base learning is about equilibrium, concentration, hydrolysis, and measurement — not bond morphing.
- A 3D molecule animation would be visually impressive but pedagogically wrong for “why is NH₄Cl acidic?”
- A 2D beaker + pH meter + titration curve is a better representation of the actual learning objective.

The selected idea from the skill was:

> **deterministic chemistry kernel + interactive page + validation + self-check**

### `learning-simulation-designer` — considered, not selected

It is a generic skill for branching scenarios, virtual labs, and decision-making simulations. Useful for a case-based lab, but not enough chemistry-specific accuracy for pH/titration.

### `frontend-design` / `impeccable` — selected for the interface

The visual direction is a **lab notebook / bench**:

- warm paper background
- ink typography
- serif headings
- monospace measurements
- teal for measurement, amber for warning/equivalence
- beaker, pH strip, and titration curve as the main visual objects

This avoids the generic “purple gradient AI dashboard” look and keeps the lab feeling like a physical bench.

### `webapp-testing` / browser — selected for verification

The lab was checked in a real browser, not only by reading code. The important checks:

- controls update the pH
- indicator colour changes
- titration curve renders
- prediction feedback appears
- tutor fallback works
- no console errors

### `computational-chemistry-guide` — rejected

It covers DFT, molecular dynamics, and research workflows. It is not appropriate for a small educational acid–base lab.

## 4. Model choice

### Chosen: Gemini 3.5 Flash-Lite free tier

The free-tier model is now the **lab builder**, not just an optional tutor.

It generates:

- the three-level lesson
- four options per level
- hints
- explanations
- salt cards
- an indicator check

The deterministic engine still owns the chemistry:

- pH, pOH, [H⁺], [OH⁻]
- weak-acid/base equilibrium
- salt hydrolysis
- titration curve and equivalence point

Why this split:

- Gemini is good at language, structure, and pedagogical wording.
- The chemistry engine is good at numeric correctness.
- An LLM must not invent the measured pH.
- Every generated lesson is checked against a JSON schema before it reaches the page.

The model is required for the **AI-built lesson**. Without a key, the deterministic beaker/titration lab still works, but the AI lesson builder is disabled and the tutor uses a built-in explanation.

### Why not Ollama for this build

Ollama is the best fully free/private option, but it is not installed on this machine. Requiring an Ollama download would make the first run much heavier. It remains the natural offline next step.

### Why not OpenRouter

OpenRouter free models are a good per-user option, but they require an API key or OAuth flow. For a single-user local lab, a Gemini free key is the shortest path. The server keeps the key out of the browser.

### Important limitation

Free tiers are rate-limited and can change. The app degrades to the deterministic lab and built-in tutor if the model is unavailable.

## 5. Why this lab shape

### 2D beaker, not 3D molecules

The learning objective is:

> “Why does this solution have this pH, and why does the indicator change?”

That is a question about concentration, equilibrium, and hydrolysis. A beaker, pH meter, indicator swatch, and titration curve expose those relationships directly.

### Prediction first

The learner enters a pH prediction before the meter is revealed. This is the active-recall layer. It turns a display into a lab.

### Salt hydrolysis is explicit

The salt cases are not just “acidic/basic/neutral” labels. The app shows:

- NH₄⁺ + H₂O ⇌ NH₃ + H₃O⁺
- CH₃COO⁻ + H₂O ⇌ CH₃COOH + OH⁻
- Na⁺ and Cl⁻ do not react appreciably

That is the concept students usually miss.

### Titration curve

The titration mode shows why the equivalence point is not always pH 7:

- strong acid + strong base → equivalence near 7
- weak acid + strong base → equivalence basic

## 6. Verification

Run:

```bash
npm test
```

The tests check:

- 0.1 M HCl → pH 1
- 0.1 M NaOH → pH 13
- 0.1 M acetic acid → pH ≈ 2.87
- 0.1 M ammonia → pH ≈ 11.13
- 0.1 M NaCl → pH 7
- 0.1 M NH₄Cl → pH ≈ 5.13
- 0.1 M sodium acetate → pH ≈ 8.87
- strong-acid equivalence → pH 7
- weak-acid equivalence → basic
- titration curve is monotonic
- indicator colours differ across pH
- hydrolysis text mentions the correct ions

Browser checks:

- solution changes update the beaker, pH, indicator, and equation
- titration mode shows the chart
- prediction feedback compares predicted vs measured
- tutor fallback returns a built-in explanation
- layout holds at desktop and mobile widths

## 7. Limitations

- Ideal dilute solutions; no activity coefficients.
- Limited salt set.
- No polyprotic acids.
- No weak-base titration in this version.
- No temperature-dependent Ka/Kb.
- No volume change from adding solid salt.
- The AI tutor is optional and rate-limited.

## 8. Next steps

1. Add weak base + strong acid titration.
2. Add polyprotic acids (H₂CO₃, H₃PO₄).
3. Add a “make a buffer” mode with Henderson–Hasselbalch.
4. Add salt selection by cation/anion instead of a fixed list.
5. Add an offline Ollama mode.
6. Add a lab notebook export (CSV/PDF).
7. Add a short quiz on salt hydrolysis and indicator choice.
