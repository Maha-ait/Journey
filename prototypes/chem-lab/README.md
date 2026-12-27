# Bench — Acid, Base & Salt Lab

A small, self-contained chemistry lab for exploring acids, bases, salts, indicators, and titration.

## Run

```bash
cd prototypes/chem-lab
npm start
```

Open:

```text
http://127.0.0.1:4173
```

No install step is required. The app uses Node's built-in HTTP server and vanilla HTML/CSS/JS.

## What it does

- Strong acid: HCl
- Weak acid: CH₃COOH
- Strong base: NaOH
- Weak base: NH₃
- Neutral salt: NaCl
- Acidic salt: NH₄Cl
- Basic salt: CH₃COONa
- pH, pOH, [H⁺], [OH⁻]
- Indicator colours: universal, phenolphthalein, methyl orange, bromothymol blue
- Titration mode: acid in the beaker, NaOH as titrant, live pH curve and equivalence point
- Predict-before-measure active recall
- AI-built lesson, checks, hints, and salt cards
- Optional AI tutor for explanations

## Chemistry model

The calculations are deterministic and local:

- strong acid/base: complete dissociation
- weak acid/base: equilibrium approximation solved from Ka/Kb
- salt hydrolysis: conjugate acid/base of the weak partner
- titration: strong acid/strong base and weak acid/strong base regions

The model assumes ideal dilute solutions and does not use activity coefficients.

## Free-tier AI lab builder

The lab uses Gemini 3.5 Flash-Lite on the free tier to build the guided lesson:

- three levels
- four options per level
- hints
- explanations
- salt cards
- indicator check

The chemistry values stay deterministic. Gemini writes the lesson content; it does not invent the measured pH.

Start the server:

```powershell
npm start
```

Then either:

1. set the environment variable before starting:

```powershell
$env:GEMINI_API_KEY = "your-free-key"
npm start
```

2. or paste a free key into **AI LAB BUILDER → Connect free key** after opening the page.

Get a free key:

```text
https://aistudio.google.com/apikey
```

Default model:

```text
gemini-3.5-flash-lite
```

Override it with:

```powershell
$env:GEMINI_MODEL = "gemini-3.5-flash-lite"
```

The key is held in the local server process for the session. It is never sent to the browser. The **Explain this reading** tutor uses the same free-tier key. Without a key, the deterministic lab still works, but the AI lesson builder is disabled and the tutor falls back to a built-in explanation.

## Test

```bash
npm test
```

## Files

- `index.html` — lab interface
- `styles.css` — visual system
- `chem.js` — deterministic acid/base/salt model
- `app.js` — UI state, beaker, chart, prediction, tutor
- `server.cjs` — static server + optional Gemini endpoint
- `test-chem.cjs` — chemistry checks
- `REPORT.md` — research, skill selection, and design rationale
