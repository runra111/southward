"""Screenshots from the running app. python submission/shots.py [base url]"""
import sys
from playwright.sync_api import sync_playwright
B = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8101/site/"
AT = "(t)=>{scrub.value=t;scrub.dispatchEvent(new Event('input'))}"
with sync_playwright() as p:
    b = p.chromium.launch(channel="msedge", args=["--use-angle=d3d11", "--ignore-gpu-blocklist"])
    def shot(name, q, t=None, sel=None, dy=0, js=None):
        g = b.new_page(viewport=dict(width=1440, height=960), device_scale_factor=1.25); g.goto(B + q); g.wait_for_function("window.southward?.m", timeout=60000); g.wait_for_timeout(1200)
        if t: g.evaluate(AT, t)
        if js: g.evaluate(js)
        if sel: g.evaluate("([s,d])=>{document.documentElement.style.scrollBehavior='auto';scrollTo(0,document.querySelector(s).getBoundingClientRect().top+scrollY+d)}", [sel, dy])
        g.wait_for_timeout(1200); g.screenshot(path=f"submission/shots/{name}.png"); g.close()
    shot("1-forecast", "?show=2024-10", 1728573600)
    shot("2-shield-pressed-in", "?show=2024-05", 1715383200)
    shot("3-decision", "?show=2024-10", 1728573600, ".act", -330)
    shot("4-track-record", "?show=2024-10", None, "#record", 20)
    shot("5-live", "?show=live")
    b.close()
