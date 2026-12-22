"""Choose settings by blocked cross-validation on 1998-2022, fit the final model, save it with its calibration.

  python ml/train.py cv      compare candidates (development data only)
  python ml/train.py final   fit the chosen candidate, write ml/model.pkl
"""
import json, pickle, sys, time
from sklearn.ensemble import HistGradientBoostingRegressor, HistGradientBoostingClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.isotonic import IsotonicRegression
from data import *

ROOT = Path(__file__).resolve().parent.parent
DEV_END, TEST_START = u(2023, 1, 1), u(2023, 1, 3)
kp, hp, dst = indices()


def folds(slots):
    """27-day rotations, five folds; a storm belongs entirely to the block where it starts."""
    block = slots * 1800 // (27 * 86400)
    for a, b, _ in storms(hp):
        i, j = np.searchsorted(slots, [a - 12, b + 1]); block[i:j] = block[min(i, len(block) - 1)]
    return (block * 2) % 5                      # neighbouring rotations land in different folds


def purge(train, val, slots):
    """Drop training rows closer than 24 h to any validation row."""
    v = slots[val]; k = np.searchsorted(v, slots[train]); lo = v[np.maximum(k - 1, 0)]; hi = v[np.minimum(k, len(v) - 1)]
    return train & np.isin(slots, slots[train][np.minimum(np.abs(slots[train] - lo), np.abs(hi - slots[train])) > 48])


def load(name, s0, s1):
    d, known = omni() if name == "omni" else ace()
    slots = np.arange((s0 - START) // 1800, (s1 - START) // 1800)
    X = table(d, known, kp, dst, slots); Y = targets(hp, slots)
    ok = np.isfinite(Y).all(1) & (np.isfinite(X[:, FEATURES.index("bz_1h")]) | np.isfinite(X[:, FEATURES.index("t_bz")]))
    return X[ok], Y[ok], slots[ok]


def mask(X, rng, p_index=0.15, p_plasma=0.05):
    """Training rows sometimes lose the index inputs or the plasma inputs, as happens in live feeds."""
    X = X.copy(); r = rng.random(len(X)); X[np.ix_(r < p_index, INDEX_COLS)] = np.nan
    r = rng.random(len(X)); X[np.ix_(r < p_plasma, PLASMA_COLS)] = np.nan
    return X


def reg(**k):
    return HistGradientBoostingRegressor(**{**dict(learning_rate=0.06, max_iter=250, max_leaf_nodes=24, min_samples_leaf=200, l2_regularization=5.0, early_stopping=False, random_state=0), **k})


def design(score):
    s = np.clip(score, 0, 12)
    return np.column_stack([s, np.maximum(s - 4, 0), np.maximum(s - 6, 0)])


def fit_link(score, y):
    """Map the predicted peak to P(level reached): a logistic curve with two bends, fitted on out-of-fold scores."""
    return LogisticRegression(C=10.0, max_iter=500).fit(design(score), y)


def brier(p, y):
    return float(np.mean((p - y) ** 2))


def cv():
    streams = sys.argv[2].split(",") if len(sys.argv) > 2 else ["omni", "ace"]
    D = {s: load(s, u(1998, 1, 3) if s == "omni" else ACE0 + 2 * 86400, DEV_END) for s in streams}
    F = {s: folds(D[s][2]) for s in D}; rng = np.random.default_rng(0)
    ev = "ace" if "ace" in D else "omni"
    Xe, Ye, se = D[ev]; fe = F[ev]
    cand = {"reg24": dict(), "reg48": dict(max_leaf_nodes=48), "reg24slow": dict(learning_rate=0.03, max_iter=500), "reg12": dict(max_leaf_nodes=12, max_iter=300)}
    sets = {"+".join(streams): streams}
    if len(streams) > 1 and "quick" not in sys.argv:
        sets.update({s: [s] for s in streams})
    out = {}
    for sname, use in sets.items():
        for cname, k in (cand if len(streams) == 1 else {"reg48": cand["reg48"]}).items():
            t = time.time(); score = np.full(Ye.shape, np.nan)
            for f in range(5):
                val = fe == f; Xt, Yt = [], []
                for s in use:
                    X, Y, sl = D[s]; # whole validation periods are removed from every stream
                    vs = se[val]; pos = np.clip(np.searchsorted(vs, sl), 1, len(vs) - 1); near = np.minimum(np.abs(sl - vs[pos - 1]), np.abs(vs[pos] - sl)) <= 48
                    m = ~near & (F[s] != f); Xt.append(X[m]); Yt.append(Y[m])
                Xt = mask(np.concatenate(Xt), rng); Yt = np.concatenate(Yt)
                for h in range(3):
                    score[val, h] = reg(**k).fit(Xt, Yt[:, h]).predict(Xe[val])
            res = []
            for h in range(3):
                for g in range(4):
                    y = (Ye[:, h] >= G[g]).astype(float); p = np.empty(len(y))
                    for f in range(5):
                        m = fe != f; p[~m] = fit_link(score[m, h], y[m]).predict_proba(design(score[~m, h]))[:, 1]
                    res.append(1 - brier(p, y) / brier(y.mean(), y))
            out[f"{sname}|{cname}"] = res
            print(f"{sname:10s} {cname:10s} BSS 1h {np.round(res[:4],3)} 3h {np.round(res[4:8],3)} 6h {np.round(res[8:],3)} mean {np.mean(res):.4f} {time.time()-t:.0f}s", flush=True)
    if "quick" in sys.argv: return
    # direct classifiers, one per level and horizon
    res = []; t = time.time()
    for h in range(3):
        for g in range(4):
            y = (Ye[:, h] >= G[g]).astype(float); p = np.empty(len(y))
            for f in range(5):
                val = fe == f; Xt, yt = [], []
                for s in streams:
                    X, Y, sl = D[s]; vs = se[val]; pos = np.clip(np.searchsorted(vs, sl), 1, len(vs) - 1); near = np.minimum(np.abs(sl - vs[pos - 1]), np.abs(vs[pos] - sl)) <= 48
                    m = ~near & (F[s] != f); Xt.append(X[m]); yt.append(Y[m][:, h] >= G[g])
                c = HistGradientBoostingClassifier(learning_rate=0.05, max_iter=120, max_leaf_nodes=16, min_samples_leaf=200, l2_regularization=10.0, early_stopping=False)
                p[val] = c.fit(mask(np.concatenate(Xt), rng), np.concatenate(yt)).predict_proba(Xe[val])[:, 1]
            res.append(1 - brier(p, y) / brier(y.mean(), y))
    print(f"classifiers BSS 1h {np.round(res[:4],3)} 3h {np.round(res[4:8],3)} 6h {np.round(res[8:],3)} mean {np.mean(res):.4f} {time.time()-t:.0f}s")


def newell_kp(X):
    """Newell et al. (2008) Kp = 0.05 + 2.244e-4 dPhi/dt + 2.844e-6 n^1/2 v^2, on the last hour plus the wind in transit."""
    c = lambda n: X[:, FEATURES.index(n)].astype(float)
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        cpl = np.nanmean(np.stack([c("cpl_1h"), c("t_cpl")]), 0)
    v = np.where(np.isfinite(c("v_1h")), c("v_1h"), 400.0); n = np.where(np.isfinite(c("n_1h")), c("n_1h"), 5.0)
    return 0.05 + 2.244e-4 * np.nan_to_num(cpl, nan=2000.0) + 2.844e-6 * np.sqrt(n) * v ** 2


CHOSEN = dict(max_leaf_nodes=48)                               # set after cross-validation, see docs/PROTOCOL.md


def final():
    D = {"omni": load("omni", u(1998, 1, 3), DEV_END), "ace": load("ace", ACE0 + 2 * 86400, DEV_END)}
    F = {s: folds(D[s][2]) for s in D}; rng = np.random.default_rng(0); score = {s: np.full(D[s][1].shape, np.nan) for s in D}
    for f in range(5):
        Xt, Yt = [], []; vs = np.unique(np.concatenate([D[s][2][F[s] == f] for s in D]))
        for s in D:
            X, Y, sl = D[s]; pos = np.clip(np.searchsorted(vs, sl), 1, len(vs) - 1); near = np.minimum(np.abs(sl - vs[pos - 1]), np.abs(vs[pos] - sl)) <= 48
            m = ~near & (F[s] != f); Xt.append(X[m]); Yt.append(Y[m])
        Xt = mask(np.concatenate(Xt), rng); Yt = np.concatenate(Yt)
        for h in range(3):
            r = reg(**CHOSEN).fit(Xt, Yt[:, h])
            for s in D: score[s][F[s] == f, h] = r.predict(D[s][0][F[s] == f])
        print("fold", f, flush=True)
    Xe, Ye, _ = D["ace"]; fe = F["ace"]; hit = lambda s, h, g: (D[s][1][:, h] >= G[g]).astype(float)
    # which out-of-fold scores should set the percentages: real-time only, or both records (more extreme storms)?
    val = {}
    for name, use in (("ace", ["ace"]), ("both", ["omni", "ace"])):
        val[name] = []
        for h in range(3):
            for g in range(4):
                y = hit("ace", h, g); p = np.empty(len(y))
                for f in range(5):
                    l = fit_link(np.concatenate([score[s][F[s] != f, h] for s in use]), np.concatenate([hit(s, h, g)[F[s] != f] for s in use])); p[fe == f] = l.predict_proba(design(score["ace"][fe == f, h]))[:, 1]
                val[name].append(round(1 - brier(p, y) / brier(y.mean(), y), 3))
        print("link from", name, val[name], round(float(np.mean(val[name])), 4), flush=True)
    best = max(val, key=lambda k: np.mean(val[k])); use = ["ace"] if best == "ace" else ["omni", "ace"]
    nw = newell_kp(Xe); kl = np.nan_to_num(Xe[:, FEATURES.index("kp_last")], nan=2.0); iso = lambda x, y: IsotonicRegression(out_of_bounds="clip").fit(x, y)
    out = dict(links=[[fit_link(np.concatenate([score[s][:, h] for s in use]), np.concatenate([hit(s, h, g) for s in use])) for g in range(4)] for h in range(3)], linkFrom=best, cv=val[best],
               iso_kp=[[iso(kl, hit("ace", h, g)) for g in range(4)] for h in range(3)], iso_nw=[[iso(nw, hit("ace", h, g)) for g in range(4)] for h in range(3)],
               base=[[float(hit("ace", h, g).mean()) for g in range(4)] for h in range(3)], newell=newell_kp)
    X = mask(np.concatenate([D[s][0] for s in D]), rng); Y = np.concatenate([D[s][1] for s in D])
    out["models"] = [reg(**CHOSEN).fit(X, Y[:, h]) for h in range(3)]; out["rows"] = len(X); out["features"] = FEATURES
    pickle.dump(out, open(ROOT / "ml" / "model.pkl", "wb")); print("saved", len(X), "link from", best)


if __name__ == "__main__":
    {"cv": cv, "final": final}[sys.argv[1]]()
