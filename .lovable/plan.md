# Rebuild the signup journey: questions, buildup, reveal, Pro-first plans

## What the new user goes through

One white, high-gloss card in the middle of the screen the whole way, same look on every step, with the real Oslr wordmark (the "Oslr" lettering, never the round icon) at the top. Every step has a Back button. Thin progress bar and step counter on the card.

It is the light twin of the sign-up page you sent: same glossy mint pill button with its soft glow, same floating pill switcher, same rounded glass card with a bright top edge, same input style and headline weight with the key word in mint. Going from sign-up into the questions and plans feels like one product, just switching from black to white.

```text
1  Hi, Steven.  Let's set Oslr up around how you hire.        [Start]
2  (only if we don't know their name) What's your name?
3  What's your role?            tap one: Physician recruiter, In-house talent
                                acquisition, Practice administrator,
                                Physician or department leader, Agency recruiter,
                                Executive or founder, Other (type it)
4  Who are you hiring for?      My own organization | My clients
5  Where do you work?           website or name -> we find the organization and
                                show its logo: "Is this you?"  [Yes] [Change]
6  What do you typically hire?  pick any: Physicians, Surgeons, Advanced practice
                                (NP/PA), Nurses, Nurse leaders, CRNAs, Allied health
7  Want us to help fill these?  their real open doctor and nursing roles, pick one
                                or more.  If none are found: "Which role should we
                                fill first?" (tap a role or type it, plus where)
8  Buildup                      "Building your search for Hand Surgeon in Virginia"
                                calm step-by-step checklist while the two people
                                load in the background:
                                Reading OrthoVirginia's openings
                                Matching specialty and training level
                                Ranking the clinicians who fit
                                -> "Your search is ready"   [Let's see the results]
9  The reveal (aha)             two real clinicians appear with headshot, title,
                                workplace and logo, plus "Your project is set up
                                and waiting inside."  Never an area count.
                                [Unlock your search]
10 Plans                        (see below)
```

Answers collect as small tags at the top of the card (name, role, organization, roles picked) like the Bakken screens. Single-choice steps move forward the moment you tap.

## Plans screen (rebuilt, same white gloss card)

- Back button top-left (returns to the reveal), Sign out small top-right, wordmark on top.
- Headline tied to their answers: "Your Hand Surgeon search is ready. Pick how you want to run it."
- **Pro is pushed first**: selected by default, bigger card, soft mint glow edge and a "Recommended" tag. Starter sits beside it as the smaller, simpler option.
- Plain, readable comparison instead of the current confusing list, one line each:
  - Seats: Pro up to 5, Starter 1
  - Contact credits: Pro 500 per seat each month, Starter 150 each month
  - Agents: Pro 4 per seat, 25 new matches a day; Starter 1, 10 a day
  - Live sync to Sheets, Excel and Slack: both
  - Prices still come live from billing, nothing hardcoded.
- Monthly / Yearly switch kept, smaller.
- The same glossy mint pill button as the sign-up page, normal size, "Start with Pro" (or "Start with Starter"), not the full-width bar.
- One quiet line under it: searches are free, credits only spend on contact details found.
- "Have a code?" stays as a small link (PROTRIAL7 and invite codes keep working).

## What we keep from today

- Company lookup and the two-person preview use the same paid-safe lookups already built (cached, no area counts, daily limits).
- The project for the role they pick is still created so it is waiting once they pay; if they pick several roles, a project is made for each (up to 3).
- Skip still works.

## Saving who they are

Their answers (role, who they hire for, organization and website, what they typically hire, roles picked, location) are saved to their workspace so you can see who is signing up. Only they and their workspace admins can read their own answers.

## Technical details

- New `src/components/brand/OslrWordmark.tsx`: inline wordmark SVG with the mint mark and letters in `currentColor`, so it reads on white and black. Used on onboarding and plans; auth page keeps the same wordmark.
- Rewrite `HiringOnboarding.tsx` as `SignupJourney` holding all steps including `buildup`, `reveal`, `plans`, so Back works across onboarding and plans. Preview request starts when step 7 is answered and the buildup waits for it (minimum ~2.5s so it reads as a moment, reduced-motion respected).
- `ProtectedRoute.tsx`: `access === "choose"` renders the journey; returning users who already answered open at the plans step with Back to their reveal. Default `PlanSelection` becomes `{ plan: "pro", interval: "month" }`. `PaywallChoice` restyled to the same white gloss card for the beta-ended path.
- `PlanPicker.tsx`: new featured layout (Pro first, larger, recommended), comparison rows, same live catalog.
- New white gloss CSS tokens in `index.css` (`.journey-stage`, `.journey-card` with specular top edge and soft layered shadow, `.journey-cta` glossy mint pill, `.journey-chip`), all from theme variables.
- Migration: `signup_answers` table (user_id, company_id, job_role, hiring_for, organization_name, organization_domain, hires_types text[], picked_roles text[], location, created_at/updated_at), RLS own-row read/write plus workspace-admin read, grants per schema rules. Companies `recruiting_roles` filled from what they typically hire.
- Tests: Pro is the default selection; step order and Back path (plans -> reveal -> roles); no step shows an area count.
- Playwright check as a test user through every step on laptop and phone width, including the no-roles-found path and the plans Back button.
- Save memory: plans screen pushes Pro first.
