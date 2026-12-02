"""Exercise the About panel with real JVM collector output served over local HTTP."""
import argparse
import json
import re
import subprocess
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Thread

from playwright.sync_api import expect, sync_playwright


class StatusFiles(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def verify(url, pid, java):
    collector = Path(__file__).resolve().parents[1] / "tools" / "ServerStatusSnapshot.java"
    with TemporaryDirectory() as temp, ThreadingHTTPServer(("127.0.0.1", 0), partial(StatusFiles, directory=temp)) as files:
        output = Path(temp) / "status.json"
        subprocess.run([java, str(collector), str(pid), str(output)], check=True, timeout=30)
        snapshot = json.loads(output.read_text(encoding="utf-8"))
        assert snapshot["status"] == "online" and snapshot["cpuCores"] > 0 and snapshot["uptimeSecs"] >= 0
        assert 0 <= snapshot["memory"]["usedRatio"] <= 1
        thread = Thread(target=files.serve_forever, daemon=True)
        thread.start()
        try:
            with sync_playwright() as host:
                browser = host.chromium.launch(channel="msedge")
                for width in (390, 1440):
                    page = browser.new_page(viewport={"width": width, "height": 860})
                    requests = []
                    errors = []
                    page.on("pageerror", lambda exc: errors.append(str(exc)))

                    def bind(route):
                        response = route.fetch()
                        markup, changes = re.subn(r"(data-server-panel)(?:\s+data-endpoint=\"[^\"]*\")?",
                                                  r'\1 data-endpoint="/qa-collector-status"', response.text(), count=1)
                        assert changes == 1
                        route.fulfill(response=response, body=markup)

                    def status(route):
                        requests.append(route.request.url)
                        if len(requests) == 2:
                            route.fulfill(json={"status": "online", "cpuPercent": 109, "memory": []})
                        else:
                            response = route.fetch(url=f"http://127.0.0.1:{files.server_port}/status.json")
                            route.fulfill(response=response)

                    page.route(url, bind)
                    page.route("**/qa-collector-status", status)
                    page.clock.install()
                    page.goto(url, wait_until="domcontentloaded")
                    panel = page.locator(".server-info-panel")
                    cards = panel.locator(".server-hud-card")
                    expect(cards).to_have_count(4)
                    cpu = f'{snapshot["cpuPercent"]:.1f}%' if "cpuPercent" in snapshot else "—"
                    expect(cards.nth(0).locator(".server-hud-primary")).to_have_text(cpu)
                    expect(cards.nth(2).locator(".server-hud-primary")).to_have_text(snapshot["uptime"])
                    expect(cards.nth(3).locator(".server-hud-secondary")).to_have_text(snapshot["runtime"])
                    page.clock.fast_forward(10001)
                    expect(panel.get_by_text("服务器状态数据格式无效", exact=False)).to_be_visible()
                    expect(cards.nth(0).locator(".server-hud-primary")).to_have_text(cpu)
                    page.clock.fast_forward(10001)
                    expect(panel.get_by_text("服务器状态数据格式无效", exact=False)).to_have_count(0)
                    assert len(requests) == 3 and not errors, (requests, errors)
                    page.close()
                    print(width, "live JVM snapshot, malformed refresh and recovery passed", flush=True)
                browser.close()
        finally:
            files.shutdown()
            thread.join(timeout=5)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("local", help="URL of an About preview on the local Halo instance")
    parser.add_argument("pid", type=int, help="PID of that Halo JVM")
    parser.add_argument("--java", default="java")
    args = parser.parse_args()
    verify(args.local, args.pid, args.java)
