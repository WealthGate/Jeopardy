# Custom Quiz Board (Electron + React + TypeScript)

White-label desktop quiz board game for Windows, macOS, and Linux.

## Legal / Branding

- No official Jeopardy! branding, assets, or fonts are bundled.
- Default in-app terminology uses neutral names: `Quiz Board`, `Clue`, `Response`.
- Hosts can set custom title, colors, labels, and logo.

## Monorepo Layout

- `apps/desktop-electron`: Electron desktop app (main, preload, renderer)
- `packages/shared`: Shared schemas, game rules, import/export utilities
- `scripts/csv-to-pack.ts`: CSV to strict JSON pack converter CLI

## Tech Stack

- Electron + React + TypeScript
- TailwindCSS + Headless UI
- Zustand state store
- Offline JSON persistence via Electron IPC in user data directory
- Optional Prisma/SQLite schema included at `apps/desktop-electron/prisma/schema.prisma`
- Packaging with `electron-builder` (`.exe`, `.dmg`, `.AppImage`, `.deb`)

## Install

```bash
npm install
```

## Run (Dev)

```bash
npm run dev
```

## Build

```bash
npm run build
```

## Package Installers

```bash
npm run dist
```

Installer targets are configured in `apps/desktop-electron/package.json` under `build`.

## CSV Converter CLI

Input CSV headers:

- `question` (required)
- `answer` (required)
- `category` (optional)
- `notes` (optional)
- `media` (optional)

Convert:

```bash
npm run convert:csv -- ./apps/desktop-electron/src/renderer/public/packs/bible-100.csv ./out-pack.json auto
```

Third argument: `auto` or `category` mapping.

## Pack Files

- `apps/desktop-electron/src/renderer/public/packs/bible-classic-pack.json` (strict schema pack)
- `apps/desktop-electron/src/renderer/public/packs/bible-100-flat-pack.json` (flat 100-question pack)
- `apps/desktop-electron/src/renderer/public/packs/bible-100.csv` (source CSV sample)

## Validation and Import

Validation is implemented with Zod in `packages/shared/src/schema.ts`:

- strict full-round pack schema
- flat question pack schema for mapping wizard flow
- friendly field-level errors via `formatZodError`

## Gameplay Highlights Implemented

- Host, display, and buzzer modes
- Round 1 / Round 2 / Final round flow
- Daily Double hidden tiles and wager constraints
- Configurable buzz window
- Correct/incorrect/no-answer scoring
- Final wagers + responses + reveal scoring
- Strict question-form toggle
- Auto-save and resume saved games
- Theme editor + high-contrast mode + logo upload
- Terminology overrides (`Clue`, `Response`, etc.)
- Import JSON/CSV, export JSON
- Clue editing + clue swap/move editor
- Keyboard shortcuts: `Space`, `1..6`, `C`, `I`, `N`, `Esc`

## Storage

Saved games and theme settings are stored under Electron `userData` path in:

- `custom-quiz-board/saves/*.json`
- `custom-quiz-board/settings/theme.json`

## Security Notes

- Imported content is parsed as data only.
- Markdown clue rendering is sanitized with DOMPurify before display.
- No imported HTML is executed.

## Acceptance Checklist Mapping

- New game -> board -> reveal -> buzz -> scoring -> tile disable: implemented
- Daily Double wager modal + constraints + selecting team only: implemented
- Final round secret wagers + reveal + scoring: implemented
- Theme persistence and logo upload: implemented
- Import/export + field-level validation messages: implemented

### Youth Night Mode Acceptance

- YouthNightMode ON: scoreboard strip stays visible with active team highlight and animated score updates.
- Hype settings: host can set Hype Level, Sound Pack, Volume, Mute All, and toggle Reduced Motion.
- Bonus round: Scripture Bonus Round can run with buzz controls, grace hint, scoring, and skip.
- Lightning round: timer, rapid question flow, scoring, and pass/next controls are available.
- Host tools: freeze/unfreeze timers, hype trigger, team shoutout overlay, and spotlight verse list.

## Known Gaps

- Optional Prisma persistence is scaffolded but not wired as active storage backend yet.
- Sound cues use generated tones (Web Audio) instead of bundled audio files.
- Clue editor currently supports text edits and swap/move (not full drag-and-drop UI).
