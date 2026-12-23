"""Public page layout and navigation checks, with no form submission."""
from pathlib import Path
import os
from playwright.sync_api import sync_playwright
base=os.environ.get("TEST_ORIGIN","http://localhost:3811")
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.environ.get("CHROMIUM_EXECUTABLE"),args=["--no-sandbox","--disable-dev-shm-usage"])
    pages=sorted(Path(".").glob("*.html"))
    for width in (360,390,1280):
        pg=browser.new_page(viewport={"width":width,"height":850},reduced_motion="reduce")
        pg.route("**/*",lambda route:route.continue_() if route.request.url.startswith(base) else route.abort())
        for path in pages:
            result=pg.goto(base+"/"+path.name)
            assert result.ok,path
            assert pg.locator("main").count(),path
            assert pg.locator("header .brand img").is_visible(),path
            assert pg.evaluate("document.documentElement.scrollWidth <= innerWidth+1"),(path,width)
            assert pg.locator("header .brand").get_attribute("href") in ("index.html","/"),path
        print(f"Public: {len(pages)} pages, header and responsive width at {width}px")
        pg.close()
    browser.close()
