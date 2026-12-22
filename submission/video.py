"""Record submission/video.mp4 from the running app. python submission/video.py [base url]
The page's animation clock is stepped by hand, one step per frame, so motion is even. Captions sit in a strip below the app."""
import base64, io, subprocess, sys
import imageio_ffmpeg
from PIL import Image
from playwright.sync_api import sync_playwright
B = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8101/site/"
FPS, W, H, S = 30, 1600, 800, 1.2
CLOCK = "(()=>{let q=[],now=performance.now();window.requestAnimationFrame=f=>q.push(f);window.cancelAnimationFrame=()=>{};window.tick=ms=>{now+=ms;const r=q;q=[];for(const f of r)f(now)}})()"
SET = "t=>{scrub.step=60;scrub.value=t;scrub.dispatchEvent(new Event('input'))}"
ease = lambda x: x * x * (3 - 2 * x)
out = subprocess.Popen([imageio_ffmpeg.get_ffmpeg_exe(), "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", "1920x1080", "-r", str(FPS), "-i", "-", "-c:v", "libx264", "-preset", "medium", "-crf", "19", "-pix_fmt", "yuv420p", "-movflags", "+faststart", "-threads", "4", "submission/video.mp4"], stdin=subprocess.PIPE)
frames = 0
with sync_playwright() as p:
    b = p.chromium.launch(channel="msedge", args=["--use-angle=d3d11", "--ignore-gpu-blocklist"])
    cp = b.new_page(viewport=dict(width=1920, height=120)); cp.goto(B + "?flat")
    strip = None
    def cap(text):
        global strip
        cp.evaluate("""t=>{document.body.innerHTML='<div id=c></div>';const c=document.getElementById('c');c.style.cssText='position:fixed;inset:0;background:#1a2022;color:#f6f7f4;font:500 36px/1.2 "Instrument Sans";letter-spacing:-.01em;display:flex;align-items:center;padding:0 60px';c.textContent=t}""", text)
        strip = Image.open(io.BytesIO(cp.screenshot())).convert("RGB"); print(round(frames / FPS, 1), text, flush=True)
    def put(im):
        global frames
        f = Image.new("RGB", (1920, 1080)); f.paste(im, (0, 0)); f.paste(strip, (0, 960)); out.stdin.write(f.tobytes()); frames += 1
    def page(q, scale=S):
        g = b.new_page(viewport=dict(width=W, height=H), device_scale_factor=scale); g.add_init_script(CLOCK); g.goto(B + q); g.wait_for_function("window.southward?.m", timeout=60000, polling=100); g.wait_for_timeout(900)
        g.evaluate("document.documentElement.style.scrollBehavior='auto';document.documentElement.style.scrollbarWidth='none';for(let i=0;i<30;i++)tick(33)"); return g, g
    def grab(c): return Image.open(io.BytesIO(c.screenshot(type="jpeg", quality=95))).convert("RGB")
    def run(g, c, sec, fn=None):
        n = int(sec * FPS)
        for i in range(n):
            if fn: fn(ease(i / max(n - 1, 1)), i)
            g.evaluate("tick(33.4)"); put(grab(c))
    def hold(im, sec):
        for _ in range(int(sec * FPS)): put(im)
    def scroll(g, c, sel, dy, sec):
        a = g.evaluate("scrollY"); z = g.evaluate("([s,d])=>document.querySelector(s).getBoundingClientRect().top+scrollY+d", [sel, dy]); run(g, c, sec, lambda x, i: g.evaluate("y=>scrollTo(0,y)", a + (z - a) * x))
    def play(g, a, z): return lambda x, i: g.evaluate(SET, int((a + (z - a) * x) / 60) * 60)

    J = 1719532800                                                                    # 28 June 2024, 00:00 UT
    g, c = page("?show=2024-06"); g.evaluate(SET, J + 8.5 * 3600)
    cap("This is solar wind on its way to Earth, already measured, not here yet."); run(g, c, 5.5, play(g, J + 8.5 * 3600, J + 9.5 * 3600))
    cap("Red means its magnetic field points south. That lets storm energy in."); run(g, c, 6, play(g, J + 9.5 * 3600, J + 10.5 * 3600))
    cap("In May 2024 such a storm disrupted GPS-guided corn planting in the US Midwest."); run(g, c, 5.5)
    cap("The warning is about an hour at best, and it is published as raw numbers."); run(g, c, 5)
    k, kc = page("?show=2024-06", 2.4); k.evaluate(SET, J + 10.5 * 3600); k.evaluate("tick(33)"); k.wait_for_timeout(300); big = grab(kc); k.close()
    def zoom(x, im=None, top=0):
        w = 3840 - (3840 - 1700) * x; h = w / 2; l = 3840 - w; return (im or big).resize((1920, 960), Image.BICUBIC, (l, top * x, l + w, top * x + h))
    cap("Southward turns them into odds: four storm levels, 1, 3 and 6 hours ahead.")
    for i in range(36): put(zoom(ease(i / 35)))
    hold(zoom(1), 4.8)
    for i in range(30): put(zoom(ease(1 - i / 29)))
    cap("Then the real question. Should you act on it?"); scroll(g, c, ".act", 0, 1.6); hold(grab(c), 2.6)
    cap("Say how much worse a missed storm is than a needless stop."); R = "v=>{ratio.value=v;ratio.dispatchEvent(new Event('input'))}"; r0 = g.evaluate("+ratio.value"); top = g.evaluate("+ratio.max")
    seq = list(range(int(r0), -1, -1)) + list(range(0, int(top) + 1)) + list(range(int(top), int(r0) - 1, -1))
    for v in seq: g.evaluate(R, v); hold(grab(c), 0.4)
    cap("At 5 to 1 it pays to act from 20%. This is how that did on 62 strong storms.")
    k, kc = page("?show=2024-06", 2.4); k.evaluate(SET, J + 10.5 * 3600); k.evaluate("scrollTo(0,document.querySelector('.act').getBoundingClientRect().top+scrollY)"); k.wait_for_timeout(400); deal = grab(kc); k.close()
    for i in range(36): put(zoom(ease(i / 35), deal, 210))
    hold(zoom(1, deal, 210), 5)
    for i in range(30): put(zoom(ease(1 - i / 29), deal, 210))
    cap("Each role has its own action and the effects NOAA lists.")
    for t in ("Power grid control room", "HF radio at high latitude", "Watching for aurora"): g.click(f"text={t}"); hold(grab(c), 2)
    g.click("text=Farm on RTK guidance")
    cap("Tested on 2023 to 2026, on data as broadcast. Trained only on earlier years."); scroll(g, c, "#record", 10, 1.4); hold(grab(c), 4.6)
    cap("It beats a published wind formula up to G3. At G4 there is no gain."); hold(grab(c), 5.5)
    cap("17 of 62 strong storms began without a warning. The strongest were the hardest."); scroll(g, c, ".strip", -40, 1.4); hold(grab(c), 6.5); g.close()

    O = 1728518400                                                                    # 10 October 2024, 00:00 UT
    g, c = page("?show=2024-10"); g.evaluate(SET, O + 14.5 * 3600)
    cap("October 2024 is one of those misses. A shock front appears 25 minutes out."); run(g, c, 6.5, play(g, O + 14.9 * 3600, O + 15.45 * 3600))
    cap("Activity jumped in the same half hour. Then the shield is pushed in."); run(g, c, 8, play(g, O + 15.45 * 3600, O + 17.5 * 3600)); run(g, c, 1.5); g.close()

    g, c = page("?show=live"); cap("Live, it reads NOAA's feed in your browser. No server, no key."); run(g, c, 6); g.close()
    a = b.new_page(viewport=dict(width=1920, height=960)); a.goto(B + "?flat"); a.set_content('<body style="margin:0;background:#eceeeb;display:grid;place-items:center;height:960px"><img style="height:940px" src="data:image/png;base64,' + base64.b64encode(open("docs/architecture.png", "rb").read()).decode() + '">'); a.wait_for_timeout(500); im = Image.open(io.BytesIO(a.screenshot())).convert("RGB")
    cap("Three boosted-tree models, 570 KB, trained on NASA and NOAA records since 1998."); hold(im, 6)
    cap("Data: NOAA SWPC, NASA OMNI, GFZ. Code written with Claude Code."); hold(im, 5)
    g, c = page("?show=2024-05"); g.evaluate(SET, 1715383200); cap("Southward. Not an official warning: for safety decisions use NOAA's SWPC."); run(g, c, 6); b.close()
out.stdin.close(); out.wait(); print("seconds", round(frames / FPS, 1))
