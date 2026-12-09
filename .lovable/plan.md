# Premium refresh: Dashboard and Agents page

Keep the Oslr dark theme and mint accent, so it reads as its own product rather than a Bakken copy. Show active agents up front, use richer cards, and add calm, quick motion.

## Dashboard
- **Greeting header**: the date, "Good evening, Steven." and a mint pill on the right showing "N clinicians to review" that links to Agents.
- **Three hero tiles** replace the plain number cards. Each is a deep dark-teal tile with a soft mint glow:
  1. **Talent Search**: a short search box plus 2–3 example prompts. Typing and pressing Enter opens Search.
  2. **Agents**: a stack of real candidate headshots ("+N") and a row reading "N people to review across N agents".
  3. **Projects**: a small orbit of project or candidate faces and a row reading "Open your N projects".
- **Your agents**: a grid of the new agent cards (described below) and an "All agents" button. When there are no agents yet, one "New agent" card shows instead.
- **Your first hire in four steps**: richer cards for new users. Each step gets its own soft tint (mint, teal, sky, amber), a large step number, an icon in a coloured circle and a checkmark when done.
- Recent Searches and Projects stay, with cleaner spacing and lighter dividers.

## Agents page
- **Dark hero panel**: a large "Waiting for you" number with real headshots, a white "Review <top agent>" button, and four small glass tiles for Saved so far, Working, Needs you and Done or paused.
- **Sections** with a heading, a count bubble and a one-line note, for example "Ready for you · New people waiting on your yes or no". Each agent now appears in only one section (fixes the duplicate in your screenshot).
- **New agent card** (shared with the Dashboard): status chip (Ready, Working, Needs you, Goal reached), name, employer logos of saved people, a two-line brief, a large number ("10 people to review" or "25 saved"), stacked headshots, and a goal progress bar ("8 of 25"). The cards sit in a 3–4 column grid, ending with a dashed "New agent" card.

## Motion
- Cards and tiles fade up 8px in a short cascade on first load, about 40ms apart.
- Buttons and cards shrink slightly when pressed. Hover lift and glow only happen with a mouse, never on touch.
- Numbers count up once when the page opens, and progress bars fill once.
- People who turn on reduced motion get simple fades only.
- Animation stays quick (under 250ms) and never runs on keyboard shortcuts.

## Technical details
- New `AgentTile` replaces the list-row `AgentCard` on Dashboard and Agents. `ActiveAgentsStrip` is restyled to use it.
- Headshots and logos come from a light query of each agent's newest candidates (photo and employer logo fields we already store). Nothing triggers a paid lookup.
- Fix `GROUPS` in `Agents.tsx` so each agent belongs to exactly one group, decided in a fixed order.
- Add dashboard/agent tokens to `index.css`: a hero gradient, a glow shadow, step tints, and the ease-out curve cubic-bezier(0.23,1,0.32,1). No hardcoded colours.
- Motion uses CSS transitions and `@starting-style`/animation-delay, with no new library. A small count-up hook respects `prefers-reduced-motion`.
- Files: `Dashboard.tsx`, `Agents.tsx`, `FirstRunGuide.tsx`, `ActiveAgentsStrip.tsx`, new `AgentTile.tsx`, `index.css`.
- Verify the signed-in Dashboard and Agents page with and without agents in the browser, plus mobile width.
