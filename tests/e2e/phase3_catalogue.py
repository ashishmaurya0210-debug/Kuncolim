"""Phase 3 browser checks: brief tests 13–16, 20, 21 plus seller, admin and workspace flows.

Usage: TEST_ACCOUNT_PASSWORD=… python3 tests/e2e/phase3_catalogue.py http://127.0.0.1:8787
Needs the dev seed (supabase/seed_catalogue.sql) and the dev test accounts.
"""
import os
import re
import sys
import time
from playwright.sync_api import sync_playwright, expect

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8787"
PASSWORD = os.environ["TEST_ACCOUNT_PASSWORD"]
SHOTS = os.environ.get("SHOTS_DIR", "/tmp")
CHROME = os.environ.get("CHROME_PATH")
results = []


def check(name, cond):
    results.append((name, bool(cond)))
    print(("PASS " if cond else "FAIL ") + name, flush=True)

def visible(locator, timeout=15000):
    """Waits for the element: pages stream in after an instant loading screen."""
    try:
        locator.first.wait_for(state="visible", timeout=timeout)
        return True
    except Exception:
        return False


def login(page, email, next_path=None):
    page.goto(f"{BASE}/login" + (f"?next={next_path}" if next_path else ""))
    page.fill("input[name=email]", email)
    page.fill("input[name=password]", PASSWORD)
    page.click("button[type=submit]")
    page.wait_for_load_state("networkidle")


def empty_cart(page):
    """Start from an empty cart using the cart page itself (no database access needed)."""
    page.goto(f"{BASE}/cart")
    for _ in range(20):
        remove = page.get_by_role("button", name=re.compile(r"^Remove (?!one )"))
        if remove.count() == 0:
            return
        with page.expect_response(lambda r: r.request.method == "POST"):
            remove.first.click()
        page.wait_for_load_state("networkidle")


def grid_names(page):
    return [t.strip() for t in page.locator("ul.grid article h3").all_inner_texts()]


def header_bg(page):
    """Colour of the coloured header bar and of the active mode tab."""
    return page.evaluate(
        "[getComputedStyle(document.querySelector('header')).backgroundColor,"
        " getComputedStyle(document.querySelector('nav[aria-label=\"Shopping mode\"] [aria-current=page]')).backgroundColor]")


with sync_playwright() as p:
    launch = {"args": ["--no-sandbox"]}
    if CHROME:
        launch["executable_path"] = CHROME
    browser = p.chromium.launch(**launch)
    phone = {"viewport": {"width": 390, "height": 844}, "device_scale_factor": 2}
    laptop = {"viewport": {"width": 1366, "height": 900}}

    # ── Test 13: Mart filters (signed out is fine for browsing) ──
    ctx = browser.new_context(**phone)
    page = ctx.new_page()
    page.goto(f"{BASE}/mart")
    check("13 /mart opens Groceries", page.url.endswith("/mart/groceries"))
    check("13 starts on Popular", visible(page.get_by_role("heading", name="Popular picks")))
    page.screenshot(path=f"{SHOTS}/p3-mart-phone.png", full_page=False)
    page.get_by_role("link", name="Snacks", exact=True).click()
    page.wait_for_url(re.compile("cat=snacks"))
    page.wait_for_load_state("networkidle")
    names = grid_names(page)
    check("13 Snacks shows chips, chocolate and nachos",
          any("Chips" in n for n in names) and any("Chocolate" in n for n in names) and any("Nachos" in n for n in names)
          and not any("Milk" == n for n in names))
    page.get_by_role("link", name="All items", exact=True).click()
    page.wait_for_url(re.compile("cat=all"))
    expect(page.get_by_role("heading", name="All items")).to_be_visible()
    check("13 All items restores the whole department", len(grid_names(page)) >= 18)
    for dept, sample in [("fruit", "Bananas"), ("stationery", "Long Notebook"), ("healthcare", "Bath Soap")]:
        page.goto(f"{BASE}/mart/{dept}?cat=all")
        check(f"13 {dept} department lists its items", any(sample in n for n in grid_names(page)))
    page.goto(f"{BASE}/mart/groceries?cat=all&sort=price-asc")
    prices = [float(re.sub(r"[^0-9.]", "", t)) for t in page.locator("ul.grid article span.font-bold").all_inner_texts()]
    check("13 sort by price works", prices == sorted(prices) and len(prices) > 5)
    page.goto(f"{BASE}/mart/groceries?q=bread")
    check("13 search within department", set(grid_names(page)) == {"White Bread", "Brown Bread"})
    check("13 out-of-stock item shows as unavailable",
          page.goto(f"{BASE}/mart/groceries?cat=dairy-eggs") and visible(page.get_by_text("Out of stock").first))
    ctx.close()

    # ── Tests 14 & 15: Food Court paths ──
    ctx = browser.new_context(**phone)
    page = ctx.new_page()
    page.goto(f"{BASE}/food")
    page.screenshot(path=f"{SHOTS}/p3-food-phone.png")
    page.get_by_role("link", name="Pizza", exact=True).click()
    page.wait_for_url(re.compile("tag=pizza"))
    expect(page.get_by_role("heading", name="Restaurants with pizza")).to_be_visible()
    cards = page.locator("ul.grid h3").all_inner_texts()
    check("14 Pizza shows Crust & Co. and Bun Street, not Zaika Kitchen",
          "Crust & Co." in cards and "Bun Street" in cards and "Zaika Kitchen" not in cards)
    page.get_by_role("link", name=re.compile("Crust & Co")).click()
    page.wait_for_url(re.compile("/food/crust-and-co\\?tag=pizza"))
    expect(page.get_by_text("Showing")).to_be_visible()
    names = grid_names(page)
    check("14 Crust & Co. with Pizza shows only the two pizzas",
          sorted(names) == ["Classic Margherita", "Pepperoni Pizza"])
    page.get_by_role("link", name=re.compile("Pizza restaurants")).click()
    page.wait_for_load_state("networkidle")
    check("14 Back keeps the Pizza filter", "tag=pizza" in page.url and "Zaika Kitchen" not in page.locator("ul.grid h3").all_inner_texts())
    page.get_by_role("link", name=re.compile("Crust & Co")).click()
    page.wait_for_url(re.compile("/food/crust-and-co"))
    page.get_by_role("link", name="Full menu").click()
    page.wait_for_url(re.compile("/food/crust-and-co$"))
    expect(page.get_by_role("heading", name="Menu", exact=True)).to_be_visible()
    check("14 Full menu restores the burger", "Crispy Chicken Burger" in grid_names(page))

    page.goto(f"{BASE}/food")
    page.get_by_role("link", name=re.compile("Crust & Co")).click()
    page.wait_for_url(re.compile("/food/crust-and-co$"))
    expect(page.get_by_role("heading", name="Menu", exact=True)).to_be_visible()
    check("15 Restaurant-first shows all three dishes", len(grid_names(page)) == 3)
    page.get_by_role("link", name="Customise and add Classic Margherita").click()
    page.wait_for_load_state("networkidle")
    page.get_by_label("Medium").check()
    page.get_by_label("Extra cheese").check()
    total = page.locator("button:has-text('Add to cart')").inner_text()
    check("15 Size + extra price shown before adding (₹199+₹100+₹40=₹339)", "₹339" in total)
    page.screenshot(path=f"{SHOTS}/p3-dish-phone.png")
    ctx.close()

    # ── Test 16: switching restaurant keeps Mart items ──
    ctx = browser.new_context(**phone)
    page = ctx.new_page()
    login(page, "student@kuncolim.test", "/mart/groceries")
    empty_cart(page)
    page.goto(f"{BASE}/mart/groceries")
    page.get_by_role("button", name="Add Classic Salted Chips to cart").click()
    expect(page.get_by_role("button", name="Add one more Classic Salted Chips")).to_be_visible()
    page.goto(f"{BASE}/food/crust-and-co")
    page.get_by_role("link", name="Customise and add Classic Margherita").click()
    page.get_by_role("button", name=re.compile("Add to cart")).click()
    page.wait_for_url(re.compile("/food/crust-and-co$"))
    page.goto(f"{BASE}/food/bun-street")
    page.get_by_role("button", name="Add Paneer Burger to cart").click()
    dialog = page.get_by_role("dialog")
    expect(dialog).to_be_visible()
    check("16 Adding from another restaurant asks first", "Replace food from Crust & Co." in dialog.inner_text())
    dialog.get_by_role("button", name=re.compile("Keep Crust")).click()
    page.goto(f"{BASE}/cart")
    body = page.locator("main").inner_text()
    check("16 Keep changes nothing", "Classic Margherita" in body and "Paneer Burger" not in body and "Classic Salted Chips" in body)
    page.goto(f"{BASE}/food/bun-street")
    page.get_by_role("button", name="Add Paneer Burger to cart").click()
    page.get_by_role("dialog").get_by_role("button", name=re.compile("Add from Bun Street")).click()
    page.wait_for_load_state("networkidle")
    page.goto(f"{BASE}/cart")
    body = page.locator("main").inner_text()
    check("16 Replace removes only the old restaurant's food",
          "Paneer Burger" in body and "Classic Margherita" not in body and "Classic Salted Chips" in body)
    check("16 Cart groups one section per shop", page.locator("main section").count() == 2)
    page.screenshot(path=f"{SHOTS}/p3-cart-phone.png", full_page=True)
    page.goto(f"{BASE}/mart/groceries")
    check("Header cart count and View cart bar", visible(page.get_by_role("link", name=re.compile(r"Cart, \d+ items")))
          and visible(page.get_by_role("link", name=re.compile("View cart"))))
    ctx.close()

    # ── Test 20: mode colours, phone and laptop ──
    for label, opts in [("390px", phone), ("laptop", laptop)]:
        ctx = browser.new_context(**opts)
        page = ctx.new_page()
        page.goto(f"{BASE}/mart/groceries")
        mart = header_bg(page)
        page.get_by_role("link", name="Food Court").first.click()
        page.wait_for_url(re.compile("/food"))
        page.wait_for_timeout(300)
        food = header_bg(page)
        page.get_by_role("link", name="Mart").first.click()
        page.wait_for_url(re.compile("/mart"))
        page.wait_for_timeout(300)
        back = header_bg(page)
        check(f"20 [{label}] Mart yellow → Food red → Mart yellow (header and active tab)",
              mart == ["rgb(255, 220, 50)", "rgb(255, 218, 40)"]
              and food == ["rgb(223, 36, 63)", "rgb(223, 36, 63)"] and back == mart)
        if label == "laptop":
            page.goto(f"{BASE}/mart/groceries?cat=all")
            page.screenshot(path=f"{SHOTS}/p3-mart-laptop.png")
            page.goto(f"{BASE}/food")
            page.screenshot(path=f"{SHOTS}/p3-food-laptop.png")
        ctx.close()

    # ── Test 21: small screens — no sideways page scroll; only the food category row scrolls ──
    for w in (320, 360, 390, 430):
        ctx = browser.new_context(viewport={"width": w, "height": 800})
        page = ctx.new_page()
        ok = True
        for path in ("/mart/groceries?cat=all", "/food", "/food/crust-and-co", "/login"):
            page.goto(f"{BASE}{path}")
            overflow = page.evaluate("document.documentElement.scrollWidth - window.innerWidth")
            ok = ok and overflow <= 0
        page.goto(f"{BASE}/food")
        row_scrolls = page.evaluate(
            "(() => { const n = document.querySelector('nav[aria-label=\"Food categories\"]'); return n.scrollWidth > n.clientWidth; })()")
        check(f"21 {w}px: no page overflow; category row scrolls sideways", ok and (row_scrolls or w >= 430))
        ctx.close()

    # ── Seller: out of stock in under 5 seconds, students see it ──
    ctx = browser.new_context(**phone)
    page = ctx.new_page()
    login(page, "seller@kuncolim.test")
    check("Seller lands on their workspace", "/seller/orders" in page.url)
    check("Seller header has no cart or shop tabs", page.get_by_role("link", name="Food Court").count() == 0)
    page.goto(f"{BASE}/seller/inventory")
    page.wait_for_load_state("networkidle")
    page.screenshot(path=f"{SHOTS}/p3-seller-inventory-phone.png")
    # Since Phase 5, an item that open orders include shows a preview first (R7.4). Use the first
    # item no open order includes, so the one-tap switch can be timed; back out of any preview.
    item = None
    for candidate in ["Cola", "Cheese Nachos", "Cream Biscuits", "Drinking Water", "Masala Chips"]:
        page.goto(f"{BASE}/seller/inventory?q={candidate.replace(' ', '%20')}")
        page.wait_for_load_state("networkidle")
        toggle = page.get_by_role("switch", name=re.compile(f"{candidate}: in stock"))
        if toggle.count() == 0:
            continue
        t0 = time.time()
        with page.expect_response(lambda r: r.request.method == "POST"):
            toggle.click()
        preview = page.get_by_role("alertdialog", name=f"Mark {candidate} out of stock")
        try:
            page.get_by_role("switch", name=re.compile(f"{candidate}: out of stock")).wait_for(timeout=8000)
            item = candidate
            break
        except Exception:
            if preview.count():
                preview.get_by_role("button", name="Keep in stock").click()
    elapsed = time.time() - t0
    check(f"Seller marks {item} out of stock in under 5 s, saved ({elapsed:.1f}s)", item is not None and elapsed < 5)
    student = browser.new_context(**phone).new_page()
    student.goto(f"{BASE}/mart/groceries?q={(item or 'cola').replace(' ', '%20')}")
    check("Students immediately see it as out of stock", visible(student.get_by_text("Out of stock")))
    if item:
        with page.expect_response(lambda r: r.request.method == "POST"):
            page.get_by_role("switch", name=re.compile(f"{item}: out of stock")).click()
        expect(page.get_by_role("switch", name=re.compile(f"{item}: in stock"))).to_be_visible()
    page.goto(f"{BASE}/seller/inventory?barcode=8901000000011")
    check("Barcode lookup opens the matching item", "Toned Milk" in page.locator("h1").inner_text())
    page.goto(f"{BASE}/seller/inventory?barcode=1234567890123")
    check("Unknown barcode offers to add it", visible(page.get_by_role("link", name="Add it as a new item")))
    page.goto(f"{BASE}/admin")
    check("Seller cannot open admin", visible(page.get_by_text("have access to the admin workspace")))
    ctx.close()

    # ── Admin: workspace landing and switch, department rule ──
    ctx = browser.new_context(**laptop)
    page = ctx.new_page()
    login(page, "admin@kuncolim.test")
    check("Admin lands on admin workspace", page.url.rstrip("/").endswith("/admin"))
    page.goto(f"{BASE}/admin/sellers")
    page.screenshot(path=f"{SHOTS}/p3-admin-sellers-laptop.png", full_page=True)
    page.fill("#name", "Second Grocer")
    page.select_option("#departmentId", index=1)  # Groceries (already taken by Kirana Store)
    page.get_by_role("button", name="Add shop").click()
    expect(page.get_by_text("already has an active shop")).to_be_visible()
    check("Admin cannot add a second Groceries shop", True)
    page.goto(f"{BASE}/account")
    check("Switch workspace is on the profile", visible(page.get_by_role("heading", name="Switch workspace")))
    page.screenshot(path=f"{SHOTS}/p3-account-switch.png", full_page=True)
    page.get_by_role("button", name=re.compile("Student — shop")).click()
    page.wait_for_url(re.compile("/mart"))
    check("Switching to Student opens Mart", "/mart" in page.url)
    page.goto(f"{BASE}/account")
    page.get_by_role("button", name="Sign out").click()
    page.wait_for_load_state("networkidle")
    login(page, "admin@kuncolim.test")
    check("Next sign-in reopens the last workspace (Student)", "/mart" in page.url)
    page.goto(f"{BASE}/account")
    page.get_by_role("button", name="Admin workspace").click()
    page.wait_for_url(re.compile("/admin"))
    ctx.close()

    # ── Sign-up: student-format emails only ──
    ctx = browser.new_context(**phone)
    page = ctx.new_page()
    page.goto(f"{BASE}/signup")
    page.fill("input[name=fullName]", "Prof Rao")
    page.fill("input[name=email]", "professor.rao@nitgoa.ac.in")
    page.fill("input[name=password]", "longenough1")
    page.click("button[type=submit]")
    expect(page.get_by_text("Use your NIT Goa student email address")).to_be_visible()
    check("Faculty-style email refused", True)
    page.get_by_role("button", name="Show").click()
    check("Show password reveals the text", page.locator("input[name=password]").get_attribute("type") == "text")
    ctx.close()

    browser.close()

failed = [n for n, ok in results if not ok]
print(f"\n{len(results) - len(failed)}/{len(results)} passed")
for n in failed:
    print("  FAILED:", n)
sys.exit(1 if failed else 0)
