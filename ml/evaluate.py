"""Score the frozen model on the test period (2023 onward) and write site/data/eval.json. See docs/PROTOCOL.md."""
import json, pickle, re
from sklearn.metrics import roc_auc_score
from train import *

M = pickle.load(open(ROOT / "ml" / "model.pkl", "rb"))
THR = [0.02, 0.05, 0.1, 0.15, 0.2, 0.25, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8]
rng = np.random.default_rng(1)


def predict(X):
    P = np.stack([np.stack([M["links"][h][g].predict_proba(design(M["models"][h].predict(X)))[:, 1] for g in range(4)], 1) for h in range(3)], 1)
    P = np.minimum.accumulate(P, 2)             # falls with level
    return np.maximum.accumulate(P, 1)          # rises with horizon


def without_index(X):
    X = X.copy(); X[:, INDEX_COLS] = np.nan; return X


def boot(fn, blocks, n=300):
    ids = np.unique(blocks); where = [np.flatnonzero(blocks == b) for b in ids]; r = []
    for _ in range(n):
        r.append(fn(np.concatenate([where[i] for i in rng.integers(0, len(ids), len(ids))])))
    return [float(x) for x in np.nanpercentile(r, [2.5, 97.5])]


def events(p, slots, g, H, thr):
    """Storm hits with warning time, and false alarms per year, for one level, horizon and threshold."""
    have = np.full(slots.max() + 200, np.nan); have[slots] = p; al = np.nan_to_num(have, nan=0) >= thr
    S = [s for s in storms(hp, G[g]) if slots[0] <= s[0] <= slots[-1] and np.isfinite(have[int(s[0]) - 2 * H:int(s[0]) + 1]).any()]
    lead = []; late = 0        # late: warned within the hour after the level was reached, and before the storm's peak
    for a, b, _ in S:
        w = al[int(a) - 2 * H:int(a) + 1][::-1]           # newest first; index 0 = issued as the storm half hour begins
        if not w[:3].any():
            lead.append(None); pk = int(a) + int(np.nanargmax(hp[int(a):int(b) + 1])); late += bool(al[int(a) + 1:min(int(a) + 2, pk) + 1].any()); continue
        k = int(np.argmax(w)); 
        while k + 1 < len(w) and w[k + 1]: k += 1
        lead.append(k * 30)
    on = np.flatnonzero(al); false = true = near = 0
    if len(on):
        cut = np.flatnonzero(np.diff(on) > 6); A = np.r_[on[0], on[cut + 1]]; B = np.r_[on[cut], on[-1]]
        for a, b in zip(A, B):
            if np.nanmax(hp[a:b + 2 * H]) >= G[g]: true += 1
            else:
                false += 1; near += bool(np.nanmax(hp[a:b + 2 * H]) >= (G[g - 1] if g else 3.667))
    yrs = len(slots) / 17532; L = [x for x in lead if x is not None]
    return dict(storms=len(S), hit=len(L), late=late, lead=float(np.median(L)) if L else None, false=false, near=near, alarms=false + true, falseYear=round(false / yrs, 1)), S, lead


def noaa(P, slots):
    """NOAA's forecast issued about 22 UT against ours at 22 UT, both for official Kp in 00-03 UT."""
    kpn = lambda s: kp[(s * 1800) // 10800]; pos = {int(s): i for i, s in enumerate(slots)}; rows_ = []
    for f in sorted((RAW / "noaa").glob("*.txt")):
        t = f.read_text(errors="ignore"); d = re.search(r":Issued:\s*(\d{4}) (\w{3}) (\d+) (\d{2})(\d{2})", t); k = re.search(r"00-03UT\s+([\d.]+)", t)
        if not d or not k: continue
        day = datetime.strptime(" ".join(d.groups()[:3]), "%Y %b %d").replace(tzinfo=timezone.utc)
        if int(d[4]) not in (21, 22): continue
        s = int((day.timestamp() + 22 * 3600 - START) // 1800)
        if s in pos and np.isfinite(kpn(s + 4)): rows_.append((float(k[1]), *P[pos[s], 2], kpn(s + 4), kpn(s - 4) if s else 0))
    a = np.array(rows_); out = dict(days=len(a), issued="22 UT", window="00-03 UT")
    for g in (0, 1):
        y = a[:, 5] >= G[g] - 1e-3; z = a[:, 0] >= G[g] - 1e-3; n = int(z.sum()); order = np.sort(a[:, 1 + g])[::-1]; cut = order[max(n - 1, 0)]
        q = a[:, 1 + g] >= cut                              # same number of warnings as NOAA issued
        out["G%d" % (g + 1)] = dict(cases=int(y.sum()), noaaWarnings=n, noaaHits=int((z & y).sum()), ourWarnings=int(q.sum()), ourHits=int((q & y).sum()),
                                    noaaAuc=round(roc_auc_score(y, a[:, 0]), 3), ourAuc=round(roc_auc_score(y, a[:, 1 + g]), 3))
    return out


def main():
    o, ko = omni(); end = START + int(np.flatnonzero(np.isfinite(o["bz"])).max()) * STEP
    D = {"ace": load("ace", TEST_START, u(2026, 12, 19)), "omni": load("omni", TEST_START, end)}
    out = dict(test=dict(start="2023-01-03"), levels=G, horizons=HORIZONS, thresholds=THR, skill={}, table={}, reliability={}); base = M["base"]
    for name, (X, Y, slots) in D.items():
        out["test"][name + "End"] = datetime.fromtimestamp(START + slots[-1] * 1800, timezone.utc).strftime("%Y-%m-%d"); out["test"][name + "Rows"] = len(X)
        P = dict(model=predict(X), noindex=predict(without_index(X)))
        kl = np.nan_to_num(X[:, FEATURES.index("kp_last")], nan=2.0); nw = M["newell"](X)
        P["persistence"] = np.stack([np.stack([M["iso_kp"][h][g].predict(kl) for g in range(4)], 1) for h in range(3)], 1)
        P["newell"] = np.stack([np.stack([M["iso_nw"][h][g].predict(nw) for g in range(4)], 1) for h in range(3)], 1)
        blocks = slots * 1800 // (27 * 86400); sk = {}
        for q, p in P.items():
            sk[q] = []
            for h in range(3):
                for g in range(4):
                    y = (Y[:, h] >= G[g]).astype(float); b0 = brier(base[h][g], y); r = dict(h=HORIZONS[h], g=g + 1, n=int(y.sum()), brier=round(brier(p[:, h, g], y), 5), bss=round(1 - brier(p[:, h, g], y) / b0, 3), auc=round(roc_auc_score(y, p[:, h, g]), 3))
                    if q in ("model", "newell") and name == "ace":
                        r["ci"] = [round(x, 3) for x in boot(lambda i: 1 - brier(p[i, h, g], y[i]) / brier(base[h][g], y[i]), blocks)]
                    if q == "newell" and name == "ace":
                        r["gain"] = [round(x, 3) for x in boot(lambda i: 1 - brier(P["model"][i, h, g], y[i]) / max(brier(p[i, h, g], y[i]), 1e-12), blocks)]
                    sk[q].append(r)
        out["skill"][name] = sk
        print(name, len(X)); [print(f"  {q:12s}", " ".join(f"{r['bss']:6.3f}" for r in v)) for q, v in sk.items()]
        if name == "ace":
            p = P["model"]
            for h in range(3):
                for g in range(4):
                    y = Y[:, h] >= G[g]; e = [0, .02, .05, .1, .2, .3, .4, .5, .6, .7, .8, .9, 1.0001]; b = np.digitize(p[:, h, g], e) - 1
                    out["reliability"][f"{h}{g}"] = [[round(float(p[b == k, h, g].mean()), 4), round(float(y[b == k].mean()), 4), int((b == k).sum())] for k in range(12) if (b == k).sum() >= 20]
                    out["table"][f"{h}{g}"] = [events(p[:, h, g], slots, g, HORIZONS[h], t)[0] for t in THR]
            _, S, lead = events(p[:, 1, 2], slots, 2, 3, 0.2)
            out["storms"] = [dict(t=int(START + s[0] * 1800), peak=round(float(s[2]), 2), lead=l) for s, l in zip(S, lead)]
            out["noaa"] = noaa(p, slots); print(json.dumps(out["noaa"]))
            for g in (0, 2):
                for t in out["table"][f"1{g}"]: print("G%d 3h" % (g + 1), t)
    out["dev"] = M["cv"]
    (ROOT / "site" / "data" / "eval.json").write_text(json.dumps(out, separators=(",", ":")))


if __name__ == "__main__":
    main()
