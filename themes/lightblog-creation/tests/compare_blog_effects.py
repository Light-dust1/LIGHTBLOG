"""Compare the deployed Butterfly canvas effects with the Halo theme in Edge."""
import argparse
from concurrent.futures import ThreadPoolExecutor
from hashlib import sha256
from urllib.parse import urlsplit

from playwright.sync_api import sync_playwright


EFFECTS = {
    "activate-power-mode.min.js",
    "canvas-fluttering-ribbon.min.js",
    "canvas-nest.min.js",
    "canvas-ribbon.min.js",
    "fireworks.min.js",
}
PROBE = """() => {
  const draws = new WeakMap();
  window.canvasDraws = canvas => draws.get(canvas) ?? {};
  for (const method of ['fill', 'stroke', 'fillRect', 'arc']) {
    const draw = CanvasRenderingContext2D.prototype[method];
    CanvasRenderingContext2D.prototype[method] = function (...args) {
      let counts = draws.get(this.canvas);
      if (!counts) draws.set(this.canvas, counts = {});
      counts[method] = (counts[method] ?? 0) + 1;
      return draw.apply(this, args);
    };
  }
}"""
LAYERS = """() => [...document.querySelectorAll('canvas')].map(canvas => {
  const style = getComputedStyle(canvas);
  const effect = canvas.matches('.fireworks') ? 'fireworks'
    : style.zIndex === '999999' ? 'power'
    : style.zIndex !== '-1' ? ''
    : canvas.style.opacity === '0.6' ? 'ribbon' : canvas.style.opacity === '0.7' ? 'nest' : 'flutter';
  if (!effect) return null;
  const box = canvas.getBoundingClientRect();
  canvas.dataset.qaEffect = effect;
  return [effect, [canvas.width, canvas.height, box.width, box.height, style.position,
    style.zIndex, style.opacity, style.pointerEvents, style.animationName, style.animationDuration]];
}).filter(Boolean)"""
ISOLATE_STATIC_RIBBON = """
body > :not(canvas), body > canvas:not([data-qa-effect="ribbon"]) { visibility: hidden !important; }
"""


def measure(url, width, mobile, local):
    with sync_playwright() as host:
        browser = host.chromium.launch(channel="msedge")
        device = host.devices["Pixel 7"] if mobile else {}
        page = browser.new_page(**{**device, "viewport": {"width": width, "height": 860}})
        page.add_init_script(f"({PROBE})()")
        if not mobile:
            # The Windows host advertises its physical touch screen even in a mouse-only context.
            page.add_init_script("Object.defineProperty(Navigator.prototype, 'maxTouchPoints', {get: () => 0})")
        responses = {}

        def record(response):
            filename = urlsplit(response.url).path.rsplit("/", 1)[-1]
            if filename in EFFECTS:
                responses[filename] = response

        errors = []
        page.on("response", record)
        page.on("pageerror", lambda error: errors.append(str(error)))
        response = page.goto(url, wait_until="domcontentloaded", timeout=45000)
        assert response.ok, (url, width, response.status)
        page.wait_for_function("document.querySelector('.fireworks')?.width === innerWidth")
        assert responses.keys() == EFFECTS, (url, responses.keys())
        files = {name: sha256(response.body()).hexdigest() for name, response in responses.items()}
        page.wait_for_function("""() => [...document.querySelectorAll('canvas')].every(canvas =>
          canvas.getAnimations().every(animation => animation.playState !== 'running'))""")
        layers = dict(page.evaluate(LAYERS))
        assert layers.keys() == ({"flutter", "nest", "ribbon", "fireworks"} |
                                 (set() if mobile else {"power"})), (url, layers)
        page.wait_for_function("""() => Object.entries({ribbon: 'fill', flutter: 'fill', nest: 'fillRect'})
          .every(([effect, count]) => window.canvasDraws(document.querySelector(`[data-qa-effect=${effect}]`))[count] > 0)""")

        # A negative z-index canvas can draw into its bitmap while an opaque body hides it.
        shown = page.screenshot(style=ISOLATE_STATIC_RIBBON)
        hidden = page.screenshot(style=ISOLATE_STATIC_RIBBON + 'body > canvas { visibility: hidden !important; }')
        assert shown != hidden, (url, width, "the static ribbon is hidden behind the background")

        page.evaluate("""() => {
          const target = document.createElement('div');
          target.innerHTML = '<a id="qa-link" href="#qa-link">link</a><button id="qa-tap">tap</button>' +
            '<input id="qa-typing" type="text" aria-label="Type to test particles">';
          target.style.cssText = 'position: fixed; top: 90px; left: 10px; z-index: 999999;';
          document.body.append(target);
        }""")
        event = "touchstart" if mobile else "mousedown"
        page.locator("#qa-link").dispatch_event(event, {"clientX": 15, "clientY": 95})
        assert page.evaluate("window.canvasDraws(document.querySelector('.fireworks')).arc ?? 0") == 0
        if mobile:
            page.locator("#qa-tap").tap()
        else:
            page.locator("#qa-tap").click()
        page.wait_for_function("window.canvasDraws(document.querySelector('.fireworks')).arc > 0")
        page.locator("#qa-typing").press_sequentially("Halo")
        assert page.evaluate("[POWERMODE.colorful, POWERMODE.shake, POWERMODE.mobile]") == [True] * 3
        if not mobile:
            page.wait_for_function("window.canvasDraws(document.querySelector('[data-qa-effect=power]')).fillRect > 0")
        if local:
            assert not errors, (url, errors)

        page.set_viewport_size({"width": width + 30, "height": 820})
        page.wait_for_function("""() => ['fireworks', 'flutter', 'nest'].every(effect => {
          const canvas = document.querySelector(`[data-qa-effect=${effect}]`);
          return canvas.clientHeight === innerHeight;
        })""")
        resized = dict(page.evaluate(LAYERS))
        browser.close()
        return files, layers, resized


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("local")
    parser.add_argument("reference")
    args = parser.parse_args()
    for width, mobile in ((1440, False), (390, False), (390, True)):
        with ThreadPoolExecutor(2) as pool:
            original = pool.submit(measure, args.reference, width, mobile, False)
            actual = pool.submit(measure, args.local, width, mobile, True)
            reference, local = original.result(), actual.result()
        assert reference == local, (width, mobile, reference, local)
        print(width, 'touch' if mobile else 'mouse',
              'script hashes, layers, ribbon visibility, particles, and resize matched', flush=True)
