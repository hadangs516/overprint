"""Overprint smoke test — drives the real game in Chromium.

Run: python3 tests/smoke.py
Serves the folder, solves today's proof the way a player would (by swapping
sheets), and asserts the win state. Also reports generation cost, the number of
matching orders and the swap distance.
"""
import functools, http.server, os, socketserver, threading, time, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT = int(os.environ.get("PORT", "8123"))
OUT = os.environ.get("OUT", "/workspace/work/meltdown-shots")
TAG = os.environ.get("TAG", "")


def serve():
    handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=ROOT)
    socketserver.TCPServer.allow_reuse_address = True
    with socketserver.TCPServer(("127.0.0.1", PORT), handler) as httpd:
        httpd.serve_forever()


def solve(page):
    """Plan swaps that turn the current order into the solution, using the UI."""
    plan = page.evaluate("""() => {
        const p = window.__op_puzzle;
        const cur = window.__op_order.slice();
        const sol = p.solution;
        const swaps = [];
        for (let i = 0; i < cur.length; i++) {
            if (cur[i] !== sol[i]) {
                const j = cur.indexOf(sol[i]);
                swaps.push([i, j]);
                [cur[i], cur[j]] = [cur[j], cur[i]];
            }
        }
        return swaps;
    }""")
    for a, b in plan:
        page.click(f'.sheet[data-index="{a}"]')
        page.click(f'.sheet[data-index="{b}"]')
        page.wait_for_timeout(120)
    return plan


def main():
    from playwright.sync_api import sync_playwright
    threading.Thread(target=serve, daemon=True).start()
    time.sleep(0.8)
    os.makedirs(OUT, exist_ok=True)
    failures = []
    with sync_playwright() as p:
        browser = p.chromium.launch()
        page = browser.new_page(viewport={"width": 1280, "height": 1000})
        errors = []
        page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
        page.on("pageerror", lambda e: errors.append(str(e)))
        t0 = time.time()
        page.goto(f"http://127.0.0.1:{PORT}/", wait_until="networkidle")
        page.wait_for_function("window.__op_puzzle && window.__op_puzzle.solution")
        print(f"puzzle ready in {time.time()-t0:.2f}s")

        info = page.evaluate("""() => {
            const p = window.__op_puzzle;
            return {issue: p.key, par: p.par, candidates: p.candidates, seed: p.seed};
        }""")
        print("today:", info)
        if info["candidates"] != 1:
            failures.append(f"expected exactly one matching order, got {info['candidates']}")
        if not (2 <= info["par"] <= 4):
            failures.append(f"par out of range: {info['par']}")

        page.screenshot(path=f"{OUT}/desk-start{TAG}.png", full_page=True)
        swaps = solve(page)
        print("swaps used:", len(swaps))
        page.wait_for_timeout(300)
        if page.is_hidden("#winDialog"):
            failures.append("win dialog did not open after reaching the solution order")
        else:
            page.screenshot(path=f"{OUT}/desk-win{TAG}.png", full_page=True)
            print("dialog:", page.inner_text("#winText"))
        if int(page.inner_text("#moves")) != len(swaps):
            failures.append("move counter does not match the swaps performed")

        # reload keeps the solved state
        page.reload(wait_until="networkidle")
        page.wait_for_function("window.__op_puzzle && window.__op_puzzle.solution")
        if "streak" not in page.inner_text("#streak"):
            failures.append("streak line missing after reload")

        # archive link loads a different issue
        before = page.inner_text("#issueNo")
        page.click(".archive-item")
        page.wait_for_timeout(250)
        after = page.inner_text("#issueNo")
        if before == after:
            failures.append("archive did not switch issue")

        # mobile layout
        phone = browser.new_page(viewport={"width": 390, "height": 844}, device_scale_factor=2)
        phone.goto(f"http://127.0.0.1:{PORT}/", wait_until="networkidle")
        phone.wait_for_function("window.__op_puzzle && window.__op_puzzle.solution")
        phone.screenshot(path=f"{OUT}/phone-start{TAG}.png", full_page=True)

        # keyboard: pick with Enter and swap with arrow keys
        phone.focus('.sheet[data-index="0"]')
        phone.keyboard.press("Enter")
        phone.keyboard.press("ArrowDown")
        phone.wait_for_timeout(150)
        if phone.inner_text("#moves") not in ("1",):
            failures.append("keyboard swap did not register a move")

        # a wrong order must not win
        page.reload(wait_until="networkidle")
        page.wait_for_function("window.__op_puzzle && window.__op_puzzle.solution")
        page.click('.sheet[data-index="0"]')
        page.click('.sheet[data-index="4"]')
        page.wait_for_timeout(150)
        if not page.is_hidden("#winDialog"):
            failures.append("a wrong order was accepted as solved")
        browser.close()

    if errors:
        failures.append("console errors: " + "; ".join(errors[:5]))
    print()
    if failures:
        print("FAIL")
        for f in failures:
            print(" -", f)
        sys.exit(1)
    print("PASS — all checks passed")


if __name__ == "__main__":
    main()
