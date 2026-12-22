"""Pack the replay storms (all in the test period) and the offline sample.

  python ml/bundle.py storms | sample
"""
import json, sys, urllib.request
from data import *

SITE = Path(__file__).resolve().parent.parent / "site" / "data"
REPLAYS = [("2024-05", "May 2024", (2024, 5, 10), 12, 54), ("2024-06", "June 2024", (2024, 6, 28), 3, 33), ("2024-10", "October 2024", (2024, 10, 10), 6, 42), ("2023-04", "April 2023", (2023, 4, 23), 6, 36)]


def ints(a, s, lo=-9e9, hi=9e9):
    return [int(round(x * s)) if np.isfinite(x) and lo < x < hi else None for x in a]


def series(arr, w, a, b):
    i, j = (a - START) // w, (b - START) // w
    return dict(t0=START + i * w, dt=w, v=[round(float(x), 3) if np.isfinite(x) else None for x in arr[i:j]])


def storms_():
    ace(); m = dict(np.load(RAW / "ace.npz")); kp, hp, dst = indices(); out = []; ev = json.load(open(SITE / "eval.json"))["storms"]
    for id_, title, d, h0, n in REPLAYS:
        fr = u(*d) + h0 * 3600; to = fr + n * 3600; a, b = fr - 26 * 3600, to + 3600; i, j = (a - ACE0) // 60, (b - ACE0) // 60
        o = dict(title=title, t0=a, **{"from": fr, "to": to}, now=to, v=ints(m["v"][i:j], 10, 150, 3000), n=ints(m["n"][i:j], 10, -1), **{k: ints(m[k][i:j], 10) for k in ("bx", "by", "bz", "bt")},
                 kp=series(kp, 10800, a - 86400 * 2, b), dst=series(dst, 3600, a - 86400 * 2, b), hp=series(hp, 1800, fr, to + 6 * 3600))
        (SITE / f"storm-{id_}.json").write_text(json.dumps(o, separators=(",", ":"))); main = max((s for s in ev if fr <= s["t"] <= to), key=lambda s: s["peak"]); out.append(dict(id=id_, title=title, lead=main["lead"], peak=max(x for x in o["hp"]["v"] if x)))
        print(id_, (SITE / f"storm-{id_}.json").stat().st_size, "Bz min", np.nanmin(m["bz"][i:j]), out[-1]["peak"], "gaps v", round(float(np.isnan(m["v"][i:j]).mean()), 2))
    (SITE / "storms.json").write_text(json.dumps(out))


def sample():
    g = lambda p: json.load(urllib.request.urlopen("https://services.swpc.noaa.gov/products/" + p, timeout=60)); w = g("geospace/propagated-solar-wind.json"); c = {k: i for i, k in enumerate(w[0])}
    T = lambda s: int(datetime.fromisoformat(s.replace("Z", "")).replace(tzinfo=timezone.utc).timestamp()); rows_ = w[1:]; end = T(rows_[-1][c["time_tag"]]) + 60; t0 = end - 66 * 3600; n = 66 * 60
    A = {k: np.full(n, np.nan) for k in ("speed", "density", "bx", "by", "bz", "bt")}
    for r in rows_:
        i = (T(r[c["time_tag"]]) - t0) // 60
        if 0 <= i < n:
            for k in A:
                if r[c[k]] is not None: A[k][i] = float(r[c[k]])
    idx = lambda rows, key, dt: dict(t0=T(rows[0]["time_tag"]), dt=dt, v=[rows_map.get(T(rows[0]["time_tag"]) + i * dt) for rows_map in [{T(r["time_tag"]): float(r[key]) for r in rows}] for i in range((T(rows[-1]["time_tag"]) - T(rows[0]["time_tag"])) // dt + 1)])
    to = end // 300 * 300
    o = dict(title="sample", t0=t0, **{"from": to - 36 * 3600, "to": to}, now=to, v=ints(A["speed"], 10), n=ints(A["density"], 10), bx=ints(A["bx"], 10), by=ints(A["by"], 10), bz=ints(A["bz"], 10), bt=ints(A["bt"], 10), kp=idx(g("noaa-planetary-k-index.json"), "Kp", 10800), dst=idx(g("kyoto-dst.json"), "dst", 3600))
    (SITE / "sample.json").write_text(json.dumps(o, separators=(",", ":"))); print("sample", datetime.fromtimestamp(to, timezone.utc), (SITE / "sample.json").stat().st_size)


if __name__ == "__main__":
    {"storms": storms_, "sample": sample}[sys.argv[1]]()
