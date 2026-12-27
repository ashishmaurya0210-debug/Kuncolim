"""Storefront redesign checks: header, pickup points, header search, categories, ads.

Usage: TEST_ACCOUNT_PASSWORD=… python3 tests/e2e/storefront.py http://127.0.0.1:8787
Needs the dev seed (catalogue, two hostel gates), the dev test accounts and Pillow.
Leaves no ads behind.
"""
import os
import re
import sys
from playwright.sync_api import sync_playwright, expect
from PIL import Image

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8787"
PASSWORD = os.environ["TEST_ACCOUNT_PASSWORD"]
SHOTS = os.environ.get("SHOTS_DIR", "/tmp")
CHROME = os.environ.get("CHROME_PATH")
results = []


def check(name, cond):
    results.append((name, bool(cond)))
    print(("PASS " if cond else "FAIL ") + name, flush=True)


def visible(locator, timeout=15000):
    """Waits for the element (pages now stream in after an instant loading screen)."""
    try:
        locator.first.wait_for(state="visible", timeout=timeout)
        return True
    except Exception:
        return False


def login(page, email):
    page.goto(f"{BASE}/login")
    page.fill("input[name=email]", email)
    page.fill("input[name=password]", PASSWORD)
    page.click("button[type=submit]")
    page.wait_for_load_state("networkidle")


def colour(page, selector, prop="backgroundColor"):
    return page.evaluate(f"getComputedStyle(document.querySelector({selector!r})).{prop}")


# A tall test picture for the ad upload.
os.makedirs(SHOTS, exist_ok=True)
AD_PNG = os.path.join(SHOTS, "test-ad.png")
img = Image.new("RGB", (400, 900), (255, 196, 40))
for y in range(900):
    for x in range(0, 400, 4):
        img.putpixel((x, y), (255, 170 + y // 12 % 60, 30))
img.save(AD_PNG)

with sync_playwright() as p:
    launch = {"args": ["--no-sandbox"]}
    if CHROME:
        launch["executable_path"] = CHROME
    browser = p.chromium.launch(**launch)
    phone = {"viewport": {"width": 390, "height": 844}, "device_scale_factor": 2, "is_mobile": True, "has_touch": True}
    laptop = {"viewport": {"width": 1900, "height": 1090}}

    # ── Header: colours and parts (laptop) ──
    ctx = browser.new_context(**laptop)
    page = ctx.new_page()
    login(page, "student@kuncolim.test")
    page.goto(f"{BASE}/mart/groceries")
    check("Mart header is #FFDC32", colour(page, "header") == "rgb(255, 220, 50)")
    check("Cart button is green #0B7522 with the word Cart",
          colour(page, "header a[href='/cart']") == "rgb(11, 117, 34)"
          and "Cart" in page.locator("header a[href='/cart']").inner_text())
    check("Saved and Orders buttons are pale yellow #FFF6CC",
          colour(page, "header a[href='/saved']") == "rgb(255, 246, 204)"
          and colour(page, "header a[href='/orders']") == "rgb(255, 246, 204)")
    check("Logo bag is black-green, K is yellow",
          page.evaluate("getComputedStyle(document.querySelector('header svg path:nth-of-type(3)')).fill") == "rgb(23, 41, 24)")
    check("Search bar sits in the header", visible(page.locator("header input[type=search]").first))
    check("Inactive mode tab is light grey #F6F6F6",
          colour(page, "nav[aria-label='Shopping mode'] a:not([aria-current])") == "rgb(246, 246, 246)")
    check("Active department has a green underline",
          colour(page, "nav[aria-label=Departments] [aria-current=page]", "borderBottomColor") == "rgb(11, 117, 34)")
    check("Categories card with Popular highlighted",
          visible(page.get_by_role("heading", name="Categories"))
          and colour(page, "nav[aria-label=Categories] [aria-current=true]") == "rgb(239, 249, 238)")
    check("No Sponsored column without a live ad", page.get_by_role("complementary", name="Sponsored").count() == 0)

    # Header search: Mart searches the current shop, Food searches dishes and restaurants.
    page.locator("header input[type=search]").fill("bread")
    page.keyboard.press("Enter")
    page.wait_for_url(re.compile(r"/mart/groceries\?q=bread"))
    expect(page.get_by_role("heading", name="Results for “bread”")).to_be_visible()
    check("Header search finds White Bread in Groceries", visible(page.get_by_role("article", name="White Bread")))
    page.goto(f"{BASE}/food")
    check("Food header is red #DF243F", colour(page, "header") == "rgb(223, 36, 63)")
    check("Food logo turns white", page.evaluate("getComputedStyle(document.querySelector('header svg path:nth-of-type(3)')).fill") == "rgb(255, 255, 255)")
    page.locator("header input[type=search]").fill("paneer")
    page.keyboard.press("Enter")
    page.wait_for_url(re.compile(r"/food\?q=paneer"))
    expect(page.get_by_role("heading", name="Results for “paneer”")).to_be_visible()
    names = page.locator("article, ul.grid h3").all_inner_texts()
    check("Food search finds restaurants serving paneer dishes", any("Bun Street" in n for n in names) or visible(page.get_by_text("Paneer Burger")))

    # Saved and Orders buttons.
    page.locator("header a[href='/orders']").click()
    page.wait_for_url(re.compile("/orders"))
    check("Orders button opens Your orders", visible(page.get_by_role("heading", name="Your orders")))
    page.locator("header a[href='/saved']").click()
    page.wait_for_url(re.compile("/saved"))
    check("Saved button opens Saved items", visible(page.get_by_role("heading", name="Saved items")))

    # Mart / Food Court tabs only on shopping pages.
    tabs_on = []
    for path in ("/mart/groceries", "/food", "/food/crust-and-co"):
        page.goto(f"{BASE}{path}")
        tabs_on.append(page.get_by_role("navigation", name="Shopping mode").count() == 1)
    check("Mode tabs show on Mart, Food Court and restaurant pages", all(tabs_on))
    tabs_off = []
    for path in ("/account", "/cart", "/orders", "/saved"):
        page.goto(f"{BASE}{path}")
        tabs_off.append(page.get_by_role("navigation", name="Shopping mode").count() == 0)
    check("Mode tabs hidden on account, cart, orders and saved", all(tabs_off))

    # Pickup point: two hostel gates, choice remembered.
    page.goto(f"{BASE}/mart/groceries")
    page.get_by_role("button", name=re.compile("Pickup point")).click()
    options = page.get_by_role("option").all_inner_texts()
    check("Pickup dropdown lists Hostel Gate 1 and Hostel Gate 2",
          any("Hostel Gate 1" in o for o in options) and any("Hostel Gate 2" in o for o in options))
    page.get_by_role("option").filter(has_text="Hostel Gate 2").get_by_role("button").click()
    check("Header shows the new gate at once", "Hostel Gate 2" in page.locator("header").inner_text())
    run_card = page.locator("section[aria-label$='delivery times']")
    expect(run_card).to_contain_text("Hostel Gate 2", timeout=15000)
    page.reload()
    check("Pickup choice is remembered after reload",
          "Hostel Gate 2" in page.locator("header").inner_text() and "Hostel Gate 2" in run_card.inner_text())
    page.get_by_role("button", name=re.compile("Pickup point")).click()
    page.get_by_role("option").filter(has_text="Hostel Gate 1").get_by_role("button").click()
    expect(page.locator("section[aria-label$='delivery times']")).to_contain_text("Hostel Gate 1", timeout=15000)
    ctx.close()

    # ── Ads: admin adds one; students see it on laptops only ──
    admin_ctx = browser.new_context(**laptop)
    admin = admin_ctx.new_page()
    login(admin, "admin@kuncolim.test")
    admin.goto(f"{BASE}/admin/ads")
    check("Admin has an Ads screen", visible(admin.get_by_role("heading", name="Ads", exact=True)))
    admin.fill("#title", "Mango season")
    admin.fill("#linkPath", "https://evil.example")
    admin.get_by_role("button", name="Add ad").click()
    expect(admin.get_by_text("Use a Kuncolim page")).to_be_visible()
    check("External ad links are refused", True)
    admin.fill("#title", "Mango season")
    admin.fill("#subtitle", "Alphonso mangoes, fresh this week")
    admin.fill("#ctaLabel", "Shop fruit")
    admin.fill("#linkPath", "/mart/fruit")
    admin.set_input_files("#ad-image", AD_PNG)
    with admin.expect_response(lambda r: r.request.method == "POST"):
        admin.get_by_role("button", name="Add ad").click()
    expect(admin.get_by_text("Ad added and showing.")).to_be_visible()
    check("Admin adds an ad with a picture", admin.locator("li").filter(has_text="Mango season").locator("img").count() == 1)
    admin.screenshot(path=f"{SHOTS}/sf-admin-ads-laptop.png", full_page=True)

    student_ctx = browser.new_context(**laptop)
    student = student_ctx.new_page()
    login(student, "student@kuncolim.test")
    student.goto(f"{BASE}/mart/groceries")
    ad = student.get_by_role("complementary", name="Sponsored")
    check("Students see the Sponsored column on Mart", visible(ad) and "Mango season" in ad.inner_text())
    check("Ad does not show on Food Court (Mart placement)",
          student.goto(f"{BASE}/food") and student.get_by_role("complementary", name="Sponsored").count() == 0)
    student.goto(f"{BASE}/mart/groceries")
    student.screenshot(path=f"{SHOTS}/sf-mart-laptop.png")
    student.get_by_role("link", name=re.compile("Mango season")).click()
    student.wait_for_url(re.compile("/mart/fruit"))
    check("Clicking the ad opens Fruit", "/mart/fruit" in student.url)
    student.get_by_role("button", name="Hide this ad").click()
    check("× hides the ad", student.get_by_role("complementary", name="Sponsored").count() == 0)
    student.goto(f"{BASE}/mart/groceries")
    student.wait_for_load_state("networkidle")
    check("Hidden ad stays hidden for the visit", student.get_by_role("complementary", name="Sponsored").count() == 0)

    phone_ctx = browser.new_context(**phone)
    ph = phone_ctx.new_page()
    login(ph, "student@kuncolim.test")
    ph.goto(f"{BASE}/mart/groceries")
    check("Phone layout shows no ad column", not ph.get_by_role("complementary", name="Sponsored").is_visible())
    overflow = ph.evaluate("document.documentElement.scrollWidth - window.innerWidth")
    check("Phone page does not scroll sideways", overflow <= 0)
    ph.screenshot(path=f"{SHOTS}/sf-mart-phone.png")
    ph.goto(f"{BASE}/food")
    ph.screenshot(path=f"{SHOTS}/sf-food-phone.png")
    phone_ctx.close()

    # Admin turns it off → gone; then deletes it.
    admin.goto(f"{BASE}/admin/ads")
    with admin.expect_response(lambda r: r.request.method == "POST"):
        admin.get_by_role("switch", name="Show Mango season").click()
    expect(admin.get_by_role("switch", name="Show Mango season")).to_have_attribute("aria-checked", "false")
    fresh = browser.new_context(**laptop).new_page()
    fresh.goto(f"{BASE}/mart/groceries")
    check("Turned-off ad disappears for students", fresh.get_by_role("complementary", name="Sponsored").count() == 0)
    admin.once("dialog", lambda d: d.accept())
    with admin.expect_response(lambda r: r.request.method == "POST"):
        admin.get_by_role("button", name="Delete").first.click()
    admin.reload()
    check("Admin deletes the ad", admin.get_by_text("Mango season").count() == 0)

    # Signed-out visitor can browse with the new header.
    anon = browser.new_context(**laptop).new_page()
    hidden = []
    for path in ("/login", "/signup", "/forgot-password"):
        anon.goto(f"{BASE}{path}")
        hidden.append(anon.get_by_role("navigation", name="Shopping mode").count() == 0)
    check("Mode tabs hidden on sign-in, sign-up and forgot password", all(hidden))
    # Small phones (iPhone SE 375 px, 320 px): logo, pickup, cart and sign-in stay on one row.
    one_row = []
    for w in (320, 375):
        small = browser.new_context(viewport={"width": w, "height": 667}, is_mobile=True, has_touch=True).new_page()
        small.goto(f"{BASE}/mart/groceries")
        one_row.append(small.evaluate(
            "(()=>{const a=document.querySelector('header a[aria-label=\"Kuncolim home\"]').getBoundingClientRect();"
            "const c=document.querySelector('header a[href=\"/cart\"]').getBoundingClientRect();"
            "const p=document.querySelector('header button[aria-haspopup]').getBoundingClientRect();"
            "return Math.abs((a.top+a.height/2)-(c.top+c.height/2))<8 && p.right<=c.left})()"))
        small.close()
    check("Phone header stays on one row at 320 and 375 px", all(one_row))
    anon.goto(f"{BASE}/mart/groceries")
    check("Signed-out header shows Sign in and gates", visible(anon.get_by_role("link", name="Sign in"))
          and "Hostel Gate 1" in anon.locator("header").inner_text())

    browser.close()

passed = sum(1 for _, ok in results if ok)
print(f"\n{passed}/{len(results)} passed")
sys.exit(0 if passed == len(results) else 1)
