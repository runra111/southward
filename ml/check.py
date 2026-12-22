from data import *
d, known = omni(); kp, hp, dst = indices()
yr = lambda i, w: 1970 + (START + i * w) / 86400 / 365.2425
last = np.flatnonzero(np.isfinite(d["bz"])).max(); print("last OMNI Bz", datetime.fromtimestamp(START + last * STEP, timezone.utc), "last v", datetime.fromtimestamp(START + np.flatnonzero(np.isfinite(d["v"])).max() * STEP, timezone.utc))
for y in range(1998, 2027):
    s = slice((u(y, 1, 1) - START) // STEP, (u(y + 1, 1, 1) - START) // STEP); h = hp[(u(y, 1, 1) - START) // 1800:(u(y + 1, 1, 1) - START) // 1800]
    print(y, "bz %.2f v %.2f shift50 %4.0f min" % (np.isfinite(d["bz"][s]).mean(), np.isfinite(d["v"][s]).mean(), np.nanmedian(d["shift"][s]) / 60), "Hp30 ok %.3f" % np.isfinite(h).mean(), "half hours >=G1..G4", [int((h >= g).sum()) for g in G], "max", np.nanmax(h))
S = storms(hp); p = S[:, 2]; ts0 = START + S[:, 0] * 1800
for nm, m in (("dev", ts0 < u(2023, 1, 1)), ("test", ts0 >= u(2023, 1, 1))):
    print(nm, "storms", m.sum(), [int((p[m] >= g).sum()) for g in G])
a, ka = ace(); s = slice((u(2023, 1, 1) - START) // STEP, (u(2026, 12, 1) - START) // STEP)
print("ACE rt coverage", {k: round(float(np.isfinite(x[s]).mean()), 2) for k, x in a.items()})
for k in ("bz", "v", "n"):
    q = np.isfinite(a[k][s]) & np.isfinite(d[k][s]); print(k, "rt vs omni corr", np.corrcoef(a[k][s][q], d[k][s][q])[0, 1].round(3), "bias", (a[k][s][q] - d[k][s][q]).mean().round(2))
