# Devpost submission

**Title:** Southward

**Tagline:** Solar storm odds, and whether you should act on them

**Track:** AI for Social Good

**Short description:** A compact machine-learning model, running in the browser on live NOAA data, forecasts the chance of a geomagnetic storm within 1, 3 and 6 hours and turns it into a decision for farmers, grid operators, radio users and aurora watchers.

## Inspiration
In May 2024 a solar storm knocked satellite guidance off on tractors in the middle of corn planting. A Kansas State University working paper puts the loss in the Midwest between $70 million and $1.7 billion. The wind that caused it had been measured by a spacecraft before it reached Earth. That warning exists for every storm, but it is short, and it is published as raw numbers for specialists. A farmer does not need "Bz minus 25 nanotesla". A farmer needs to know whether to stop the planter.

## What it does
Southward reads NOAA's solar wind feed and answers two questions.

**How likely is a storm?** Twelve probabilities: levels G1 to G4, within 1, 3 and 6 hours. Above the timeline a 3D sheet of iron filings shows the wind that is already measured but has not arrived, red where its field points south, the direction that lets energy in. Earth's magnetic shield, computed from the same data, is pushed in as the storm lands.

**Should I act?** You say how much worse a missed storm is than a needless stop. The app works out the probability at which acting pays, gives a yes or no, and shows how that exact setting did on 62 strong storms from years the model was not trained on, including its misses and false alarms.

Four storms can be replayed with a time slider: June 2024, warned of an hour ahead, and April 2023, May 2024 and October 2024, which began without a warning. The replays use the data as it was broadcast then. If NOAA cannot be reached, the page opens a stored sample and says so.

## How we built it
* **Data.** NASA OMNI solar wind from 1998, NOAA's archived ACE real-time broadcast from 2010, and GFZ's half-hourly Hp30 index as the target.
* **Model.** Three gradient-boosted tree regressors, one per horizon, 46 features. Calibration to probabilities is fitted on solar rotations the trees had not seen. During training some inputs are hidden at random so the model copes with gaps in the live feed.
* **No looking ahead.** Every minute of wind carries the time it became known. Kp and Dst count only after release. The split, competitors and measures were committed before training.
* **In the browser.** The trees are exported to a 570 KB file and run in plain JavaScript. A test checks that the browser and Python give the same forecast.
* **3D.** Written directly in WebGL2, with a flat drawing when WebGL is missing. The shield follows Shue et al. (1998).

Tested on 2023 to 2026 with data as broadcast, the Brier skill score for G1 or more within 3 hours is 0.54, against 0.40 for a published solar-wind formula and 0.31 for assuming that current activity continues. For G3 it is 0.48 against 0.36 and 0.24. For G4 it is 0.39, no better than the formula at 0.40.

## Challenges we ran into
* **Clean data misleads.** The density ACE broadcast runs about 3 particles per cubic centimetre below the corrected science record. A model trained only on the clean record scored lower on real broadcasts, so both are used.
* **Shocks.** A 30-minute average of wind speed made a fast shock seem to arrive late. A 10-minute one did better in cross-validation.
* **A rounding bug.** The browser and Python disagreed by about 2% on one averaged input. The cause was 32-bit running sums on the Python side.
* **Honest scoring.** The two fixes above came after the test years had first been scored. The repository says so and keeps every log. Scores moved by at most 0.01.

## Accomplishments that we're proud of
* 45 of 62 strong storms were warned of by the time they began, with a median of one hour, at 19 false alarms a year. 54 of all 73 false alarms still saw a moderate storm.
* The misses are on the page too: 17 storms began without a warning. Five of those got one late, before the peak. Of the 21 storms that became severe, 8 began without one, May 2024 included. Of the seven strongest, six began without a warning and the seventh was caught only as it began.
* The forecast, the 3D scene and the evidence work without a server, an API key or a JavaScript library.

## What we learned
A forecast is useful only with a decision attached. The same 20% chance means "stop" for someone who loses a field and "carry on" for someone who loses ten minutes. Test data matter as much: this model scores higher on the cleaned science record than on the data that were really broadcast.

## What's next for Southward
* Use solar images to look beyond the hour that the spacecraft gives.
* Local magnetic stations, so that a grid operator sees a regional answer.
* Try the wording and cost settings with farmers and grid operators. No user testing has been done yet.

## Built with
Python, NumPy, scikit-learn, JavaScript, WebGL2, HTML, CSS, NOAA SWPC, NASA OMNI, GFZ Hp30, Playwright, GitHub Pages

## Links
* Live app: https://runra111.github.io/southward/
* Code: https://github.com/runra111/southward
* Video: https://youtu.be/AOquSEkOzvM

## Disclosures
* The project was started and built during the event, from 22 December 2026.
* Code, training pipeline, page, texts and video were produced with Claude Code (Anthropic) under the entrant's direction. No language model runs inside the app.
* Narration: the voice in the video was generated with ElevenLabs (elevenlabs.io).
* Open data, formulas and the font are listed with licences in `docs/SOURCES.md`.
* Southward is not an official warning service.
