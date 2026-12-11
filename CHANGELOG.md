# Changelog

## [2.0.0] - Ruled Studio

### Added — rich notes
- Markdown/HTML normaliser: YAML frontmatter, callouts, nested/task lists, bold, rules,
  `<details>`, GFM and HTML tables, inline `<svg>` figures with captions, code fences.
- Mermaid renderer (flowchart/graph, sequence, state, class, pie) with offline layered layout.
- Hand-ruled Markdown tables and boxed code blocks with light syntax hints.
- Extended TeX (matrix environments, cases, aligned, boxed, sized delimiters, long arrows,
  `\dfrac`/`\tfrac`, `\( \)` / `\[ \]`) and mhchem `\ce{}` / `\pu{}`.
- SVG adapter rewrite: CSS variables, `<style>` rules, transforms, arcs, markers, captions.
- `npm run verify:rich` and the `scripts/qa/fixtures/rich-note.md` fixture.

Ruled Studio is now an independent project. Thanks to ScriptForge
([shyler-web/scriptforge-handwriting](https://github.com/shyler-web/scriptforge-handwriting)) for the inspiration.

### Added

- New brand, **Ruled Studio**: minimalist mark, wordmark, banners and favicon
  (`assets/brand/ruled-*.svg`). The ScriptForge engine, notation, MCP and skill names are
  unchanged for compatibility.
- Flat dual-tone UI (ink `#121212` + paper `#f2f0ea`) with one terracotta accent tuned per
  theme for WCAG AAA (`#dc8d74` dark, `#833721` light) and a single `--radius` for every item.
- Resizable, collapsible panels (`src/ui/panels.js`), remembered per browser.
- UI screenshots in `docs/showcase/ui/` and a deploy workflow gated by the verify suites.
- Token-based design system (`assets/styles/design-system.css`, `.sf-*` components), with
  rules in `docs/DESIGN-SYSTEM.md` and a living style guide in `docs/design-system.html`.
- Dark and light themes (header toggle, `Shift`+`T`, follows system preference, saved).
- Redesigned studio: Templates / Import menus, Export PDF split button (PNG, .txt, copy
  markup, share link, print), collapsible style sections, status bar, offline SVG icon sprite.
- Autosave/restore, `#doc=` share links, keyboard shortcuts with `?` overlay, drag-and-drop
  `.txt`, toasts, Reset all, word count, print stylesheet, accessibility pass.
- PWA manifest and service worker (https only).

### Changed

- Faster rendering: zoom without re-render (~200 ms to ~33 ms per step), debounced typing,
  cached noise/rough canvases, fonts loaded before first render, deferred notes loading.
- Notes library uses relative paths so it works under a GitHub Pages sub-path.
- README rewritten with project overview, quick start, shortcuts, deploy and testing guides.

### Removed

- Tailwind (and its build script) and the Lucide CDN dependency.

## [1.2.0] - 2026-11-05

### Added

- Universal `[sketch]` engine (ForgeTikZ): declarative geometry, auto-layout, obstacle-aware
  routing, physics/optics fields, CS systems, chemistry, discrete math and 3D/calculus scenes.
- MCP server for AI coding agents with note CRUD, validation and an authoring guide.
- Dependency-free notes CLI for list/read/create/update/append/delete/validate/index/guide.
- Curated style presets, with Pencil Draft using Shadows Into Light.
- 110-second captioned demo video and poster in `docs/demo/`.

### Changed

- Image Tracer is now explicitly marked **Alpha**, with clearer input guidance and a
  no-centerlines fallback.
- Project metadata, Open Graph tags, repo topics and README attribution improved.

### Verification

- `npm run verify` covers the renderer, spatial engine, sketch compiler and skill schema.
- Browser QA covers waves 1–3, mobile, style presets, sketch integration and notes.

## [1.1.0]

- Offline image tracing, render polish, GitHub Pages deployment, and license.
