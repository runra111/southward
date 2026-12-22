# Evaluation protocol

Written and committed on 22 December 2026, before the first model was trained. Later changes are listed at the end.

## Question
At an issue time `t` (every 30 minutes), what is the probability that geomagnetic activity reaches storm level G1, G2, G3 or G4 within the next 1, 3 or 6 hours?

## Target
`max Hp30` over `(t, t+H]`, H = 1, 3, 6 h. Hp30 is GFZ's half-hourly, Kp-like index. Levels follow NOAA's convention for Kp: G1 from 4.667 (5-), G2 from 5.667, G3 from 6.667, G4 from 7.667. G5 is not modelled: there are too few cases. Hp30 is faster and noisier than the official 3-hour Kp, so more half hours cross a level than official storm periods.

## Split
| Part | Dates | Use |
|---|---|---|
| Development | 1998-01-01 to 2022-12-31 | Training, choice of settings, probability calibration, all by blocked cross-validation |
| Test | 2023-01-03 to the last OMNI hour with data in December 2026 | Looked at once settings are fixed. Contains May 2024 and October 2024 |

* Cross-validation blocks are whole 27-day solar rotations, dealt to 5 folds. If a storm (Hp30 at 4.667 or more, gaps under 24 h merged) touches a block edge, the entire storm goes to the block where it starts. Rows within 24 h of another fold's block are dropped from training.
* Two empty days separate development from test.
* The model shipped in the app is the one that was tested. It is not refitted on test storms, so replays of 2023 to 2026 storms are out of sample.

## What the model may know at time t
* Solar wind whose observation time at the spacecraft is at most `t - 5 min`. OMNI is stamped by arrival at the bow shock; observation time = arrival - time shift. Wind already measured and still in transit is allowed: it is the physical lead time.
* The last 3-hour Kp whose interval ended at least 30 minutes before `t`; the last hourly Dst whose hour ended at least 30 minutes before `t`.
* Never: Hp30 of any time (the browser cannot read it live), AE, SYM-H, or a later Kp or Dst.

## Test streams
1. OMNI, the cleaned science record.
2. ACE real-time data exactly as NOAA broadcast it (SOHO archive of the daily lists), with its noise, gaps and simple ballistic propagation. **This is the headline result**, because it is closest to live use. Kp and Dst inputs are the archived series, a remaining optimism; the test is repeated with both removed.

## Competitors
* Climatology: development-period frequency.
* Persistence: last known Kp, mapped to probability by isotonic regression on development data.
* Published formula: Newell et al. (2008) Kp from solar-wind coupling and viscous terms, driven by the same known wind, mapped the same way.
* NOAA SWPC 3-day geomagnetic forecast (NCEI archive), same issue time, same target windows, verified against official Kp.

## Measures
Brier score and Brier skill against climatology, reliability, ROC AUC; storm-event hit rate, false alarms per year, false-alarm ratio and median warning time at several probability thresholds. 95% intervals from resampling 27-day blocks.

If the model does not beat a competitor, the app and README say so.

## Changes after this commit
1. 22 December, before any test result was seen: the ACE real-time archive for the development years (2010 onward) was added to the training data. The first data check showed that ACE's broadcast density runs about 3 per cubic centimetre below the science record, so a model trained only on clean data would meet a different input in use. Cross-validation compares training on OMNI, on ACE real-time, and on both, always scored on ACE real-time.

2. 22 December, settings fixed from cross-validation on development data, before the test period was scored: one boosted regression per horizon (250 trees, 48 leaves) predicting the peak Hp30, trained on OMNI and ACE real-time together, then a logistic link per level. Mean Brier skill on ACE real-time, 2010 to 2022: both streams 0.343, ACE only 0.332, OMNI only 0.323, separate classifiers per level 0.325. Logs are in `docs/logs/`.

3. 22 December, AFTER the first scoring of the test period: the test that compares browser and Python features found that Python's running sums were kept in 32 bits, which added rounding noise to averaged features. The sums are now 64-bit and the same model was refitted with the same settings. Nothing was chosen from test results. Both test logs are kept: `docs/logs/test_first_float32.txt` and `docs/logs/test.txt`.

4. 22 December, AFTER the test period had been scored twice (logs kept). Stepping through the May 2024 replay, a test storm, showed that a 30-minute median of wind speed delays the computed arrival of a shock by up to half an hour. Windows of 30, 10 and 5 minutes are therefore compared by cross-validation on development data only (`docs/logs/cv_speed_window.txt`). Rule written before those results: the window with the highest mean Brier skill is used, whatever it does to the test score. The idea came from a test storm, so the test period is no longer completely untouched for this one setting; the scores before the change stay in `docs/logs/test_window30.txt`.

   Result: 30 minutes 0.3425, 10 minutes 0.3469, 5 minutes 0.3464. Chosen: 10 minutes. The model was refitted and scored again.
