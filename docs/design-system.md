# BOOKKARO Design System

Calm, matte local-service marketplace design system built for clarity, trust, and WCAG 2.2 AA accessibility. The warm neutral and forest green palette below **overrides** the blue/navy palette proposed in SRS Section 12.4.

---

## 1. Visual Tokens (`packages/ui/src/tokens.css`)

| Token | Hex | Role |
| :--- | :--- | :--- |
| `--bk-canvas` | `#F5F3EC` | Page background canvas (warm matte paper) |
| `--bk-surface` | `#FFFEFA` | Card, modal, and header surface |
| `--bk-surface-muted` | `#EFECE2` | Subtle secondary container / chip background |
| `--bk-primary` | `#28523D` | Primary actions, active selections, focus rings |
| `--bk-primary-hover` | `#1C3D2D` | Primary hover/active state |
| `--bk-text` | `#232923` | Main headings and body text |
| `--bk-text-secondary` | `#5F685E` | Supporting copy, metadata, captions |
| `--bk-accent` | `#94632C` | Restrained warm earth accent |
| `--bk-divider` | `#DCDDD3` | Thin 1px structural borders and dividers |
| `--bk-input-border` | `#7B8778` | Meaningful input/select boundaries |
| `--bk-status-requested-bg` | `#FEF3C7` | Requested badge background (amber tint) |
| `--bk-status-requested-fg` | `#92400E` | Requested badge text (high-contrast amber) |
| `--bk-status-confirmed-bg` | `#DCFCE7` | Confirmed badge background (green tint) |
| `--bk-status-confirmed-fg` | `#166534` | Confirmed badge text (high-contrast forest green) |
| `--bk-status-error-bg` | `#FEE2E2` | Error/destructive badge background |
| `--bk-status-error-fg` | `#991B1B` | Error/destructive text (dark red) |

**Prohibited**: Blue/navy UI accents, blue-tinted neutrals, glossy/glassmorphism effects, neon colours, decorative gradients, 3D illustrations, oversized empty heroes, and decorative charts.

---

## 2. Typography & Spacing

- **Font stack**: `'Plus Jakarta Sans', 'Noto Sans Devanagari', system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif` (supports Latin + Devanagari for future Hindi screens).
- **Body**: `16px` (`1rem`), line-height `1.5`.
- **Spacing scale**: `4px`, `8px`, `12px`, `16px`, `24px`, `32px`, `48px`, `64px`.
- **Corner radii**: `8px` (inputs, buttons, badges) to `12px` (cards, panels).
- **Elevation**: Thin `1px solid var(--bk-divider)` borders; minimal shadow only where needed for elevated panels.
- **Touch targets**: Minimum `44px` height on all primary buttons, inputs, selects, and navigation links.

---

## 3. Core Components (`packages/ui`)

- `Button`: Variants `primary` (`#28523D`), `secondary` (outlined `#7B8778`), `ghost`. Minimum `44px` height, visible `2px` `#28523D` focus outline with `2px` offset.
- `Field` / `Input` / `Select`: Always paired with a visible `<label>` (`for`/`id`), `#7B8778` border, `44px` minimum height, and `aria-describedby` support.
- `StatusBadge`: Semantic status pill (`requested`, `confirmed`, `error`, `demo`) that **always renders a written label** alongside colour.
- `ServiceCard`: Displays cropped `16:10` image, provider name, locality, service title, duration, explicit price basis (`Fixed` or `Starting from` in `INR`), demonstration badge when using sample data, and an interactive action.
- `EmptyState`: Preserves active search/filter context and offers clear recovery actions (e.g., reset filters, show all categories).

---

## 4. Responsive & Accessibility Rules

- **Breakpoints verified**: `320px`, `390px` (mobile single-column), `768px` (tablet 2-column), `1440px` (desktop 3-column grid).
- **No horizontal overflow**: `overflow-x: clip`, fluid containers, wrapping header controls.
- **Contrast**: `#232923` on `#F5F3EC` (~13.2:1), `#5F685E` on `#FFFEFA` (~5.6:1), `#FFFFFF` on `#28523D` (~8.9:1), `#92400E` on `#FEF3C7` (~6.3:1), `#166534` on `#DCFCE7` (~6.1:1) — all exceed WCAG 2.2 AA `4.5:1`.
- **Keyboard**: Full tab order, skip-to-content link, visible `:focus-visible` ring, `Escape` closes details disclosure.
