"""Read the raw archives into arrays. Cached in data/raw/*.npz."""
import gzip
from datetime import datetime, timezone
from pathlib import Path
import numpy as np
from features import *

RAW = Path(__file__).resolve().parent.parent / "data" / "raw"
u = lambda y, m, d: int(datetime(y, m, d, tzinfo=timezone.utc).timestamp())
START, END = u(1998, 1, 1), u(2027, 1, 1)
ACE0 = u(2010, 12, 1)         # first day of the real-time archive used here
NG = (END - START) // STEP


def omni():
    c = RAW / "omni.npz"
    if not c.exists():
        g = {k: np.full(NG, np.nan, np.float32) for k in ("v", "n", "by", "bz", "bt", "shift")}
        for y in range(1998, 2027):
            a = np.loadtxt(RAW / f"omni5_{y}.asc", usecols=(0, 1, 2, 3, 9, 13, 17, 18, 21, 25), dtype=np.float64)
            i = ((u(y, 1, 1) + (a[:, 1] - 1) * 86400 + a[:, 2] * 3600 + a[:, 3] * 60 - START) // STEP).astype(int)
            for k, col, fill in (("shift", 4, 99999), ("bt", 5, 999), ("by", 6, 9999), ("bz", 7, 9999), ("v", 8, 9999), ("n", 9, 999)):
                x = a[:, col]; g[k][i] = np.where(x >= fill, np.nan, x)
        np.savez_compressed(c, **g)
    d = dict(np.load(c))
    shift = np.where(np.isfinite(d["shift"]), d["shift"], 0) / STEP
    known = np.arange(NG) - shift + LATENCY
    # a value is stamped at the START of its 5-minute average, so it is complete one step later
    return d, known + 1


def indices():
    kp = np.full((END - START) // 10800 + 1, np.nan); hp = np.full((END - START) // 1800 + 1, np.nan); dst = np.full((END - START) // 3600 + 1, np.nan)
    for f, arr, w in ((RAW / "Kp.txt", kp, 10800), (RAW / "Hp30.txt", hp, 1800)):
        a = np.loadtxt(f, usecols=(5, 7)); i = np.rint((a[:, 0] * 86400 + u(1932, 1, 1) - START) / w).astype(int)
        ok = (i >= 0) & (a[:, 1] >= 0); arr[i[ok]] = a[ok, 1]
    for y in range(1998, 2027):
        a = np.loadtxt(RAW / f"omni2_{y}.dat", usecols=(0, 1, 2, 40)); i = ((u(y, 1, 1) + (a[:, 1] - 1) * 86400 + a[:, 2] * 3600 - START) // 3600).astype(int)
        dst[i] = np.where(a[:, 3] >= 99999, np.nan, a[:, 3])
    return kp, hp, dst


def ace():
    """The real-time ACE stream as broadcast, moved to the bow shock with a simple ballistic delay."""
    c = RAW / "ace.npz"
    if not c.exists():
        n1 = (END - ACE0) // 60; m = {k: np.full(n1, np.nan) for k in ("bx", "by", "bz", "bt", "v", "n")}
        for f in sorted((RAW / "ace").glob("*.gz")):
            if f.stem < "20101201": continue
            mag, pl = gzip.decompress(f.read_bytes()).split(b"\n=\n")
            for block, cols in ((mag, dict(bx=7, by=8, bz=9, bt=10)), (pl, dict(n=7, v=8))):
                for ln in block.splitlines():
                    p = ln.split()
                    i = (u(int(p[0]), int(p[1]), int(p[2])) - ACE0) // 60 + int(p[3][:2]) * 60 + int(p[3][2:])
                    if p[6] == b"0":
                        for k, q in cols.items():
                            x = float(p[q]); m[k][i] = x if x > -900 else np.nan
        np.savez_compressed(c, **m)
    return propagate(dict(np.load(c)), ACE0)


DIST_KM = 1.41e6                # L1 to the bow shock nose
WIN = int(__import__('os').environ.get('WIN', 30))       # minutes in the trailing median of speed


def propagate(m, t0):
    """1-minute measurements -> 5-minute arrival grid. Speed is a trailing median, held up to 3 hours."""
    n = len(m["bz"]); v = m["v"].copy(); v[(v < 200) | (v > 3000)] = np.nan
    from numpy.lib.stride_tricks import sliding_window_view
    pad = np.r_[np.full(WIN - 1, np.nan), v]
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        med = np.nanmedian(sliding_window_view(pad, WIN), 1)
    med = np.where(np.isfinite(med), med, np.nan); med = ffill(med, 180); med = np.where(np.isfinite(med), med, 400.0)
    arrive = np.arange(n) + DIST_KM / med / 60                                      # minutes since t0
    g = ((arrive * 60 + t0 - START) // STEP).astype(int); keep = g < NG
    out = {}
    mm = dict(m, v=v)
    # faster wind catches slower wind: in a grid cell keep the samples measured latest
    newest = np.full(NG, -1.0); np.maximum.at(newest, g[keep], np.arange(n)[keep])
    fresh = keep & (np.arange(n) >= np.maximum.accumulate(newest)[np.minimum(g, NG - 1)] - 30)
    for k, x in mm.items():
        ok = fresh & np.isfinite(x)
        s = np.bincount(g[ok], x[ok], NG); c = np.bincount(g[ok], minlength=NG)
        out[k] = np.where(c > 0, s / np.maximum(c, 1), np.nan).astype(np.float32)
    known = np.where(newest >= 0, (newest * 60 + 60 + t0 - START) / STEP + LATENCY, np.arange(NG))
    return out, known


def targets(hp, slot):
    """max Hp30 over the next H hours; slot = index of the half hour that begins at the issue time."""
    return np.stack([np.max(np.stack([hp[slot + k] for k in range(2 * H)], 1), 1) for H in HORIZONS], 1)


def storms(hp, level=G[0], gap=48):
    """Storm events as (first slot, last slot, peak): Hp30 >= level, gaps shorter than 24 h merged."""
    on = np.flatnonzero(np.nan_to_num(hp, nan=-1) >= level)
    cut = np.flatnonzero(np.diff(on) > gap)
    a = np.r_[on[0], on[cut + 1]]; b = np.r_[on[cut], on[-1]]
    return np.array([(i, j, np.nanmax(hp[i:j + 1])) for i, j in zip(a, b)])


def table(stream, known, kp, dst, slots):
    ts = START + slots * 1800; t = slots * 6
    # the sample that starts at t is not complete at t; the latest finished one is t-1
    X = rows(stream, known, t - 1, dict(index_rows(ts, kp, START, dst, START), **clock(ts.astype(float))))
    return X
