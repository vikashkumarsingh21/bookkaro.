# BOOKKARO Design System (Redesigned Editorial Palette)

## 1. Colour Tokens (`packages/ui/src/tokens.css`)
- **Primary Forest Green**: `#174D3B` (`--bk-primary`), **Dark Forest Green**: `#103B2D` (`--bk-primary-hover`)
- **Amber Gold (Hotels)**: `#C98B43` (`--bk-gold` / `--bk-cat-hotel-accent`), tint `#FBF5EC`
- **Warm Terracotta / Deep Burgundy (Restaurants)**: `#A44E38` (`--bk-terracotta`), `#713B46` (`--bk-burgundy`), tint `#FAF1EE`
- **Soft Sage (Salon & Spa)**: `#E4E8DE` (`--bk-sage` / `--bk-cat-salon-tint`), accent `#174D3B`
- **Warm Ivory Canvas**: `#F8F4EC` (`--bk-canvas`)
- **Pure White Surface**: `#FFFFFF` (`--bk-surface`)
- **Dark Charcoal Text**: `#252722` (`--bk-text`), Secondary `#53594E` (`--bk-text-secondary`)

## 2. Typography (`apps/web/src/app/layout.tsx`)
- **Main UI**: `Plus Jakarta Sans` (`--font-bk-sans`)
- **Editorial Display Headings**: `DM Serif Display` (`--font-bk-display`, `.bk-display` — used selectively on hero, category, and business detail headings; never on dense provider/admin tables)
- **Hindi / Devanagari Fallback**: `Noto Sans Devanagari` (`--font-bk-devanagari`)

## 3. Accessibility & Motion
- Status badges always pair semantic colour with an icon and written text label (`StatusBadge.tsx`).
- Minimum `44px` tap targets on primary buttons, inputs, and selects.
- `prefers-reduced-motion: reduce` disables transitions and hover elevation.
