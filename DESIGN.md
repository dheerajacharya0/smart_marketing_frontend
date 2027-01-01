---
name: Converszio
description: Friendly for a first-time shop owner, precise enough for a team that lives in it all day.
colors:
  calm-blue: "hsl(214 62% 47%)"
  calm-blue-deep: "hsl(216 66% 38%)"
  calm-blue-wash: "hsl(214 66% 95%)"
  whatsapp-green: "hsl(142 52% 40%)"
  whatsapp-green-deep: "hsl(168 42% 24%)"
  misty-ground: "hsl(208 42% 98%)"
  card-white: "hsl(210 40% 99%)"
  raised-white: "hsl(0 0% 100%)"
  quiet-fill: "hsl(212 28% 95%)"
  navy-ink: "hsl(217 35% 15%)"
  navy-ink-soft: "hsl(217 18% 34%)"
  slate-hint: "hsl(216 14% 44.5%)"
  hairline: "hsl(214 28% 94%)"
  border: "hsl(214 24% 89%)"
  success: "hsl(152 40% 34%)"
  warning: "hsl(36 62% 35%)"
  destructive: "hsl(358 55% 50%)"
  info: "hsl(205 60% 44%)"
  landing-royal-blue: "#2563eb"
  landing-royal-blue-deep: "#1d4ed8"
  landing-teal: "#0f766e"
  landing-ink: "#0d0f14"
  landing-canvas: "#ffffff"
  landing-card: "#f3f6fb"
typography:
  display:
    fontFamily: "Plus Jakarta Sans, Inter, ui-sans-serif, system-ui, sans-serif"
    fontSize: "clamp(1.75rem, 1.4vw + 1.45rem, 2.125rem)"
    fontWeight: 600
    lineHeight: 1.2
    letterSpacing: "-0.022em"
  title:
    fontFamily: "Plus Jakarta Sans, Inter, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.0625rem"
    fontWeight: 600
    lineHeight: 1.25
    letterSpacing: "-0.014em"
  body:
    fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.9375rem"
    fontWeight: 400
    lineHeight: 1.6
    letterSpacing: "-0.006em"
  body-small:
    fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.8125rem"
    fontWeight: 400
    lineHeight: 1.5
  label:
    fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 500
    lineHeight: 1.4
    letterSpacing: "0.06em"
  metric:
    fontFamily: "ui-monospace, SF Mono, JetBrains Mono, Menlo, monospace"
    fontSize: "clamp(1.375rem, 0.8vw + 1.2rem, 1.625rem)"
    fontWeight: 600
    letterSpacing: "-0.014em"
    fontFeature: "tnum"
  landing-display:
    fontFamily: "Sora, system-ui, sans-serif"
    fontSize: "clamp(2rem, 4.4vw, 3rem)"
    fontWeight: 700
    lineHeight: 1.1
    letterSpacing: "-0.035em"
  landing-body:
    fontFamily: "Arial, Helvetica Neue, Helvetica, sans-serif"
rounded:
  xs: "0.375rem"
  sm: "0.5rem"
  default: "0.75rem"
  md: "0.875rem"
  lg: "1rem"
  xl: "1.25rem"
  bubble: "1.125rem"
  full: "999px"
spacing:
  "1": "0.25rem"
  "2": "0.5rem"
  "3": "0.75rem"
  "4": "1rem"
  "5": "1.5rem"
  "6": "2rem"
  "7": "3rem"
  "8": "4rem"
components:
  button-primary:
    backgroundColor: "{colors.calm-blue}"
    textColor: "{colors.raised-white}"
    typography: "{typography.body-small}"
    rounded: "{rounded.md}"
    padding: "8px 16px"
    height: "40px"
  button-primary-hover:
    backgroundColor: "{colors.calm-blue-deep}"
  button-soft:
    backgroundColor: "{colors.calm-blue-wash}"
    textColor: "{colors.calm-blue-deep}"
    rounded: "{rounded.md}"
    height: "40px"
  button-destructive:
    backgroundColor: "{colors.destructive}"
    textColor: "{colors.raised-white}"
    rounded: "{rounded.md}"
    height: "40px"
  input:
    textColor: "{colors.navy-ink}"
    rounded: "{rounded.md}"
    padding: "8px 12px"
    height: "40px"
  card:
    backgroundColor: "{colors.card-white}"
    textColor: "{colors.navy-ink}"
    rounded: "{rounded.lg}"
    padding: "24px"
  status-pill:
    rounded: "{rounded.full}"
    padding: "2px 10px"
  chat-bubble:
    textColor: "{colors.navy-ink}"
    rounded: "{rounded.bubble}"
    padding: "8px 12px"
---

# Design System: Converszio

## Overview

**Creative North Star: "The Friendly Control Room"**

The dashboard is a shop counter and a control room at once. Someone who has never seen a dashboard finds the next thing to do in plain words. Someone who watches campaigns and chats all day finds the numbers dense, aligned and steady. The two meet by layering: the simple reading comes first, the detail sits one step behind it.

This is the "Signal" direction from `PROJECT.md`. Surroundings stay calm so that live, sent and failed things stand out. Depth comes from tone, a hairline border and a soft shadow. WhatsApp's own vocabulary (chat bubbles, delivery ticks, the doodle wallpaper) is reused so the product feels like an extension of an app people already trust.

The public landing page has its own look today: white canvas, royal blue and teal, Sora headings. The confirmed direction is to bring the two together later, with the dashboard moving toward the landing's brand look. Until that work is planned, keep each surface on its own tokens.

Values in the frontmatter are the default palette, Calm Blue in light mode. `app/globals.css` is the source of truth for every other palette and for dark mode.

**Key Characteristics:**

- Plain words first, dense detail one step behind
- Calm ground; color and glow mark state
- WhatsApp ticks as the one status language
- Monospaced, aligned numbers
- Ten palettes, each in light and dark, from one set of tokens

## Colors

Cool, misty neutrals with one theme color, plus a green that belongs to WhatsApp.

### Primary

- **WhatsApp Green** (`--whatsapp`): the confirmed main-action color. Today it appears on the inbox send button, unread counts, WhatsApp avatars and a tint on outgoing bubbles.
- **Calm Blue** (`--primary`): what primary buttons use in code today. Also links, focus rings, the active navigation marker and page eyebrows. It changes with the chosen palette.

### Neutral

- **Misty Ground** (`--background`): page background, never a flat pure white.
- **Card White** and **Raised White** (`--card`, `--surface-2`): panels, then anything one step above them.
- **Navy Ink**, **Navy Ink Soft**, **Slate Hint** (`--foreground`, `--foreground-secondary`, `--muted-foreground`): three strengths of text.
- **Hairline** and **Border** (`--border-subtle`, `--border`): panel edges and controls.

### Status

- **Success, Warning, Destructive, Info**: each has a solid, a `-soft` ground and a foreground. Delivery ticks derive from these, so they always match the palette.

### Landing

- **Landing Royal Blue** for actions, **Landing Teal** for text and graphic accents only, **Landing Ink** on **Landing Canvas**. Defined in `app/landing.css`, independent of the dashboard palettes.

### Named Rules

**The Token Rule.** No component names a color, radius, shadow or duration. Everything resolves through the custom properties in `app/globals.css`, or `app/landing.css` on the landing page.

**The One Green Action Rule.** Each view has at most one green main action. Green means this sends, saves or succeeds.

### Known Gaps

- **Primary buttons are not green yet.** The `default` button uses `--primary`. Changing it affects every screen and needs its own planned change.
- **Green needs a readable label first.** White on `--whatsapp` measures 3.52:1 in the default light palette, and 2.43:1 in default dark. Both miss 4.5:1. The green shade or the label color must be settled before it becomes the main button.
- **Green and the landing brand need one decision.** The landing brand guide uses royal blue for main actions. When the two looks come together, decide which color leads on each surface.
- **Hint text is too light in most light palettes.** `--muted-foreground` on `--background` measures 3.77:1 in Calm Blue. Only Aurora and High Contrast reach 4.5:1 in light mode; all dark palettes pass.

## Typography

**Display Font:** Plus Jakarta Sans (with Inter)
**Body Font:** Inter
**Number Font:** the system monospace stack

A quiet pairing: headings have a voice, body copy stays neutral. The landing page uses Sora for headings and Arial for supporting text. All web fonts are self-hosted.

### Hierarchy

- **Display** (600, fluid 28 to 34px, 1.2): page titles, one per screen.
- **Title** (600, 17px): card, dialog and empty-state headings.
- **Body** (400, 15px, 1.6): reading text.
- **Body small** (400, 13px, 1.5): descriptions, table cells, button labels at medium weight.
- **Label** (500, 12px, uppercase, 0.06em): table headers and metric labels only.
- **Metric** (600, fluid 22 to 26px, tabular): headline numbers.

### Named Rules

**The Restraint Rule.** Headings earn attention through weight and spacing, not size.

**The Aligned Number Rule.** Counts, money and metrics use `font-mono tabular-nums`.

**The 16px Field Rule.** Inputs are exactly 16px below the `md` breakpoint, so iOS Safari does not zoom the page on focus.

## Layout

**The frame.** The sidebar, top bar and page title are one deep surface (`--frame`, taken from the palette). Content sits on a light sheet that rises from it with rounded corners. `PageHeader` draws the title band (`.page-band`); figures or a picture that belong to the title go in its `children`. Anything placed on the deep surface goes inside `.on-stage`, which remaps the ordinary tokens to light on deep.

The sidebar becomes a drawer on phones. `/dashboard/chat` is full-bleed with its own scroll regions.

Page padding steps from 16px to 24px to 32px at `md` and `lg` (`responsive-container`). Sections sit 20 to 24px apart. Card grids fill with a 300px minimum (`card-grid`) or 240px (`card-grid-sm`).

`DataTable` turns rows into cards below 768px. Above that, columns drop at 1280px, 1024px and 896px through `hide-on-lg`, `hide-on-md` and `hide-on-sm`. Dialogs become bottom sheets on phones.

**The No Sideways Rule.** The page body never scrolls horizontally. Wide content scrolls inside its own container.

## Elevation & Depth

Depth is tone plus a hairline plus a soft shadow, never a heavier fill. Shadows derive from each palette's `--shadow-color` and `--shadow-strength`, so dark palettes get real depth.

### Shadow Vocabulary

- **Raised** (`--shadow-sm`): everyday cards and panels.
- **Elevated** (`--shadow-md`): the section that leads, sticky bars.
- **Lifted** (`--shadow-lg`): hover on clickable cards, with a 2px rise.
- **Floating** (`--shadow-xl`): dialogs and the command palette, with a 20px blur.

### Named Rules

**The Glow Means State Rule.** `--glow-primary` marks something live, active or selected. It is never decoration.

**The One Stage Rule.** Every screen opens with one title band, and it is the only `.stage` on the screen: a deep surface in the palette's own main hue with white text and nothing drawn behind it. It holds the page title, the main action and the one thing that matters now, never tables or forms. On screens with wide color (P3) the hue gets richer by itself.

**The Blur Is Extra Rule.** Only the glass and float tiers blur, and they fall back to an opaque fill under reduced transparency. No layout may depend on blur.

An intensity setting sits over every palette. **Vivid is the default** and adds stronger ambient washes, a gradient and soft shadow on primary buttons, and gradient page titles. **Calm** is the restrained version. Check both.

## Shapes

Soft and consistent. Small controls use 8px, buttons and fields 14px, cards 16px, floating surfaces 20px. Pills, avatars and badges are fully round.

Chat bubbles use an 18px radius with one tightened corner of about 5px as the tail. Only the last bubble in a run from one sender gets a tail, so the run reads as one block.

## Components

Compose from `components/ui` and the shared primitives rather than hand-writing new ones.

### Buttons

Plain and steady; the press moves the button down 1px.

- **Shape:** 14px radius, 40px tall. Small is 36px, large is 44px.
- **Primary:** palette color with its foreground; deeper on hover. See Known Gaps for the move to green.
- **Other variants:** `soft`, `outline`, `secondary`, `ghost`, `link`, `destructive`.
- **Focus:** 2px ring with a 2px offset. **Disabled:** 50% opacity.
- **Gap:** the default and small sizes are under the 44px touch target set in `PROJECT.md`. Use a larger hit area on phones.

### Inputs

Soft tinted field, hairline border, 14px radius, 40px tall. Focus brings a palette-colored border, ring and faint glow. Errors turn the border and ring destructive through `aria-invalid`.

### Cards

One family with eight variants; the choice of variant creates hierarchy. `default` for everyday panels, `elevated` for the section that leads, `soft` for supporting information, `highlight` for the one thing that matters most, `interactive` when clickable, `analytics` for charts, `glass` for overlays, `minimal` for no chrome.

### Navigation

The page you are on is a solid pill in the sheet's own color, so the menu reads as joined to it (`.sidebar-item.here`). A section's pages are always listed under it by name; never hide a feature behind a section title alone. One name per feature everywhere: Rules, Chatbots, Drip follow-ups, Forms.

### Status Pill

The signature component. A round, tinted pill with a tick and a plain label.

- **Queued:** grey clock. **Sent:** one grey tick. **Delivered:** two grey ticks. **Read:** two blue ticks.
- **Done:** one green tick, for approved, completed or active. **Failed:** red alert. **Paused:** grey pause.

Read and Done are different on purpose: an approved template has not been read by anyone. `components/status-pill.tsx` is newer than the tick list in `PROJECT.md`, which shows read as green.

### Chat Bubbles

Outgoing bubbles are a 16% green tint, not solid green, so long threads stay readable and ticks keep their own color. Incoming bubbles are neutral. A pending bubble fades to 70%; a failed one turns red as a whole.

### Stage

Used by Home, Campaigns, AI assistant and Results. Lightness is fixed, so white text reads well in every palette. Buttons on it use the `stage` (solid) and `stage-outline` variants. High Contrast drops the gradient.

The campaigns page draws its lead campaign as threads running from sent to replied. Each thread is an equal share of the people sent to and falls away at the step they did not reach, so it is a chart, not decoration. Rows below repeat the same shape as a small solid ribbon (`.stream` colors).

Its ask box is the front door to the AI audience builder. An ask box is only for a place where AI really answers.

### Threads

The product's own signature: a line per customer, or per equal share of customers, drawn from real numbers.

- **`components/stream-picture.tsx`**: sent to replied, on Campaigns, Results and the landing hero card.
- **`components/home/waiting-desk.tsx`**: one thread per waiting customer, as long as their reply time.
- **`components/chat/reply-ring.tsx`**: the same reply time as a ring around a customer's initials.
- **`components/thread-list.tsx`**: a vertical thread with knots, for a customer's history, a follow-up series and a chatbot.

**The Real Thread Rule.** One thread picture per screen. It always has the same numbers beside it as text, is `aria-hidden`, and is never drawn from a figure the backend doesn't send. Strands take their width and light from `strand()` and their shadow from `.stream-fibre`.

### Open Lists

Lists are open rows split by hairlines, with no card and no table (`components/open-list.tsx`: `OpenList`, `RowMenu`, `ConfirmDelete`, `BandFigures`). A row shows what the thing does, not its columns:

- **Ads, segments, links, revenue**: `components/bundle.tsx`, a bundle of threads as thick as the number beside it. **Calls**: a line as long as the talk.

`DataTable` is for lists that need selection and paging; pass `listEverywhere` to keep its list look at every width.

### Two-Pane Pages

The inbox's layout, a WhatsApp clone, is the pattern list pages are moving to. Campaigns, Customers, Segments, Templates, Links, Calls, Rules, Chatbots, Drip follow-ups and Forms use it; the rest still use Stage and Open Lists until they are converted. Build new list pages this way.

- **Shell:** `TwoPane` (sets `.wa-look`: device font, WhatsApp sizes, our theme's colors). The list lives in the section's `layout.tsx`, so its scroll, search and filters survive opening an item. Below `lg` one pane shows at a time; an open item covers the phone, without the tab bar.
- **List:** `ListPane` with `ListSearch`, a round add button, `FilterChips`, then `ListRow` (picture, name, time, one plain line, a quieter note). `ListShortcut` leads to things kept apart from the rows, like "Archived".
- **Filters:** the two or three people use most, then one "More" menu. What is picked there appears as a chip with a cross. A filter row never scrolls sideways and never cuts a chip off.
- **Rows:** other things to do with a row sit in `ListRowMenu`; picking several turns rows into checkboxes (`tick`); one button may stand at the row's end (`action`), as WhatsApp has to call back. Long lists bring more with `ListMore`.
- **Nothing open:** `RestPane` says what the place is for and offers a way to begin.
- **A person** opens as WhatsApp's contact info: large picture, name, number, one main button. People inside something else are `PersonRow`s.
- **Open item:** `DetailPane`, `DetailHeader` and flat full-width `DetailSection`s with a gap between them. No cards.
- **A message is a bubble:** what customers receive is drawn as `.chat-bubble-out` on `.chat-thread-ground`, with its time and ticks. Ticks follow a WhatsApp group: two when it reached everyone, blue when everyone read it.
- **An automation is a chat:** `ChatScene` plays what a rule, chatbot or series does. The customer is on the left, we are on the right, and what happens without a message is a centred `SceneNote`.
- **Builders** that need room (chatbot canvas, drip messages) take the whole width: `isWideItem` hides the list, and `DetailHeader alone` keeps the way back on screen.
- **Loading, failed, gone:** `listGate` and `openGate`. A deleted item says so and never offers "Try again".

### Empty States

A soft icon tile, a plain explanation, one clear action and an optional hint. The doodle wallpaper is allowed here, in the inbox, and behind anything drawn as a WhatsApp chat.

## Do's and Don'ts

### Do:

- **Do** use tokens for every color, radius, shadow and duration.
- **Do** show every status through `StatusPill`, with its shape and label as well as its color.
- **Do** use `PageHeader`, `DataTable` and `EmptyState` on list screens.
- **Do** check new work at 360, 768 and 1280px, in light and dark, in Vivid and Calm, and with reduced motion.
- **Do** measure text contrast on the real background and reach at least 4.5:1.
- **Do** keep motion between 140ms and 300ms for interface changes, and stagger no more than 8 items at 30ms each.
- **Do** preserve the approved logo; on dark, place it on its white container.

### Don't:

- **Don't** put more than one green main action on a view.
- **Don't** put white text on `--whatsapp` until its contrast is fixed.
- **Don't** use glow, gradient or the aurora wash behind dense data.
- **Don't** show raw Meta or API values such as `TIER_1K`.
- **Don't** mix landing tokens (`lp-*`) into the dashboard, or dashboard tokens into the landing page, before the two looks are formally brought together.
- **Don't** fill long chat threads with saturated green.
- **Don't** put information behind hover alone.
