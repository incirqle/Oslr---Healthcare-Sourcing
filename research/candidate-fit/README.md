# Candidate fit model: fitted and backtested (2026-12-18)

A fitted model of where physicians take their next job and when, tested against
what they actually did. It replaces hand-set point tables.

## Data

- 12,241 US physician career histories from CrustData `/person/search`, pulled
  2026-12-18 by current title: anesthesiologist, cardiologist, hospitalist,
  orthopedic surgeon, emergency physician, family physician. About 369 credits.
- Raw profiles are personal data and are not in the repo. Re-pull with the same
  filters, save each page as `raw/<specialty>_p<n>.json`.
- Every job and school is coded to a stage (residency, fellowship, medical
  school, college, practice) and a US state. A job's state comes from its
  stated location. Employer headquarters is used only for single-state
  employers; national staffing groups, health systems and the military are
  left unknown.
- Result: 9,561 job changes (3,274 across state lines) and 3,909 first jobs
  after training. First-job stay rate is 44%, matching the December research.

## Model

Score for a candidate against a role in state S:

    P(takes a job in S within 5 years) = P(changes job) x P(next job is in S)

1. **Where** (`model.py`): a conditional logit over the 51 states for each job
   start. Fitted separately for first jobs and for later job changes.
2. **When** (`backtest.py`): a logistic model of whether a practicing physician
   starts with a new employer in the next five years.

### Where: odds multipliers on a state

| Factor | First job after training | Later job change |
|---|---|---|
| Lives or trains there now | 3.4 | 73 |
| Residency there | 8.2 | 1.8 |
| Fellowship there | 5.3 | 1.7 |
| Medical school there | 5.3 | 1.9 |
| College there | 4.3 | 2.1 |
| Worked there before | n/a | 12.8 |
| Borders current state | 2.6 | 3.0 |
| Second training tie in the same state | 0.3 | 0.7 |

Ties do not multiply fully: a second tie in the same state adds less than the
first. High school is listed on too few profiles (205) to estimate.

Under stricter definitions (stated locations only; previous job ended before
the new one began; interstate moves only) "worked there before" stays 9x to
13x and training ties stay 1.6x to 3x. See `robust.py`.

### When: what raises the chance of a job change

Early career is the main signal: under three years since training, then three
to five years. Emergency physicians and hospitalists move more; orthopedic
surgeons less. Being in a first position adds nothing once career length is
known. Discrimination is modest (AUC 0.65 to 0.67).

## Backtest

Everyone is scored as of January 2021 using only events before 2021. The
outcome is a new employer in the state between 2021 and 2025. Repeated at 2019.

Job starts per 100 candidates over five years:

| Candidate relative to the role's state | 2021 | 2019 |
|---|---|---|
| In state | 22.0 | 25.1 |
| Out of state, worked there before | 8.4 | 8.2 |
| Out of state, any tie | 5.4 | 6.2 |
| Out of state, no tie | 0.35 | 0.40 |

Real job starts found in the top N per state, summed over 51 states:

| Top N | Current location only | Plus timing | Full model |
|---|---|---|---|
| 10 (2021) | 85 | 165 | 178 |
| 50 (2021) | 410 | 579 | 631 |
| 100 (2021) | 727 | 895 | 999 |
| 10 (2019) | 101 | 164 | 186 |
| 50 (2019) | 481 | 613 | 664 |

About 17% to 19% of the full model's top 50 are out-of-state candidates.

## Limits

- Physicians in six specialties only. Nurses, NPs and CRNAs are not fitted.
- A "job start" is a new employer appearing on a profile. It is not a reply to
  outreach or an accepted offer.
- State level only. A move across a nearby state line counts as leaving.
- The sample is people with profiles, pulled by 2026 title. It is not a random
  draw of US physicians.
- Predicted probabilities above about 0.3 run high (0.70 predicted against
  0.57 observed) and need recalibration before being shown as numbers.
- Hometown is not in the model.

## Rerun

    python3 code/parse.py raw people.jsonl
    python3 code/build.py people.jsonl
    python3 code/model.py
    python3 code/backtest.py
    python3 code/robust.py

Needs numpy, scipy and scikit-learn.
