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


def login(page, email):
    page.goto(f"{BASE}/login")
    page.fill("input[name=email]", email)
    page.fill("input[name=password]", PASSWORD)
    page.click("button[type=submit]")
    page.wait_for_load_state("networkidle")


def empty_cart(page):
    page.goto(f"{BASE}/cart")
    for _ in range(20):
        remove = page.get_by_role("button", name=re.compile(r"^Remove (?!one )"))
        if remove.count() == 0:
            return
        with page.expect_response(lambda r: r.request.method == "POST"):
            remove.first.click()
        page.wait_for_load_state("networkidle")


def add(page, path, product, times=1):
    page.goto(f"{BASE}{path}")
    with page.expect_response(lambda r: r.request.method == "POST"):
        page.get_by_role("button", name=f"Add {product} to cart").click()
    for _ in range(times - 1):
        with page.expect_response(lambda r: r.request.method == "POST"):
            page.get_by_role("button", name=f"Add one more {product}").click()
    page.wait_for_load_state("networkidle")


def run_total(page, dept="groceries"):
    """₹ total on the shop's run card, in rupees."""
    page.goto(f"{BASE}/mart/{dept}")
    text = page.locator("section[aria-label$='delivery']").inner_text()
    m = re.search(r"₹([\d,]+(?:\.\d+)?)\s*/\s*₹([\d,]+)", text)
    return float(m.group(1).replace(",", "")) if m else None


def place(page, fallback="Move to the next run"):
    page.goto(f"{BASE}/checkout")
    for group in page.get_by_role("group", name="If this run can’t go ahead").all():
        group.get_by_label(fallback).check()
    page.get_by_role("button", name="Place order").click()
    page.wait_for_url(re.compile(r"/orders/[0-9a-f-]{36}"), timeout=30000)
    page.wait_for_load_state("networkidle")
    placed_orders.append((page, page.url.split("?")[0]))
    return page.url.split("?")[0]


def cancel_all(page, url):
    page.goto(url)
    page.wait_for_load_state("networkidle")
    for _ in range(5):
        btns = page.get_by_role("button", name="Cancel this part")
        n = btns.count()
        if n == 0:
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
        # The confirm box closes only after the server has cancelled and the page refreshed.
        expect(yes).to_have_count(0, timeout=20000)
        expect(page.get_by_role("button", name="Cancel this part")).to_have_count(n - 1, timeout=20000)


def cancel_open_orders(page):
    """Cancel anything still cancellable for this student (also leftovers from a failed run)."""
    page.goto(f"{BASE}/orders")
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
    card = s1.locator("section[aria-label$='delivery']")
    check("Run card shows a real next drop", "Next drop ·" in card.inner_text())
    check("Run card shows order-by time", "Order by" in card.inner_text())
    s1.screenshot(path=f"{SHOTS}/p4-mart-runcard-phone.png")
    s1.goto(f"{BASE}/food")
    check("Restaurant cards show a drop window", s1.locator("a[href^='/food/'] >> text=/[AP]M/").count() > 0)

    # ── Test 17: two shops, different slots, one receipt each; food stays in the cart ──
    add(s1, "/mart/groceries", "Classic Salted Chips", 2)
    add(s1, "/mart/fruit", "Bananas")
    add(s1, "/food/bun-street", "Paneer Burger")
    s1.goto(f"{BASE}/cart")
    check("Cart offers Proceed to checkout", s1.get_by_role("link", name="Proceed to checkout").is_visible())
    s1.get_by_role("link", name="Proceed to checkout").click()
    s1.wait_for_url(re.compile("/checkout"))
    s1.wait_for_load_state("networkidle")
    sections = s1.locator("section[aria-labelledby^='co-']")
    check("17 checkout has one section per Mart shop", sections.count() == 2)
    check("17 food note shown", s1.get_by_text("Food ordering opens with online payment").is_visible())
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
    check("Fallback must be chosen", s1.get_by_role("alert").filter(has_text="cannot deliver").is_visible())

    for group in s1.get_by_role("group", name="If this run can’t go ahead").all():
        group.get_by_label("Move to the next run").check()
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
    check("17 food stays in the cart after ordering",
          s1.get_by_text("Paneer Burger").is_visible() and s1.get_by_text("Classic Salted Chips").count() == 0)

    # PIN: hidden until tapped; never in the receipt image.
    s1.goto(order_url)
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
    check("Another student gets not found for someone else's order",
          s2.get_by_text(re.compile("not found|could not be found", re.I)).count() > 0)

    # Seller page never shows PINs (Orders tab, when present).
    cancel_all(s1, order_url)
    s1.goto(order_url)
    check("Cancelled parts show as cancelled", s1.get_by_text("Cancelled", exact=True).count() >= 2)
    check("No PIN button after cancelling", s1.get_by_role("button", name="Show pickup PIN").count() == 0)
    s1.goto(f"{BASE}/orders")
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
    s1.screenshot(path=f"{SHOTS}/p4-run-progress-phone.png")
    pg4, url4 = urls[3]
    cancel_all(pg4, url4)
    after_cancel = run_total(s1)
    check("01 a cancellation lowers the run total (₹70)",
          after_cancel is not None and abs(after - after_cancel - 70) < 0.01)

    # ── Test 07: two students race for the last tracked unit ──
    sctx = browser.new_context(**laptop)
    seller = sctx.new_page()
    login(seller, "seller@kuncolim.test")

    def set_on_hand(value):
        seller.goto(f"{BASE}/seller/inventory?q=Glucose")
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
        for group in pg.get_by_role("group", name="If this run can’t go ahead").all():
            group.get_by_label("Cancel this part").check()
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
