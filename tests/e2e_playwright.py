#!/usr/bin/env python3
"""Playwright E2E smoke tests for WC gần đây (#9) + optional PWA screenshot generator (#8).

Usage:
  python3 tests/e2e_playwright.py               # Run E2E checks
  python3 tests/e2e_playwright.py --screenshots # Also regenerate manifest screenshots
"""
from __future__ import annotations

import functools
import http.server
import os
import pathlib
import socketserver
import sys
import threading

from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
ICONS_DIR = ROOT / "assets" / "icons"


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, fmt: str, *args) -> None:  # noqa: D401
        pass


def start_server() -> tuple[socketserver.TCPServer, int]:
    handler = functools.partial(QuietHandler, directory=str(ROOT))
    httpd = socketserver.TCPServer(("127.0.0.1", 0), handler)
    port = httpd.server_address[1]
    t = threading.Thread(target=httpd.serve_forever, daemon=True)
    t.start()
    return httpd, port


def find_chrome() -> str | None:
    for p in ("/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser"):
        if os.path.exists(p):
            return p
    return None


def main() -> int:
    gen_shots = "--screenshots" in sys.argv
    httpd, port = start_server()
    base_url = f"http://127.0.0.1:{port}/"
    errors: list[str] = []

    try:
        with sync_playwright() as p:
            exe = find_chrome()
            launch_kwargs = {"headless": True}
            if exe:
                launch_kwargs["executable_path"] = exe
            browser = p.chromium.launch(**launch_kwargs)

            # 1. Mobile viewport test
            ctx = browser.new_context(viewport={"width": 540, "height": 960})
            page = ctx.new_page()
            page.on("pageerror", lambda e: errors.append(f"pageerror: {e}"))
            page.goto(base_url, wait_until="domcontentloaded", timeout=15000)
            page.wait_for_selector("#panel-wc", timeout=10000)
            page.wait_for_timeout(800)

            assert page.locator("h1").inner_text().strip() != "", "Header title should not be empty"
            if gen_shots:
                ICONS_DIR.mkdir(parents=True, exist_ok=True)
                page.screenshot(path=str(ICONS_DIR / "screenshot-mobile.png"), full_page=False)
                print("SAVED assets/icons/screenshot-mobile.png")

            def click_nav(name: str) -> None:
                page.locator(f'button[data-nav="{name}"]:visible').first.click()

            # 2. Tab navigation
            click_nav("phrases")
            page.wait_for_selector("#panel-phrases:not([hidden])", timeout=5000)
            phrase_count = page.locator("#phrases-list article.phrase").count()
            assert phrase_count > 0, "Expected phrases to render"
            print(f"PASS  Phrases tab renders ({phrase_count} phrases)")

            # 3. Personal tab: #personal-panel starts collapsed; open it & test accessibility slider persistence
            click_nav("personal")
            page.wait_for_selector("#panel-personal:not([hidden])", timeout=5000)
            assert page.evaluate("document.getElementById('personal-panel').open") is False, "Personal & Settings should start collapsed"
            page.evaluate("document.getElementById('personal-panel').open = true; document.getElementById('pg-display').open = true;")
            page.wait_for_selector('#a11y-font-slider', timeout=5000)
            page.evaluate("""() => {
              const s = document.getElementById('a11y-font-slider');
              s.value = '125';
              s.dispatchEvent(new Event('input', { bubbles: true }));
              s.dispatchEvent(new Event('change', { bubbles: true }));
            }""")
            page.click('button[data-a11y-key="highContrast"]')
            assert page.evaluate("document.documentElement.style.fontSize") == "125%"
            assert page.evaluate("document.documentElement.getAttribute('data-a11y-contrast')") == "high"
            page.reload(wait_until="domcontentloaded")
            page.wait_for_timeout(400)
            assert page.evaluate("document.documentElement.style.fontSize") == "125%"
            assert page.evaluate("document.documentElement.getAttribute('data-a11y-contrast')") == "high"
            assert page.locator("#addr-voice-btn").count() == 1, "Expected voice search button"
            assert page.locator("#cam-auto-toggle").count() == 1, "Expected camera auto-capture toggle"
            assert page.locator("#cam-gallery-input").count() == 1, "Expected camera gallery upload input"
            print("PASS  Personal panel starts collapsed; font-size slider (125%) & high contrast persist")

            # 4. Offline map PMTiles URL config
            click_nav("personal")
            page.evaluate("document.getElementById('personal-panel').open = true; document.getElementById('pg-data').open = true;")
            page.wait_for_selector(".pmtiles-input", timeout=5000)
            page.fill(".pmtiles-input", "https://example.com/tokyo.pmtiles")
            page.locator(".offline-map-sec button").first.click()
            saved_url = page.evaluate("localStorage.getItem('wc-pmtiles-url')")
            assert saved_url == "https://example.com/tokyo.pmtiles", f"Unexpected saved URL: {saved_url}"
            print("PASS  Offline base map PMTiles URL saves to localStorage")

            # 5. Web Share Target parsing
            share_res = page.evaluate(
                "window.WCShareTarget && window.WCShareTarget.extractFromUrl('?shared_url=' + encodeURIComponent('https://www.google.com/maps?q=35.6895,139.6917'))"
            )
            assert share_res and share_res["kind"] == "coords" and abs(share_res["lat"] - 35.6895) < 0.001
            print("PASS  Web Share Target parses Google Maps coordinates")

            # 5b. Voice search mocked SpeechRecognition auto-submit test (interim-only mobile behavior)
            voice_ok = page.evaluate("""() => {
              let submitted = false;
              const form = document.getElementById('addr-form');
              const input = document.getElementById('addr-input');
              const btn = document.getElementById('addr-voice-btn');
              form.addEventListener('submit', (e) => { e.preventDefault(); submitted = true; }, { once: true });
              window.SpeechRecognition = function () {
                this.start = () => {
                  if (this.onresult) {
                    const res = [{ transcript: '新宿駅' }];
                    res.isFinal = false;
                    this.onresult({ resultIndex: 0, results: [res] });
                  }
                  if (this.onend) this.onend();
                };
                this.stop = () => {};
              };
              btn.click();
              const msg = document.getElementById('addr-msg');
              const toast = document.getElementById('toast');
              return {
                submitted,
                value: input.value,
                msgVisible: msg && !msg.hidden && msg.textContent.includes('新宿駅'),
                toastOn: toast && toast.classList.contains('on'),
                micStillOn: btn.classList.contains('is-listening') && btn.getAttribute('aria-pressed') === 'true'
              };
            }""")
            assert voice_ok["submitted"] is True, f"Voice search did not auto-submit: {voice_ok}"
            assert voice_ok["value"] == "新宿駅", f"Unexpected input value: {voice_ok}"
            assert voice_ok["toastOn"] is True, f"Toast missing .on class: {voice_ok}"
            assert voice_ok["micStillOn"] is True, f"Mic turned off after search: {voice_ok}"
            # Stop mic cleanly before continuing
            page.evaluate("document.getElementById('addr-voice-btn').click()")
            print("PASS  Voice search (ja-JP) auto-fills, auto-submits, and keeps mic ON")

            # 5b2. Auto-clear address settings slider test
            click_nav("personal")
            page.evaluate("document.getElementById('personal-panel').open = true; document.getElementById('pg-search').open = true;")
            page.wait_for_selector("#addr-autoclear-slider", timeout=5000)
            ac_res = page.evaluate("""() => {
              const s = document.getElementById('addr-autoclear-slider');
              s.value = '8';
              s.dispatchEvent(new Event('input', { bubbles: true }));
              return {
                valText: document.getElementById('addr-autoclear-val').textContent,
                saved: JSON.parse(localStorage.getItem('wc-addr-autoclear') || '{}')
              };
            }""")
            assert ac_res["valText"] == "8s" and ac_res["saved"].get("seconds") == 8, f"Unexpected auto-clear state: {ac_res}"
            print("PASS  Auto-clear address settings slider persists seconds (8s)")

            # 5b3. Voice mic silence auto-stop settings slider test
            page.wait_for_selector("#voice-autostop-slider", timeout=5000)
            as_res = page.evaluate("""() => {
              const s = document.getElementById('voice-autostop-slider');
              s.value = '12';
              s.dispatchEvent(new Event('input', { bubbles: true }));
              return {
                valText: document.getElementById('voice-autostop-val').textContent,
                saved: JSON.parse(localStorage.getItem('wc-voice-autostop') || '{}')
              };
            }""")
            assert as_res["valText"] == "12s" and as_res["saved"].get("seconds") == 12, f"Unexpected voice auto-stop state: {as_res}"
            print("PASS  Voice mic silence auto-stop slider persists seconds (12s)")

            # 5c. Camera reopen regression test: close dialog and immediately reopen with auto-capture ON
            cam_reopen_ok = page.evaluate("""async () => {
              localStorage.setItem('wc-cam-autocap', '1');
              const fakeStream = { getTracks: () => [{ stop: () => {} }] };
              Object.defineProperty(navigator, 'mediaDevices', {
                value: { getUserMedia: async () => fakeStream },
                configurable: true
              });
              const video = document.getElementById('cam-video');
              Object.defineProperty(video, 'srcObject', { set: () => {}, get: () => null, configurable: true });
              video.play = () => Promise.resolve();
              const openBtn = document.getElementById('addr-cam-btn');
              const closeBtn = document.getElementById('cam-close');
              const toggle = document.getElementById('cam-auto-toggle');
              openBtn.click();
              await new Promise((r) => setTimeout(r, 40));
              toggle.checked = true;
              toggle.dispatchEvent(new Event('change', { bubbles: true }));
              await new Promise((r) => setTimeout(r, 40));
              closeBtn.click();
              // Reopen immediately (before any queued close task drains)
              openBtn.click();
              await new Promise((r) => setTimeout(r, 120));
              const sheet = document.getElementById('cam-sheet');
              const status = document.getElementById('cam-auto-status');
              const delayRow = document.getElementById('cam-delay-row');
              const ok = !!(sheet.open && toggle.checked && !delayRow.hidden && !status.hidden);
              closeBtn.click();
              return { ok, open: sheet.open, checked: toggle.checked, delayHidden: delayRow.hidden, statusHidden: status.hidden };
            }""")
            assert cam_reopen_ok["ok"] is True, f"Camera auto-capture failed on 2nd open: {cam_reopen_ok}"
            print("PASS  Camera auto-capture stays active on 2nd open immediately after close")

            # 5d. wc-v33 features: earthquake card + offline shelters, phrase MP3, local PMTiles picker, multilingual voice picker
            v33_ok = page.evaluate("""async () => {
              const idxRes = await fetch('data/shelters/index.json');
              const idx = await idxRes.json();
              const mp3Res = await fetch('assets/audio/phrases/ask-borrow.mp3');
              const mp3Size = (await mp3Res.arrayBuffer()).byteLength;
              const qCard = !!document.getElementById('quake-card');
              const qBtn = !!document.getElementById('nearest-shelter-btn');
              const pmFile = !!document.querySelector('.offline-map-sec input[type="file"][accept*=".pmtiles"]');
              const vlBtn = document.querySelector('[data-voice-lang="vi-VN"]');
              if (vlBtn) vlBtn.click();
              const savedVl = localStorage.getItem('wc-voice-lang');
              const cmd = window.WCVoiceSearch && window.WCVoiceSearch.parseVoiceCommand('ga Shinjuku');
              return {
                shelterTotal: idx && idx.total,
                mp3Status: mp3Res.status,
                mp3Size,
                qCard,
                qBtn,
                pmFile,
                savedVl,
                cmdQuery: cmd && cmd.query
              };
            }""")
            assert v33_ok["shelterTotal"] >= 20000, f"Unexpected shelter total: {v33_ok}"
            assert v33_ok["mp3Status"] == 200 and v33_ok["mp3Size"] > 1000, f"Phrase MP3 failed: {v33_ok}"
            assert v33_ok["qCard"] and v33_ok["qBtn"], f"Missing quake card UI: {v33_ok}"
            assert v33_ok["pmFile"], f"Missing local .pmtiles file input: {v33_ok}"
            assert v33_ok["savedVl"] == "vi-VN", f"Voice lang did not persist: {v33_ok}"
            assert v33_ok["cmdQuery"] == "Shinjuku station", f"Quick voice command failed: {v33_ok}"
            print("PASS  wc-v33 E2E: quake card/shelters, phrase MP3, local PMTiles picker & voice lang/commands")

            # 6. Offline mode sanity check
            ctx.set_offline(True)
            click_nav("phrases")
            page.wait_for_selector("#panel-phrases:not([hidden])", timeout=5000)
            print("PASS  Offline tab navigation still works")
            ctx.close()

            # 7. Wide desktop screenshot for manifest (#8)
            if gen_shots:
                wctx = browser.new_context(viewport={"width": 1280, "height": 720})
                wpage = wctx.new_page()
                wpage.goto(base_url, wait_until="domcontentloaded", timeout=15000)
                wpage.wait_for_selector("#panel-wc", timeout=10000)
                wpage.wait_for_timeout(800)
                wpage.screenshot(path=str(ICONS_DIR / "screenshot-wide.png"), full_page=False)
                print("SAVED assets/icons/screenshot-wide.png")
                wctx.close()

            browser.close()
    finally:
        httpd.shutdown()

    if errors:
        print("ERRORS:", errors, file=sys.stderr)
        return 1
    print("ALL E2E CHECKS PASSED!")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
