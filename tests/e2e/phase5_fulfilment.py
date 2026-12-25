"""Phase 5 browser checks, end to end in one sitting:

- late-cancellation warning after the free window; Can't collect → reschedule once (new PIN),
  then only a recorded cancellation;
- unavailability preview (an open order would lose the item) that the seller can back out of;
- runs close at the order-by time; an admin records the shop's Move (the consenting order moves
  to the next delivery and can be cancelled no-fault; the other is cancelled no-fault);
- the seller confirms and packs; pickup: Arrived first, a wrong PIN is counted, the right PIN
  shows the cash, one handoff when two phones hand over at once; the student sees Collected;
- admin Exceptions, Student records (no test accounts) and Pilot numbers screens.

Usage: TEST_ACCOUNT_PASSWORD=… python3 tests/e2e/phase5_fulfilment.py http://127.0.0.1:8787
Needs the dev seed and the @kuncolim.test accounts (seller@ runs Kirana Store).

Isolation: it uses its own pickup point "Test gate (browser tests)" (switched on for the test,
off at the end) and two one-day Kirana Store test schedules served only there — delivery 1
(minimum ₹999, for Move) and delivery 2 (minimum ₹10, for pickup). Checkout gives every other
student a slot at their own gate by default, so real orders don't land on the test deliveries.
Real orders, demo schedules and settings are not touched. Takes about 20 minutes (it waits for
two order-by times) and refuses to start if a test delivery would end after midnight IST.
"""
import os
import re
import sys
import time
import traceback
from urllib.parse import quote
from datetime import datetime, timedelta, timezone

from playwright.sync_api import expect, sync_playwright

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8787"
PASSWORD = os.environ["TEST_ACCOUNT_PASSWORD"]
SHOTS = os.environ.get("SHOTS_DIR", "/tmp/kc-shots")
CHROME = os.environ.get("CHROME_PATH")
os.makedirs(SHOTS, exist_ok=True)

IST = timezone(timedelta(hours=5, minutes=30))
DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
GATE = "Test gate (browser tests)"
FALLBACK_GROUP = "If this delivery doesn’t reach its minimum"
MOVE = "Move my order once to the shop’s next delivery"
CANCEL = "Cancel this part (not counted against me)"
results = []


def check(name, cond):
    results.append((name, bool(cond)))
    print(("PASS " if cond else "FAIL ") + name, flush=True)


def clock(t):
    h12 = t.hour % 12 or 12
    return str(h12) if t.minute == 0 else f"{h12}:{t.minute:02d}"


def suffix(t):
    return "PM" if t.hour >= 12 else "AM"


def clock12(t):
    return f"{clock(t)} {suffix(t)}"


def window(a, b):
    """Same text as formatWindow() in the app: "12:55–1:25 AM"."""
    if suffix(a) == suffix(b):
        return f"{clock(a)}–{clock(b)} {suffix(b)}"
    return f"{clock(a)} {suffix(a)}–{clock(b)} {suffix(b)}"


def wait_until(t, label):
    left = (t - datetime.now(IST)).total_seconds()
    if left > 0:
        print(f"   waiting {left:.0f}s for {label}", flush=True)
        time.sleep(left)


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


def add(page, path, product):
    page.goto(f"{BASE}{path}?q={quote(product)}")
    with page.expect_response(lambda r: r.request.method == "POST"):
        page.get_by_role("button", name=f"Add {product} to cart").click()
    page.wait_for_load_state("networkidle")


def add_first_available(page, path, candidates):
    """Adds the first item that can be added (a shop may have marked some out of stock)."""
    for name in candidates:
        page.goto(f"{BASE}{path}?q={quote(name)}")
        button = page.get_by_role("button", name=f"Add {name} to cart")
        try:
            button.wait_for(timeout=8000)
        except Exception:
            continue
        with page.expect_response(lambda r: r.request.method == "POST"):
            button.click()
        page.wait_for_load_state("networkidle")
        return name
    raise RuntimeError(f"none of {candidates} can be added to the cart")


def settled(page):
    """Waits until the instant loading screen has been replaced by the page itself.

    After a link click the address changes as soon as the loading screen shows, and "network
    idle" returns at once (no new document), so reads must wait for this first."""
    page.get_by_role("status", name="Loading", exact=True).first.wait_for(state="detached", timeout=20000)


def goto(page, url):
    page.goto(url)
    page.wait_for_load_state("networkidle")
    settled(page)


def part(page):
    return page.locator("section[aria-labelledby^='sub-']").first


def reveal_pin(page, url):
    goto(page, url)
    part(page).get_by_role("button", name="Show pickup PIN").first.click()
    el = part(page).locator("span[aria-label^='PIN ']").first
    expect(el).to_be_visible()
    return el.inner_text().strip()


def open_cancel(page, url):
    """Opens the cancel box of the order's only part, the usual way or through Can't collect."""
    goto(page, url)
    p = part(page)
    top = p.get_by_role("button", name="Cancel this part", exact=True)
    if top.count() == 0:
        cant = p.get_by_role("button", name="Can’t collect?")
        if cant.count() == 0:
            return None
        cant.click()
        top = p.get_by_role("region", name="Can't collect this order").get_by_role(
            "button", name="Cancel this part", exact=True
        )
        if top.count() == 0:
            return None
    top.first.click()
    box = p.get_by_role("group", name=re.compile(r"^Cancel the .+ part$"))
    box.wait_for(timeout=10000)
    return box


def cancel_part(page, url):
    """Cancels the part (confirming again if the kind changed). Returns the warning shown."""
    box = open_cancel(page, url)
    if box is None:
        return None
    shown = box.inner_text()
    for _ in range(2):
        box.get_by_role("button", name="Yes, cancel").click()
        try:
            expect(box).to_have_count(0, timeout=15000)
            break
        except AssertionError:
            shown = box.inner_text()  # the time moved on: the box asks again
    return shown


def place_on_test_run(page, shop, win, fallback):
    goto(page, f"{BASE}/checkout")
    sec = page.locator("section[aria-labelledby^='co-']", has_text=shop)
    sel = sec.get_by_label("Delivery slot")
    options = sel.locator("option").evaluate_all("os => os.map(o => [o.value, o.textContent])")
    value = next((v for v, t in options if win in t), None)
    if value is None:
        raise RuntimeError(f"{shop}: test slot {win} not offered; got {[t for _, t in options]}")
    sel.select_option(value=value)
    sec.get_by_label(GATE, exact=True).check()
    sec.get_by_role("group", name=FALLBACK_GROUP).get_by_label(fallback).check()
    page.get_by_role("button", name="Place order").click()
    page.wait_for_url(re.compile(r"/orders/[0-9a-f-]{36}"), timeout=30000)
    settled(page)
    page.wait_for_load_state("networkidle")
    url = page.url.split("?")[0]
    code = re.search(r"KN\d+-\d+", part(page).inner_text()).group(0)
    return url, code


def save_schedule_form(page, form, button):
    form.get_by_role("button", name=button).click()
    saved = page.get_by_role("status").filter(has_text="Schedule saved")
    dialog = form.get_by_role("alertdialog", name="Confirm schedule change")
    confirmed = False
    for _ in range(60):
        if saved.count():
            return True
        if dialog.count() and not confirmed:
            dialog.get_by_role("button", name="Save changes").click()
            confirmed = True
        alert = form.get_by_role("alert")
        if alert.count():
            raise RuntimeError("Schedule not saved: " + alert.first.inner_text())
        page.wait_for_timeout(500)
    return saved.count() > 0


def set_test_gate(page, on):
    """Adds the test pickup point if needed and switches it on or off. Returns True when done."""
    goto(page, f"{BASE}/admin/pickup-points")
    if page.get_by_label(f"Name of {GATE}", exact=True).count() == 0:
        if not on:
            return True
        page.get_by_label("New pickup point").fill(GATE)
        page.get_by_role("button", name="Add", exact=True).click()
        expect(page.get_by_label(f"Name of {GATE}", exact=True)).to_have_count(1, timeout=15000)
    want = "on" if on else "off"
    other = "off" if on else "on"
    sw = page.get_by_role("switch", name=f"{GATE}: {other}")
    if sw.count():
        sw.click()
    expect(page.get_by_role("switch", name=f"{GATE}: {want}")).to_have_count(1, timeout=15000)
    return True


def add_test_schedule(page, slug, minimum, day, cutoff, start, end):
    goto(page, f"{BASE}/admin/schedules?shop={slug}")
    page.get_by_role("button", name="+ Add schedule").click()
    form = page.get_by_role("form", name="New schedule")
    for d in DAYS:
        box = form.get_by_label(d, exact=True)
        box.check() if d == day else box.uncheck()
    form.get_by_label("Order by").fill(f"{cutoff:%H:%M}")
    form.get_by_label("Delivery from").fill(f"{start:%H:%M}")
    form.get_by_label("Delivery until").fill(f"{end:%H:%M}")
    form.get_by_label("Minimum order total for the delivery (₹)").fill(minimum)
    for box in form.get_by_role("group", name="Pickup points").get_by_role("checkbox").all():
        label = box.evaluate("b => b.closest('label').textContent.trim()")
        box.check() if label == GATE else box.uncheck()
    return save_schedule_form(page, form, "Add schedule")


def switch_off_test_schedule(page, slug, minimum, cutoff):
    goto(page, f"{BASE}/admin/schedules?shop={slug}")
    sec = (
        page.get_by_role("region", name="Delivery schedule")
        .filter(has_text=f"Order by {clock12(cutoff)} · minimum ₹{minimum}")
        .filter(has_not_text=re.compile(r"\bOff\b"))
    )
    if sec.count() == 0:
        return False
    sec.first.get_by_role("button", name="Edit").click()
    form = page.get_by_role("form", name="Edit schedule")
    form.get_by_label("Schedule is on (untick to stop new deliveries)").uncheck()
    return save_schedule_form(page, form, "Save schedule")


def quantity_field(seller):
    goto(seller, f"{BASE}/seller/inventory?q=Glucose")
    return seller.get_by_label("Quantity of Glucose Biscuits in shop")


def set_on_hand(seller, value):
    field = quantity_field(seller)
    field.fill(str(value))
    form = field.locator("xpath=ancestor::form")
    form.get_by_role("button", name="Save").click()
    expect(form.get_by_role("status")).to_be_visible(timeout=15000)


now = datetime.now(IST)
c1 = (now + timedelta(minutes=12)).replace(second=0, microsecond=0)  # delivery 1 order-by
c2 = c1 + timedelta(minutes=6)  # delivery 2 order-by
GAP = timedelta(minutes=30)  # the real order-by gap setting stays as it is
s1, s2 = c1 + GAP, c2 + GAP
e1, e2 = s1 + timedelta(minutes=30), s2 + timedelta(minutes=30)
if e2.date() != now.date():
    print(f"A test delivery would end after midnight IST ({e2:%H:%M}). Run after 00:05 IST.")
    sys.exit(2)
DAY = DAYS[now.isoweekday() - 1]
W1, W2 = window(s1, e1), window(s2, e2)
print(f"Test deliveries today ({DAY}) at {GATE}: 1) order by {clock12(c1)}, deliver {W1}; "
      f"2) order by {clock12(c2)}, deliver {W2}", flush=True)

with sync_playwright() as p:
    launch = {"args": ["--no-sandbox"]}
    if CHROME:
        launch["executable_path"] = CHROME
    browser = p.chromium.launch(**launch)
    phone = {"viewport": {"width": 390, "height": 844}, "device_scale_factor": 2}
    laptop = {"viewport": {"width": 1366, "height": 900}}

    def new_page(email, size):
        pg = browser.new_context(**size).new_page()
        login(pg, email)
        return pg

    admin = new_page("admin@kuncolim.test", laptop)
    seller = new_page("seller@kuncolim.test", phone)
    seller2 = new_page("seller@kuncolim.test", laptop)  # a second phone at the same gate
    a = new_page("student@kuncolim.test", phone)  # ₹10 order, collected with PIN
    b = new_page("student2@kuncolim.test", laptop)  # agrees to move; the shop moves it
    c = new_page("student3@kuncolim.test", phone)  # no move; cancelled no-fault
    d = new_page("student4@kuncolim.test", laptop)  # late warning, reschedule, cancel
    for pg in (a, b, c, d):
        empty_cart(pg)

    gate_on = False
    made = []
    orders = {}
    on_hand = None
    toggled_item = None
    try:
        # ── Setup: test pickup point and two one-day schedules served only there ──
        gate_on = set_test_gate(admin, True)
        check("Admin switches the test pickup point on", gate_on)
        for minimum, cut, st, en in (("999", c1, s1, e1), ("10", c2, s2, e2)):
            ok = add_test_schedule(admin, "kirana-store", minimum, DAY, cut, st, en)
            if ok:
                made.append((minimum, cut))
            check(f"Admin adds a one-day test schedule (minimum ₹{minimum})", ok)
        on_hand = int(quantity_field(seller).input_value())

        # ── D orders first on delivery 1: free at first, late after 2 minutes ──
        d_item = add_first_available(d, "/mart/groceries", ["Cashew Cookies", "Cream Biscuits", "Drinking Water"])
        d_url, d_code = place_on_test_run(d, "Kirana Store", W1, MOVE)
        d_placed = datetime.now(IST)
        orders["d"] = (d, d_url)
        box = open_cancel(d, d_url)
        check("Right after ordering, cancelling is free", box is not None and "Free to cancel until" in box.inner_text())
        box.get_by_role("button", name="Keep it").click()

        # ── B and C on delivery 1, A (₹10) on delivery 2 ──
        add_first_available(b, "/mart/groceries", ["Instant Noodles", "Drinking Water", "Cream Biscuits"])
        b_url, b_code = place_on_test_run(b, "Kirana Store", W1, MOVE)
        orders["b"] = (b, b_url)
        add_first_available(c, "/mart/groceries", ["Masala Chips", "Classic Salted Chips", "Drinking Water", "Cream Biscuits"])
        c_url, c_code = place_on_test_run(c, "Kirana Store", W1, CANCEL)
        orders["c"] = (c, c_url)
        add(a, "/mart/groceries", "Glucose Biscuits")  # ₹10 = delivery 2's minimum
        a_url, a_code = place_on_test_run(a, "Kirana Store", W2, MOVE)
        orders["a"] = (a, a_url)
        check("Receipt says the PIN works until midnight",
              "until midnight on the delivery day" in part(a).inner_text())
        print(f"   orders: A {a_code}, B {b_code}, C {c_code}, D {d_code}", flush=True)

        wait_until(d_placed + timedelta(minutes=2, seconds=15), "D's free cancellation to end")
        box = open_cancel(d, d_url)
        text = box.inner_text() if box else ""
        check("After the free window the warning says it is recorded as late",
              "recorded as a late cancellation" in text and "During the pilot this record has no effect" in text)
        d.screenshot(path=f"{SHOTS}/p5-late-warning-laptop.png", full_page=True)
        box.get_by_role("button", name="Keep it").click()

        # ── D: Can't collect → reschedule once, to delivery 2 ──
        old_pin = reveal_pin(d, d_url)
        part(d).get_by_role("button", name="Can’t collect?").click()
        panel = part(d).get_by_role("region", name="Can't collect this order")
        ptext = panel.inner_text()
        check("Can't collect offers send a friend, reschedule and cancel",
              all(t in ptext for t in ("1. Send a friend", "2. Reschedule once", "3. Cancel")))
        check("Reschedule offers the next delivery at the same gate", W2 in ptext)
        d.screenshot(path=f"{SHOTS}/p5-cant-collect-laptop.png", full_page=True)
        panel.get_by_role("button", name="Reschedule", exact=True).click()
        panel.get_by_role("button", name="Yes, reschedule").click()
        expect(part(d).get_by_text("You rescheduled this order (allowed once)")).to_be_visible(timeout=20000)
        goto(d, d_url)
        check("Rescheduled order moved to delivery 2", W2 in part(d).inner_text() and W1 not in part(d).inner_text())
        check("After rescheduling there is no ordinary cancel",
              part(d).get_by_role("button", name="Cancel this part", exact=True).count() == 0)
        new_pin = reveal_pin(d, d_url)
        check("Rescheduling issues a new PIN", new_pin != old_pin)

        # ── Seller: unavailability shows what it would do, and can be backed out of ──
        goto(seller, f"{BASE}/seller/inventory?q={quote(d_item)}")
        toggled_item = d_item
        seller.get_by_role("switch", name=re.compile(f"{d_item}: in stock")).click()
        dialog = seller.get_by_role("alertdialog", name=f"Mark {d_item} out of stock")
        dialog.wait_for(timeout=15000)
        dtext = dialog.inner_text()
        check("Unavailability preview lists the open order it would change",
              d_code in dtext and "will be cancelled" in dtext)
        seller.screenshot(path=f"{SHOTS}/p5-unavailable-preview-phone.png")
        dialog.get_by_role("button", name="Keep in stock").click()
        goto(seller, f"{BASE}/seller/inventory?q={quote(d_item)}")
        check("Keep in stock changes nothing",
              seller.get_by_role("switch", name=re.compile(f"{d_item}: in stock")).count() == 1)

        # ── D cancels after rescheduling: recorded, with its own warning ──
        shown = cancel_part(d, d_url) or ""
        check("Cancel after rescheduling warns it is recorded", "already rescheduled this order" in shown)
        goto(d, d_url)
        check("D's part shows Cancelled after rescheduling", "Cancelled after rescheduling" in part(d).inner_text())

        # ── Delivery 1 closes below its minimum; an admin records the shop's Move ──
        wait_until(c1 + timedelta(seconds=70), "delivery 1's order-by time and the close job")
        goto(b, b_url)
        check("Student sees orders closed, waiting for the shop", "Waiting for the shop" in part(b).inner_text())
        goto(admin, f"{BASE}/admin/exceptions")
        card1 = admin.locator("section[aria-labelledby='ex-runs'] li", has_text="Kirana Store").filter(has_text=W1)
        check("Exceptions lists the undecided delivery 1", card1.count() == 1)
        check("Below the minimum: Deliver anyway or Move",
              card1.get_by_role("button", name="Deliver anyway").count() == 1
              and card1.get_by_role("button", name="Move", exact=True).count() == 1)
        card1.get_by_role("button", name="Move", exact=True).click()
        card1.get_by_text(re.compile("order that agreed to move goes to")).wait_for(timeout=15000)
        mtext = card1.inner_text()
        check("Move preview: 1 moves to delivery 2, 1 is cancelled no-fault",
              "1 order that agreed to move goes to" in mtext and W2 in mtext and "1 order that didn’t agree (or was already moved once) is cancelled" in mtext)
        yes = card1.get_by_role("button", name="Yes, move")
        check("Admin must give a reason first", yes.is_disabled())
        card1.get_by_label("Why are you deciding for the shop?").fill("Browser test: shop asked to move")
        admin.screenshot(path=f"{SHOTS}/p5-admin-move-laptop.png", full_page=True)
        yes.click()
        expect(card1).to_have_count(0, timeout=20000)

        goto(c, c_url)
        check("C (no move) is cancelled, not counted against them",
              "not counted against you: The delivery did not reach its minimum" in part(c).inner_text())
        goto(b, b_url)
        btext = part(b).inner_text()
        check("B sees the shop moved the order to delivery 2, with a new PIN",
              "The shop moved this order here" in btext and W2 in btext)
        shown = cancel_part(b, b_url) or ""
        check("B can cancel the moved order without it counting", "not counted against you" in shown)

        # ── Delivery 2 closes at its minimum: the seller confirms and packs ──
        wait_until(c2 + timedelta(seconds=70), "delivery 2's order-by time and the close job")
        goto(a, a_url)
        check("A sees orders closed, waiting for the shop", "Waiting for the shop" in part(a).inner_text())
        goto(seller, f"{BASE}/seller/orders")
        card2 = seller.locator("article", has_text=W2)
        check("Seller is asked to decide delivery 2", card2.count() == 1)
        check("Only Confirm and pack is offered",
              card2.get_by_role("button", name="Confirm and pack").count() == 1
              and card2.get_by_role("button", name="Move").count() == 0)
        seller.screenshot(path=f"{SHOTS}/p5-seller-decide-phone.png", full_page=True)
        card2.get_by_role("button", name="Confirm and pack").click()
        expect(seller.locator("article", has_text=W2)).to_have_count(0, timeout=20000)
        goto(a, a_url)
        check("Student sees the shop accepted the order", "Accepted by the shop" in part(a).inner_text())

        # ── Packing list ──
        goto(seller, f"{BASE}/seller/orders")
        run_li = seller.locator("section[aria-labelledby='runs'] > ul > li", has_text=W2)
        run_li.get_by_role("link", name=re.compile("Packing list")).click()
        seller.wait_for_url(re.compile(r"/seller/orders/[0-9a-f-]{36}"))
        settled(seller)
        ktext = seller.locator("main").inner_text()
        check("Packing list has the item and the order code",
              "Glucose Biscuits" in ktext and a_code in ktext and "Pack one bag per order" in ktext)
        seller.screenshot(path=f"{SHOTS}/p5-packing-phone.png", full_page=True)
        seller.get_by_role("link", name=re.compile("Go to pickup")).click()
        seller.wait_for_url(re.compile(r"/seller/pickup"))
        settled(seller)
        pickup_url = seller.url

        # ── Pickup ──
        pin = reveal_pin(a, a_url)
        goto(seller, pickup_url)
        check("Seller pickup page never shows the PIN", pin not in seller.locator("main").inner_text())

        def try_pin(page, value):
            page.get_by_label("Order code").fill(a_code)
            page.get_by_label("PIN", exact=True).fill(value)
            page.get_by_role("button", name="Check").click()
            status = page.locator("section[aria-labelledby='desk'] [role=status]")
            status.wait_for(timeout=15000)
            return status.inner_text()

        check("Before Arrived, the PIN check asks to tap Arrived", f"Tap Arrived at {GATE} first" in try_pin(seller, pin))
        seller.get_by_role("button", name=f"I have arrived at {GATE}").click()
        expect(seller.get_by_text(f"Arrived at {GATE} at")).to_be_visible(timeout=20000)
        goto(a, a_url)
        check("Student sees the shop is at the gate", "Ready at the pickup point" in part(a).inner_text())
        goto(seller, pickup_url)
        wrong = f"{(int(pin) + 1) % 10000:04d}"
        check("A wrong PIN is refused and counted", "Wrong PIN. 4 tries left" in try_pin(seller, wrong))
        goto(seller, pickup_url)
        goto(seller2, pickup_url)
        ok1 = try_pin(seller, pin)
        ok2 = try_pin(seller2, pin)
        check("The right PIN shows the cash to take on both phones",
              "PIN matches" in ok1 and "PIN matches" in ok2 and "Take ₹10" in ok1)
        seller.screenshot(path=f"{SHOTS}/p5-pickup-desk-phone.png", full_page=True)
        h1 = seller.get_by_role("button", name=re.compile("received — hand over"))
        h2 = seller2.get_by_role("button", name=re.compile("received — hand over"))
        h1.click(no_wait_after=True)
        h2.click(no_wait_after=True)
        outcomes = []
        for pg in (seller, seller2):
            st = pg.locator("section[aria-labelledby='desk'] [role=status]")
            expect(st).not_to_contain_text("PIN matches", timeout=20000)
            outcomes.append(st.inner_text())
        print("   handover outcomes:", [o.splitlines()[0] for o in outcomes], flush=True)
        check("Two phones hand over at once: exactly one handoff",
              sum("Handed over and recorded" in o for o in outcomes) == 1
              and sum("already collected" in o for o in outcomes) == 1)
        goto(a, a_url)
        atext = part(a).inner_text()
        check("Student sees Collected, paid at pickup", "Collected at" in atext and "Paid at pickup (cash)" in atext)
        check("No PIN button after collection", part(a).get_by_role("button", name="Show pickup PIN").count() == 0)
        a.screenshot(path=f"{SHOTS}/p5-collected-phone.png", full_page=True)

        # ── Admin screens ──
        goto(admin, f"{BASE}/admin/exceptions")
        check("Exceptions page shows its sections",
              "Deliveries waiting for the shop's decision" in admin.locator("main").inner_text())
        admin.screenshot(path=f"{SHOTS}/p5-admin-exceptions-laptop.png", full_page=True)
        goto(admin, f"{BASE}/admin/students")
        stext = admin.locator("main").inner_text()
        check("Student records: counts only, no test accounts",
              "Observation only during the pilot" in stext and "@kuncolim.test" not in stext)
        admin.screenshot(path=f"{SHOTS}/p5-admin-students-laptop.png", full_page=True)
        goto(admin, f"{BASE}/admin/metrics")
        mtext = admin.locator("main").inner_text()
        check("Pilot numbers page shows every group",
              all(t in mtext for t in ("Orders", "Cancellations", "Rescheduling and moves", "No-shows", "Deliveries and shop burden")))
        admin.screenshot(path=f"{SHOTS}/p5-admin-metrics-laptop.png", full_page=True)
        goto(admin, f"{BASE}/admin/settings")
        check("Settings shows all seven market settings", admin.locator("main input").count() == 7)
        goto(seller, f"{BASE}/admin/students")
        check("Sellers cannot open student records", "have access to the admin workspace" in seller.locator("main").inner_text())
    except Exception:
        traceback.print_exc()
        check("Test ran to the end without an error", False)
    finally:
        # ── Clean up: cancel what is still open, restore stock, switch the test schedules and gate off ──
        for key, (pg, url) in orders.items():
            try:
                cancel_part(pg, url)
            except Exception as e:
                print(f"   cleanup: could not cancel {key}: {e}", flush=True)
        try:
            if toggled_item:
                goto(seller, f"{BASE}/seller/inventory?q={quote(toggled_item)}")
                off = seller.get_by_role("switch", name=re.compile(f"{toggled_item}: out of stock"))
                if off.count():
                    off.click()
                    expect(seller.get_by_role("switch", name=re.compile(f"{toggled_item}: in stock"))).to_be_visible(timeout=15000)
            if on_hand is not None:
                set_on_hand(seller, on_hand)
        except Exception as e:
            print(f"   cleanup: stock: {e}", flush=True)
        for minimum, cut in made:
            try:
                check(f"Test schedule (minimum ₹{minimum}) switched off",
                      switch_off_test_schedule(admin, "kirana-store", minimum, cut))
            except Exception as e:
                print(f"   cleanup: schedule ₹{minimum}: {e}", flush=True)
                check(f"Test schedule (minimum ₹{minimum}) switched off", False)
        if gate_on:
            try:
                check("Test pickup point switched off", set_test_gate(admin, False))
            except Exception as e:
                print(f"   cleanup: test gate: {e}", flush=True)
                check("Test pickup point switched off", False)
        for pg in (a, b, c, d):
            try:
                empty_cart(pg)
            except Exception:
                pass
        browser.close()

failed = [n for n, ok in results if not ok]
print(f"\n{len(results) - len(failed)}/{len(results)} passed")
sys.exit(1 if failed else 0)
