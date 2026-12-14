<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/brand/ruled-banner-dark.svg">
    <img src="assets/brand/ruled-banner-light.svg" alt="Ruled Studio — write the idea, rule the notes." width="100%">
  </picture>
</p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue.svg" alt="License: MIT"></a>
  <a href="CHANGELOG.md"><img src="https://img.shields.io/badge/version-2.0.0-833721" alt="Version 2.0.0"></a>
  <img src="https://img.shields.io/badge/offline-100%25-121212" alt="Fully offline">
  <img src="https://img.shields.io/badge/build_step-none-brightgreen" alt="No build step">
</p>

**Ruled Studio** is a browser-native compiler for handwritten notebook pages. You write a compact, declarative document — prose,
LaTeX-style mathematics, diagrams and 2D sketch scenes — and Ruled turns it into deterministic hand-drawn ink, lays it out across
real notebook pages, and exports a multi-page PDF or PNG. No cloud, no build step, no API
key, no drawing tablet.

It is a study-guide engine, an engineering-diagram compiler and an AI-native note format
in one package.

[**▶ Try the live studio**](https://1mystic8u.github.io/scriptforge/) ·
[**Authoring guide**](docs/notes-authoring.md) ·
[**Design system**](docs/DESIGN-SYSTEM.md) ·
[**Agent skill**](skills/scriptforge-notes/SKILL.md) ·
[**MCP setup**](#use-it-from-an-agent) ·
[**Changelog**](CHANGELOG.md)

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: light)" srcset="docs/showcase/ui/ui-studio-light.webp">
    <img src="docs/showcase/ui/ui-studio-dark.webp" alt="Ruled Studio: markup editor, live notebook canvas and style panel in the flat dark theme" width="100%">
  </picture>
</p>

## Why Ruled

Ruled turns the notes you already write — Markdown with LaTeX, tables, SVG figures,
Mermaid diagrams, chemistry and code — into real-looking handwritten notebook pages that
you can print, share or hand to an AI agent. Everything runs in your browser: no account,
no upload, no build step.

- **Write anything** — plain prose, rich Markdown and HTML, 2D math, 20+ diagram types and a
  declarative sketch language, all rendered as pen on paper.
- **Looks hand-made, stays exact** — deterministic glyph variation, pressure and ink pooling,
  hand-ruled tables and re-inked SVG, with pixel-stable output for the same seed.
- **A real studio** — resizable panels, light and dark themes, autosave, share links,
  keyboard shortcuts and multi-page PDF export.
- **Built for agents** — an MCP server, a notes CLI and a downloadable skill let AI tools
  write, validate and render notes.

<p align="center">
  <img src="docs/showcase/hero.webp" alt="Three Ruled pages in the default Clean Print style: a molecular biology PCR cycle and timeline, a thermodynamics lecture with a Carnot PV diagram, and a rough project plan with a Mermaid gantt chart" width="100%">
</p>

<p align="center"><sub>Real Ruled output, no mockups. Scientific notes · College notes · Rough notes</sub></p>

---

## Contents

- [Why Ruled](#why-ruled)
- [What's new](#whats-new)
- [Quick start](#quick-start)
- [Features overview](#features-overview)
- [Keyboard shortcuts](#keyboard-shortcuts)
- [The language in 60 seconds](#the-language-in-60-seconds)
- [The universal sketch engine](#the-universal-sketch-engine)
- [From notes to wall charts](#from-notes-to-wall-charts)
- [Built for agents](#built-for-agents)
- [Use it from an agent](#use-it-from-an-agent)
- [Document grammar](#document-grammar)
- [Design system](#design-system)
- [Deploy](#deploy)
- [Project structure](#project-structure)
- [Testing](#testing)
- [Security and privacy](#security-and-privacy)
- [Known limitations](#known-limitations)
- [License and credits](#license-and-credits)

---

## What's new

**Brand and design**

- **New identity: Ruled** — a minimalist mark (a page, two ruled lines and a terracotta
  margin line), wordmark, banners and favicon in [`assets/brand/`](assets/brand).
- **Flat dual-tone look** — the whole UI is built from two colours, ink `#121212` and paper
  `#f2f0ea`, plus **one** muted terracotta accent tuned per theme for **WCAG AAA**
  (`#dc8d74` on dark, `#833721` on light; every accent use is ≥ 7:1). Dashed hairline
  panels, heavy tight headings, mono meta text, no gradients or shadows.
- **One corner radius everywhere** — a single `--radius` token (10px) for panels, cards,
  buttons, inputs, chips, menus, modals and toasts.
- **Token-based design system** — [`assets/styles/design-system.css`](assets/styles/design-system.css)
  is the single source of styling (`.sf-*` components, tokens for colour, spacing, type,
  motion). Tailwind has been removed; there is no CSS build step.
- **Dark and light themes** — toggle in the header or press `Shift`+`T`. Follows your system
  preference by default and remembers your choice.
- **Redesigned studio** — header with **Templates** and **Import** menus, **Inspect**, theme
  toggle, **Shortcuts** and an **Export PDF** split button (PNG, Download .txt, Copy markup,
  Copy share link, Print); editor / canvas / style panels; collapsible style sections; and a
  status bar showing glyphs, words, pages, render time, zoom and save state.
- **Resizable panels** — drag the dividers between Markup, Canvas and Style; drag a side
  panel past its minimum to collapse it, click the divider to restore it, double-click to
  reset, or focus a divider and use the arrow keys. The layout is remembered.
- **Fully offline icons** — an inline SVG sprite replaces the Lucide CDN.
- **Accessibility pass** — labelled controls, `aria-pressed` toggles, menu roles, focus rings,
  reduced-motion support; plus a print stylesheet that prints only the page canvases.

**Rich notes: Markdown, HTML, TeX, SVG and Mermaid**

Paste a note straight from Obsidian, GitHub or a course site and it renders by hand,
diagrams included. See [Rich Markdown, HTML and diagrams](#rich-markdown-html-and-diagrams).

- YAML frontmatter, GitHub callouts (`> [!NOTE]`, `> [!TIP]` …), nested and task lists,
  `**bold**`, horizontal rules and `<details>` blocks.
- GFM tables with inline math, re-ruled by hand.
- Inline `<svg>` figures (`<div class="fig">` + `.fig-cap` captions) with CSS colour
  variables mapped to pens and highlighters.
- ` ```mermaid ` flowcharts, sequence, state, class, pie, gantt, journey, timeline, ER,
  mindmap and gitGraph diagrams, laid out offline.
- `<img>` and Markdown images as taped photos; accented letters (x̂, é, v⃗) drawn by hand.
- Extended TeX — matrices, `cases`, `aligned`, `\boxed`, `\dfrac`, `\Big(`, `\lVert`,
  long arrows, `\( \)` / `\[ \]` — and mhchem chemistry with `\ce{…}`.
- Boxed code blocks for YAML, Python and any other fenced language.

<p align="center"><img src="docs/showcase/ui/rich-note.webp" alt="A Markdown lecture note in Clean Print: a coloured Mermaid flowchart, callout, PCA math, cases, a matrix, flow and sequence diagrams, and code blocks" width="860"></p>

**Performance**

- Zoom is a CSS transform with no re-render (roughly 200 ms to 33 ms per step).
- Typing is debounced; noise and Rough.js canvases are cached.
- Fonts load before the first render; the notes library loads when the browser is idle.

**Features**

- **Autosave and restore** of your text and every control (localStorage).
- **Share links** — the document is compressed into the URL (`#doc=…`); open the link to load it.
- **Keyboard shortcuts** with a `?` help overlay.
- **Drag and drop** a `.txt` file onto the editor to load it.
- Toasts, **Reset all**, word count, and a **PWA** manifest + service worker (registered on
  https only).

**Documentation and deployment**

- This README, [`docs/DESIGN-SYSTEM.md`](docs/DESIGN-SYSTEM.md), the living style guide
  [`docs/design-system.html`](docs/design-system.html) and a changelog entry.
- GitHub Pages deployment via the included Actions workflow, gated by the verification
  suites.

---

## Quick start

Requires **Node.js 18+**. There are no runtime dependencies and **no build step**.

```bash
git clone https://github.com/1mystic8u/scriptforge.git
cd scriptforge
npm start
# open http://localhost:8000
```

`npm run dev` is an alias for `npm start`. Any static server rooted at the project directory
also works (`python3 -m http.server 8000`, `npx serve .`). Native ES modules require HTTP;
opening `index.html` as a `file://` URL will not work.

The studio boots with a demo notebook (or your autosaved document). Edit the markup, use
**Insert Diagram / Block**, pick a template, tweak the style panel, then export.

---

## Features overview

| Ordinary note tool | Ruled |
|---|---|
| You draw every stroke | You describe the page; Ruled draws every stroke |
| A handwriting font repeats the same glyphs | An **allographic engine** warps every character with unique noise, slant and pressure |
| Diagrams are separate images | Diagrams, math and prose share one paginated document |
| Layout is manual | Multi-column flow, floating figures, text wrapping and collision avoidance |
| Cloud rendering and accounts | 100% local rendering, local PDF compilation, local notes |
| AI generates a wall of text | Agents write validated DSL through an MCP server |

The output is vector ink generated from geometry: each glyph, rule line, graph edge and
hatching stroke is sampled with a deterministic seed, so the same document can be reproduced
exactly — or resampled with one click.

### What you can build

| Domain | What Ruled draws |
|---|---|
| **Mathematics** | Fractions, roots, matrices, piecewise cases, integrals, sums and limits, aligned derivations, Greek and set/logic notation — laid out as hand-drawn 2D math |
| **Graphs & theory** | Binary trees, BSTs, recursion trees, DAGs, flowcharts, force/circular/bipartite graphs, Hasse diagrams, spanning-tree highlights, degree labels |
| **Digital logic** | Karnaugh maps, bitfields, register strips, logic circuits, flip-flops, DFAs and state machines |
| **CS systems** | Timing waveforms, linked lists, B-trees, stack/heap activation records, pipeline waterfalls, Gantt charts, packet headers |
| **Chemistry** | Skeletal carbon chains, double/triple bonds, wedge/dash stereobonds, cyclohexane chairs, Newman projections |
| **Discrete math** | 2- and 3-set Venn diagrams with arbitrary Boolean shading, domain/codomain mappings, bottom-up Hasse posets |
| **Physics** | Inclined planes with free-body components, Atwood machines, thin-lens ray traces, electrostatic streamlines, vector fields |
| **3D & calculus** | Painter-sorted 3D surfaces, midpoint/trapezoid Riemann sums, 2×2 matrix transformations, ODE slope fields with RK4 trajectories |
| **Page design** | A4 notebooks, 2-column A4 cheat sheets, 3-column A3 landscape charts, 4-column wall charts, floats, pinned figures and wrapped text |

The **Demos** bar in the studio loads five complete examples: Spatial Cheat Sheet, Organic
Chemistry, CS Systems, Physics & Optics, and 3D & Calculus.


### Studio features

- **Live compile** — edit the document and pages re-render immediately (debounced).
- **Insert palette** — 44 searchable presets across Math, Diagrams, Layouts, CS & Systems,
  Chemistry, Discrete, Physics, 3D & Calculus, Page and Text.
- **Templates menu**: 13 ready-made notes in three groups, each one a tour of the rich-note
  features (Mermaid, SVG figures, TeX math, mhchem chemistry, tables, callouts, code):
  - *Scientific notes*: Organic Reaction Mechanisms, Quantum Particle in a Box, Molecular
    Biology, Neural Network Math.
  - *College notes*: Linear Algebra, Data Structures & Algorithms, Macroeconomics,
    Engineering Thermodynamics, Statistics.
  - *Rough notes*: Brainstorm Scratchpad, Exam Cram Sheet, Lab Notebook, Project Planning.
- **Collapsible panels**: the canvas takes the most width by default; collapse the editor or
  style panel with its panel button (`Ctrl/⌘` + `Alt` + `[` / `]`).
- **Expanded canvas** — click any page or **Expand** for a full-screen stack of every page.
- **Style presets** — Classic Blue, Engineering Grid, Pencil Draft, Cornell Focus, Red Pen
  and Clean Print, with full control over ink, paper, hand font, tilt, grain, shadow and
  vignette in collapsible sections.
- **Inspect** — highlights glyph bounding boxes and per-character warp seeds, slant deltas
  and scale matrices to prove no two glyphs are clones.
- **Image tracer** — upload a diagram; Zhang–Suen thinning and RDP simplification
  turn it into single-pass pen strokes, fully offline (Import menu).
- **Notes library** — load public notes or local private notes written through MCP/CLI.
- **Export** — true multi-page PDF 1.4 built in the browser (one JPEG XObject per page),
  current-page PNG, `.txt` download, copy markup, copy share link, and print.

### Studio tour

| Dark | Light |
| --- | --- |
| <img src="docs/showcase/ui/ui-studio-dark.webp" alt="Ruled Studio, dark theme"> | <img src="docs/showcase/ui/ui-studio-light.webp" alt="Ruled Studio, light theme"> |
| **Insert palette** — 40+ searchable blocks | **Export menu** — PDF, PNG, .txt, copy, share link, print |
| <img src="docs/showcase/ui/ui-insert-palette.webp" alt="Insert palette with category filter chips and block cards"> | <img src="docs/showcase/ui/ui-export-menu.webp" alt="Export split button menu open"> |
| **Keyboard shortcuts** (`?`) | **Living style guide** (`docs/design-system.html`) |
| <img src="docs/showcase/ui/ui-shortcuts.webp" alt="Keyboard shortcuts overlay"> | <img src="docs/showcase/ui/ui-design-system.webp" alt="Design system style guide page"> |
| **Expanded canvas**: every page full-screen | **Image tracer**: offline line-art tracing |
| <img src="docs/showcase/ui/ui-expanded.webp" alt="Expanded canvas with a compact top bar"> | <img src="docs/showcase/ui/ui-tracer.webp" alt="Image tracer dialog tracing a line drawing"> |

<p align="center">
  <img src="docs/showcase/ui/ui-mobile-dark.webp" alt="Ruled Studio on a phone, dark theme, Pages tab" width="260">
  &nbsp;&nbsp;
  <img src="docs/showcase/ui/ui-mobile-light.webp" alt="Ruled Studio on a phone, light theme, Style tab" width="260">
</p>
<p align="center"><sub>Phone layout: Editor / Pages / Style tabs.</sub></p>

### Showcase

Every image below is real output from the running studio.

First pages of a few built-in templates (Templates menu):

| Scientific notes | College notes | Rough notes |
| --- | --- | --- |
| <img src="docs/showcase/templates/sci_orgchem.webp" alt="Organic reaction mechanisms: mhchem SN1 and SN2 equations and a comparison table"> | <img src="docs/showcase/templates/col_linalg.webp" alt="Linear algebra lecture: Mermaid mindmap and eigenvalue working"> | <img src="docs/showcase/templates/rough_cram.webp" alt="Exam cram sheet: Mermaid gantt revision plan and formula table"> |
| Organic Reaction Mechanisms | Linear Algebra | Exam Cram Sheet |
| <img src="docs/showcase/templates/sci_molbio.webp" alt="Molecular biology: Mermaid flowchart of the central dogma and mhchem ATP hydrolysis"> | <img src="docs/showcase/templates/col_macro.webp" alt="Macroeconomics: Mermaid pie chart and multiplier math"> | <img src="docs/showcase/templates/rough_lab.webp" alt="Lab notebook: an SVG image, Mermaid sequence diagram and readings"> |
| Molecular Biology | Macroeconomics | Lab Notebook |
| <img src="docs/showcase/templates/sci_quantum.webp" alt="Quantum particle in a box: aligned derivation"> | <img src="docs/showcase/templates/col_thermo.webp" alt="Engineering thermodynamics: SVG Carnot PV diagram"> | <img src="docs/showcase/templates/rough_project.webp" alt="Project planning: Mermaid gantt chart and task list"> |
| Quantum: Particle in a Box | Engineering Thermodynamics | Project Planning |

---

## Keyboard shortcuts

Press `?` in the studio for the same list.

| Action | Shortcut |
|---|---|
| Export PDF | `Ctrl/⌘` + `S` |
| Export PNG (current page) | `Ctrl/⌘` + `Shift` + `S` |
| Insert block (palette) | `Ctrl/⌘` + `K` |
| Expand canvas | `Ctrl/⌘` + `E` |
| Collapse / expand editor panel | `Ctrl/⌘` + `Alt` + `[` |
| Collapse / expand style panel | `Ctrl/⌘` + `Alt` + `]` |
| Re-render / re-roll seed | `Ctrl/⌘` + `Enter` |
| Zoom in | `Ctrl/⌘` + `=` |
| Zoom out | `Ctrl/⌘` + `-` |
| Reset zoom | `Ctrl/⌘` + `0` |
| Toggle light / dark theme | `Shift` + `T` |
| Show shortcuts | `?` |
| Close dialog / menu | `Esc` |

---

## The language in 60 seconds

A Ruled document is plain text. This one file mixes frontmatter, prose, display math,
a graph and a sketch:

```markdown
---
title: Graph Traversal
tags: dsa, graphs, bfs
font: Kalam
ink: ballpoint_blue
paper: ruled_margin
seed: 4219
---

# Breadth-first search

BFS visits vertices in layers and runs in:

$$ O(V + E) $$

[DIAGRAM: graph | nodes=A,B,C,D | edges=A-B,A-C,B-D,C-D | layout=layered]

[sketch:
  title "BFS frontier"
  row at=(0, 0) nodes="Queue,Visited,Next" gap=120
  arrow Queue -> Visited
  arrow Visited -> Next
]
```

Rendered output is a handwritten page with a titled heading, ruled paper, hand-set
mathematics, a layered graph and a labelled row of boxes. Change `seed` and every glyph and
diagram tremor is resampled. Change `paper` and the stationery changes. Add more content
and Ruled paginates automatically — without splitting an equation or a figure across
pages.

The complete grammar, options and examples live in
[`docs/notes-authoring.md`](docs/notes-authoring.md). The agent-facing version is
[`skills/scriptforge-notes/SKILL.md`](skills/scriptforge-notes/SKILL.md).

---


## The universal sketch engine

`[sketch: ...]` is the heart of Ruled. It is a small declarative geometry language
with anchors, relative placement, obstacle-aware routing, physics solvers and domain-specific
renderers.

### Layouts and routing

```markdown
[sketch:
  title "Compiler pipeline"
  dag dir=LR edges="Lexer->Parser->AST->Codegen"
]

[sketch:
  node A at=(0, 0) "Source"
  node Block right="of A" gap=45 "Obstacle"
  node B right="of Block" gap=45 "Target"
  arrow A -> B route=ortho label="bypass"
  arrow A -> A loop=n label="self"
]
```

- Reingold–Tilford trees and BSTs, with `_` phantom children and recursion-tree costs.
- Sugiyama DAGs with crossing reduction and automatic back-edge loops.
- Deterministic force, circular and bipartite graph layouts.
- TikZ-style `right="of A"`, `between="A,B"`, `alignX` and `alignY`.
- Manhattan A* orthogonal routing, curved obstacle avoidance, ports (`.n`, `.s`, `.e`, `.w`),
  self-loops and symmetric parallel-edge bends.
- ASCII arrows (`->`, `--`, `<->`, `|->`) and typographic arrows (`→`, `⇒`, `↔`, `⇔`, `↦`)
  are normalised automatically.

### Physics, optics and fields

```markdown
[sketch:
  incline at=(0, 0) angle=30 mass="$m$" friction="$f_k$" components=true
  atwood r=28 m1="$m_1$" m2="$m_2$"
  optics at=(0, 180) kind=convex f=65 u=125 h=40
  charges at=(0, 360) q1=1 q2=-1 rays=10
  vectorfield at=(0, 540) fx="-y" fy="x"
]
```

- `incline` / `fbd`: ramp geometry, rotated block, `mg`, normal force, friction and dashed
  `mg sin θ` / `mg cos θ` components.
- `atwood`: exact external or crossed pulley tangents with hanging masses.
- `optics`: thin-lens principal rays, focal markers and image construction.
- `charges`: RK4 electrostatic streamlines around one or more charges.
- `vectorfield`: quiver grid for arbitrary `fx` / `fy` expressions.

### Computer systems

```markdown
[sketch:
  waveform at=(0, 0) signals="CLK:P......., D:0.1..0.., Q:x.01..0., BUS:=A0..=FF.."
  linkedlist at=(0, 120) values="10, 20, 35, 50" head="head" pointers="1:slow, 3:fast"
  memframe id=Stack at=(-100, 240) title="Stack" fields="argc: 2, ptr: ->Heap.0"
  memframe id=Heap at=(100, 240) title="Heap" fields="val: 42, next: NULL"
]

[sketch:
  btree edges="20|40 -> 5|10|15, 20|40 -> 25|30, 20|40 -> 45|55"
  pipeline rows="ADD R1,R2: IF ID EX MEM WB | SUB R3,R1: _ IF ID STALL EX MEM"
  gantt tasks="P1:0..4, P2:4..7, P3:7..11"
  packet bits=32 fields="Src Port:16, Dst Port:16, Seq Num:32"
]
```

- Wavedrom-style timing diagrams with clocks, buses, don't-care and high-Z states.
- Singly, doubly and circular linked lists with labelled pointers.
- Slotted B-tree nodes where child pointers originate between keys.
- Stack/heap frames with addressable slots and cross-frame pointer arrows.
- CPU pipeline waterfalls with stall/bubble hatching, OS Gantt bars and byte-aligned packets.

### Chemistry and discrete math

```markdown
[sketch:
  chain at=(0, 0) carbons=6 bonds="2:=, 5:#" branches="3:^OH, 4:=O, 2:_Br"
  wedge C1 -> C2
  dash C2 -> C3
  chair at=(0, 140) axial="1:OH, 4:CH3" equatorial="2:Br"
  newman at=(220, 140) angle=60 front="CH3,H,H" back="Br,H,CH3"
  venn at=(0, 300) sets="A,B,C" shade="(A&B)-C"
  mapping at=(240, 300) domain="1,2,3" codomain="x,y" pairs="1->x, 2->y, 3->y"
  hasse at=(0, 480) edges="1->2, 1->3, 2->6, 3->6"
]
```

- Skeletal chains use 120° carbon geometry; `^` draws a solid wedge, `_` a dashed bond and
  `=` a double bond.
- Chair conformations support axial/equatorial substituents and ring flipping.
- Venn shading accepts full Boolean expressions with `&`, `|`, `-`, `^` and `!`.
- Mappings and Hasse diagrams are laid out automatically.

### 3D surfaces, calculus and ODEs

```markdown
[sketch:
  surface3d fn="0.35*(x^2 - y^2)" xrange=(-2.5,2.5) yrange=(-2.5,2.5) steps=12
]

[sketch:
  riemann fn="0.2*x^2 + 0.5" domain=(0,4) n=6 method=mid
]

[sketch:
  matrixgrid matrix="1.4, 0.5, 0.3, 1.1" range=2 det=true
]

[sketch:
  slopefield dy="x - y" solutions="(-2, 1.5), (-2, -0.5)"
]
```

- `surface3d` projects `z = f(x, y)` with Painter's algorithm and hidden-line occlusion.
- `riemann` supports left, right, midpoint and trapezoid partitions.
- `matrixgrid` draws the reference lattice, transformed grid, determinant parallelogram and
  transformed basis vectors.
- `slopefield` integrates solution curves forward and backward with RK4.

---


---

## From notes to wall charts

Page size is part of the document:

```markdown
@page size=a4
@page size=a4-2col
@page size=a3-landscape cols=3
@page size=chart-xl cols=4
```

| Preset | Canvas | Columns | Best for |
|---|---:|---:|---|
| `a4` | 820 × 1100 | 1 | Normal handwritten notes |
| `a4-2col` | 820 × 1100 | 2 | Dense revision sheets |
| `a3-landscape` | 1560 × 1100 | 3 | Chapter summaries and posters |
| `chart-xl` | 1920 × 1360 | 4 | Mega wall charts |

Any diagram can float, pack or pin itself:

```markdown
[sketch:
  @layout place=right w=44% scale=0.9
  title "Chair Conformation"
  chair axial="1:OH, 4:CH3" equatorial="2:Br"
]
```

- `place=right` / `place=left` floats beside prose and wraps text around the figure.
- `place=row` packs compact figures side-by-side on a shelf.
- `place=xy(x,y)` / `pin=(x,y)` pins a figure and resolves collisions.
- `w=45%`, `size=sm|md|lg|full` and `scale=0.5..2` resize any diagram.
- `[DIAGRAM: ...]` accepts the same keys inline.

The compositor tracks per-column exclusions, so text never runs through a figure and
side-by-side diagrams do not overlap. Explicit `@page` settings override the studio selector.
PDF export uses the active canvas aspect ratio, so A4, 2-column, A3 and wall-chart pages all
export correctly.

---


## Built for agents

Ruled is designed to be written by a human **or an AI coding agent**.

### MCP server

A zero-dependency MCP server exposes the note library over stdio. The agent supplies the
model; Ruled supplies storage, validation and rendering. There are no API keys,
network calls or shell access in the MCP path.

| Tool | Purpose |
|---|---|
| `get_authoring_guide` | Full grammar, frontmatter keys and diagram types |
| `list_notes` | Public or private notes with title, tags, path and timestamp |
| `read_note` | Raw content, frontmatter and body for a slug |
| `create_note` | Create a validated note, optionally overwriting |
| `update_note` | Replace an existing note with validated content |
| `append_to_note` | Append a validated section |
| `delete_note` | Delete a note; requires `confirm: true` |
| `validate_note` | Line-numbered validation with a minimal example on failure |

Validation is grounded in the renderers: unsupported LaTeX, malformed diagrams, unbalanced
sketch blocks and bad frontmatter are rejected **before** a note lands. Failures include line
numbers so an agent can correct itself without guessing.

### Downloadable skill

The complete agent skill is
[`skills/scriptforge-notes/SKILL.md`](skills/scriptforge-notes/SKILL.md). It documents the
workflow, every diagram command, layout rules, the math allowlist, recipes and troubleshooting.
Download it from the **AI Skill** button in the studio; the fetch is `no-store`, so it always
matches the running build.

### A useful prompt

> Call `get_authoring_guide`. Create a public note `dsa/graphs/traversal` explaining BFS with a
> layered graph diagram and the complexity equation. Validate it, then open
> `/?note=dsa/graphs/traversal`.

---


## Use it from an agent

### opencode

`opencode.json`:

```json
{
  "$schema": "https://opencode.ai/config.json",
  "mcp": {
    "scriptforge": {
      "type": "local",
      "command": ["node", "/absolute/path/to/scriptforge/mcp/server.mjs"],
      "enabled": true
    }
  }
}
```

### Claude Desktop and other MCP clients

```json
{
  "mcpServers": {
    "scriptforge": {
      "command": "node",
      "args": ["/absolute/path/to/scriptforge/mcp/server.mjs"]
    }
  }
}
```

### Notes CLI


The notes CLI works without an MCP client and has no dependencies beyond Node.js:

```bash
npm run notes -- list
npm run notes -- read dsa/graphs
npm run notes -- create dsa/trees --title "Trees" --tags dsa,trees --file section.md
npm run notes -- update dsa/trees --file section.md
npm run notes -- append dsa/trees --file extra.md
npm run notes -- validate --file section.md
npm run notes -- delete dsa/trees --yes
npm run notes -- index
npm run notes -- guide
```

Useful flags:

| Flag | Meaning |
|---|---|
| `--scope public\|private` | Select the note library |
| `--json` | Machine-readable output for agents |
| `--file <path>` | Read note content from a file |
| `--force` | Overwrite on `create` |
| `--yes` | Confirm `delete` |

Public notes live in `notes/<slug>.md` and are tracked. Private notes live in
`notes/private/<slug>.md` and are git-ignored. A slug beginning with `private/` selects
private scope automatically. `npm run notes -- guide` prints the full authoring contract.

Open a note directly:

```text
http://localhost:8000/?note=dsa/graphs/traversal
http://localhost:8000/?note=private/scratch
```


---

## Document grammar

| Syntax | Renders as |
|---|---|
| `# Heading` … `###### Heading` | Hand-underlined heading |
| `$ ... $` | Inline 2D math |
| `$$ ... $$` | Display 2D math (single-line or `$$` block) |
| `~~wrong term~~` | Multi-pass pen scratch-out |
| `---PAGE---` / `[PAGEBREAK]` | Forced page break |
| `[DIAGRAM: grid \| cols=A,B \| rows=1~2,3~4]` | Hand-ruled table |
| `[DIAGRAM: bitfield \| bits=32 \| fields=Op:6,R1:4,…]` | Segmented register strip |
| `[DIAGRAM: kmap \| vars=A,B,C,D \| ones=0,2,5,7]` | Karnaugh map |
| `[DIAGRAM: circuit \| expr=(A AND B) OR C]` | Logic schematic |
| `[DIAGRAM: dfa \| states=q0,q1 \| accept=q1 \| edges=q0->q1:0]` | State automaton |
| `[DIAGRAM: tree \| edges=50->30,50->70]` | Binary tree |
| `[DIAGRAM: graph \| nodes=A,B,C \| edges=A-B,B-C]` | General graph |
| `[DIAGRAM: canvas2d \| fn=4*x^3 \| domain=0,1]` | Function plot |
| `[DIAGRAM: svg \| <svg …>…</svg>]` | Arbitrary SVG, re-inked by hand |
| `[sketch: …]` | Multi-line declarative math/geometry scene |

### Rich Markdown, HTML and diagrams

Ordinary Markdown notes (for example ones exported from Obsidian, GitHub or a course site)
render as they are. A normaliser turns them into the line grammar before layout:

| Syntax | Result |
|---|---|
| YAML frontmatter (`title`, `summary`, `tags: [a, b]` or `- a` lists, `color`, `order`, …) | Stripped from the page; metadata kept |
| `**bold**`, `__bold__`, `*em*`, `` `code` ``, `<b>`, `<i>`, `<code>`, `<br>` | Heavier pen for bold; other markers dropped |
| `- item`, `* item`, `1. item`, `- [ ] task`, nested by indentation | Bullets, numbers and checkboxes with hanging indents |
| `> quote`, `> [!NOTE]` / `[!TIP]` / `[!IMPORTANT]` / `[!WARNING]` / `[!CAUTION]` | Margin bar; callouts get a labelled heading |
| `---`, `***`, `<hr>` | Hand-drawn horizontal rule |
| GFM pipe tables (alignment, inline `$math$`, `**bold**`) and HTML `<table>` | Hand-ruled table with wrapped cells |
| `\( … \)`, `\[ … \]`, multi-line `$$` | Inline / display math |
| `\begin{bmatrix}`, `pmatrix`, `cases`, `aligned`, `\boxed`, `\dfrac`, `\Big(`, `\lVert`, `\Longrightarrow`, `\underbrace{}_{}` | Extended TeX |
| `\ce{2H2 + O2 -> 2H2O}`, `\pu{…}` (mhchem) | Chemical equations with labelled arrows |
| `<div class="fig"><svg>…</svg><p class="fig-cap">…</p></div>` or a bare `<svg>` | SVG figure re-inked by hand, CSS `var(--blue)` etc. mapped to pens and highlighters, caption below |
| `<details><summary>…</summary> … </details>` | Summary as a bold line, body shown expanded |
| ` ```mermaid ` fence | Hand-drawn flowchart / graph, sequence, state, class or pie diagram |
| ` ```yaml `, ` ```python `, any other fence | Boxed code block with a language tag and light syntax hints |
| ` ```math ` / ` ```latex ` fence | Display math |

The normalised forms are also valid directly: `[HR]`,
`[DIAGRAM: mdtable | data=<url-encoded JSON {header, align, rows}>]`,
`[DIAGRAM: code | lang=yaml | src=<url-encoded source>]`,
`[DIAGRAM: mermaid | src=<url-encoded source>]` and
`[DIAGRAM: svg | caption=<url-encoded text> | <svg …>…</svg>]`.
Animations (`<animateMotion>` etc.), scripts and filters inside SVG are ignored.

Hard rules:

1. Display math is one line, a `$$` block or `\[ … \]`; block content is collapsed before rendering.
2. Every inline `$` must close on the same line.
3. A diagram block must start at the beginning of its own line and end with `]`.
4. A diagram value may not contain a literal `|`; it is the parameter separator.
5. Math is an allowlist, not full LaTeX. Unsupported commands fail validation.

The full reference — every sketch command, graph parameter, page directive and math
construct — is in [`docs/notes-authoring.md`](docs/notes-authoring.md).


---

## Design system

The UI is styled by one dependency-free stylesheet, [`assets/styles/design-system.css`](assets/styles/design-system.css):
tokens (`:root`), base, `.sf-*` components, utilities, resizable panels and print rules.
Everything derives from three base tokens — `--ink`, `--paper` and the accent — and one
`--radius`; the light theme only swaps the roles. `assets/styles/app.css`
only styles JS-generated markup (page canvases, insert palette, expanded canvas) and uses the
same tokens.

- [`docs/DESIGN-SYSTEM.md`](docs/DESIGN-SYSTEM.md) — the rules: tokens only, `.sf-*` naming,
  accent mapping, accessibility, motion and how to add a component.
- [`docs/design-system.html`](docs/design-system.html) — the living style guide. Run
  `npm start` and open `http://localhost:8000/docs/design-system.html`.

Icons are an inline SVG sprite in `index.html` (paths from [Lucide](https://lucide.dev), ISC
licence), so there is no CDN dependency.

---

## Deploy

Ruled Studio is a static site: **no build command, and the output directory is the repository
root.**

### GitHub Pages (included workflow)

[`.github/workflows/deploy.yml`](.github/workflows/deploy.yml) runs `npm run verify` and
`npm run verify:notes`, then assembles only the website files and deploys them on every push
to `main` (or manually via **Run workflow**). It is free on public repositories.

1. Push this repository to GitHub, open the **Actions** tab and enable workflows.
2. Go to **Settings → Pages** and set **Source** to **GitHub Actions**.
3. Push to `main` (or run the workflow from the **Actions** tab).
4. The studio is served at `https://<user>.github.io/<repo>/` — for this repository,
   <https://1mystic8u.github.io/scriptforge/>.

The service worker only registers on https, so the PWA/offline caching is active on the
deployed site and inactive on `http://localhost`.

### Other free static hosts

Cloudflare Pages, Netlify and Vercel all work with the same settings: connect the repository,
leave the **build command empty** and set the **output / publish directory** to the repository
root (`.`).

---

## Project structure

```text
index.html                  Studio shell, icon sprite and delegated data-action UI.
manifest.webmanifest        PWA manifest.
sw.js                       Service worker (registered on https only).
notes/                      Public notes + generated index.
shared/note-format.mjs      Frontmatter parsing shared by browser and Node.
mcp/
  server.mjs                MCP stdio transport (JSON-RPC).
  tools.mjs                 Tool definitions and handlers.
  notes-store.mjs           Path-jailed CRUD, atomic writes, scoped indexes.
  note-schema.mjs           DSL validator grounded in the renderers.
src/
  main.js                   Boot, notes-library init, service-worker registration.
  core/                     Config, noise, state, render options, event bus.
  data/                     Static data (presets, templates).
  pipeline/                 Render pipeline.
  render/
    page.js                 Multi-page compositor, wrapping and pagination.
    spatialLayout.js        Page presets, exclusion manager, collision solver.
    roughCache.js           Cached Rough.js canvases.
    sketch/                 Universal sketch compiler (vecmath, strokes, layout, router,
                            physics, systems, chemistry, discrete, calculus3d, engine).
    diagrams/               Tables, K-maps, circuits, automata, graphs, SVG.
    math/                   LaTeX parser, measure pass and 2D renderer.
    glyph.js, paper.js      Allographic glyphs, paper and camera realism.
    pdfExport.js            Client-side multi-page PDF 1.4 writer.
  ui/                       Controls, events, menus, persistence (persist.js), share links
                            (share.js), toasts, fonts, notes, insert palette, image tracer.
scripts/
  serve.mjs                 Zero-dependency static server (`npm start`).
  notes-cli.mjs             MCP-free note operations.
  build-notes-index.mjs     Regenerates the notes index.
  verify-*.mjs              Node verification suites (see Testing).
  qa/                       Headless-Chrome assertion suites and harness.
assets/
  styles/                   design-system.css, app.css, fonts.css.
  fonts/, vendor/, brand/   Self-hosted fonts, vendored Rough.js, logos.
docs/
  DESIGN-SYSTEM.md          Design-system rules.
  design-system.html        Living style guide.
  notes-authoring.md        Full authoring reference.
  showcase/                 Real renders: hero, UI tour and template pages.
skills/scriptforge-notes/   Complete agent SKILL.md + maintenance checklist.
.github/workflows/          GitHub Pages deployment.
```

---

## Testing

```bash
npm run verify          # renderer + sketch + spatial + skill guards
npm run verify:notes    # note store, validator, MCP transport and indexes
```

Individual suites: `npm run verify:sketch`, `npm run verify:spatial`, `npm run verify:skill`,
or run `node scripts/verify-waves.mjs` directly.

**Browser QA** drives headless Chrome against the running dev server. Start the server in one
terminal, then run assertion suites in another:

```bash
npm start
node scripts/qa/harness.mjs scripts/qa/wave1.assertions.js
node scripts/qa/harness.mjs scripts/qa/wave2.assertions.js
node scripts/qa/harness.mjs scripts/qa/wave3.assertions.js
node scripts/qa/harness.mjs scripts/qa/style-presets.assertions.js
node scripts/qa/harness.mjs scripts/qa/sketch.assertions.js
QA_VIEWPORT=375,812 node scripts/qa/harness.mjs scripts/qa/mobile.assertions.js
```

---

## Security and privacy

- Rendering, pagination, PDF compilation, image tracing and note validation all run locally.
- Autosave and theme preference are stored only in your browser's localStorage; share links
  carry the document in the URL fragment, which is never sent to a server.
- The MCP server has no network access, no shell access and no credentials. It reads and
  writes only inside `notes/`; path traversal and absolute paths are rejected.
- Writes are capped at 256 KB, validated before they land and performed atomically.
  `delete_note` requires `confirm: true`.
- `notes/private/` and its index are git-ignored, as are personal PDFs and notebooks.
- The image tracer is fully offline. No API key is read or stored.
- All fonts, icons and libraries are self-hosted; there are no CDN dependencies.

---


## Known limitations

- Pagination uses an upper-bound block estimate, so a page can end slightly early rather than
  clip content.
- Not every legacy diagram parameter is honoured by every alias; the universal engines
  (`grid`, `schematic`, `canvas2d`, `graph`, `svg`, `sketch`) have the widest coverage.
- DFA return-arc labels are drawn as curves but are not yet annotated.
- Image Tracer runs fully offline and turns line art, handwriting and phone photos of paper
  (uneven lighting is corrected) into single-pen strokes saved inside the note. Photos are
  reduced to edge outlines, so shading and fine texture are simplified; very small or dense
  text and crossing strokes may come out approximate. Traces are capped at about 2,200 points.
- The zero-clone inspector currently visualises the slant delta only.
- Rich notes: Mermaid diagrams cover flowchart, sequence, state, class, pie, gantt, journey,
  timeline, ER, mindmap and gitGraph; other Mermaid kinds fall back to a boxed code block.
  SVG animations, clip paths and patterns are ignored.
- The browser reader is read-only. Agents write notes through MCP or the CLI; the studio
  loads them and can export the rendered result.


---

## License and credits

MIT. See [LICENSE](LICENSE). Copyright © 2026 Ruled Studio contributors
([@1mystic8u](https://github.com/1mystic8u)). Vendored assets retain their original licences;
see `assets/vendor/rough.LICENSE`, `assets/fonts/OFL.txt` and `assets/fonts/NOTICE.md`.
Icon paths are from [Lucide](https://lucide.dev) (ISC).

### Thank you

Ruled began from **ScriptForge** by Kanhaiya
([@shyler-web](https://github.com/shyler-web) ·
[shyler-web/scriptforge-handwriting](https://github.com/shyler-web/scriptforge-handwriting)),
whose handwriting engine and sketch notation were the inspiration and starting point for this
project. Thank you for building it in the open. The original MIT copyright notice is kept in
[LICENSE](LICENSE), and the `scriptforge` names in the note notation, MCP server and agent
skill are kept so notes and agents written for it keep working.
