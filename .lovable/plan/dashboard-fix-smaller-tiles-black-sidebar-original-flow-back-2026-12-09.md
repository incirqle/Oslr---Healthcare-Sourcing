# Dashboard fix: smaller tiles, black sidebar, original flow back

Keep the three top tiles (Talent Search, Agents, Projects) at their current width, make them much shorter, and put the page back in its original order. Nothing else gets rebuilt.

## What changes
1. **Black side menu**
   - The side menu changes from navy blue to near-black, so it matches the black-and-green tiles.
   - The selected item keeps its mint marker.
   - Every page uses the same black side menu.
2. **Much shorter top tiles**
   - Each tile drops from roughly 360px tall to roughly 140px, and keeps its current width.
   - Layout is one compact header row (icon, title, subtitle), then one action row underneath.
   - **Talent Search:** only the search box stays. The three example-search pills are removed.
   - **Agents:** a small row of headshots sits on the same line as "4 people to review →".
   - **Projects:** the orbit is removed. The tile shows "Open your 38 projects →" with a short line about the most recent project.
   - The tiles get less padding, smaller corners and a lighter glow.
3. **The page flows again**
   - The greeting becomes a smaller heading, about 30px instead of 48px, and the extra white space at the top is removed.
   - For first-time users, "Start here: Your first hire, in four steps" moves straight under the greeting, above everything else, as it was before.
   - Order for everyone: greeting → (Start here, for new users) → three short tiles → Your agents → Recent Searches and Your Projects.
4. **Smaller agent cards on the Dashboard**
   - Cards get less padding, a smaller number, and a lower minimum height for the "New agent" card.
   - The cards still show status, name, logos, headshots and the goal bar.
5. **Agents page**
   - The new black side menu and shorter card sizing apply here too.
   - The dark summary panel loses height, so it no longer takes over the screen.

## Technical details
- `index.css`: set the `--sidebar-*` tokens to black-neutral values (for example 0 0% 6%) in light and dark, and lower the `.hero-panel` shadow.
- `Dashboard.tsx`:
  - Remove the pills and the orbit.
  - Change the tiles to `p-4 rounded-2xl` with a two-row layout.
  - Move the `FirstRunGuide` block above the tiles.
  - Shrink the heading.
- `AgentTile.tsx`: tighten padding and number size, and lower the NewAgentTile minimum height to about 160px.
- `Agents.tsx`: reduce the hero padding and number size, from text-7xl to text-5xl.
- Check the Dashboard at 1440x1000 and the user's 1142x796 view, and confirm the tiles plus the first agent row fit above the fold.
