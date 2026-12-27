---
name: VXP Command Center
description: Lime. A matte charcoal profit cockpit for three stores (and more), with one luminous lime used as a solid fill where it matters.
colors:
  ground: "#08090a"
  panel: "#121416"
  raised: "#181b1e"
  raised-2: "#22262a"
  line: "#1e2124"
  line-strong: "#2a2e33"
  ink: "#eceef0"
  ink-2: "#aeb3b9"
  ink-3: "#8b9097"
  ink-4: "#7e838a"
  lime: "#b8f23a"
  on-lime: "#0b0c0d"
  good: "#b8f23a"
  bad: "#ff5a4e"
  warn: "#f2b24a"
  revenue: "#b8f23a"
  spend: "#c3c7cc"
  prepaid: "#b8f23a"
  cod: "#eceef0"
  map-dots: "#2c3035"
typography:
  hero-figure:
    fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif"
    fontSize: "clamp(2.5rem, 3.4vw, 3.25rem)"
    fontWeight: 600
    lineHeight: 1
    letterSpacing: "-0.04em"
  tile-figure:
    fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.625rem"
    fontWeight: 600
    lineHeight: 1
    letterSpacing: "-0.03em"
  store-name:
    fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.3rem"
    fontWeight: 600
    letterSpacing: "-0.015em"
  panel-title:
    fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 600
  label:
    fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.8125rem"
    fontWeight: 400
    lineHeight: "1.25rem"
rounded:
  panel: "16px"
  tray: "12px"
  pill: "11px"
  segment: "9.6px"
  chip: "8px"
  square: "3px"
spacing:
  base: "4px"
  panel-gap: "12px"
  tray-gap: "10px"
  panel-pad: "10px"
components:
  panel:
    backgroundColor: "{colors.panel}"
    border: "1px {colors.line}"
    rounded: "{rounded.panel}"
  tray:
    backgroundColor: "{colors.raised}"
    border: "1px #23272b"
    rounded: "{rounded.tray}"
  pill-on:
    backgroundColor: "{colors.raised-2}"
  pill-lime:
    backgroundColor: "{colors.lime}"
    textColor: "{colors.on-lime}"
---

# Design System: VXP Command Center

Not "Money" (the user's personal finance app). The two share no tokens and this must never be mistaken for it. Product principles live in `PRODUCT.md`.

## Overview

**North Star: "Lime"** (chosen by the user 2026-11-27 from their own references; it replaced "India at Night", the Liquid Glass look, and the WebGL glass and city-light backdrop that went with it).

Matte, not glass. A flat near-black ground, charcoal panels with a 1px edge, slightly lighter trays inside them, and no blur, shine or glow anywhere. One luminous lime (#b8f23a) is the only accent, and it is loudest as a **solid fill with black text**: the tab you are on and a form's main button. Everything else is greys.

Home was rebuilt on 2026-12-27 around the profit (below). The signature element is **Where the money goes**: the P&L as steps.

## Colors

- **Neutrals:** `ground` page, `panel` panels, `raised` trays, `raised-2` selected pills and icon tiles, `line` / `line-strong` edges and rules, `ink` → `ink-4` text from primary to faint.
- **Lime** (`lime`, also `good`, `revenue`, `prepaid`): the accent, gain (always with "+"), the revenue line, prepaid orders.
- **Loss red** (`bad`): loss (with "−"), a ROAS under breakeven, the biggest cost in Where the money goes.
- **Warn amber** (`warn`): stale data, missing costs, with an icon.
- **COD white** (`cod`): COD orders. Prepaid is lime because it is money already in hand (user, 2026-11-27).
- **Spend** (`spend`): a quiet light grey, dashed in charts.
- Stores have no colours: the name is the identity.

**The Zero Rule** and **the Never-Alone Rule** still hold: ₹0 is neither gain nor loss, and lime/red always travel with a sign, word, icon or tick.

## Surfaces

- **Panel** (`.glass`, name kept so every tab follows): `panel` fill, 1px `line`, 16px radius.
- **Tray** (`.glass-row`): `raised` fill, 1px #23272b, 12px radius; hover brightens the edge. Trays sit 10px apart inside a panel with 10px padding.
- **Pill** (`.glass-pill`): #0c0d0f, 1px `line`. Selected segment `.glass-pill-on` is `raised-2`; the current tab is `.pill-lime`.
- **Hatch** (`.hatch`): diagonal stripes for "nothing here" (No ads running).
- Background: flat `ground` with a faint lime haze along the bottom edge. Nothing else.

## Components

- **Tile** (`Tile.tsx`): label (13px, sentence case), number, at most one small line. Every page's figures use it. `Info` is the icon that opens the explanation, `Fold` a section that starts shut, `Pop` the panel behind both.
- **Home:** net profit block (tinted lime or red, the largest thing on the page) beside six tiles; Where the money goes beside the trend; stores; orders, cash and GST tiles; latest orders and the map. One store is the same page without the store list and cash.
- **Where the money goes** (`MoneyFlow.tsx`): revenue down to net profit, each cost starting where the last ended, the biggest in red. A line with a chevron opens to its stores. Percentages are of net sales. It must end on the headline profit (`pnl-estimate.test.ts`).
- **Trend** (`TrendChart.tsx`): one measure at a time as columns (Profit, Revenue, Ads, Orders); weeks past 45 days, months past 120.
- **Top bar:** one row. On phones, pickers for store and period and a labelled tab bar at the bottom. One control holds data freshness: amber when a source is behind.
- **Money:** the P&L first, then cash, GST and loans, then the running total. On phones each month is a row that opens.

## Motion

Ease-out expo, transform and opacity only, all inside `prefers-reduced-motion: no-preference`: the new-order pop (600ms), ring (1.6s ×2), tag (7s), row slide (600ms); the first-load rise (700ms); highlight fades (220ms). No bounce.

## Do's and Don'ts

- **Do** keep lime for solid fills and meaning; never as a glow, gradient or decoration.
- **Do** keep a label to one or two words.
- **Don't** write sentences on a page, or tell him what to do.
- **Don't** bring back blur, glass, shine or a picture behind the panels.
- **Don't** colour stores; the name is the identity.
- **Don't** reuse any token from "Money".
