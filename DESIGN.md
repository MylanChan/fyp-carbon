# BlockLab Design System (`DESIGN.md`)

## Visual Direction
**Tactile Dark Robotics & Algorithm Laboratory** — high-contrast tinted slate-teal surfaces engineered for sustained focus during block programming, step-by-step trace debugging, and empirical complexity inspection.

## Typography
- **UI & Body Sans**: `IBM Plex Sans`, `Noto Sans TC` (base `14px`, line-height `1.55`)
- **Telemetry, Coordinates & Code**: `IBM Plex Mono` (`12px–13px`)
- **Minimum Size Floor**: `12px` across all labels, chips, SVG axis ticks, and badges (no sub-12px micro-text).

## Color Tokens (WCAG AA >= 4.5:1 Verified)
- **Surfaces (Tinted Slate-Teal)**:
  - `--bg-canvas`: `hsl(212, 34%, 7%)`
  - `--bg-surface`: `hsl(212, 30%, 10%)`
  - `--bg-elevated`: `hsl(211, 26%, 13%)`
  - `--bg-panel-subtle`: `hsl(211, 24%, 17%)`
  - `--bg-input`: `hsl(213, 32%, 8%)`
- **Text Hierarchy**:
  - `--text-primary`: `hsl(210, 36%, 95%)`
  - `--text-secondary`: `hsl(210, 24%, 80%)`
  - `--text-muted`: `hsl(211, 21%, 66%)` (contrast > 5.4:1 on elevated panels)
- **Semantic Accents**:
  - Primary Action / Typical Series: Teal (`--accent-teal`, `--accent-teal-ink`)
  - Highlight / Worst-Case Series / Caution: Amber (`--accent-amber`)
  - Verified / Pass: Emerald (`--accent-emerald`, `--accent-emerald-ink`)
  - Failure / Error / Low Energy: Coral (`--accent-coral`, `--accent-coral-ink`)
- **Blockly Palette**: Every block category (`action`, `sensor`, `logic`, `loop`, `math`, `variable`, `ds`, `procedure`) uses darkened saturated fills achieving >= 5.8:1 contrast against white SVG labels.

## Geometry, States & Accessibility
- **Radii**: `6px` (`--radius-sm`), `10px` (`--radius-md`), `14px` (`--radius-lg`).
- **Interactive States**: Explicit `:hover`, `:focus-visible` (`2px solid var(--border-focus)`), `:active`, and `:disabled` styling across all buttons, tabs, inputs, selects, and cards.
- **Reduced Motion**: Full `@media (prefers-reduced-motion: reduce)` override.
