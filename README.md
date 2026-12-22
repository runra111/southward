# Southward

**Live page:** https://runra111.github.io/southward/ · **Video:** https://youtu.be/MQ2IsLvj78c

**A solar-storm forecast for the next 1, 3 and 6 hours, and a plain answer to "should I act on it?"**

When a solar storm hits, satellite positioning drifts, HF radio fades and power grids carry stray currents. In May 2024 it disrupted GPS-guided planting across the American Midwest in the middle of corn season. A spacecraft 1.5 million km sunward measures the wind that causes this, half an hour to an hour before it arrives. That warning is short and it is published as raw numbers.

Southward turns those numbers into twelve probabilities, draws the wind that is on its way, and tells you whether acting is worth it at your own cost of being wrong. It runs in the browser on live NOAA data, with no server and no key.

![Southward replaying the storm of 10 October 2024](submission/shots/1-forecast.png)

The name: a storm begins when the magnetic field in the solar wind turns southward and links up with Earth's. Everything red in the app is southward field, or its consequence.

**Not an official warning.** For decisions that affect safety use [NOAA's Space Weather Prediction Center](https://www.swpc.noaa.gov/) or your national service.

## Who it is for
| Person | Decision |
|---|---|
| Farmer on RTK guidance | Keep planting on the guidance line, or stop and check position |
| Power grid control room | Postpone switching and maintenance, watch transformers |
| HF radio user at high latitude | Move traffic to another band or to satellite before the path fades |
| Aurora watcher | Leave the house, or not |

Effects by storm level follow [NOAA's G scale](https://www.spaceweather.gov/noaa-scales-explanation). The cost ratio on the slider is yours; the starting values are examples, not measurements.

## How it works
![Architecture](docs/architecture.png)

1. **Measure.** The page reads NOAA's 1-minute solar wind, Kp and Dst.
2. **Carry forward.** Each minute is moved to the time it reaches Earth. Whatever is already measured but not yet here is genuine knowledge of the future.
3. **Predict.** Three gradient-boosted tree models estimate the peak Hp30 (a half-hourly index like Kp) over 1, 3 and 6 hours from 46 features.
4. **Calibrate.** Each score becomes a probability for G1 to G4, fitted on solar rotations the trees had not seen.
5. **Decide.** Acting pays when the probability is above 1 divided by your cost ratio. Beside the answer stands how that exact setting did on the 62 strong storms of the test years.

The 3D scene is a sheet of iron filings. Outside the shield each filing shows the measured field that will arrive at that distance in time. The shield's edge is computed from wind pressure and field with the formula of Shue et al. (1998), so it moves in as a storm lands. Filings inside are a textbook dipole fitted to that edge, for orientation.

## Results
Trained on 1998 to 2022. Tested on January 2023 to December 2026, 67,368 half-hourly forecasts, on ACE data **as it was broadcast**, with its noise and gaps. Brier skill score: 1 is perfect, 0 equals quoting the long-term average.

| Within 3 hours | Southward (95% interval) | Published wind formula | Current activity continues |
|---|---|---|---|
| G1 or more | **0.54** (0.51 to 0.57) | 0.40 | 0.31 |
| G2 or more | **0.51** (0.46 to 0.55) | 0.36 | 0.27 |
| G3 or more | **0.48** (0.40 to 0.54) | 0.36 | 0.24 |
| G4 or more | 0.39 (0.24 to 0.52) | **0.40** | 0.19 |

Both competitors were calibrated in the same way on the same years. At G4 there is no gain over the formula.

As warnings for G3 or more within 3 hours, acting from 20%:
* 45 of 62 storms were warned of by the time they began, with a median of 1 hour. Seven of the 45 warnings came only as the level was being reached.
* 17 storms began without a warning, among them 8 of the 21 that became severe, **May 2024 included**. Five got a late warning, before the peak. A sudden shock can lift activity in the same half hour it arrives.
* **The strongest storms were the hardest.** Of the seven that reached Hp30 9, six began without a warning and the seventh was caught only as it began.
* 19 false alarms a year. 54 of all 73 still saw G2.

Next to NOAA's archived daily forecast, on 1,159 evenings, for the same three hours (00 to 03 UT) and with the same number of warnings: G1 or more, 61 of 77 cases caught against 40; G2 or more, 14 of 25 against 9. This is a narrow comparison. NOAA's product covers three days, was not built for this window, and its forecasters see eruptions days ahead, which this model cannot.

### How the test was kept honest
The split, inputs, competitors and measures were committed in [docs/PROTOCOL.md](docs/PROTOCOL.md) before the first training run. Whole storms and whole solar rotations stay together in cross-validation. Kp and Dst count only after their release time.

The test years were scored more than once. After the first scoring two things changed: a rounding bug found by the browser test, and a shorter averaging time for wind speed. The second idea came from watching the replay of a test storm; the value was picked on development years only. Scores moved by at most 0.01. All logs are in [docs/logs](docs/logs).

## Limits
* It sees only wind that has reached the spacecraft. For a storm two days out, use NOAA's watch.
* A fast shock leaves about 25 minutes, sometimes less than it takes activity to reach G3.
* The test used archived Kp and Dst; live values are first estimates. Without them skill at 3 hours for G1 drops from 0.54 to 0.53.
* The live feed can come from a different spacecraft than ACE, on which the test was run.
* ACE's broadcast density ran low in some years, so in replays the shield can be drawn slightly too large.
* The index is global. Effects at one field, line or radio path depend on place, local time and equipment.
* It has not been tested with real users yet.

## Run it
```
python tests/serve.py 8101 site      # then open http://127.0.0.1:8101/
```
Any static server works; all paths are relative. `?show=2024-05`, `2024-06`, `2024-10`, `2023-04` or `sample` opens a replay, `?flat` turns WebGL off.

## Deploy it
The app is the folder `site/`. On GitHub Pages either choose the source "GitHub Actions" (the workflow in `.github/workflows/pages.yml` runs the unit tests and publishes `site/`), or choose branch `main`, folder `/ (root)`: the root page then forwards to `site/`.

## Test it
```
npm test                             # Node 20+, no packages: browser forecast equals Python, no use of future data
python tests/serve.py 8101 .         # in another terminal
python tests/browser.py              # needs Playwright and Edge: live, offline and without WebGL, at 1440 and 390 px
```

## Train it again
```
sh ml/fetch.sh && python ml/fetch_eval.py ace && python ml/fetch_eval.py noaa    # about 1.2 GB from NASA, GFZ, NCEI
python ml/train.py cv omni,ace       # settings
python ml/train.py final && python ml/export.py && python ml/evaluate.py && python ml/bundle.py storms
```

## Files
* `site/`: the app, plain JavaScript modules without libraries
* `ml/`: download, training, evaluation, export
* `tests/`: unit and browser tests
* `docs/SOURCES.md`: data, formulas, fonts and their licences

## AI use
The forecast is a machine-learning model trained for this project; no language model runs in the app. The code, training pipeline, page and texts were written with Claude Code (Anthropic) under the direction of Arnur Kuyanov.

## Credits
NOAA SWPC and NCEI; NASA/GSFC Space Physics Data Facility (OMNI); SOHO archive of ACE real-time data; GFZ Helmholtz Centre for Geosciences (Hp30, Kp, CC BY 4.0); WDC for Geomagnetism, Kyoto (Dst). Code: MIT, Arnur Kuyanov, 2026.
