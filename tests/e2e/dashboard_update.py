"""Dashboard update (25 Dec 2026): seller and admin screens in plainer words.

Seller: Taking orders switch with a hint, How Kuncolim works card, decision help, Stock tab,
switched-off schedules folded away, blank quantity refused, PIN hidden while typing.
Admin: Today page, five menu groups with page tabs, Needs action in order of urgency,
shops without an owner flagged, student cards on phones, explained numbers and settings,
ad status from its dates.

Read-only: it opens pages as the test accounts and changes nothing. Run it when Phase 5
isn't running (it types a blank quantity, which must not be sent). It never presses a
decision, close, reset or switch button (some listed orders are the owner's real orders).
Usage: TEST_ACCOUNT_PASSWORD=… python3 tests/e2e/dashboard_update.py http://127.0.0.1:8787
"""
import os
import re
import sys
import traceback

from playwright.sync_api import sync_playwright

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8787"
PASSWORD = os.environ["TEST_ACCOUNT_PASSWORD"]
SHOTS = os.environ.get("SHOTS_DIR", "/tmp/kc-shots")
CHROME = os.environ.get("CHROME_PATH")
os.makedirs(SHOTS, exist_ok=True)
results = []
URGENCY = ["ex-locked", "ex-runs", "ex-requests", "ex-noshow", "ex-uncollected"]


def check(name, cond):
    results.append((name, bool(cond)))
    print(("PASS " if cond else "FAIL ") + name, flush=True)


def login(page, email):
    page.goto(f"{BASE}/login")
    page.fill("input[name=email]", email)
    page.fill("input[name=password]", PASSWORD)
    page.click("button[type=submit]")
    page.wait_for_load_state("networkidle")


def settled(page):
    """Waits until the instant loading screen has been replaced by the page itself."""
    page.get_by_role("status", name="Loading", exact=True).first.wait_for(state="detached", timeout=20000)


def goto(page, url):
    page.goto(url)
    page.wait_for_load_state("networkidle")
    settled(page)


def main_text(page):
    return page.locator("main").inner_text()


with sync_playwright() as p:
    launch = {"args": ["--no-sandbox"]}
    if CHROME:
        launch["executable_path"] = CHROME
    browser = p.chromium.launch(**launch)
    try:
        # ── Seller, on a phone ──
        seller = browser.new_context(viewport={"width": 390, "height": 844}, is_mobile=True).new_page()
        login(seller, "seller@kuncolim.test")
        goto(seller, f"{BASE}/seller/orders")

        switch = seller.get_by_role("switch", name="Taking orders")
        hint = seller.locator("#taking-orders-hint").inner_text() if switch.count() else ""
        check("Taking orders switch shows its state and what it means",
              switch.count() == 1 and switch.get_attribute("aria-checked") in ("true", "false")
              and "cart" in hint)
        nav = seller.get_by_role("navigation", name="Seller sections")
        check("A Mart shop's items tab is called Stock",
              nav.get_by_role("link", name="Stock", exact=True).count() == 1
              and nav.get_by_role("link", name="Menu", exact=True).count() == 0)

        card = seller.get_by_role("region", name="How Kuncolim works for your shop")
        check("A new seller sees How Kuncolim works", card.count() == 1 and "order code" in card.inner_text())
        seller.screenshot(path=f"{SHOTS}/dash-seller-orders-phone.png", full_page=True)
        card.get_by_role("button", name="Got it").click()
        check("Got it folds the card into a link",
              card.count() == 0
              and seller.get_by_role("button", name="How Kuncolim works for your shop").count() == 1)
        goto(seller, f"{BASE}/seller/orders")
        check("…and it stays folded after a reload",
              seller.get_by_role("region", name="How Kuncolim works for your shop").count() == 0)
        seller.get_by_role("button", name="How Kuncolim works for your shop").click()
        check("The link opens it again",
              seller.get_by_role("region", name="How Kuncolim works for your shop").count() == 1)

        text = main_text(seller)
        check("Deliveries say newest orders are at the top", "Newest orders are at the top." in text)
        check("No “run” jargon on Orders", re.search(r"\bruns?\b", text, re.IGNORECASE) is None)
        decide = seller.locator("section[aria-labelledby='decide']")
        if decide.count():
            dtext = decide.inner_text()
            check("The decision card explains each button",
                  "Ordering has closed." in dtext and "Accept the orders and pack them" in dtext)
        else:
            print("   (no delivery waiting for a decision right now: decision help not checked)")

        goto(seller, f"{BASE}/seller/schedule")
        stext = main_text(seller)
        check("Schedule explains when deliveries happen", "When you deliver to campus." in stext)
        folded = seller.locator("main details").filter(has_text="Switched off (")
        if folded.count():
            check("Switched-off schedules are folded away",
                  folded.first.evaluate("d => !d.open")
                  and seller.get_by_role("region", name="Delivery schedule").count() >= 1)
        else:
            print("   (no switched-off schedules: folding not checked)")
        seller.screenshot(path=f"{SHOTS}/dash-seller-schedule-phone.png", full_page=True)

        goto(seller, f"{BASE}/seller/inventory")
        itext = main_text(seller)
        check("Stock uses plain words", "Your items" in seller.locator("h1").all_inner_texts()
              and "Not counted" not in itext and "Reserved" not in itext)
        check("Counted items show available and in orders", " available · " in itext and " in orders" in itext)
        # Typing a blank and pressing Save must send nothing. Don't run this during Phase 5,
        # which uses the counted Glucose Biscuits.
        field = seller.locator("input[aria-label^='Quantity of']").first
        if field.count():
            posts = []
            seller.on("request", lambda r: posts.append(r.url) if r.method == "POST" else None)
            field.fill("")
            field.locator("xpath=ancestor::form").get_by_role("button", name="Save").click()
            seller.wait_for_timeout(800)
            check("A blank quantity is refused, not saved as 0",
                  seller.get_by_text("Enter how many are in the shop").count() >= 1 and not posts)
            goto(seller, f"{BASE}/seller/inventory")  # drop the unsaved edit
        else:
            print("   (no counted items: blank quantity not checked)")
        seller.screenshot(path=f"{SHOTS}/dash-seller-stock-phone.png", full_page=True)

        goto(seller, f"{BASE}/seller/pickup")
        pin_box = seller.locator("#pickup-pin")
        if pin_box.count():
            check("The PIN is hidden while typing", pin_box.get_attribute("type") == "password")
        else:
            print("   (no delivery at a pickup point now: PIN field not checked)")

        # ── Admin, on a laptop ──
        wide = browser.new_context(viewport={"width": 1280, "height": 900})
        admin = wide.new_page()
        login(admin, "admin@kuncolim.test")
        goto(admin, f"{BASE}/admin")
        check("Admin starts on Today", admin.get_by_role("heading", name="Today", exact=True).count() == 1)
        groups = admin.get_by_role("navigation", name="Admin sections").get_by_role("link").all_inner_texts()
        check(f"The menu has five groups ({', '.join(groups)})",
              [g.strip() for g in groups] == ["Today", "Shops", "Students", "Ads", "Settings"])
        tabs = admin.get_by_role("navigation", name="Pages in this section")
        check("Today has page tabs: Today and Needs action",
              tabs.get_by_role("link", name="Today", exact=True).count() == 1
              and tabs.get_by_role("link", name="Needs action").count() == 1)
        links = admin.locator("section[aria-labelledby='needs'] a").evaluate_all(
            "as => as.map(a => a.getAttribute('href').split('#')[1])")
        nothing = admin.get_by_text("Nothing needs action right now.").count() == 1
        check(f"Needs action lists the most urgent first ({', '.join(links) or 'none'})",
              (links or nothing) and links == [i for i in URGENCY if i in links])
        deliveries = admin.locator("section[aria-labelledby='today-deliveries'] li[data-delivery='to-go']")
        if deliveries.count():
            check("Each delivery still to go opens that shop's schedule",
                  deliveries.locator("a[href^='/admin/schedules?shop=']").count() == deliveries.count())
        else:
            print("   (no deliveries still to go today: delivery links not checked)")
        done = admin.locator("section[aria-labelledby='today-deliveries'] details")
        if done.count():
            check("Finished deliveries are folded away", done.evaluate("d => !d.open"))
        check("Shops without an owner account are flagged",
              "no owner account" in admin.locator("section[aria-labelledby='setup']").inner_text())
        admin.screenshot(path=f"{SHOTS}/dash-admin-today-laptop.png", full_page=True)

        goto(admin, f"{BASE}/admin/exceptions")
        order = admin.locator("main h2[id^='ex-']").evaluate_all("hs => hs.map(h => h.id)")
        check("Needs action: sections in order of urgency", order == URGENCY)
        check("Needs action: each section says what to do",
              admin.locator("main section[aria-labelledby^='ex-'] > div:first-child > p").count() == len(URGENCY))
        if admin.locator("section[aria-labelledby='ex-uncollected'] li").count():
            check("Closing an order says the student isn't penalised",
                  admin.get_by_role("button", name="Close order (no penalty for the student)").count() >= 1)
        admin.screenshot(path=f"{SHOTS}/dash-admin-needs-action-laptop.png", full_page=True)

        goto(admin, f"{BASE}/admin/sellers")
        check("Shops and owners flags a shop with no owner account",
              admin.get_by_role("heading", name="Shops and owners").count() == 1
              and admin.get_by_text("No owner account", exact=True).count() >= 1)
        tabs = admin.get_by_role("navigation", name="Pages in this section")
        check("Shops has page tabs for schedules and pickup points",
              tabs.get_by_role("link", name="Delivery schedules").count() == 1
              and tabs.get_by_role("link", name="Pickup points").count() == 1)
        admin.screenshot(path=f"{SHOTS}/dash-admin-shops-laptop.png", full_page=True)

        goto(admin, f"{BASE}/admin/students")
        has_rows = admin.get_by_text("No orders from students yet.").count() == 0
        if has_rows:
            check("Student records: a table on a laptop", admin.get_by_role("table").is_visible())
            phone = browser.new_context(viewport={"width": 390, "height": 844}, is_mobile=True).new_page()
            login(phone, "admin@kuncolim.test")
            goto(phone, f"{BASE}/admin/students")
            check("Student records: cards on a phone, no wide table",
                  not phone.get_by_role("table").is_visible()
                  and phone.get_by_text("All numbers").first.is_visible())
            phone.screenshot(path=f"{SHOTS}/dash-admin-students-phone.png", full_page=True)
            goto(phone, f"{BASE}/admin")
            phone.screenshot(path=f"{SHOTS}/dash-admin-today-phone.png", full_page=True)
            phone.context.close()
        else:
            print("   (no student orders: cards not checked)")

        goto(admin, f"{BASE}/admin/metrics")
        mtext = main_text(admin)
        check("Pilot numbers explain each group",
              "Are students ordering, and do they collect what they ordered?" in mtext
              and "How often deliveries reach their minimum" in mtext)

        goto(admin, f"{BASE}/admin/settings")
        legends = admin.locator("main fieldset > legend").all_inner_texts()
        check(f"Settings are grouped ({', '.join(legends)})",
              legends == ["Ordering", "Cancelling", "Moving and rescheduling", "Pickup"]
              and admin.locator("main fieldset input").count() == 7)
        admin.screenshot(path=f"{SHOTS}/dash-admin-settings-laptop.png", full_page=True)

        goto(admin, f"{BASE}/admin/ads")
        states = admin.get_by_role("switch", name="Show ", exact=False).all_inner_texts()
        if states:
            check(f"Ads show Off, Scheduled, Live or Ended ({', '.join(s.strip() for s in states)})",
                  all(s.strip() in ("Off", "Scheduled", "Live", "Ended") for s in states))
        else:
            print("   (no ads yet: ad status not checked here; the unit tests cover it)")
    except Exception:
        traceback.print_exc()
        check("test ran to the end", False)
    finally:
        browser.close()

passed = sum(1 for _, ok in results if ok)
print(f"{passed}/{len(results)} passed")
sys.exit(0 if passed == len(results) else 1)
