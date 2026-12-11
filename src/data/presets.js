/**
 * ScriptForge starter templates (`src/data/presets.js`).
 * Three groups: scientific notes, college notes and rough notes. Each template shows off
 * rich-note features: YAML frontmatter, Mermaid, inline SVG, TeX/mhchem, tables, callouts,
 * task lists, code fences and [DIAGRAM: ...] sketches.
 */

export const DEFAULT_PRESET = 'sci_orgchem';

export const PRESET_GROUPS = [
    { id: 'sci', label: 'Scientific notes', items: [
        { key: 'sci_orgchem', name: 'Organic Reaction Mechanisms' },
        { key: 'sci_quantum', name: 'Quantum: Particle in a Box' },
        { key: 'sci_molbio', name: 'Molecular Biology: Gene to Protein' },
        { key: 'sci_ml_nn', name: 'Neural Network Math' }
    ] },
    { id: 'col', label: 'College notes', items: [
        { key: 'col_linalg', name: 'Linear Algebra Lecture' },
        { key: 'col_dsa', name: 'Data Structures and Algorithms' },
        { key: 'col_macro', name: 'Macroeconomics' },
        { key: 'col_thermo', name: 'Engineering Thermodynamics' },
        { key: 'col_stats', name: 'Statistics: Inference' }
    ] },
    { id: 'rough', label: 'Rough notes', items: [
        { key: 'rough_brainstorm', name: 'Brainstorm Scratchpad' },
        { key: 'rough_cram', name: 'Exam Cram Sheet' },
        { key: 'rough_lab', name: 'Lab Notebook' },
        { key: 'rough_project', name: 'Project Planning' }
    ] },
];

export const PRESETS = {
    sci_orgchem: `---
title: Organic Chemistry - Substitution Mechanisms
summary: SN1 vs SN2, carbocations, and a decision flow for choosing the pathway.
tags: [organic-chemistry, mechanisms, mhchem]
color: green
---

# SN1 vs SN2 : Reaction Mechanisms

> [!NOTE]
> Chemistry is typeset with mhchem: write \`$\\ce{...}$\` inline or \`$$\\ce{...}$$\` for display reactions.

## 1. The two limiting pathways

**SN2** is a single concerted step: the nucleophile attacks from the back while the leaving group departs.
$$\\ce{HO^- + CH3Br -> [HO\\cdots CH3\\cdots Br]^{\\ddagger -} -> CH3OH + Br^-}$$

**SN1** is stepwise: ionisation first (slow), then capture of the carbocation.
$$\\ce{(CH3)3C-Br <=>[slow] (CH3)3C+ + Br^-}$$
$$\\ce{(CH3)3C+ + H2O ->[fast] (CH3)3C-OH2+ ->[-H+] (CH3)3C-OH}$$

| Feature | SN2 | SN1 |
|---|---|---|
| Rate law | $v=k[\\mathrm{RX}][\\mathrm{Nu^-}]$ | $v=k[\\mathrm{RX}]$ |
| Kinetic order | second | first |
| Stereochemistry | inversion (Walden) | racemisation |
| Substrate | $\\mathrm{CH_3}>1^\\circ>2^\\circ$ | $3^\\circ>2^\\circ$ |
| Solvent | polar aprotic (DMSO, DMF) | polar protic (H$_2$O, ROH) |

> [!TIP]
> Bulky substrate? Think SN1. Strong, unhindered nucleophile? Think SN2.

## 2. Which pathway? A decision flow

\`\`\`mermaid
flowchart TD
  A[Alkyl halide R-X] --> B{Substrate class}
  B -->|methyl / 1 degree| C[SN2]
  B -->|3 degree| D[SN1 or E1]
  B -->|2 degree| E{Nucleophile and solvent}
  E -->|strong Nu, aprotic| C
  E -->|weak Nu, protic| D
  C --> F((Inversion))
  D --> G((Racemic mixture))
\`\`\`

## 3. Energy profile

<div class="fig" role="img" aria-label="Reaction coordinate diagrams">
<svg viewBox="0 0 560 190" width="560" style="font-family:var(--font)" aria-hidden="true">
<line x1="40" y1="160" x2="540" y2="160" style="stroke:var(--fg-2);stroke-width:1.5"/>
<line x1="40" y1="160" x2="40" y2="14" style="stroke:var(--fg-2);stroke-width:1.5"/>
<text x="290" y="182" text-anchor="middle" style="fill:var(--fg-2);font-size:11px">reaction coordinate</text>
<text x="14" y="90" style="fill:var(--fg-2);font-size:11px" transform="rotate(-90 14 90)">energy</text>
<path d="M50,120 C110,120 130,40 175,40 C220,40 240,130 280,130" style="fill:none;stroke:var(--blue-ink);stroke-width:2.2"/>
<text x="175" y="30" text-anchor="middle" style="fill:var(--blue-ink);font-size:11.5px;font-weight:700">SN2: one barrier</text>
<path d="M290,120 C320,120 335,70 355,70 C375,70 385,112 405,112 C425,112 435,50 455,50 C475,50 485,140 525,140" style="fill:none;stroke:var(--red-ink);stroke-width:2.2"/>
<text x="425" y="40" text-anchor="middle" style="fill:var(--red-ink);font-size:11.5px;font-weight:700">SN1: two barriers</text>
<text x="405" y="128" text-anchor="middle" style="fill:var(--fg-2);font-size:10px">R+ intermediate</text>
</svg>
<p class="fig-cap">SN2 passes one transition state; SN1 passes through a carbocation intermediate.</p>
</div>

## 4. Arrhenius and Hammond

The rate constant rises steeply with temperature:
$$k=A\\,e^{-E_a/RT}\\quad\\Longrightarrow\\quad \\ln k=\\ln A-\\frac{E_a}{R}\\cdot\\frac1T$$

Carbocation stability explains the $3^\\circ>2^\\circ>1^\\circ$ trend, and Markovnikov addition:
$$\\ce{CH3-CH=CH2 + HBr -> CH3-CHBr-CH3}$$

- [x] Draw curved arrows from electron-rich to electron-poor
- [x] Check formal charges on the intermediate
- [ ] Practise: predict the major product of $\\ce{2-bromobutane + NaOH}$

\`\`\`python
def pathway(substrate, nucleophile_strong, solvent):
    if substrate == "methyl": return "SN2"
    if substrate == "tertiary": return "SN1"
    return "SN2" if nucleophile_strong and solvent == "aprotic" else "SN1"
\`\`\``,

    sci_quantum: `---
title: Quantum Mechanics - Particle in a Box
summary: Deriving the infinite-well energy levels and what they predict.
tags: [physics, quantum, derivation]
color: purple
---

# Particle in a 1-D Infinite Well

> [!NOTE]
> A particle of mass $m$ is confined to $0<x<L$ with $V=0$ inside and $V=\\infty$ outside.

## 1. Solve the Schrodinger equation

Time-independent form inside the well:
$$-\\frac{\\hbar^2}{2m}\\frac{d^2\\psi}{dx^2}=E\\,\\psi$$

Let $k^2=2mE/\\hbar^2$. Then the general solution and boundary conditions give:
$$\\begin{aligned}
\\psi(x)&=A\\sin kx+B\\cos kx\\\\
\\psi(0)=0&\\;\\Rightarrow\\;B=0\\\\
\\psi(L)=0&\\;\\Rightarrow\\;kL=n\\pi,\\quad n=1,2,3,\\dots\\\\
E_n&=\\frac{\\hbar^2k^2}{2m}=\\frac{n^2\\pi^2\\hbar^2}{2mL^2}
\\end{aligned}$$

Normalisation fixes the amplitude:
$$\\int_0^L|\\psi|^2dx=1\\;\\Longrightarrow\\;A=\\sqrt{\\frac2L},\\qquad \\psi_n(x)=\\sqrt{\\frac2L}\\sin\\frac{n\\pi x}{L}$$

<div class="fig" role="img" aria-label="Wavefunctions in the box">
<svg viewBox="0 0 520 190" width="520" style="font-family:var(--font)" aria-hidden="true">
<line x1="40" y1="20" x2="40" y2="170" style="stroke:var(--fg);stroke-width:3"/>
<line x1="480" y1="20" x2="480" y2="170" style="stroke:var(--fg);stroke-width:3"/>
<line x1="40" y1="170" x2="480" y2="170" style="stroke:var(--fg-2);stroke-width:1.5"/>
<path d="M40,150 C150,60 370,60 480,150" style="fill:none;stroke:var(--blue-ink);stroke-width:2.2"/>
<path d="M40,110 C90,30 190,30 260,110 C330,190 430,190 480,110" style="fill:none;stroke:var(--red-ink);stroke-width:2.2"/>
<text x="260" y="52" text-anchor="middle" style="fill:var(--blue-ink);font-size:12px;font-weight:700">n = 1</text>
<text x="400" y="70" text-anchor="middle" style="fill:var(--red-ink);font-size:12px;font-weight:700">n = 2</text>
<text x="40" y="186" text-anchor="middle" style="fill:var(--fg-2);font-size:11px">0</text>
<text x="480" y="186" text-anchor="middle" style="fill:var(--fg-2);font-size:11px">L</text>
</svg>
<p class="fig-cap">Standing waves: $n-1$ interior nodes, energy growing as $n^2$.</p>
</div>

## 2. Transitions between levels

\`\`\`mermaid
stateDiagram-v2
  [*] --> n1
  n1 --> n2: absorb photon
  n2 --> n3: absorb photon
  n3 --> n1: emit photon
  n2 --> n1: emit photon
  n1 --> [*]
\`\`\`

A photon is absorbed or emitted when $h\\nu=E_f-E_i$:
$$\\Delta E_{2\\to1}=E_2-E_1=\\frac{3\\pi^2\\hbar^2}{2mL^2}$$

| $n$ | $E_n/E_1$ | nodes | $\\langle x\\rangle$ |
|---|---|---|---|
| 1 | 1 | 0 | $L/2$ |
| 2 | 4 | 1 | $L/2$ |
| 3 | 9 | 2 | $L/2$ |

> [!WARNING]
> The ground state is **not** $E=0$. Confinement forces a zero-point energy $E_1>0$ (uncertainty principle: $\\Delta x\\,\\Delta p\\ge\\hbar/2$).

> "If you think you understand quantum mechanics, you don't understand quantum mechanics." - attributed to R. Feynman

---

- [x] Derive $E_n$
- [x] Normalise $\\psi_n$
- [ ] Compute $\\langle p^2\\rangle=\\left(\\frac{n\\pi\\hbar}{L}\\right)^2$ and check $\\Delta x\\,\\Delta p$`,

    sci_molbio: `---
title: Molecular Biology - Central Dogma and PCR
summary: DNA to RNA to protein, ATP chemistry, and the PCR cycle.
tags: [biology, molecular-biology, genetics]
color: green
---

# From Gene to Protein

> [!NOTE]
> Information flows **DNA -> RNA -> protein**, with replication as a side loop.

\`\`\`mermaid
flowchart LR
  D[(DNA)] -->|transcription| R[mRNA]
  R -->|splicing, cap, tail| M[Mature mRNA]
  M -->|translation| P([Protein])
  D -->|replication| D
\`\`\`

## 1. Base pairing and energy

DNA pairs $A\\!-\\!T$ (two hydrogen bonds) and $G\\!-\\!C$ (three). A rough melting temperature is
$$T_m\\approx 4\\,(G+C)+2\\,(A+T)\\ \\ ^\\circ\\mathrm{C}$$

Polymerases are powered by nucleotide triphosphates; the energy comes from hydrolysis:
$$\\ce{ATP^{4-} + H2O -> ADP^{3-} + HPO4^{2-} + H+}\\qquad \\Delta G^{\\circ\\prime}\\approx -30.5\\ \\mathrm{kJ/mol}$$

| Step | Enzyme | Template | Product |
|---|---|---|---|
| Replication | DNA polymerase | DNA | DNA |
| Transcription | RNA polymerase | DNA | mRNA |
| Translation | Ribosome | mRNA | polypeptide |

## 2. A PCR cycle

<div class="fig" role="img" aria-label="PCR cycle">
<svg viewBox="0 0 600 120" width="600" style="font-family:var(--font)" aria-hidden="true">
<rect x="10" y="20" width="160" height="60" rx="10" style="fill:var(--red);stroke:var(--red-ink);stroke-width:1.5"/>
<text x="90" y="46" text-anchor="middle" style="fill:var(--red-ink);font-size:12px;font-weight:700">Denature</text>
<text x="90" y="64" text-anchor="middle" style="fill:var(--fg-2);font-size:11px">95 C, 30 s</text>
<rect x="220" y="20" width="160" height="60" rx="10" style="fill:var(--blue);stroke:var(--blue-ink);stroke-width:1.5"/>
<text x="300" y="46" text-anchor="middle" style="fill:var(--blue-ink);font-size:12px;font-weight:700">Anneal</text>
<text x="300" y="64" text-anchor="middle" style="fill:var(--fg-2);font-size:11px">55 C, 30 s</text>
<rect x="430" y="20" width="160" height="60" rx="10" style="fill:var(--green);stroke:var(--green-ink);stroke-width:1.5"/>
<text x="510" y="46" text-anchor="middle" style="fill:var(--green-ink);font-size:12px;font-weight:700">Extend</text>
<text x="510" y="64" text-anchor="middle" style="fill:var(--fg-2);font-size:11px">72 C, 60 s</text>
<line x1="170" y1="50" x2="216" y2="50" style="stroke:var(--line-strong);stroke-width:1.6"/>
<polygon points="220,50 214,53 214,47" style="fill:var(--line-strong)"/>
<line x1="380" y1="50" x2="426" y2="50" style="stroke:var(--line-strong);stroke-width:1.6"/>
<polygon points="430,50 424,53 424,47" style="fill:var(--line-strong)"/>
<text x="300" y="108" text-anchor="middle" style="fill:var(--fg-2);font-size:11px">repeat 25 to 35 cycles: copies = 2^n</text>
</svg>
<p class="fig-cap">Each cycle doubles the target: after $n$ cycles there are $N_0\\cdot 2^n$ copies.</p>
</div>

> [!TIP]
> Efficiency below 100% matters: $N=N_0(1+E)^n$ with $0\\le E\\le1$.

## 3. How the field got here

\`\`\`mermaid
timeline
  title Milestones in molecular biology
  1953 : Watson and Crick propose the double helix
  1977 : Sanger sequencing
  1983 : Mullis conceives PCR
  2003 : Human Genome Project completed
  2012 : CRISPR-Cas9 programmable editing
\`\`\`

Codon usage in a toy genome:

\`\`\`mermaid
pie title Nucleotide composition (toy gene)
  "A" : 28
  "T" : 27
  "G" : 23
  "C" : 22
\`\`\`

1. Template DNA is denatured
   - hydrogen bonds break
2. Primers anneal at the 3' ends
3. Taq polymerase extends from the primers`,

    sci_ml_nn: `---
title: Neural Networks - Forward and Backward Pass
summary: Layers, activations, cross-entropy and backpropagation derived step by step.
tags: [machine-learning, deep-learning, backprop]
color: blue
---

# A Two-Layer Network, Derived

> [!NOTE]
> Notation: $\\mathbf x\\in\\mathbb R^n$ input, $W^{(l)}$ weights, $\\mathbf b^{(l)}$ biases, $\\sigma$ the sigmoid.

## 1. Forward pass

$$\\begin{aligned}
\\mathbf z^{(1)}&=W^{(1)}\\mathbf x+\\mathbf b^{(1)}, & \\mathbf a^{(1)}&=\\mathrm{ReLU}(\\mathbf z^{(1)})\\\\
\\mathbf z^{(2)}&=W^{(2)}\\mathbf a^{(1)}+\\mathbf b^{(2)}, & \\hat y&=\\sigma(\\mathbf z^{(2)})
\\end{aligned}$$

<div class="fig" role="img" aria-label="Network diagram">
<svg viewBox="0 0 420 190" width="420" style="font-family:var(--font)" aria-hidden="true">
<g style="stroke:var(--line-strong);stroke-width:1">
<line x1="60" y1="40" x2="190" y2="30"/><line x1="60" y1="40" x2="190" y2="95"/><line x1="60" y1="40" x2="190" y2="160"/>
<line x1="60" y1="95" x2="190" y2="30"/><line x1="60" y1="95" x2="190" y2="95"/><line x1="60" y1="95" x2="190" y2="160"/>
<line x1="60" y1="150" x2="190" y2="30"/><line x1="60" y1="150" x2="190" y2="95"/><line x1="60" y1="150" x2="190" y2="160"/>
<line x1="190" y1="30" x2="330" y2="95"/><line x1="190" y1="95" x2="330" y2="95"/><line x1="190" y1="160" x2="330" y2="95"/>
</g>
<g style="fill:var(--surface-2);stroke:var(--fg-2);stroke-width:1.5"><circle cx="60" cy="40" r="14"/><circle cx="60" cy="95" r="14"/><circle cx="60" cy="150" r="14"/></g>
<g style="fill:var(--blue);stroke:var(--blue-ink);stroke-width:1.5"><circle cx="190" cy="30" r="14"/><circle cx="190" cy="95" r="14"/><circle cx="190" cy="160" r="14"/></g>
<circle cx="330" cy="95" r="16" style="fill:var(--red);stroke:var(--red-ink);stroke-width:1.5"/>
<text x="60" y="186" text-anchor="middle" style="fill:var(--fg-2);font-size:11px">input x</text>
<text x="190" y="186" text-anchor="middle" style="fill:var(--blue-ink);font-size:11px">hidden a</text>
<text x="330" y="130" text-anchor="middle" style="fill:var(--red-ink);font-size:11px">output y-hat</text>
</svg>
<p class="fig-cap">3 inputs, 3 hidden ReLU units, one sigmoid output.</p>
</div>

## 2. Loss and gradients

Binary cross-entropy over $m$ examples:
$$\\mathcal L=-\\frac1m\\sum_{i=1}^m\\Big[y_i\\ln\\hat y_i+(1-y_i)\\ln(1-\\hat y_i)\\Big]$$

Backpropagation reuses the chain rule layer by layer:
$$\\begin{aligned}
\\boldsymbol\\delta^{(2)}&=\\hat y-y\\\\
\\nabla_{W^{(2)}}\\mathcal L&=\\boldsymbol\\delta^{(2)}\\,\\mathbf a^{(1)\\top}\\\\
\\boldsymbol\\delta^{(1)}&=\\big(W^{(2)\\top}\\boldsymbol\\delta^{(2)}\\big)\\odot\\mathbb 1[\\mathbf z^{(1)}>0]\\\\
\\nabla_{W^{(1)}}\\mathcal L&=\\boldsymbol\\delta^{(1)}\\,\\mathbf x^\\top
\\end{aligned}$$

> [!TIP]
> $\\sigma'(z)=\\sigma(z)\\,(1-\\sigma(z))$, so with cross-entropy the output error collapses to $\\hat y-y$.

## 3. Structure and training

\`\`\`mermaid
classDiagram
  class Layer {
    +W
    +b
    +forward(x)
    +backward(grad)
  }
  class Dense
  class ReLU
  class Sigmoid
  Layer <|-- Dense
  Layer <|-- ReLU
  Layer <|-- Sigmoid
  Network o-- Layer
\`\`\`

| Optimiser | Update | Note |
|---|---|---|
| SGD | $\\theta\\leftarrow\\theta-\\eta g$ | simple |
| Momentum | $v\\leftarrow\\beta v+g,\\ \\theta\\leftarrow\\theta-\\eta v$ | smooths noise |
| Adam | $\\theta\\leftarrow\\theta-\\eta\\,\\hat m/(\\sqrt{\\hat v}+\\epsilon)$ | adaptive |

\`\`\`python
for x, y in loader:
    y_hat = model(x)
    loss = bce(y_hat, y)
    loss.backward()
    opt.step(); opt.zero_grad()
\`\`\`

> [!WARNING]
> Initialise weights with variance $2/n_\\text{in}$ (He init) for ReLU, or activations vanish or explode.`,

    col_linalg: `---
title: Linear Algebra - Lecture 7 (Eigenvalues and Projections)
summary: Eigen-decomposition, orthogonal projection and a map of the course.
tags: [math, linear-algebra, lecture]
color: yellow
order: 7
---

# Linear Algebra, Lecture 7

## Course map

\`\`\`mermaid
mindmap
  root((Linear Algebra))
    Systems
      Gaussian elimination
      Rank and nullity
    Vector spaces
      Basis and dimension
      Subspaces
    Transformations
      Eigenvalues
      Diagonalisation
    Geometry
      Orthogonality
      Projections
\`\`\`

## 1. Eigenvalues

> [!NOTE]
> $A\\mathbf v=\\lambda\\mathbf v$ with $\\mathbf v\\ne\\mathbf 0$ means $A$ only **stretches** $\\mathbf v$.

Solve $\\det(A-\\lambda I)=0$. For $A=\\begin{bmatrix}4&1\\\\2&3\\end{bmatrix}$:
$$\\begin{aligned}
\\det\\begin{bmatrix}4-\\lambda&1\\\\2&3-\\lambda\\end{bmatrix}&=(4-\\lambda)(3-\\lambda)-2\\\\
&=\\lambda^2-7\\lambda+10=(\\lambda-5)(\\lambda-2)
\\end{aligned}$$
So $\\lambda_1=5$, $\\lambda_2=2$, with $\\operatorname{tr}A=\\lambda_1+\\lambda_2$ and $\\det A=\\lambda_1\\lambda_2$.

Diagonalisation: $A=PDP^{-1}$, hence $A^k=PD^kP^{-1}$.

## 2. Orthogonal projection

<div class="fig" role="img" aria-label="Projection of b onto a">
<svg viewBox="0 0 360 200" width="360" style="font-family:var(--font)" aria-hidden="true">
<line x1="30" y1="170" x2="330" y2="170" style="stroke:var(--fg-2);stroke-width:1.2"/>
<line x1="30" y1="170" x2="300" y2="170" style="stroke:var(--blue-ink);stroke-width:2.4"/>
<polygon points="304,170 296,166 296,174" style="fill:var(--blue-ink)"/>
<line x1="30" y1="170" x2="210" y2="50" style="stroke:var(--red-ink);stroke-width:2.4"/>
<polygon points="214,47 205,50 209,56" style="fill:var(--red-ink)"/>
<line x1="210" y1="52" x2="210" y2="170" style="stroke:var(--fg-2);stroke-width:1.2;stroke-dasharray:5 4"/>
<line x1="30" y1="172" x2="210" y2="172" style="stroke:var(--green-ink);stroke-width:4"/>
<text x="312" y="188" style="fill:var(--blue-ink);font-size:13px;font-weight:700">a</text>
<text x="218" y="46" style="fill:var(--red-ink);font-size:13px;font-weight:700">b</text>
<text x="118" y="192" text-anchor="middle" style="fill:var(--green-ink);font-size:12px;font-weight:700">proj of b on a</text>
<text x="222" y="116" style="fill:var(--fg-2);font-size:12px">e = b - p</text>
</svg>
<p class="fig-cap">The error vector e is orthogonal to a; the projection p is the closest point on the line.</p>
</div>

$$\\mathbf p=\\frac{\\mathbf a^\\top\\mathbf b}{\\mathbf a^\\top\\mathbf a}\\,\\mathbf a,\\qquad P=\\frac{\\mathbf a\\mathbf a^\\top}{\\mathbf a^\\top\\mathbf a},\\qquad P^2=P=P^\\top$$

Least squares uses the same idea: solve the **normal equations** $A^\\top A\\,\\hat{\\mathbf x}=A^\\top\\mathbf b$.

| Matrix type | Eigenvalue fact |
|---|---|
| Symmetric | all real, orthogonal eigenvectors |
| Projection | only $0$ or $1$ |
| Orthogonal | $\\lvert\\lambda\\rvert=1$ |
| Triangular | the diagonal entries |

> [!WARNING]
> Not every matrix is diagonalisable: $\\begin{bmatrix}1&1\\\\0&1\\end{bmatrix}$ has a repeated eigenvalue but only one eigenvector.

## Homework

- [x] Problem 1: find eigenpairs of a $2\\times2$ matrix
- [ ] Problem 2: project $(1,2,3)$ onto the plane $x+y+z=0$
  - [ ] build an orthonormal basis for the plane first
- [ ] Problem 3: prove $\\operatorname{tr}A=\\sum\\lambda_i$`,

    col_dsa: `---
title: Data Structures and Algorithms - Graphs and DP
summary: BFS, binary search trees, complexity cheatsheet and a dynamic programming table.
tags: [cs, algorithms, data-structures]
color: blue
---

# Algorithms Notes: Graphs, Trees, DP

## 1. Breadth-first search

> [!TIP]
> BFS explores in layers, so on an unweighted graph the first time you reach a node is a shortest path.

\`\`\`mermaid
flowchart TD
  S([Start: push source]) --> Q{Queue empty?}
  Q -->|no| P[Pop u]
  P --> N[For each unvisited neighbour v]
  N --> M[Mark v, dist v = dist u + 1, push v]
  M --> Q
  Q -->|yes| E([Done])
\`\`\`

\`\`\`python
from collections import deque

def bfs(adj, s):
    dist = {s: 0}
    q = deque([s])
    while q:
        u = q.popleft()
        for v in adj[u]:
            if v not in dist:
                dist[v] = dist[u] + 1
                q.append(v)
    return dist
\`\`\`

Cost: $T(V,E)=\\Theta(V+E)$.

## 2. Binary search tree

\`\`\`mermaid
classDiagram
  class Node {
    +int key
    +Node left
    +Node right
  }
  class BST {
    +Node root
    +insert(key)
    +find(key)
    +delete(key)
  }
  BST o-- Node
  Node --> Node : children
\`\`\`

| Operation | Balanced | Worst (skewed) |
|---|---|---|
| search | $O(\\log n)$ | $O(n)$ |
| insert | $O(\\log n)$ | $O(n)$ |
| delete | $O(\\log n)$ | $O(n)$ |

## 3. Dynamic programming: edit distance

Recurrence for strings $a,b$:
$$d_{i,j}=\\min\\begin{cases}d_{i-1,j}+1\\\\ d_{i,j-1}+1\\\\ d_{i-1,j-1}+[a_i\\ne b_j]\\end{cases}$$

Table for \`cat\` vs \`cut\`:
[DIAGRAM: grid | cols=,,c,u,t | rows=,0,1,2,3;c,1,0,1,2;a,2,1,1,2;t,3,2,2,1]

> [!NOTE]
> Master theorem sanity check: merge sort has $T(n)=2T(n/2)+\\Theta(n)$, so $T(n)=\\Theta(n\\log n)$.

- Choosing a structure
  1. Need ordered iteration? tree
  2. Need $O(1)$ lookup? hash table
  3. Need min/max fast? heap
- [x] Implement BFS
- [ ] Implement Dijkstra with a heap`,

    col_macro: `---
title: Macroeconomics - Output, Money and the Multiplier
summary: GDP components, the Keynesian multiplier, AD-AS and monetary policy transmission.
tags: [economics, macro, gdp]
color: yellow
---

# Macroeconomics: Core Ideas

## 1. Measuring output

$$Y=C+I+G+(X-M)$$

\`\`\`mermaid
pie title Components of GDP (illustrative economy)
  "Consumption" : 58
  "Investment" : 18
  "Government" : 17
  "Net exports" : 7
\`\`\`

| Concept | Definition | Example |
|---|---|---|
| Nominal GDP | output at current prices | $P_t\\,Q_t$ |
| Real GDP | output at base prices | $P_0\\,Q_t$ |
| Deflator | $100\\cdot\\text{nominal}/\\text{real}$ | 108 |

## 2. The multiplier

With marginal propensity to consume $c$, an extra unit of spending raises income by
$$\\Delta Y=\\frac{1}{1-c}\\,\\Delta G=\\frac{\\Delta G}{s},\\qquad s=1-c$$
For $c=0.8$ the multiplier is $1/(1-0.8)=5$. Each round is $c$ times the last:
$$1+c+c^2+c^3+\\dots=\\frac{1}{1-c}$$

> [!NOTE]
> The multiplier is smaller once you add taxes and imports: $\\dfrac{1}{1-c(1-t)+m}$.

## 3. Aggregate demand and supply

<div class="fig" role="img" aria-label="AD-AS diagram">
<svg viewBox="0 0 360 230" width="360" style="font-family:var(--font)" aria-hidden="true">
<line x1="50" y1="200" x2="340" y2="200" style="stroke:var(--fg-2);stroke-width:1.5"/>
<line x1="50" y1="200" x2="50" y2="20" style="stroke:var(--fg-2);stroke-width:1.5"/>
<text x="195" y="222" text-anchor="middle" style="fill:var(--fg-2);font-size:11px">real output Y</text>
<text x="12" y="110" style="fill:var(--fg-2);font-size:11px" transform="rotate(-90 12 110)">price level P</text>
<line x1="80" y1="50" x2="300" y2="180" style="stroke:var(--blue-ink);stroke-width:2.4"/>
<line x1="120" y1="45" x2="340" y2="175" style="stroke:var(--blue-ink);stroke-width:2.4;stroke-dasharray:6 4"/>
<line x1="80" y1="180" x2="300" y2="40" style="stroke:var(--red-ink);stroke-width:2.4"/>
<circle cx="190" cy="110" r="5" style="fill:var(--fg)"/>
<circle cx="230" cy="106" r="5" style="fill:var(--green-ink)"/>
<text x="304" y="186" style="fill:var(--blue-ink);font-size:12px;font-weight:700">AD</text>
<text x="344" y="170" style="fill:var(--blue-ink);font-size:11px">AD'</text>
<text x="302" y="38" style="fill:var(--red-ink);font-size:12px;font-weight:700">SRAS</text>
</svg>
<p class="fig-cap">A rightward AD shift raises both output and prices along SRAS.</p>
</div>

## 4. Policy transmission

\`\`\`mermaid
sequenceDiagram
  participant CB as Central bank
  participant BK as Banks
  participant FM as Firms
  participant HH as Households
  CB->>BK: cut policy rate
  BK->>FM: cheaper loans
  BK->>HH: lower mortgage rates
  FM->>FM: investment rises
  HH->>HH: consumption rises
  FM-->>CB: output and inflation up
\`\`\`

> [!WARNING]
> Phillips curve trade-offs break down when expectations adjust: $\\pi=\\pi^e-\\beta(u-u_n)$.

- [x] Quick check: $c=0.75$ gives multiplier 4
- [ ] Draw the IS-LM shift after a fiscal expansion`,

    col_thermo: `---
title: Engineering Thermodynamics - Cycles and Efficiency
summary: First and second laws, the Carnot cycle, entropy and a combustion energy balance.
tags: [engineering, thermodynamics, cycles]
color: red
---

# Thermodynamics: Laws and Cycles

## 1. The laws in one place

> [!NOTE]
> **First law** (closed system): $\\Delta U=Q-W$. **Second law**: $\\Delta S_\\text{universe}\\ge0$.

For an ideal gas:
$$PV=nRT,\\qquad \\Delta U=nC_V\\Delta T,\\qquad PV^\\gamma=\\text{const (adiabatic)},\\quad \\gamma=\\frac{C_P}{C_V}$$

## 2. The Carnot cycle

<div class="fig" role="img" aria-label="Carnot cycle on a PV diagram">
<svg viewBox="0 0 380 240" width="380" style="font-family:var(--font)" aria-hidden="true">
<line x1="50" y1="210" x2="360" y2="210" style="stroke:var(--fg-2);stroke-width:1.5"/>
<line x1="50" y1="210" x2="50" y2="20" style="stroke:var(--fg-2);stroke-width:1.5"/>
<text x="205" y="232" text-anchor="middle" style="fill:var(--fg-2);font-size:11px">volume V</text>
<text x="14" y="120" style="fill:var(--fg-2);font-size:11px" transform="rotate(-90 14 120)">pressure P</text>
<path d="M90,50 C140,60 190,70 240,85" style="fill:none;stroke:var(--red-ink);stroke-width:2.4"/>
<path d="M240,85 C275,120 290,150 305,175" style="fill:none;stroke:var(--fg-2);stroke-width:2.4"/>
<path d="M305,175 C260,180 190,176 140,170" style="fill:none;stroke:var(--blue-ink);stroke-width:2.4"/>
<path d="M140,170 C115,130 100,90 90,50" style="fill:none;stroke:var(--fg-2);stroke-width:2.4"/>
<text x="165" y="48" style="fill:var(--red-ink);font-size:11.5px;font-weight:700">1-2 isothermal, T_H</text>
<text x="272" y="120" style="fill:var(--fg-2);font-size:11px">2-3 adiabatic</text>
<text x="170" y="196" style="fill:var(--blue-ink);font-size:11.5px;font-weight:700">3-4 isothermal, T_C</text>
<text x="52" y="110" style="fill:var(--fg-2);font-size:11px">4-1</text>
</svg>
<p class="fig-cap">Two isotherms and two adiabats enclose the net work.</p>
</div>

Heat in and out are in the ratio of the reservoir temperatures, so
$$\\eta_\\text{Carnot}=1-\\frac{T_C}{T_H}$$
Example: $T_H=600\\,\\mathrm K$, $T_C=300\\,\\mathrm K$ gives $\\eta=0.5$; no engine between those reservoirs can do better.

\`\`\`mermaid
stateDiagram-v2
  [*] --> Expansion
  Expansion --> Adiabatic_expansion: Q_in absorbed
  Adiabatic_expansion --> Compression: cools to T_C
  Compression --> Adiabatic_compression: Q_out rejected
  Adiabatic_compression --> Expansion: heats to T_H
\`\`\`

## 3. Combustion energy balance

Methane burning releases enthalpy:
$$\\ce{CH4 + 2O2 -> CO2 + 2H2O}\\qquad \\Delta H^\\circ=-890\\ \\mathrm{kJ/mol}$$

Entropy change of a reservoir receiving heat $Q$ at $T$:
$$\\Delta S=\\frac{Q_\\text{rev}}{T}\\quad\\Rightarrow\\quad \\oint\\frac{\\delta Q}{T}\\le 0\\ \\text{(Clausius)}$$

| Cycle | Working fluid | Typical use |
|---|---|---|
| Otto | air-fuel | petrol engines |
| Diesel | air | trucks |
| Rankine | water/steam | power plants |
| Brayton | air | gas turbines |

> [!WARNING]
> Always use **absolute** temperature (kelvin) in efficiency formulas.`,

    col_stats: `---
title: Statistics - Estimation and Hypothesis Tests
summary: Normal distribution, confidence intervals and a decision flow for choosing a test.
tags: [statistics, inference, probability]
color: purple
---

# Statistics: From Data to Decisions

## 1. The normal distribution

$$f(x)=\\frac{1}{\\sigma\\sqrt{2\\pi}}\\exp\\!\\Big(-\\frac{(x-\\mu)^2}{2\\sigma^2}\\Big)$$

[DIAGRAM: canvas2d | fn=exp(-x^2/2) | domain=-3,3 | shade=-1,1 | xlabel=z | ylabel=density | label=standard normal, about 68% within 1 sd]

| Interval | Probability |
|---|---|
| $\\mu\\pm1\\sigma$ | 0.683 |
| $\\mu\\pm2\\sigma$ | 0.954 |
| $\\mu\\pm3\\sigma$ | 0.997 |

## 2. Confidence interval for a mean

With sample mean $\\bar x$, sample sd $s$ and $n$ observations:
$$\\bar x\\ \\pm\\ t_{\\alpha/2,\\,n-1}\\,\\frac{s}{\\sqrt n}$$

> [!NOTE]
> A 95% interval does **not** mean a 95% chance the true mean is inside this one interval; it means 95% of intervals built this way cover it.

Worked example: $n=25$, $\\bar x=52$, $s=10$, $t_{0.025,24}=2.064$:
$$52\\pm2.064\\cdot\\frac{10}{5}=52\\pm4.13\\ \\Rightarrow\\ (47.9,\\ 56.1)$$

## 3. Choosing a test

\`\`\`mermaid
flowchart TD
  A{What are you comparing?} -->|one mean| B{Sigma known?}
  A -->|two groups| C{Paired?}
  A -->|categories| D[Chi-square test]
  B -->|yes| E[z-test]
  B -->|no| F[one-sample t-test]
  C -->|yes| G[paired t-test]
  C -->|no| H[Welch two-sample t-test]
\`\`\`

Test statistic and decision rule:
$$t=\\frac{\\bar x-\\mu_0}{s/\\sqrt n},\\qquad \\text{reject }H_0\\ \\text{if}\\ \\lvert t\\rvert>t_{\\alpha/2,\\,n-1}\\ \\ \\text{or}\\ \\ p<\\alpha$$

> [!WARNING]
> Failing to reject $H_0$ is not evidence that $H_0$ is true. Mind Type I ($\\alpha$) and Type II ($\\beta$) errors, and multiple comparisons.

\`\`\`python
from scipy import stats
t, p = stats.ttest_1samp(sample, popmean=50)
print(f"t={t:.2f}, p={p:.4f}")
\`\`\`

- [x] Check normality (Q-Q plot)
- [ ] Report effect size, not only $p$`,

    rough_brainstorm: `---
title: Scratch - Brainstorm Session
summary: Messy idea dump for a campus app project, with a mindmap and a to-do pile.
tags: [rough, brainstorm, ideas]
color: yellow
---

# Brainstorm: campus study-buddy app

> [!TIP]
> Rough notes rule: dump first, tidy later. Circle the best 3 ideas at the end.

\`\`\`mermaid
mindmap
  root((Study buddy))
    Features
      Flashcards
      Group timers
      Shared notes
    Users
      First years
      Exam crammers
    Risks
      Cold start
      Privacy
    Money
      Free tier
      Campus licence
\`\`\`

## Raw thoughts

- what if notes **auto-link** to lecture slides??
- ~~gamified streaks~~ too gimmicky -> maybe *gentle* reminders instead
- need offline mode (library wifi is awful)
  - sync later
  - conflict handling = hard
- ask Priya about the timetable import

> "Done is better than perfect, but a plan beats both." - note to self

---

## Quick maths on the idea

If $ is the fraction of students who return next week, retention after $ weeks is ^k$.
At =0.8$: /bin/bash.8^4\\approx0.41$. So target:
$$p\\ge0.9\\ \\Rightarrow\\ 0.9^4\\approx0.66$$

## Next actions

- [x] write the one-line pitch
- [ ] sketch 3 screens on paper
- [ ] 5 user interviews
  - [ ] book rooms
  - [ ] prepare questions
- [ ] pick a name (shortlist: *Notebud*, *Cramly*, *Margin*)`,

    rough_cram: `---
title: Exam Cram Sheet - Last 48 Hours
summary: Condensed formulas, a revision timetable, and a mood-by-hour journey.
tags: [rough, exam, revision]
color: red
---

# CRAM SHEET: Physics + Calculus final

> [!WARNING]
> Sleep beats a 3 a.m. extra chapter. Plan your last night.

## Plan

\`\`\`mermaid
gantt
  title 48-hour revision plan
  dateFormat YYYY-MM-DD HH:mm
  section Day 1
  Mechanics formulas     :a1, 2026-12-11 09:00, 3h
  Calculus drills        :a2, after a1, 3h
  Past paper 1           :a3, after a2, 2h
  section Day 2
  Optics and waves       :b1, 2026-12-12 09:00, 3h
  Past paper 2           :b2, after b1, 2h
  Light review and sleep :b3, after b2, 3h
\`\`\`

## Must-know formulas

| Topic | Formula |
|---|---|
| Kinematics | $v^2=u^2+2as$ |
| Energy | $E_k=\\tfrac12mv^2,\\ E_p=mgh$ |
| Integration by parts | $\\int u\\,dv=uv-\\int v\\,du$ |
| Taylor series | $e^x=\\sum_{n\\ge0}x^n/n!$ |
| Snell's law | $n_1\\sin\\theta_1=n_2\\sin\\theta_2$ |
| Water formation | $\\ce{2H2 + O2 -> 2H2O}$ |

$$\\int_0^{\\infty}e^{-x^2}dx=\\frac{\\sqrt\\pi}{2}\\qquad \\lim_{x\\to0}\\frac{\\sin x}{x}=1$$

## Mood forecast for exam day

\`\`\`mermaid
journey
  title Exam day
  section Morning
    Wake and breakfast: 4: Me
    Last formula glance: 3: Me
  section Exam
    Easy questions: 5: Me
    Hard question 6: 2: Me
    Review answers: 4: Me
  section After
    Coffee with friends: 5: Me, Friends
\`\`\`

> [!TIP]
> Do the questions you *know* first. Mark hard ones and return.

## Checklist

- [x] Calculator batteries
- [x] 2 pens + ID card
- [ ] Re-do mistakes from paper 1
- [ ] Water bottle, snack`,

    rough_lab: `---
title: Lab Notebook - Acid-Base Titration
summary: Procedure, raw readings, calculations and error notes for a quick titration lab.
tags: [rough, lab, chemistry]
color: green
date: 2026-12-11
---

# Lab 4: Titrating vinegar with NaOH

**Aim:** find the acetic acid concentration in vinegar.

![Erlenmeyer flask sketch](data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIzMDAiIGhlaWdodD0iMTIwIiB2aWV3Qm94PSIwIDAgMzAwIDEyMCI+PHJlY3Qgd2lkdGg9IjMwMCIgaGVpZ2h0PSIxMjAiIHJ4PSIxMCIgZmlsbD0iI2ZmZjhlMSIgc3Ryb2tlPSIjMzMzIiBzdHJva2Utd2lkdGg9IjMiLz48cGF0aCBkPSJNMTEwIDIwaDgwdjMwbDMwIDUwYTEwIDEwIDAgMCAxLTkgMTRIODlhMTAgMTAgMCAwIDEtOS0xNGwzMC01MHoiIGZpbGw9IiNiZGUzZmYiIHN0cm9rZT0iIzMzMyIgc3Ryb2tlLXdpZHRoPSIzIi8+PHBhdGggZD0iTTk2IDgwaDEwOCIgc3Ryb2tlPSIjMzMzIiBzdHJva2Utd2lkdGg9IjMiLz48dGV4dCB4PSIxNTAiIHk9IjE2IiBmb250LXNpemU9IjEyIiB0ZXh0LWFuY2hvcj0ibWlkZGxlIiBmb250LWZhbWlseT0ic2Fucy1zZXJpZiIgZmlsbD0iIzMzMyI+RXJsZW5tZXllciBmbGFzazwvdGV4dD48L3N2Zz4=)

> [!NOTE]
> Reaction: $\\ce{CH3COOH + NaOH -> CH3COONa + H2O}$. 1:1 stoichiometry.

## Procedure (who does what)

\`\`\`mermaid
sequenceDiagram
  participant Me
  participant Burette
  participant Flask
  Me->>Burette: fill with 0.100 M NaOH, record V0
  Me->>Flask: pipette 10.00 mL vinegar + phenolphthalein
  loop until faint pink persists
    Burette->>Flask: add NaOH dropwise
    Flask-->>Me: swirl, watch colour
  end
  Me->>Burette: record V final
\`\`\`

## Raw readings

| Trial | V start (mL) | V end (mL) | V used (mL) |
|---|---|---|---|
| 1 | 0.50 | 17.20 | 16.70 |
| 2 | 17.20 | 33.75 | 16.55 |
| 3 | 0.10 | 16.70 | 16.60 |

Mean titre: $\\bar V=(16.70+16.55+16.60)/3=16.62\\ \\mathrm{mL}$.

## Calculation

$$\\begin{aligned}
n_\\text{NaOH}&=0.100\\times0.01662=1.662\\times10^{-3}\\ \\mathrm{mol}\\
c_\\text{acid}&=\\frac{1.662\\times10^{-3}}{0.01000}=0.166\\ \\mathrm{M}\\
\\text{mass fraction}&\\approx\\frac{0.166\\times60.05}{1000\\times1.01}\\approx 1.0\\%\\ \\text{(diluted vinegar)}
\\end{aligned}$$

[DIAGRAM: grid | cols=Quantity,Value,Unit | rows=Mean titre~16.62~mL;NaOH conc~0.100~M;Acid conc~0.166~M]

> [!WARNING]
> Overshot trial 1 slightly (dark pink). Watch the endpoint near 15 mL next time.

## Sources of error

- parallax when reading the meniscus
- bubble in the burette tip (fixed before trial 2)
- [ ] repeat with fresh indicator
- [ ] write up discussion for Friday`,

    rough_project: `---
title: Project Planning - Capstone Sprint Board
summary: Timeline, data model, git branching, and a rough user journey for a capstone project.
tags: [rough, planning, project]
color: blue
---

# Capstone: sprint scratchpad

> [!NOTE]
> Goal: ship a working demo of the grade-tracker by week 8.

## Schedule

\`\`\`mermaid
gantt
  title Capstone plan
  dateFormat YYYY-MM-DD
  section Design
  Requirements   :done, d1, 2026-12-01, 5d
  Wireframes     :active, d2, after d1, 5d
  section Build
  Backend API    :b1, after d2, 10d
  Frontend       :b2, after d2, 12d
  section Wrap-up
  Testing        :t1, after b1, 5d
  Demo and report:milestone, m1, after t1, 2d
\`\`\`

## Data model sketch

\`\`\`mermaid
erDiagram
  STUDENT ||--o{ ENROLMENT : takes
  COURSE ||--o{ ENROLMENT : has
  ENROLMENT ||--o{ GRADE : records
  STUDENT {
    int id PK
    string name
  }
  COURSE {
    int id PK
    string title
  }
  GRADE {
    int id PK
    float score
  }
\`\`\`

## Branching plan

\`\`\`mermaid
gitGraph
  commit id: "init"
  branch feature-api
  checkout feature-api
  commit id: "models"
  commit id: "routes"
  checkout main
  merge feature-api
  commit id: "release" tag: "v0.1"
\`\`\`

## User journey (rough)

\`\`\`mermaid
journey
  title Student checks grades
  section Login
    Open app: 5: Student
    Sign in: 3: Student
  section Browse
    Pick course: 4: Student
    View grade chart: 5: Student
\`\`\`

## Todo pile

- [x] pick stack
- [ ] set up repo
  - [ ] CI with tests
  - [ ] lint config
- [ ] meet advisor on Thursday

\`\`\`bash
git checkout -b feature-api
npm test
\`\`\`

---

> Estimate effort with $E=\\frac{O+4M+P}{6}$ (optimistic, most likely, pessimistic).`
};
