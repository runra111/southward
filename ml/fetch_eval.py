"""Data used only for testing: the ACE real-time stream as it was broadcast, and NOAA's daily geomagnetic forecasts.

  python ml/fetch_eval.py ace    2023-01-01 .. 2026-12-20, two files per day (SOHO/NASA mirror of SWPC lists)
  python ml/fetch_eval.py noaa   3-day geomagnetic forecast archive (NCEI)
"""
import gzip, re, sys, urllib.error, urllib.request
from concurrent.futures import ThreadPoolExecutor
from datetime import date, timedelta
from pathlib import Path

RAW = Path(__file__).resolve().parent.parent / "data" / "raw"


def get(u):
    for _ in range(4):
        try:
            r = urllib.request.urlopen(urllib.request.Request(u, headers={"Accept-Encoding": "gzip"}), timeout=60)
            b = r.read()
            return gzip.decompress(b) if r.headers.get("Content-Encoding") == "gzip" else b
        except urllib.error.HTTPError as e:
            if e.code == 404:
                return None
        except Exception:
            pass
    return None


def ace(d):
    f = RAW / "ace" / f"{d:%Y%m%d}.gz"
    if f.exists():
        return
    base = f"https://sohoftp.nascom.nasa.gov/sdb/goes/ace/daily/{d:%Y%m%d}_ace_"
    m, p = get(base + "mag_1m.txt"), get(base + "swepam_1m.txt")
    keep = lambda b: b"\n".join(x for x in (b or b"").splitlines() if x[:2] == b"20")
    f.write_bytes(gzip.compress(keep(m) + b"\n=\n" + keep(p)))


if __name__ == "__main__":
    if sys.argv[1] == "ace":
        (RAW / "ace").mkdir(exist_ok=True)
        days = [date(2023, 1, 1) + timedelta(i) for i in range((date(2026, 12, 21) - date(2023, 1, 1)).days)]
        # storms first, so a partial download is still useful
        with ThreadPoolExecutor(4) as ex:
            for i, _ in enumerate(ex.map(ace, days)):
                if i % 100 == 0:
                    print(i, flush=True)
        print("ace complete")
    else:
        (RAW / "noaa").mkdir(exist_ok=True)
        base = "https://www.ngdc.noaa.gov/stp/space-weather/swpc-products/daily_reports/geomag_forecast/"
        jobs = []
        for y in re.findall(r'href="(\d{4})/"', get(base).decode()):
            ix = get(f"{base}{y}/").decode()
            for m in re.findall(r'href="(\d{2})/"', ix):
                jobs += [f"{base}{y}/{m}/{x}" for x in re.findall(r'href="([^"]+\.txt)"', get(f"{base}{y}/{m}/").decode())]
            jobs += [f"{base}{y}/{x}" for x in re.findall(r'href="([^"]+\.txt)"', ix)]
        print(len(jobs), "files", jobs[:1], jobs[-1:], flush=True)

        def one(u):
            f = RAW / "noaa" / u.rsplit("/", 1)[1]
            if not f.exists():
                b = get(u)
                if b:
                    f.write_bytes(b)
        with ThreadPoolExecutor(4) as ex:
            list(ex.map(one, jobs))
        print("noaa complete")
