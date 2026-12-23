"""Read-only demo regression test, using Playwright and a local development server.
Run scripts/dev.mjs in another terminal, with an empty disposable DB if also checking real sign-in.
Set CHROMIUM_EXECUTABLE for a preinstalled Chromium if needed.
"""
from pathlib import Path
import os
from playwright.sync_api import sync_playwright

base = os.environ.get("TEST_ORIGIN", "http://localhost:3811")
url = base + "/portal/preview.html"
with sync_playwright() as pw:
    executable = os.environ.get("CHROMIUM_EXECUTABLE")
    browser = pw.chromium.launch(
        executable_path=executable, args=["--no-sandbox", "--disable-dev-shm-usage"]
    )
    for width in (390, 1280):
        pg = browser.new_page(viewport={"width": width, "height": 900})
        pg.set_default_timeout(6000)
        api_calls, errors = [], []
        pg.on("request", lambda r: api_calls.append(r.url) if "/api/portal" in r.url else None)
        pg.on("pageerror", lambda e: errors.append(str(e)))
        for view in ("president", "member"):
            for name in ("dashboard", "bookings", "equipment", "appointments",
                         "requests", "notifications", "resources", "admin", "settings"):
                pg.goto(url+"?section="+name+"&view="+view)
                pg.locator("main h1").wait_for()
                assert pg.get_by_text("Fictional data · no changes saved").is_visible()
                assert pg.evaluate("document.documentElement.scrollWidth <= innerWidth"), (name, width)
                if view == "member" and name in ("admin", "settings"):
                    assert "section=dashboard&view=member" in pg.url
        pg.goto(url+"?section=admin&view=president")
        pg.get_by_role("button", name="Add member", exact=True).click()
        pg.locator("input[name=name]").fill("Test preview")
        pg.locator("input[name=email]").fill("test@example.invalid")
        pg.get_by_label("Head of Team", exact=True).check()
        pg.get_by_role("button", name="Save member", exact=True).click()
        pg.locator("dialog .error").get_by_text("Preview only.", exact=False).wait_for()
        pg.get_by_role("button", name="Close", exact=True).click()
        pg.get_by_role("button", name="Sam Ellis", exact=False).click()
        pg.get_by_role("button", name="Create dashboard", exact=True).click()
        assert pg.get_by_text("Verify the recipient email", exact=False).is_visible()
        pg.get_by_role("button", name="Prepare invitation email", exact=True).click()
        pg.locator("dialog .error").get_by_text("Preview only.", exact=False).wait_for()
        assert not api_calls, "Demo interacted with the real portal API"
        assert not errors, errors
        print(f"Preview: read-only forms, permissions, 18 views and no API calls at {width}px")
        pg.close()
    browser.close()
