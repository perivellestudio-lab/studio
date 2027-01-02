"""Offline dashboard smoke test. Run from the repo root with Python Playwright + Chromium."""
import os
from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright

fixture = {
    "authenticated": True, "ok": True,
    "orders": [{"request_id": "PV-TEST", "status": "Awaiting Review", "client_name": "Example",
                "service": "BGM", "created_at": "2026-12-30T00:00:00Z"}],
    "contentDrafts": [], "contentVersions": [],
    "settings": {"commission_status": {"status": "Open", "slots": "2 Slots Available", "batch": "Demo"}},
    "data": {
        "producers": [{"producer_id": "a", "display_name": "Echo", "visible": True}],
        "works": [{"work_id": "A", "title": "Track Alpha", "status": "published"},
                  {"work_id": "B", "title": "Track Beta", "status": "draft"}],
        "work_producers": [{"producer_id": "a", "work_id": "B", "credit_role": "Producer"}],
        "categories": [], "services": []
    }
}
errors, writes = [], []


def serve(route):
    url = urlsplit(route.request.url)
    if route.request.method != "GET":
        writes.append(url.path)
        return route.abort()
    if url.netloc != "fixture.test":
        return route.abort()
    path = url.path.lstrip("/")
    if path.startswith("api/"):
        return route.fulfill(json=fixture)
    if path == "ngademin":
        path = "studio-console-7f3c9a.html"
    if ".." in path or not path.startswith(("assets/", "studio-console-")) or not Path(path).is_file():
        return route.abort()
    return route.fulfill(path=path)


with sync_playwright() as engine:
    browser = engine.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"))
    page = browser.new_page(viewport={"width": 1366, "height": 860}, reduced_motion="reduce", service_workers="block")
    page.set_default_timeout(4000)
    page.on("pageerror", lambda exc: errors.append(str(exc)))
    page.route("**/*", serve)
    page.goto("https://fixture.test/ngademin")
    page.get_by_text("1 commission needs attention.", exact=True).wait_for()

    def visit(name):
        # The compact navigation is in a closed drawer at narrow viewports.
        page.locator(f'.side-item[data-shell-route="{name}"]').evaluate("button => button.click()")
        page.locator(f'.side-item[data-shell-route="{name}"][aria-selected=true]').wait_for(state="attached")

    for action, title in [("producers", "Producers"), ("identity", "Website Content")]:
        page.locator(f'[data-ov-action="{action}"]').click()
        page.get_by_role("heading", name=title, exact=True).first.wait_for()
        page.locator("#crumbCurrent").filter(has_text=title).wait_for()
        visit("overview")
    visit("portfolio")
    page.locator("#cmsTitle").filter(has_text="Portfolio").wait_for()
    for key, alpha, beta in [(":uncredited:", True, False), ("a", False, True), ("all", True, True)]:
        page.locator("[data-s5-producer]").select_option(key)
        text = page.locator("#cmsRecords").inner_text()
        assert ("Track Alpha" in text) == alpha and ("Track Beta" in text) == beta
    visit("identity")
    page.locator(".wc-page").first.wait_for()
    fields = set()
    pages = page.locator(".wc-page")
    assert pages.count() == 16
    for i in range(pages.count()):
        pages.nth(i).click()
        fields.update(page.locator("[data-wc-field]").evaluate_all("els=>els.map(e=>e.dataset.wcField)"))
    registry = page.evaluate("PV_CONTENT_REGISTRY.pages.flatMap(p => p.fields.map(f=>f.key))")
    assert fields == set(registry) and len(fields) >= 469, len(fields)
    for visible in (False, True):
        page.locator("[aria-controls=wcLivePreview]").click()
        assert page.locator("#wcLivePreview").is_visible() == visible
    print("Credits, shortcuts, preview and", len(fields), "fields passed")
    routes = page.locator(".side-item[data-shell-route]").evaluate_all("els=>els.map(e=>e.dataset.shellRoute)")
    assert len(routes) == 13
    for width in [390, 768, 1024, 1366, 1920]:
        page.set_viewport_size({"width": width, "height": 850})
        if width in [768, 1366]:
            page.locator("#themeToggle").click()
        for name in routes:
            visit(name)
            page.evaluate("()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve())))")
            assert page.evaluate("document.documentElement.scrollWidth<=innerWidth+1"), (width, name)
        print(width, "passed")
    browser.close()
    assert not errors and not writes, (errors, writes)
