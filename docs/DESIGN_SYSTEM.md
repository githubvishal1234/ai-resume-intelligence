# Design system

The look comes from the logo, a line of a resume that turns into a tick: deep green ground, white
paper, one amber mark (see **The proof mark**). Around it everything is quiet: stone neutrals, one
emerald brand colour, crisp cards with hairline borders. Inside the app the rule is restraint: no
photos, no decorative shapes, no glows; colour marks state (primary action, status, score), not
decoration. The tokens are a Tailwind 4 `@theme` in `frontend/src/styles/index.css`. Token names
are kept from the earlier systems (`bg-surface`, `text-on-surface`, ...), so screens restyle by
changing values, not class names.

## The proof mark
The one thing people should recognise without seeing the logo (`components/brand/Proof.tsx`). A line
under words that ends in the logo's tick means *proven*, a line that stops means *only listed*, a
broken red line means *missing*. A whole requirement can also be *partly met* (one skill of two, too
few years, a lower degree): its line starts whole and then breaks up. It means this everywhere: the dashboard, the scorecard, job search,
tailoring, the lists of jobs and applications, Ananya's replies, both portals, sign-in and the
product page.
- `ProofText` underlines the words themselves, `ProofIcon` is the mark on its own, and `ProofRows`
  sets what is asked for beside the line that proves it. `ProofSheet` is the same on paper.
- Only a line that shows something done carries it. The skills list and the summary only name a
  skill (`proves`), and a requirement met by similar words alone is only partly met (`proofOf`).
- Its amber is the `proof` token (`#d97706` on white, `#fbbf24` on green and in the dark theme) and
  is used for nothing else. The mark is never the only sign:
  each state is also said in words, for screen readers too.
- On the product page the mark also runs down the side of "Follow one line of your resume" and
  turns into the tick at Ananya's heading.

## Foundations
- **Color (light):** stone surfaces (`surface` `#fafaf9`, `surface-container-*` from `#f7f7f5` to
  `#e4e3df`) under white cards, ink text `#0c0f0e`, muted text `#57534e`. The primary is emerald
  `#047857` (5.5:1 with white); `primary-fixed` `#ecfdf5` is its light tint for selected chips
  and pills. The `accent` is amber `#f59e0b`, always with dark `on-accent` text. Each semantic
  status colour has foreground, surface, border and ink variants: success (green), warning
  (amber), critical (red) and info (cyan `#0e7490`, kept apart from the emerald brand).
- **Color (dark):** near-black surfaces (`#0b0d0c` to `#272d29`), text `#f5f5f4`, and a light
  emerald primary `#34d399` with dark `on-primary` text, so buttons and links keep at least 4.5:1.
- **Fixed colors:** `band` (deep emerald `#064e3b`, 9.9:1 with white) and `ink-deep` (`#0c0f0e`)
  do not change with the theme, so white `on-ink` text on them keeps its contrast. The
  product page's first screen, the public footer, the recruiter and employer sign-in pages and the
  Pro plan card use `band`; the "Only here" section uses `ink-deep`. `on-ink-success`
  (`#a7f3d0`) is the fixed mint for emphasis on `ink-deep`; the themed `success-*` tokens turn
  dark in dark mode and fail there.
- **Type:** DM Sans for UI, Sora for display (headings weight 700, tight tracking), JetBrains Mono
  for code-like readouts. Headings are in one colour, on the left, with no small label above them. All fonts are bundled locally through
  Fontsource, so the CSP stays same-origin. Scale tokens: `display-lg`, `headline-lg|md|sm`,
  `body-lg|md|sm`, `label-md|sm`, `code-sm`. Quantitative readouts use `.tnum`.
- **Shape:** controls 6px (`rounded-control`), cards 8px (`rounded-card`), panels 12px
  (`rounded-panel`). Pills are fully rounded.
- **Elevation:** crisp, low shadows (`shadow-level-1..3`) and `shadow-brand` (a 1px shadow and
  top highlight on primary buttons; not a glow). Focus shows a visible emerald ring.
- **Cards:** one card style, the `card` utility in `index.css`: the lowest surface, a 1px
  `hairline` border, `rounded-card`, `shadow-level-1`, and in dark mode a faint white top edge
  (`--card-edge`) so cards read as layers rather than flat fills. Feature illustrations sit on a
  neutral "stage" (`surface-container-low` with a hairline border) instead of coloured fills.
- **Grid:** the `bg-grid` utility draws a faint 32px grid in the current text colour. The
  product-page hero and ink panels use it under a radial mask, often with a blurred emerald glow.
- **Light / dark:** the user chooses System, Light or Dark (Settings > Appearance), and a sun/moon
  button in both headers flips light and dark. The choice is saved in `localStorage` (key
  `theme`). `public/theme.js` sets `<html data-theme="light|dark">` before first paint, so there
  is no flash; it is a separate file because the CSP allows only same-origin scripts.
  `src/lib/theme.ts` keeps it in sync afterwards and follows OS changes while the choice is
  System. Every token is redefined under `:root[data-theme="dark"]`; components need no
  dark-specific classes.
- **Photos:** five Unsplash photos are bundled in `src/assets/images/` (credits in
  `CREDITS.md`), each with an 800px version, and exported from `constants/images.ts` (`PHOTOS`,
  `photoSrcSet`). They are decorative (empty `alt`) and appear on public pages only.
- **Logo:** the "verified line" mark: resume lines on an emerald square whose last line turns into
  an amber tick (`BrandMark.tsx`, `public/favicon.svg`).
- **Motion:** short and functional; nothing loops for decoration. `animate-page` (a page
  fading in, 180ms), `animate-rise` (content arriving, 320ms, 6px), `animate-menu` (menus and
  search results scaling in from their trigger, 140ms), `animate-fade` (a notice appearing),
  `animate-pop` (a changed price or tailoring view), `animate-fill` (bars and scores growing
  in), `animate-progress` (the bar at the top while a route loads), the `skeleton` utility (a
  sweep across loading placeholders), `animate-marquee` (the skills strip on the product page)
  and the `lift` utility (clickable cards answer hover with border and shadow; nothing moves).
  The navigation drawer slides in (`dialog.drawer`). Buttons press in slightly. Scores count up
  through `useCountUp` (in `ScoreRing`); screen readers get the final value. Under
  `prefers-reduced-motion` every animation and transition is off and counts show their final
  value at once.
- **The agents** (`components/tailor/AgentStage.tsx`): named cursors at work on the person's own
  resume. While one is tailored they fill the wait, in the request's real order. When one is saved
  in the quick builder they write it out in its template (about ten seconds at most, and "Get my
  PDF" skips it from the start). While it is being typed, the Writer's cursor marks where the words
  land in the live preview (`components/resume/LivePaper.tsx`), which on a phone has to be opened
  first. They never claim work that isn't done: the Proofreader ticks only the points `bulletTips`
  has nothing to say about. With reduced motion none of this runs.
- **Ananya** (`components/interview/Interviewer.tsx`): the practice interviewer, two clips of a
  generated person (`assets/interviewer/CREDITS.md`), one talking and one listening. She is always
  labelled as AI. What she says also shows as subtitles, word by word with her voice, every answer can be typed, and reduced
  motion shows her portrait instead of the clips. Her own voice (`voice/README.md`) is the one of
  the clip she was made with. Without it the browser speaks, in a voice chosen to match
  her: Indian, and a woman's in her thirties (`FITS` in `lib/speech.ts`). Chrome has the best one.
- **How she talks:** natural comes before exact. Lips drawn to fit every sound were tried and looked
  like a robot's. Instead the talking clip stays one film, played a little slower or faster so that
  her lips rest when her voice does and stop when it stops (`components/interview/footage.ts`). The
  page can't hear a browser's voice, so `lib/phrases.ts` goes by how long each phrase is to say, measured in
  Chrome. The lines that never change were timed one by one (`lib/heard.ts`; time them again when
  they change, at rate 1), and Edge tells which word she is at.
  Steady comes first: the clip keeps a speed for 0.4 seconds at least, never slower than 0.6, because
  following her voice more closely looked as if she was stuck. When a sentence is late she looks on in
  the listening clip. In her own voice each sentence is a recording, whose real pauses are used (`lib/recorded.ts`), and is
  played at one level with its consonants a little stronger (`clarify`), to be easy to follow on small
  speakers.
- **On dark panels:** on the Pro plan card and the Market Map's gap panel, primary buttons turn
  white and secondary ones outlined (child selectors in those components).

## Score thresholds
Scores below 60 are **critical** (red), 60–79 **warning** (amber), and 80 or above
**success** (green). A score is never shown by color alone: the number and a text label
("Needs attention", "Moderate", "Strong") always appear with it.

## Components (`components/ui`)
| Component | Notes |
|---|---|
| `Button` / `ButtonLink` | `primary`, `secondary`, `destructive` and `ghost` variants. `disabledReason` keeps the button focusable and exposes why it is disabled. |
| `Card`, `CardHeader` | The section container |
| `Field`, `Input`, `Textarea` | Label, hint and error wiring through `aria-describedby`. A password `Input` has a show/hide button; it hides again when the form is sent. |
| `Notice` | info / warning / critical / success. Warning and critical use `role="alert"`. |
| `Pill` | Status and keyword tokens (11px; `mono` only for code-like readouts) |
| `ScoreRing`, `ScoreBar` | Accessible gauges (`role="img"` / `role="meter"`). The ring counts up, the bar fills in. |
| `StatTile` | KPI tile |
| `EmptyState`, `ErrorState`, `Skeleton`, `PageLoading` | Data states. `ErrorState` shows the request id. |
| `PageHeader` (`pages/resumes/common`) | The top of every app page: optional back link, title, one line of description, actions on the right, a hairline under it. |
| `AccountMenu` (`components/layout`) | The signed-in user in the header: name, email, Settings, Sign out (with an error if signing out fails). |
| `Tabs` | Roving tabindex, arrow/Home/End keys |
| `ResumePaper` (`components/resume`) | An A4 page preview of a resume in a template. Sizes use container query units, so it scales to any width without JavaScript. It is paper, not UI: white with dark text in both themes. |
| `TemplatePicker` (`components/resume`) | Radio group of templates, each a live `ResumePaper`. Used by the quick builder and Design & Download. |

## Resume templates
There are **83 templates**: 81 resumes and 2 CVs. The PDF templates live in
`backend/app/output/templates.py`; the preview copies their values in
`frontend/src/constants/templates.ts`. When a template is added or changed, update both. Every
template is real, selectable text with title-case standard headings in a fixed reading order (the
ATS check relies on them). The public gallery is `/templates`, filtered by style, layout, photo,
colour, font and header.

Every template sets its own bundled font (EB Garamond, Inter, Lato or Carlito), and the preview loads
the same file the PDF embeds. Titles are bold with the organisation beside them, dates sit at the
right margin, places and dates are grey, and links are clickable.

### The nine originals
| Template | Type | Header | Headings |
|---|---|---|---|
| Engineer | EB Garamond, one page | Centred, large name | Black, ruled, UPPERCASE; experience and projects before skills |
| Graduate | Carlito, one page | Centred | Navy, ruled, UPPERCASE; education and projects first |
| Classic | Sans | Left | Navy, ruled |
| Modern | Sans | Left, large name | Indigo, ruled |
| Executive | Serif | Centred | Navy, ruled |
| Minimal | Sans | Centred, wide margins | Grey, no rule |
| Compact | Sans | Left, tight spacing | Black, no rule |
| Serif | Serif | Left | Black, ruled |
| One Page | Sans, 9.8 pt, 1.2 line height, 11 mm margins | Left | Black, ruled, UPPERCASE |

The two CV templates (Academic CV, Professional CV) lead with education and keep every section.

### Designs in six colours
Each design below comes in navy, teal, burgundy, forest, plum and charcoal (`PALETTES`), so ids
are `<design>-<palette>`, e.g. `banner-teal`. 12 designs × 6 = 72 templates. Every palette keeps
white text above 4.5:1, which a test checks.

| Design | Layout | Header | What sets it apart |
|---|---|---|---|
| Banner | One column | Name and contact on an edge-to-edge colour band | Ruled headings |
| Stripe | One column | Plain, accent stripe down the left edge | Colour headings |
| Ribbon | One column | Plain | Headings on a light tint of the accent |
| Elegant | One column | Centred, serif | Tinted heading ribbons |
| Statement | One column | Serif name on a colour band, centred | Ruled serif headings |
| Split | One column | Name left, contact stacked right | Ruled headings |
| Monogram | One column | Initials in an accent square, serif | Ruled serif headings |
| Ledger | One column | Plain, compact | Skills in a 3-column grid |
| Portrait | One column | Photo beside the name | Ruled headings |
| Sidebar | Sidebar | Name and contact at the top of a solid colour sidebar | Skills and certifications in the sidebar |
| Portfolio | Sidebar | Photo, name and contact in a tinted sidebar | As Sidebar, with dark text |
| Timeline | Timeline | Plain | Roles and education with dates in a gutter beside an accent line |

### Layouts and reading order
- **One column:** sections in `RESUME_ORDER` (or `CV_ORDER`).
- **Sidebar:** the PDF fills the sidebar frame first, then the main column (`SIDEBAR_ORDER`:
  skills, certifications, education, then summary, experience, projects). Extracted text reads
  sidebar then main, and the ATS heading-order check uses that order. Page 2 onward continues
  the main column only. The preview mirrors this with a CSS grid.
- **Timeline:** each role and education entry is a two-cell row, dates then content, so text
  still reads dates, title, bullets.

### ATS labels
| Label | Templates | Meaning |
|---|---|---|
| ATS-safe | All one-column layouts | One column of text; the safest for any screening system |
| ATS-friendly | Sidebar, Portfolio, Timeline | Read in a fixed order, but some older parsers handle columns and tables less well |

`atsLevel()` in `constants/templates.ts` derives the label from the layout. It shows on gallery
cards, and the template picker shows a notice when an ATS-friendly design is chosen. The ATS check
adds a `layout.columns` warning for sidebar and timeline layouts.

### Photos
Portrait and Portfolio show the user's profile photo, which is optional: one photo per account,
uploaded in Settings or inline in the template picker when a photo template is chosen. Uploads are
re-encoded as a 600 px square JPEG with no metadata and drawn round in the PDF. Without a photo the
PDF simply has none; previews show initials instead. The ATS check adds a `photo.included` warning
when a photo is in the PDF.

### Not offered
No skill bars or proficiency ratings: they would show levels a resume doesn't contain.

## Pages with photos
The product page opens with the sample resume held against three jobs (`pages/landing/HeroSheet.tsx`),
not with a photo. Photos appear in two places only:

| Where | Photo |
|---|---|
| Product page, "Only here" tiles | `insights`, `market`, `proofs` |
| Sign in, Forgot / Reset password, Register | `signin`, `register` (split screen, shown from 1024px) |

## Layouts and reading order
- **One column:** sections in `RESUME_ORDER` (or `CV_ORDER`).
- **Sidebar:** the PDF fills the sidebar frame first, then the main column (`SIDEBAR_ORDER`:
  skills, certifications, education, then summary, experience, projects). Extracted text reads
  sidebar then main, and the ATS heading-order check uses that order. Page 2 onward continues
  the main column only. The preview mirrors this with a CSS grid.
- **Timeline:** each role and education entry is a two-cell row, dates then content, so text
  still reads dates, title, bullets.

### ATS labels
| Label | Templates | Meaning |
|---|---|---|
| ATS-safe | All one-column layouts | One column of text; the safest for any screening system |
| ATS-friendly | Sidebar, Portfolio, Timeline | Read in a fixed order, but some older parsers handle columns and tables less well |

`atsLevel()` in `constants/templates.ts` derives the label from the layout. It shows on gallery
cards, and the template picker shows a notice when an ATS-friendly design is chosen. The ATS check
adds a `layout.columns` warning for sidebar and timeline layouts.

### Photos
Portrait and Portfolio show the user's profile photo, which is optional: one photo per account,
uploaded in Settings or inline in the template picker when a photo template is chosen. Uploads are
re-encoded as a 600 px square JPEG with no metadata and drawn round in the PDF. Without a photo the
PDF simply has none; previews show initials instead. The ATS check adds a `photo.included` warning
when a photo is in the PDF.

### Not offered
No skill bars or proficiency ratings: they would show levels a resume doesn't contain.

## Page names
Every page has a name of its own instead of the usual "Resume Builder" or "Job Match". They are plain
phrases that say what the page does, because new users could not place clever ones ("Tailor Room").
They live in `constants/pages.ts`: use `PAGE.tailor`, never the words, so a rename is one line there
and one in the assistant's list (`backend/app/assistant/router.py`, checked by a test).

## Layout
- **≥ 1024px:** a fixed 256px sidebar. The current page is a quiet tint with an emerald icon.
- **< 1024px:** a modal drawer, built on a native `<dialog>`.
- **< 768px:** a bottom tab bar with five destinations. The header search collapses to a button that opens the
  search box across the header.
- The dashboard is a page header with the next step, one "At a glance" panel of four readings,
  the six getting-started steps as a checklist, and the newest open applications.
- Screens that are not built yet appear as disabled navigation items tagged with their phase.
- The header holds the global search (Ctrl/Cmd+K or `/`), the light/dark toggle, notifications
  and the account menu. Public pages use `PublicHeader` with the Builders menu and the same toggle.
