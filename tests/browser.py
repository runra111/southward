"""Main flow in a real browser at 1440 and 390 px. python tests/browser.py [base url]"""
import json, sys
from playwright.sync_api import sync_playwright
BASE = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8101/site/"
n = 0
def ok(c, name):
    global n; n += 1; print(("ok   " if c else "FAIL ") + name)
    if not c: sys.exit(1)
with sync_playwright() as p:
    b = p.chromium.launch(channel="msedge", args=["--use-angle=d3d11", "--ignore-gpu-blocklist"])
    for w, h in ((1440, 900), (390, 844)):
        for mode in ("live", "offline", "nowebgl"):
            c = b.new_context(viewport=dict(width=w, height=h), reduced_motion="reduce" if mode == "nowebgl" else "no-preference"); g = c.new_page(); err = []
            g.on("pageerror", lambda e: err.append(str(e))); g.on("console", lambda m: err.append(m.text) if m.type == "error" and "services.swpc" not in m.text and "ERR_FAILED" not in m.text else None)
            if mode == "offline": g.route("**/services.swpc.noaa.gov/**", lambda r: r.abort())
            g.goto(BASE + ("?flat" if mode == "nowebgl" else "")); g.wait_for_function("window.southward?.m", timeout=60000); T = f"{w} {mode}: "
            feed = g.inner_text("#feed"); ok("Saved sample" in feed if mode == "offline" else ("Live" in feed or "Saved sample" in feed), T + "feed line says what is shown (" + feed[:48] + ")")
            ok(g.locator("#odds tbody tr").count() == 4 and "undefined" not in g.inner_text("body") and "NaN" not in g.inner_text("body"), T + "odds table complete")
            g.click("text=May 2024"); g.wait_for_function("southward.id==='2024-05'"); ok("Severe storm likely" in g.inner_text("#headline") or "storm" in g.inner_text("#headline"), T + "replay opens at the first strong warning: " + g.inner_text("#headline"))
            ok(any(k in g.inner_text("#after") for k in ("What happened next", "Looking back")), T + "outcome shown"); t0 = g.evaluate("southward.t"); g.focus("#scrub"); g.keyboard.press("ArrowRight"); ok(g.evaluate("southward.t") == t0 + 300, T + "keyboard moves time")
            g.click("#play"); g.wait_for_timeout(700); ok(g.evaluate("southward.t") > t0 + 900, T + "play runs"); g.click("#play")
            a = g.inner_text("#recNote"); g.click("text=Power grid control room"); g.evaluate("ratio.value=6;ratio.dispatchEvent(new Event('input'))"); ok("50 times" in g.inner_text("#ratioV") and "2%" in g.inner_text("#callWhy"), T + "cost slider moves the line")
            ok(g.evaluate("document.documentElement.scrollWidth<=innerWidth"), T + "no horizontal overflow"); ok(g.locator("#skill svg").count() == 1 and g.locator("#strip circle").count() > 20, T + "evidence charts drawn"); ok(not err, T + "no console errors " + str(err[:2])); c.close()
    b.close()
print(n, "checks passed")
