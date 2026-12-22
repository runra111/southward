"""Shared definitions: 5-minute wind grids -> one feature row per issue time.

The same formulas are implemented in site/js/features.js; tests compare the two.
All arrays are on a 5-minute grid of ARRIVAL time at the bow shock. `known_from[i]` is the clock time (in grid
steps) at which sample i has been measured and received, so a sample may be used at step t only if known_from <= t.
"""
import warnings
import numpy as np

STEP = 300                     # seconds
LATENCY = 1                    # one 5-minute step between measurement and availability
AHEAD = 14                     # look at most 70 minutes ahead of the issue time
G = [4.667, 5.667, 6.667, 7.667]
HORIZONS = [1, 3, 6]

FEATURES = [
    "cpl_30m", "cpl_1h", "cpl_3h", "cpl_6h", "cpl_12h", "cpl_24h", "bz_30m", "bz_1h", "bz_3h", "bz_min1h", "bz_min3h",
    "vbs_1h", "vbs_3h", "vbs_6h", "v_1h", "v_rise3h", "v_max24h", "n_1h", "p_1h", "p_max3h", "bt_1h", "bt_max3h", "bt_max12h", "by_abs1h",
    "t_cpl_a", "t_cpl_b", "t_cpl_c", "t_cpl", "t_bz", "t_bzmin", "t_bzlast", "t_p", "t_pmax", "t_v", "t_bt", "t_minutes",
    "kp_last", "kp_prev", "kp_max24h", "dst_last", "dst_drop3h", "dst_min24h",
    "ut_sin", "ut_cos", "doy_sin", "doy_cos",
]
INDEX_COLS = [FEATURES.index(f) for f in FEATURES if f.startswith(("kp_", "dst_"))]
PLASMA_COLS = [FEATURES.index(f) for f in FEATURES if f.split("_")[1 if f.startswith("t_") else 0] in ("cpl", "v", "n", "p", "vbs", "pmax")]


def coupling(v, by, bz):
    """Newell et al. (2007) d(Phi_MP)/dt = v^(4/3) B_T^(2/3) sin^(8/3)(clock/2), v in km/s, B in nT."""
    bt = np.hypot(by, bz)
    s2 = np.where(bt > 0, (1 - bz / np.maximum(bt, 1e-9)) / 2, 0.0)      # sin^2(clock/2)
    return v ** (4 / 3) * bt ** (2 / 3) * np.clip(s2, 0, 1) ** (4 / 3)


def ffill(x, limit):
    i = np.arange(len(x)); last = np.maximum.accumulate(np.where(np.isfinite(x), i, -10**9))
    ok = i - last <= limit
    return np.where(ok, x[np.maximum(last, 0)], np.nan)


def mean_back(x, t, k):
    c = np.r_[0, np.cumsum(np.nan_to_num(x), dtype=np.float64)]; n = np.r_[0, np.cumsum(np.isfinite(x))]     # 32-bit sums over years lose digits
    d = n[t + 1] - n[t + 1 - k]
    return np.where(d * 3 >= k, (c[t + 1] - c[t + 1 - k]) / np.maximum(d, 1), np.nan)   # at least a third present


def ext_back(x, t, k, fn):
    """max or min over the last k samples (van Herk / block recursion through doubling)."""
    bad = -np.inf if fn is np.maximum else np.inf
    y = np.where(np.isfinite(x), x, bad); w = 1
    while w * 2 <= k:
        y = fn(y, np.r_[np.full(w, bad), y[:-w]]); w *= 2
    if w < k:
        s = k - w; y = fn(y, np.r_[np.full(s, bad), y[:-s]])
    r = y[t]
    return np.where(np.isfinite(r), r, np.nan)


def rows(wind, known_from, t, idx):
    """wind: dict v,n,by,bz,bt on the grid; t: issue steps (>= 288); idx: dict of index arrays per issue time."""
    wind = {k: x.astype(np.float64) for k, x in wind.items()}
    v, n = ffill(wind["v"], 36), ffill(wind["n"], 12)
    by, bz, bt = wind["by"], wind["bz"], wind["bt"]
    cpl = coupling(v, by, bz); p = 1.6726e-6 * n * v ** 2; vbs = v * np.maximum(-bz, 0) * 1e-3
    f = {}
    for name, k in (("30m", 6), ("1h", 12), ("3h", 36), ("6h", 72), ("12h", 144), ("24h", 288)):
        f["cpl_" + name] = mean_back(cpl, t, k)
    f.update(bz_30m=mean_back(bz, t, 6), bz_1h=mean_back(bz, t, 12), bz_3h=mean_back(bz, t, 36),
             bz_min1h=ext_back(bz, t, 12, np.minimum), bz_min3h=ext_back(bz, t, 36, np.minimum),
             vbs_1h=mean_back(vbs, t, 12), vbs_3h=mean_back(vbs, t, 36), vbs_6h=mean_back(vbs, t, 72),
             v_1h=mean_back(v, t, 12), v_max24h=ext_back(v, t, 288, np.maximum), n_1h=mean_back(n, t, 12), p_1h=mean_back(p, t, 12),
             p_max3h=ext_back(p, t, 36, np.maximum), bt_1h=mean_back(bt, t, 12), bt_max3h=ext_back(bt, t, 36, np.maximum),
             bt_max12h=ext_back(bt, t, 144, np.maximum), by_abs1h=np.abs(mean_back(by, t, 12)))
    f["v_rise3h"] = f["v_1h"] - mean_back(v, t - 36, 12)
    # ---- measured already, not yet arrived
    k = t[:, None] + np.arange(1, AHEAD + 1)[None, :]
    k = np.minimum(k, len(v) - 1)
    ok = known_from[k] <= t[:, None] + 1          # t is the last finished sample, so the clock reads t + 1
    A = {q: np.where(ok, x[k], np.nan) for q, x in dict(cpl=cpl, bz=bz, p=p, v=v, bt=bt).items()}
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        f.update(t_cpl_a=np.nanmean(A["cpl"][:, :4], 1), t_cpl_b=np.nanmean(A["cpl"][:, 4:8], 1), t_cpl_c=np.nanmean(A["cpl"][:, 8:], 1),
                 t_cpl=np.nanmean(A["cpl"], 1), t_bz=np.nanmean(A["bz"], 1), t_bzmin=np.nanmin(A["bz"], 1), t_p=np.nanmean(A["p"], 1),
                 t_pmax=np.nanmax(A["p"], 1), t_v=np.nanmean(A["v"], 1), t_bt=np.nanmean(A["bt"], 1))
    has = np.isfinite(A["bz"]); last = has.shape[1] - 1 - np.argmax(has[:, ::-1], 1)
    f["t_bzlast"] = np.where(has.any(1), A["bz"][np.arange(len(t)), last], np.nan)
    f["t_minutes"] = np.where(has.any(1), (last + 1) * 5.0, 0.0)
    f.update(idx)
    return np.column_stack([f[name] for name in FEATURES]).astype(np.float32)


def clock(ts):
    """UT hour and day of year terms from unix seconds."""
    day = ts / 86400.0; ut = (day % 1) * 2 * np.pi
    doy = ((ts - 946684800) / 86400.0 % 365.2425) / 365.2425 * 2 * np.pi
    return dict(ut_sin=np.sin(ut), ut_cos=np.cos(ut), doy_sin=np.sin(doy), doy_cos=np.cos(doy))


def index_rows(ts, kp, kp0, dst, dst0):
    """Last published Kp and Dst at each issue time. kp is 3-hourly from kp0, dst hourly from dst0 (unix seconds)."""
    i = (ts - 1800 - kp0) // 10800 - 1; j = (ts - 1800 - dst0) // 3600 - 1
    back = lambda x, i, k: np.stack([x[i - m] for m in range(k)], 1)
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        return dict(kp_last=kp[i], kp_prev=kp[i - 1], kp_max24h=np.nanmax(back(kp, i, 8), 1),
                    dst_last=dst[j], dst_drop3h=dst[j] - dst[j - 3], dst_min24h=np.nanmin(back(dst, j, 24), 1))
