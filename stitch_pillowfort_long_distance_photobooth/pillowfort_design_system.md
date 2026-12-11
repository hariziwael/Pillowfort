---
name: "Pillowfort Booth"
description: "A cozy, dreamy, vintage-film-inspired design system for a long-distance couple photobooth in soft pastel pink, warm cream, and muted cocoa."
---

## Overview

Pillowfort Booth is a romantic, tactile digital memory book and synchronized photobooth for long-distance couples. The aesthetic blends vintage 35mm film photography with a soft, Pinterest-inspired editorial warmth—generous breathing room, gentle rounded corners, subtle grain textures, and delicate star/heart accents. It feels intimate, nostalgic, and crafted without ever becoming childish or cluttered.

The experience prioritizes two moments above all else: the live synchronized camera booth (calm, focused, one-handed on mobile, side-by-side on desktop) and the classic vertical 4-frame photo strip keepsake.

## Colors

The palette centers on muted dusty rose and warm cocoa browns resting on soft cream and blush-tinted paper surfaces. Soft pastel pink (`secondary-container`) highlights romantic moments and active states, while deep espresso (`on-surface`) keeps typography crisp and legible.

- **Primary:** Dusty rose-cocoa (`#80434B`) for primary CTAs, shutter controls, and active selection states.
- **Secondary:** Warm rose-taupe (`#765659`) and pastel blush (`#FDD3D6`) for romantic accents, badges, and photo strip paper options.
- **Surface & Paper:** Warm cream (`#FFF8F7`) and blush paper tiers (`#FEF1F1`, `#F8EBEB`) create gentle, shadow-free depth.

```yaml
colors:
  cream-paper: "#FDF8F3"
  blush-ribbon: "#FBE4E6"
  warm-gold: "#C9966B"
  light:
    primary: "#80434B"
    on-primary: "#FFFFFF"
    primary-container: "#9C5B63"
    on-primary-container: "#FFEDEE"
    secondary: "#765659"
    on-secondary: "#FFFFFF"
    secondary-container: "#FDD3D6"
    on-secondary-container: "#5C3F42"
    tertiary: "#2A5F41"
    on-tertiary: "#FFFFFF"
    tertiary-container: "#437858"
    on-tertiary-container: "#C4FED6"
    error: "#BA1A1A"
    on-error: "#FFFFFF"
    error-container: "#FFDAD6"
    on-error-container: "#93000A"
    background: "#FFF8F7"
    on-background: "#201A1A"
    surface: "#FFF8F7"
    surface-dim: "#E4D7D7"
    surface-bright: "#FFF8F7"
    surface-container-lowest: "#FFFFFF"
    surface-container-low: "#FEF1F1"
    surface-container: "#F8EBEB"
    surface-container-high: "#F2E5E5"
    surface-container-highest: "#ECE0E0"
    on-surface: "#201A1A"
    surface-variant: "#F4DDDE"
    on-surface-variant: "#524344"
    outline: "#847374"
    outline-variant: "#D7C1C3"
    inverse-surface: "#362F2F"
    inverse-on-surface: "#FBEEEE"
    inverse-primary: "#FFB2BA"
    shadow: "#000000"
    scrim: "#000000"
  dark:
    primary: "#FFB2BA"
    on-primary: "#532028"
    primary-container: "#9C5B63"
    on-primary-container: "#FFEDEE"
    secondary: "#E5BDC0"
    on-secondary: "#44292C"
    secondary-container: "#5F4144"
    on-secondary-container: "#D6AFB2"
    tertiary: "#9BD3AD"
    on-tertiary: "#00391F"
    tertiary-container: "#437858"
    on-tertiary-container: "#C4FED6"
    error: "#FFB4AB"
    on-error: "#690005"
    error-container: "#93000A"
    on-error-container: "#FFDAD6"
    background: "#181212"
    on-background: "#ECE0E0"
    surface: "#181212"
    surface-dim: "#181212"
    surface-bright: "#3F3738"
    surface-container-lowest: "#120D0D"
    surface-container-low: "#201A1A"
    surface-container: "#241E1E"
    surface-container-high: "#2F2829"
    surface-container-highest: "#3A3333"
    on-surface: "#ECE0E0"
    surface-variant: "#524344"
    on-surface-variant: "#D7C1C3"
    outline: "#9F8C8D"
    outline-variant: "#524344"
    inverse-surface: "#ECE0E0"
    inverse-on-surface: "#362F2F"
    inverse-primary: "#8A4C54"
    shadow: "#000000"
    scrim: "#000000"
```

## Typography

Pillowfort pairs **Brygada 1918**—an expressive, literary serif for romantic headlines and photo-strip captions—with **Lato**, a warm humanist sans-serif for crisp UI controls and body copy. **Spline Sans Mono** handles room codes, pose counters (`01 / 04`), and vintage photo-strip timestamps.

```yaml
typography:
  display-lg:
    fontFamily: "Brygada 1918"
    fontSize: 52px
    fontWeight: 600
    lineHeight: 58px
    letterSpacing: -0.5px
  display-lg-mobile:
    fontFamily: "Brygada 1918"
    fontSize: 32px
    fontWeight: 600
    lineHeight: 38px
    letterSpacing: -0.25px
  headline-lg:
    fontFamily: "Brygada 1918"
    fontSize: 36px
    fontWeight: 600
    lineHeight: 42px
    letterSpacing: -0.25px
  headline-lg-mobile:
    fontFamily: "Brygada 1918"
    fontSize: 28px
    fontWeight: 600
    lineHeight: 34px
    letterSpacing: -0.2px
  headline-md:
    fontFamily: "Brygada 1918"
    fontSize: 24px
    fontWeight: 500
    lineHeight: 30px
    letterSpacing: 0px
  title-lg:
    fontFamily: "Lato"
    fontSize: 20px
    fontWeight: 700
    lineHeight: 26px
    letterSpacing: 0px
  title-md:
    fontFamily: "Lato"
    fontSize: 16px
    fontWeight: 700
    lineHeight: 22px
    letterSpacing: 0.1px
  body-lg:
    fontFamily: "Lato"
    fontSize: 18px
    fontWeight: 400
    lineHeight: 28px
    letterSpacing: 0px
  body-md:
    fontFamily: "Lato"
    fontSize: 15px
    fontWeight: 400
    lineHeight: 22px
    letterSpacing: 0.1px
  label-lg:
    fontFamily: "Lato"
    fontSize: 14px
    fontWeight: 700
    lineHeight: 20px
    letterSpacing: 0.2px
  label-sm:
    fontFamily: "Lato"
    fontSize: 12px
    fontWeight: 600
    lineHeight: 16px
    letterSpacing: 0.3px
  mono-md:
    fontFamily: "Spline Sans Mono"
    fontSize: 13px
    fontWeight: 500
    lineHeight: 18px
    letterSpacing: 0.5px
```

## Layout & Spacing

A **Fluid Grid** on mobile (`390px`, `16px`–`20px` page margins, large thumb-friendly targets) transitions to a **Centered Max-Width Grid** (`max-w-6xl` / `1152px`) on desktop. Built on a strict `4px`/`8px` rhythm with generous section whitespace so every photo frame and prompt breathes.

```yaml
spacing:
  xs: 4px
  sm: 8px
  md: 16px
  lg: 24px
  xl: 32px
  2xl: 48px
  3xl: 64px
```

## Elevation & Depth

Depth is achieved primarily through **tonal paper layering** (`surface` → `surface-container-low` → `surface-container`) paired with whisper-soft, warm-tinted ambient shadows (`0 10px 30px -10px rgba(82, 67, 68, 0.10)`) on floating photo strips, camera viewfinders, and music pills. Avoid harsh black drop shadows or heavy 2px borders; use `1px` `outline-variant` borders sparingly to frame tactile paper edges.

## Shapes

Soft, pillowy corners give the interface its cozy character: pill-shaped (`full`) primary buttons and music pills, `24px` (`xl`) outer cards and camera viewfinders, and `12px` (`md`) inner photo frames.

```yaml
rounded:
  sm: 6px
  DEFAULT: 12px
  md: 16px
  lg: 20px
  xl: 24px
  2xl: 32px
  full: 9999px
```

## Motion & Micro-interaction

Motion feels like a gentle camera shutter and warm film developing—soft deceleration on entrance, crisp 120ms feedback on shutter taps, and zero jarring bounces.

```yaml
motion:
  shutter-tap:
    duration: 120ms
    delay: 0ms
    timingFunction: ease-out
  surface-enter:
    duration: 280ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
  countdown-pulse:
    duration: 450ms
    delay: 0ms
    timingFunction: cubic-bezier(0.22, 1, 0.36, 1)
```

## Voice & Content Strategy

- **Tone of voice:** Warm, intimate, gently playful, and sincere (e.g., *"A little photobooth, a little closer."*, *"Pose 1 of 4 — A natural smile"*). Never corporate, technical, or overly cutesy.
- **Capitalisation:** Sentence case for headings, buttons, and pose prompts.
- **Terminology:** Use *"your person"* or *"partner"*, *"photo strip"*, *"room code"*, and *"pose"*. Avoid SaaS terms like *"workspace"*, *"dashboard"*, *"export asset"*, or *"session ID"*.
- **Button labels:** Clear, romantic action verbs (*"Start a photobooth"*, *"Join your person"*, *"Save photo strip"*, *"Print keepsake"*).

## Components

Component implementations live as individual HTML sticker sheet files in
`components/`. Each file contains the canonical, styled HTML components with
`<!-- COMPONENT: name -->` comment markers. Read each file before use.

- **Button** → `@components/button.html` — `button-primary`, `button-icon`, `button-with-icon`
- **Card** → `@components/card.html` — `card-elevated`, `card-action`, `card-interactive`, `card-interactive-2`
- **Chip** → `@components/chip.html` — `chip-action`, `chip-input`, `chip-with-icon`
- **Typography** → `@components/typography.html` — `typography-display`, `typography-body`, `typography-label`
