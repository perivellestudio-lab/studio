"""Offline dashboard smoke test. Run from the repo root with Python Playwright + Chromium."""
import os
from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright

fixture = {
    "authenticated": True, "ok": True,
    "orders": [{"request_id": "PV-TEST", "status": "Awaiting Review", "client_name": "Example",
                "brief": {"name": "Example", "type": "BGM", "deadline": "2020-01-01"},
                "service": "BGM", "created_at": "2026-12-30T00:00:00Z"},
               {"request_id": "PV-PAID", "status": "Completed", "payment_status": "Paid",
                "brief": {"name": "Demo", "type": "Stinger"}, "quoted_price": "100"}],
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
    visit("commissions")
    for width in (1366, 390, 320):
        page.set_viewport_size({"width": width, "height": 820})
        rows = page.locator("#orders .order-row")
        assert rows.count() == 2
        page.locator("#searchOrders").fill("Stinger")
        assert rows.count() == 1 and "Demo" in rows.inner_text()
        page.locator("#searchOrders").fill("")
        page.locator("[data-due=overdue]").click()
        assert rows.count() == 1 and page.locator("#filterDeadline").input_value() == "overdue"
        page.locator("[data-due=soon]").click()
        assert rows.count() == 0
        page.locator("[data-due=soon]").click()
        page.locator("#commRefine").click()
        page.locator("#filterPayment").select_option("Paid")
        page.locator("#commRefine").click()
        assert rows.count() == 1 and "1" in page.locator("#commFilterCount").inner_text()
        page.locator("[data-comm-clear-one=payment]").click()
        page.locator("#commSort").select_option("client")
        assert "Demo" in rows.first.inner_text()
        page.locator("#commSort").select_option("deadline")
        page.locator("#expandAllOrders").click()
        assert page.locator(".order-detail").count() == 2
        page.locator("#collapseAllOrders").click()
        page.locator("#exportCsv").click()
        page.locator('button[data-s8-dialog="cancel"]').click()
        for view in ("board", "stats", "table"):
            page.locator(f"[data-comm-view={view}]").click()
            assert page.locator("#ordersFilters").is_visible() == (view != "stats")
        page.locator(".cm4-client").first.click()
        for target in ("cm4Quote", "cm4Payment", "cm4Status", "cm4Updates", "sec-preview"):
            page.locator(f'[data-order-jump="{target}"]').click()
            assert page.evaluate("document.activeElement.id") == target
            if target == "cm4Quote":
                page.locator("#cm4Quote").fill("150")
        assert "$150" in page.locator("#cm4ClientPreview").inner_text()
        page.keyboard.press("Escape")
        page.locator('[data-comm-confirm="cancel"]').click()
        assert page.locator("#cm4Quote").input_value() == "150"
        page.keyboard.press("Escape")
        page.locator('[data-comm-confirm="ok"]').click()
        page.locator("#commDrawerRoot").wait_for(state="hidden")
        assert page.evaluate("document.documentElement.scrollWidth<=innerWidth+1")
        print(width, "commission workflow passed")
    # Mock only this test order. All unrelated writes remain blocked by serve().
    saved = []
    def mock_save(route):
        if route.request.method != "PATCH":
            return route.fallback()
        payload = route.request.post_data_json
        assert payload["kind"] == "order" and payload["requestId"] == "PV-TEST"
        saved.append(payload)
        fixture["orders"][0].update(status=payload["status"], payment_status=payload["payment_status"])
        route.fulfill(json={"ok": True})

    page.route("https://fixture.test/api/admin-data", mock_save)
    save = page.locator("#cm4DrawerSave")
    confirm = page.get_by_role("alertdialog")
    order = page.locator('[data-comm-open="PV-TEST"]:visible').first
    for width, view, payment in [(320, "table", "Unpaid"), (1366, "board", "Paid")]:
        page.set_viewport_size({"width": width, "height": 820})
        page.locator(f"[data-comm-view={view}]").click()
        order.click()
        if view == "board":
            # Reopen the completed fixture, then mark paid and complete together.
            page.locator("#cm4Status").select_option("In Production")
            save.click()
            page.locator("#commDrawerRoot").wait_for(state="hidden")
            page.locator("#commBoard .comm-card").filter(has_text="Example").filter(has_text="In Production").first.wait_for()
            page.locator(".cm4-working-pill").wait_for(state="detached")
            order.click()
        page.locator("#cm4Status").select_option("Completed")
        before = len(saved)
        for state in ("Partially paid", "Refunded", "Unpaid"):
            page.locator("#cm4Payment").select_option(state)
            save.click()
            confirm.wait_for()
            assert state in confirm.inner_text() and "PV-TEST" in confirm.inner_text()
            assert confirm.get_by_role("button", name="Cancel").evaluate("b=>b===document.activeElement")
            page.keyboard.press("Escape")
            assert page.locator("#cm4Status").input_value() == "Completed"
            assert len(saved) == before
        page.locator("#cm4Payment").select_option(payment)
        save.click()
        if payment == "Unpaid":
            confirm.get_by_role("button", name="Complete anyway").click()
        page.locator("#commDrawerRoot").wait_for(state="hidden")
        page.locator("#ordersPanel [data-id='PV-TEST']:visible").filter(has_text="Completed").wait_for()
        page.locator(".cm4-working-pill").wait_for(state="detached")
        assert len(saved) == before + 1 and saved[-1]["payment_status"] == payment
        print(width, view, "payment confirmation and save indicator passed")
    browser.close()
    assert not errors and not writes, (errors, writes)
