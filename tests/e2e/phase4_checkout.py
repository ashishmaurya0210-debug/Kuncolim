"""Phase 4 browser checks: brief tests 01 (run progress), 07 (last-unit race), 17 (independent
slots per shop; receipt image without PIN), plus checkout details, PIN privacy and cancellation.

Usage: TEST_ACCOUNT_PASSWORD=… python3 tests/e2e/phase4_checkout.py http://127.0.0.1:8787
Needs the dev seed (catalogue + schedules) and student, student2–4, seller @kuncolim.test.
Every order it places is cancelled again at the end, and stock is restored.
"""
import os
import re
import sys
import threading
from playwright.sync_api import sync_playwright, expect

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8787"
PASSWORD = os.environ["TEST_ACCOUNT_PASSWORD"]
SHOTS = os.environ.get("SHOTS_DIR", "/tmp/kc-shots")
CHROME = os.environ.get("CHROME_PATH")
os.makedirs(SHOTS, exist_ok=True)
results = []
placed_orders = []  # (context, order url)
FALLBACK_GROUP = "If this delivery doesn’t reach its minimum"
MOVE = "Move my order once to the shop’s next delivery"
CANCEL = "Cancel this part (not counted against me)"

# Records every string drawn on a canvas, so the receipt image can be checked for the PIN.
RECORD_CANVAS = """
window.__drawn = [];
const orig = CanvasRenderingContext2D.prototype.fillText;
CanvasRenderingContext2D.prototype.fillText = function (t, ...rest) {
  window.__drawn.push(String(t));
  return orig.call(this, t, ...rest);
};
"""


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


def settled(page):
    """Waits until the instant loading screen has been replaced by the page itself (pages stream
    in after it, so reading right after navigating can catch the loading screen)."""
    page.get_by_role("status", name="Loading", exact=True).first.wait_for(state="detached", timeout=20000)


def login(page, email):
    page.goto(f"{BASE}/login")
    settled(page)
    page.fill("input[name=email]", email)
    page.fill("input[name=password]", PASSWORD)
    page.click("button[type=submit]")
    page.wait_for_load_state("networkidle")


def empty_cart(page):
    page.goto(f"{BASE}/cart")
    settled(page)
    for _ in range(20):
        remove = page.get_by_role("button", name=re.compile(r"^Remove (?!one )"))
        if remove.count() == 0:
            return
        with page.expect_response(lambda r: r.request.method == "POST"):
            remove.first.click()
        page.wait_for_load_state("networkidle")


def add(page, path, product, times=1):
    page.goto(f"{BASE}{path}")
    settled(page)
    with page.expect_response(lambda r: r.request.method == "POST"):
        page.get_by_role("button", name=f"Add {product} to cart").click()
    for _ in range(times - 1):
        with page.expect_response(lambda r: r.request.method == "POST"):
            page.get_by_role("button", name=f"Add one more {product}").click()
    page.wait_for_load_state("networkidle")


def run_total(page, dept="groceries"):
    """₹ total of the shop's next delivery (the slim card above the categories), in rupees."""
    page.goto(f"{BASE}/mart/{dept}")
    settled(page)
    text = page.locator("section[aria-label$='next delivery']").inner_text()
    m = re.search(r"₹([\d,]+(?:\.\d+)?)\s*/\s*₹([\d,]+)", text)
    return float(m.group(1).replace(",", "")) if m else None


def place(page, fallback=MOVE):
    page.goto(f"{BASE}/checkout")
    settled(page)
    for group in page.get_by_role("group", name=FALLBACK_GROUP).all():
        group.get_by_label(fallback).check()
    page.get_by_role("button", name="Place order").click()
    page.wait_for_url(re.compile(r"/orders/[0-9a-f-]{36}"), timeout=30000)
    page.wait_for_load_state("networkidle")
    placed_orders.append((page, page.url.split("?")[0]))
    return page.url.split("?")[0]


def cancel_all(page, url):
    """Cancel every cancellable part, reloading after each so the page shows server truth."""
    for _ in range(6):
        page.goto(url)
        settled(page)
        page.wait_for_load_state("networkidle")
        btns = page.get_by_role("button", name="Cancel this part")
        if btns.count() == 0:
            return
        yes = page.get_by_role("button", name="Yes, cancel")
        for _ in range(3):
            btns.first.click()
            try:
                yes.wait_for(timeout=5000)
                break
            except Exception:
                page.wait_for_timeout(500)
        yes.click()
        # The confirm box closes only after the server has cancelled.
        expect(yes).to_have_count(0, timeout=20000)


def cancel_open_orders(page):
    """Cancel anything still cancellable for this student (also leftovers from a failed run)."""
    page.goto(f"{BASE}/orders")
    settled(page)
    page.wait_for_load_state("networkidle")
    hrefs = page.eval_on_selector_all("a[href^='/orders/']", "els => els.map(e => e.getAttribute('href'))")
    for href in hrefs[:15]:
        cancel_all(page, f"{BASE}{href}")


with sync_playwright() as p:
    launch = {"args": ["--no-sandbox"]}
    if CHROME:
        launch["executable_path"] = CHROME
    browser = p.chromium.launch(**launch)
    phone = {"viewport": {"width": 390, "height": 844}, "device_scale_factor": 2}
    laptop = {"viewport": {"width": 1366, "height": 900}}

    students = {}
    for i, email in enumerate(
        ["student@kuncolim.test", "student2@kuncolim.test", "student3@kuncolim.test", "student4@kuncolim.test"]
    ):
        ctx = browser.new_context(**(phone if i % 2 == 0 else laptop), accept_downloads=True)
        ctx.add_init_script(RECORD_CANVAS)
        pg = ctx.new_page()
        login(pg, email)
        cancel_open_orders(pg)
        empty_cart(pg)
        students[email] = pg

    s1 = students["student@kuncolim.test"]

    # ── Live run card ──
    s1.goto(f"{BASE}/mart/groceries")
    settled(s1)
    card = s1.locator("section[aria-label$='next delivery']")
    check("Slim card shows the next delivery's time", re.search(r"\d[–-]\d.*[AP]M", card.inner_text()))
    check("Slim card shows order-by time", "Order by" in card.inner_text())
    times = s1.locator("section[aria-label$='delivery times']")
    check("Delivery times card marks the next delivery", "Next" in times.locator("li").first.inner_text())
    s1.screenshot(path=f"{SHOTS}/p4-mart-runcard-phone.png")
    s1.goto(f"{BASE}/food")
    settled(s1)
    check("Restaurant cards show a drop window", s1.locator("a[href^='/food/'] >> text=/[AP]M/").count() > 0)

    # ── Test 17: two shops, different slots, one receipt each; food stays in the cart ──
    add(s1, "/mart/groceries", "Classic Salted Chips", 2)
    add(s1, "/mart/fruit", "Bananas")
    add(s1, "/food/bun-street", "Paneer Burger")
    s1.goto(f"{BASE}/cart")
    settled(s1)
    check("Cart offers Proceed to checkout", visible(s1.get_by_role("link", name="Proceed to checkout")))
    s1.get_by_role("link", name="Proceed to checkout").click()
    s1.wait_for_url(re.compile("/checkout"))
    s1.wait_for_load_state("networkidle")
    sections = s1.locator("section[aria-labelledby^='co-']")
    check("17 checkout has one section per Mart shop", sections.count() == 2)
    check("17 food note shown", visible(s1.get_by_text("Food ordering opens with online payment")))
    check("17 pay now is ₹0 (COD)", s1.get_by_text("Pay now").count() == 2)
    s1.screenshot(path=f"{SHOTS}/p4-checkout-phone.png", full_page=True)

    # Choose a later slot for the fruit shop only.
    fruit = s1.locator("section[aria-labelledby^='co-']", has_text="Fresh Basket")
    kirana = s1.locator("section[aria-labelledby^='co-']", has_text="Kirana Store")
    fruit_select = fruit.get_by_label("Delivery slot")
    options = fruit_select.locator("option").all_inner_texts()
    kirana_before = kirana.get_by_label("Delivery slot").input_value()
    if len(options) > 1:
        fruit_select.select_option(index=len(options) - 1)
    check("17 changing one shop's slot leaves the other unchanged",
          kirana.get_by_label("Delivery slot").input_value() == kirana_before)
    fruit_label = fruit_select.locator("option:checked").inner_text()
    kirana_label = kirana.get_by_label("Delivery slot").locator("option:checked").inner_text()

    # Fallback is required.
    s1.get_by_role("button", name="Place order").click()
    check("Fallback must be chosen", visible(s1.get_by_role("alert").filter(has_text="cannot deliver")))

    for group in s1.get_by_role("group", name=FALLBACK_GROUP).all():
        group.get_by_label(MOVE).check()
    s1.get_by_role("button", name="Place order").click()
    s1.wait_for_url(re.compile(r"/orders/[0-9a-f-]{36}"), timeout=30000)
    s1.wait_for_load_state("networkidle")
    order_url = s1.url.split("?")[0]
    placed_orders.append((s1, order_url))
    receipts = s1.locator("section[aria-labelledby^='sub-']")
    check("17 one receipt per shop", receipts.count() == 2)
    codes = re.findall(r"KN\d+-\d", s1.locator("main").inner_text())
    check("17 separate order codes", len(set(codes)) == 2)
    fruit_rcpt = receipts.filter(has_text="Fresh Basket").inner_text()
    kirana_rcpt = receipts.filter(has_text="Kirana Store").inner_text()
    fruit_window = re.search(r"\d[\d:]*(?: [AP]M)?–\d[\d:]* [AP]M", fruit_label).group(0)
    kirana_window = re.search(r"\d[\d:]*(?: [AP]M)?–\d[\d:]* [AP]M", kirana_label).group(0)
    check("17 each receipt keeps its own slot", fruit_window in fruit_rcpt and kirana_window in kirana_rcpt)
    s1.goto(f"{BASE}/cart")
    settled(s1)
    check("17 food stays in the cart after ordering",
          visible(s1.get_by_text("Paneer Burger")) and s1.get_by_text("Classic Salted Chips").count() == 0)

    # PIN: hidden until tapped; never in the receipt image.
    s1.goto(order_url)
    settled(s1)
    first = s1.locator("section[aria-labelledby^='sub-']").first
    check("PIN hidden by default", re.search(r"\bPIN\s+\d{4}\b", first.inner_text()) is None)
    first.get_by_role("button", name="Show pickup PIN").click()
    pin_el = first.locator("span[aria-label^='PIN ']")
    expect(pin_el).to_be_visible()
    pin = pin_el.inner_text().strip()
    check("PIN is 4 digits", re.fullmatch(r"\d{4}", pin) is not None)
    s1.screenshot(path=f"{SHOTS}/p4-order-phone.png", full_page=True)
    with s1.expect_download() as dl:
        first.get_by_role("button", name="Download receipt").click()
    path = dl.value.path()
    with open(path, "rb") as f:
        check("17 receipt downloads as a PNG", f.read(8) == b"\x89PNG\r\n\x1a\n")
    drawn = s1.evaluate("window.__drawn")
    check("17 receipt image has the order code", any(re.search(r"KN\d+-\d", t) for t in drawn))
    check("17 receipt image never shows the PIN", not any(pin in t for t in drawn))

    # Another student cannot open this order.
    s2 = students["student2@kuncolim.test"]
    s2.goto(order_url)
    settled(s2)
    check("Another student gets not found for someone else's order",
          s2.get_by_text(re.compile("not found|could not be found", re.I)).count() > 0)

    # Seller page never shows PINs (Orders tab, when present).
    cancel_all(s1, order_url)
    s1.goto(order_url)
    settled(s1)
    check("Cancelled parts show as cancelled", s1.get_by_text("Cancelled", exact=True).count() >= 2)
    check("No PIN button after cancelling", s1.get_by_role("button", name="Show pickup PIN").count() == 0)
    s1.goto(f"{BASE}/orders")
    settled(s1)
    check("Orders list shows the order", s1.get_by_text(re.compile(r"Order \d+")).count() >= 1)
    empty_cart(s1)

    # ── Test 01: four students order from the same run; progress grows; a cancel lowers it ──
    before = run_total(s1)
    check("01 run card shows a total", before is not None)
    urls = []
    for email, pg in students.items():
        add(pg, "/mart/groceries", "Instant Noodles", 5)  # ₹14 × 5 = ₹70
        urls.append((pg, place(pg)))
    after = run_total(s1)
    check("01 run total rises by the four orders (₹280)", after is not None and abs(after - before - 280) < 0.01)
    s1.goto(f"{BASE}/mart/groceries")
    settled(s1)
    s1.screenshot(path=f"{SHOTS}/p4-run-progress-phone.png")
    # Seller Orders tab: codes, items and cash due — never the PIN.
    pg1, url1 = urls[0]
    pg1.goto(url1)
    settled(pg1)
    pg1.get_by_role("button", name="Show pickup PIN").first.click()
    pin1_el = pg1.locator("span[aria-label^='PIN ']").first
    expect(pin1_el).to_be_visible()
    pin1 = pin1_el.inner_text().strip()
    code1 = re.search(r"KN\d+-\d", pg1.locator("main").inner_text()).group(0)
    sctx = browser.new_context(**phone)
    seller = sctx.new_page()
    login(seller, "seller@kuncolim.test")
    seller.goto(f"{BASE}/seller")
    settled(seller)
    seller.wait_for_url(re.compile("/seller/orders"))
    seller_text = seller.locator("main").inner_text()
    check("Seller home opens Orders", "Deliveries" in seller_text)
    check("Seller sees the student's order code", code1 in seller_text)
    check("Seller sees cash to collect", "Collect in cash" in seller_text)
    check("Seller page never shows the PIN", re.search(rf"\b{pin1}\b", seller_text) is None and "Show pickup PIN" not in seller_text)
    seller.screenshot(path=f"{SHOTS}/p4-seller-orders-phone.png", full_page=True)

    pg4, url4 = urls[3]
    cancel_all(pg4, url4)
    after_cancel = run_total(s1)
    check("01 a cancellation lowers the run total (₹70)",
          after_cancel is not None and abs(after - after_cancel - 70) < 0.01)

    # ── Test 07: two students race for the last tracked unit ──
    def set_on_hand(value):
        seller.goto(f"{BASE}/seller/inventory?q=Glucose")
        settled(seller)
        field = seller.get_by_label("Quantity of Glucose Biscuits in shop")
        field.fill(str(value))
        field.locator("xpath=ancestor::form").get_by_role("button", name="Save").click()
        status = field.locator("xpath=ancestor::form").get_by_role("status")
        expect(status).to_be_visible()
        return status.inner_text()

    msg = set_on_hand(0)
    m = re.search(r"At least (\d+)", msg)
    held = int(m.group(1)) if m else 0
    check("07 seller set stock to one available unit", "Saved" in set_on_hand(held + 1))

    a, b = students["student2@kuncolim.test"], students["student3@kuncolim.test"]
    for pg in (a, b):
        empty_cart(pg)
        add(pg, "/mart/groceries", "Glucose Biscuits")
        pg.goto(f"{BASE}/checkout")
        settled(pg)
        for group in pg.get_by_role("group", name=FALLBACK_GROUP).all():
            group.get_by_label(CANCEL).check()
    # Both tap Place order at the same moment.
    clicks = [a.get_by_role("button", name="Place order"), b.get_by_role("button", name="Place order")]
    clicks[0].click(no_wait_after=True)
    clicks[1].click(no_wait_after=True)
    outcomes = []
    for pg in (a, b):
        try:
            pg.wait_for_url(re.compile(r"/orders/[0-9a-f-]{36}"), timeout=20000)
            pg.wait_for_load_state("networkidle")
            outcomes.append("placed")
            placed_orders.append((pg, pg.url.split("?")[0]))
        except Exception:
            alert = pg.get_by_role("alert").filter(has_text=re.compile(r"\w"))
            outcomes.append(alert.first.inner_text() if alert.count() else "none")
    check("07 exactly one student gets the last unit", outcomes.count("placed") == 1)
    loser = [o for o in outcomes if o != "placed"]
    check("07 the other is told it ran out", bool(loser) and "Only 0 left" in loser[0])
    print("   07 outcomes:", outcomes)

    # ── Seller edits own schedule (preview → confirm), then puts it back ──
    def edit_minimum(page, value):
        sched = page.get_by_role("region", name="Delivery schedule").first
        sched.get_by_role("button", name="Edit").click()
        form = page.get_by_role("form", name="Edit schedule")
        form.get_by_label("Minimum order total for the delivery (₹)").fill(value)
        form.get_by_role("button", name="Save schedule").click()
        dialog = page.get_by_role("alertdialog", name="Confirm schedule change")
        dialog.wait_for(timeout=15000)
        shown = dialog.inner_text()
        dialog.get_by_role("button", name="Save changes").click()
        expect(page.get_by_role("status").filter(has_text="Saved")).to_be_visible(timeout=15000)
        return shown

    seller.goto(f"{BASE}/seller/schedule")
    settled(seller)
    seller.wait_for_load_state("networkidle")
    check("Seller schedule lists Kirana's run", "Daily" in seller.locator("main").inner_text())
    shown = edit_minimum(seller, "1200")
    check("Schedule edit asks before changing upcoming deliveries", "upcoming deliver" in shown)
    seller.goto(f"{BASE}/seller/schedule")
    settled(seller)
    check("Seller schedule shows the new minimum", "minimum ₹1,200" in seller.locator("main").inner_text())
    seller.screenshot(path=f"{SHOTS}/p4-seller-schedule-phone.png", full_page=True)
    edit_minimum(seller, "1000")
    seller.goto(f"{BASE}/seller/schedule")
    settled(seller)
    check("Seller schedule restored", "minimum ₹1,000" in seller.locator("main").inner_text())

    # ── Admin edits everything: another shop's schedule, pickup points, settings ──
    actx = browser.new_context(**laptop)
    admin = actx.new_page()
    login(admin, "admin@kuncolim.test")
    admin.goto(f"{BASE}/admin/pickup-points")
    settled(admin)
    admin.wait_for_load_state("networkidle")
    # Undo a rename left behind by an interrupted earlier run.
    leftover = admin.get_by_label("Name of Hostel Gate 2 (back)", exact=True)
    if leftover.count():
        sw = admin.get_by_role("switch", name="Hostel Gate 2 (back): off")
        if sw.count():
            sw.click()
            expect(admin.get_by_role("switch", name="Hostel Gate 2 (back): on")).to_be_visible(timeout=15000)
        leftover.fill("Hostel Gate 2")
        leftover.locator("xpath=ancestor::form").get_by_role("button", name="Rename").click()
        expect(admin.get_by_role("status").filter(has_text="Saved")).to_be_visible(timeout=15000)
        admin.goto(f"{BASE}/admin/pickup-points")
        settled(admin)
        admin.wait_for_load_state("networkidle")
    admin.goto(f"{BASE}/admin/schedules?shop=paper-point")
    settled(admin)
    admin.wait_for_load_state("networkidle")
    check("Admin opens Paper Point's schedule", "Mon–Sat" in admin.locator("main").inner_text())
    edit_minimum(admin, "350")
    admin.goto(f"{BASE}/admin/schedules?shop=paper-point")
    settled(admin)
    check("Admin changed another shop's minimum", "minimum ₹350" in admin.locator("main").inner_text())
    admin.screenshot(path=f"{SHOTS}/p4-admin-schedules-laptop.png", full_page=True)
    edit_minimum(admin, "300")
    admin.goto(f"{BASE}/admin/schedules?shop=paper-point")
    settled(admin)
    check("Schedule edits keep both pickup points",
          "Hostel Gate 1, Hostel Gate 2" in admin.get_by_role("region", name="Delivery schedule").first.inner_text())

    admin.goto(f"{BASE}/admin/pickup-points")
    settled(admin)
    admin.wait_for_load_state("networkidle")
    gate2 = admin.get_by_label("Name of Hostel Gate 2", exact=True)
    gate2.fill("Hostel Gate 2 (back)")
    gate2.locator("xpath=ancestor::form").get_by_role("button", name="Rename").click()
    expect(admin.get_by_role("status").filter(has_text="Saved")).to_be_visible(timeout=15000)
    pickup_btn = s1.get_by_role("button", name=re.compile("Change pickup point"))
    s1.goto(f"{BASE}/mart/groceries")
    settled(s1)
    s1.wait_for_load_state("networkidle")
    pickup_btn.click()
    check("Renamed pickup point shows to shoppers", visible(s1.get_by_text("Hostel Gate 2 (back)").first))
    # A point that open orders still use cannot be switched off (Phase 5). The test's own open
    # orders use Hostel Gate 1; if the switch ever goes through, put it back on at once.
    admin.goto(f"{BASE}/admin/pickup-points")
    settled(admin)
    admin.wait_for_load_state("networkidle")
    admin.get_by_role("switch", name="Hostel Gate 1: on").click()
    refused = admin.get_by_role("status").filter(has_text="still use this pickup point")
    try:
        refused.wait_for(timeout=15000)
        blocked = True
    except Exception:
        blocked = False
    gate1_off = admin.get_by_role("switch", name="Hostel Gate 1: off")
    if gate1_off.count():
        blocked = False
        gate1_off.click()
        expect(admin.get_by_role("switch", name="Hostel Gate 1: on")).to_be_visible(timeout=15000)
    check("A pickup point that open orders use cannot be switched off", blocked)
    gate2 = admin.get_by_label("Name of Hostel Gate 2 (back)", exact=True)
    gate2.fill("Hostel Gate 2")
    gate2.locator("xpath=ancestor::form").get_by_role("button", name="Rename").click()
    expect(admin.get_by_role("status").filter(has_text="Saved")).to_be_visible(timeout=15000)
    admin.goto(f"{BASE}/admin/pickup-points")
    settled(admin)
    check("Pickup point restored", admin.get_by_label("Name of Hostel Gate 2", exact=True).count() == 1)
    admin.screenshot(path=f"{SHOTS}/p4-admin-pickup-laptop.png", full_page=True)

    admin.goto(f"{BASE}/admin/settings")
    settled(admin)
    gap = admin.get_by_label(re.compile("Minimum gap"))
    original_gap = gap.input_value()
    gap.fill("45")
    admin.get_by_role("button", name="Save settings").click()
    expect(admin.get_by_role("status").filter(has_text="Saved")).to_be_visible(timeout=15000)
    admin.goto(f"{BASE}/admin/settings")
    settled(admin)
    check("Admin changed the order-by gap", admin.get_by_label(re.compile("Minimum gap")).input_value() == "45")
    admin.get_by_label(re.compile("Minimum gap")).fill(original_gap)
    admin.get_by_role("button", name="Save settings").click()
    expect(admin.get_by_role("status").filter(has_text="Saved")).to_be_visible(timeout=15000)

    # Students and sellers cannot open admin screens.
    seller.goto(f"{BASE}/admin/pickup-points")
    settled(seller)
    check("Seller cannot open admin pickup points", seller.get_by_role("button", name="Rename").count() == 0)

    # ── Clean up: cancel everything placed, restore stock ──
    for pg, url in placed_orders:
        cancel_all(pg, url)
    set_on_hand(held + 10)
    for pg in students.values():
        empty_cart(pg)

    browser.close()

failed = [n for n, ok in results if not ok]
print(f"\n{len(results) - len(failed)}/{len(results)} passed")
sys.exit(1 if failed else 0)
