"""Reference values from the Python pipeline for tests/core.test.mjs. Needs the raw archive and ml/model.pkl."""
import json, pickle, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "ml"))
from train import *          # the saved model refers to newell_kp in this module
from evaluate import *
a, known = ace(); out = []
for id_, when in (("2024-05", (2024, 5, 10, 17, 30)), ("2024-05", (2024, 5, 11, 3, 0)), ("2024-10", (2024, 10, 10, 15, 0)), ("2023-04", (2023, 4, 23, 18, 0)), ("2023-04", (2023, 4, 24, 9, 30))):
    ts = u(*when[:3]) + when[3] * 3600 + when[4] * 60; slots = np.array([(ts - START) // 1800]); X = table(a, known, kp, dst, slots)
    out.append(dict(storm=id_, t=ts, features={f: None if not np.isfinite(v) else float(v) for f, v in zip(FEATURES, X[0])}, scores=[float(m.predict(X)[0]) for m in M["models"]], P=predict(X)[0].tolist()))
Path(__file__).with_name("fixture.json").write_text(json.dumps(out)); print(len(out), "cases")
