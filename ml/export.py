"""Write the trained trees as site/data/model.json + model.bin, and reference rows for the parity test."""
import json, pickle
from train import *

M = pickle.load(open(ROOT / "ml" / "model.pkl", "rb"))
val, right, feat, miss, hz = [], [], [], [], []
for h, m in enumerate(M["models"]):
    starts = []
    for it in m._predictors:
        nd = it[0].nodes; start = len(val); starts.append(start); order = []; pos = {}
        def walk(i):
            pos[i] = len(order); order.append(i)
            if not nd[i]["is_leaf"]: walk(nd[i]["left"]); walk(nd[i]["right"])
        walk(0)
        for i in order:
            n = nd[i]
            if n["is_leaf"]: val.append(n["value"]); right.append(0); feat.append(255); miss.append(0)
            else:
                t = np.float32(n["num_threshold"]); t = np.nextafter(t, np.float32(-np.inf)) if float(t) > n["num_threshold"] else t   # inputs are float32
                val.append(t); right.append(pos[n["right"]]); feat.append(n["feature_idx"]); miss.append(int(n["missing_go_to_left"]))
    links = [[round(float(M["links"][h][g].intercept_[0]), 6), *[round(float(c), 6) for c in M["links"][h][g].coef_[0]]] for g in range(4)]
    hz.append(dict(hours=HORIZONS[h], base=float(np.ravel(m._baseline_prediction)[0]), trees=starts, links=links))
(ROOT / "site/data/model.bin").write_bytes(np.array(val, "<f4").tobytes() + np.array(right, "<u2").tobytes() + np.array(feat, "u1").tobytes() + np.array(miss, "u1").tobytes())
(ROOT / "site/data/model.json").write_text(json.dumps(dict(nodes=len(val), features=FEATURES, rows=M["rows"], horizons=hz), separators=(",", ":")))
print("nodes", len(val), "bytes", (ROOT / "site/data/model.bin").stat().st_size)
