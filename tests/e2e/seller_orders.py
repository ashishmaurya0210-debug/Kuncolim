"""Seller Orders and History (owner, 24 Dec 2026).

- Orders shows only today's and upcoming deliveries; earlier days are on History.
- Each delivery lists its orders newest first, with their items.
- A delivery waiting for the shop's decision lists its orders and items too.
- History: earlier days only, newest day first, and a way back to each delivery.

Read-only: it opens pages as the seller test account and changes nothing.
Usage: TEST_ACCOUNT_PASSWORD=… python3 tests/e2e/seller_orders.py http://127.0.0.1:8787
"""
import os
import re
import sys
import traceback
from datetime import datetime, timedelta, timezone

from playwright.sync_api import sync_playwright

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8787"
PASSWORD = os.environ["TEST_ACCOUNT_PASSWORD"]
SHOTS = os.environ.get("SHOTS_DIR", "/tmp/kc-shots")
CHROME = os.environ.get("CHROME_PATH")
os.makedirs(SHOTS, exist_ok=True)
results = []
TODAY = (datetime.now(timezone.utc) + timedelta(hours=5, minutes=30)).date().isoformat()  # IST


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


def run_dates(page):
    return page.locator("main [data-run-date]").evaluate_all("els => els.map(e => e.dataset.runDate)")


def lists_newest_first(page):
    """Every order list on the page, as arrival times; each must never go up."""
    lists = page.locator("main ul").evaluate_all(
        """uls => uls
            .map(ul => [...ul.children].filter(li => li.dataset && li.dataset.arrivedAt)
                                       .map(li => li.dataset.arrivedAt))
            .filter(times => times.length > 1)"""
    )
    return lists, all(all(a >= b for a, b in zip(t, t[1:])) for t in lists)


with sync_playwright() as p:
    launch = {"args": ["--no-sandbox"]}
    if CHROME:
        launch["executable_path"] = CHROME
    browser = p.chromium.launch(**launch)
    try:
        seller = browser.new_context(viewport={"width": 390, "height": 844}, is_mobile=True).new_page()
        login(seller, "seller@kuncolim.test")

        # ── Orders: today and upcoming only ──
        goto(seller, f"{BASE}/seller/orders")
        tabs = seller.get_by_role("navigation", name="Orders views")
        check("Orders has the Today and upcoming / History switch",
              tabs.get_by_role("link", name="Today and upcoming").get_attribute("aria-current") == "page"
              and tabs.get_by_role("link", name="History").count() == 1)
        dates = run_dates(seller)
        check(f"Orders shows no delivery from before today ({len(dates)} shown)", all(d >= TODAY for d in dates))
        check("The old Not collected list is gone from Orders",
              seller.get_by_role("heading", name="Not collected").count() == 0)
        note = seller.get_by_role("note").filter(has_text="from earlier days")
        if note.count():
            check("Earlier uncollected orders: a note links to History",
                  note.get_by_role("link", name="See History").get_attribute("href") == "/seller/orders/history")
        else:
            print("   (no uncollected orders from earlier days right now: note not shown)")
        lists, ok = lists_newest_first(seller)
        check(f"Orders lists every delivery's orders newest first ({len(lists)} lists with 2+ orders)", ok)

        decide = seller.locator("section[aria-labelledby='decide'] article")
        if decide.count():
            card = decide.first
            rows = card.locator("[data-order-code]")
            check("A delivery waiting for a decision lists its orders",
                  rows.count() >= 1 and card.get_by_role("link", name=re.compile("Packing list and orders")).count() == 1)
            check("…with each order's items and cash to collect",
                  re.search(r"\d+ × ", rows.first.inner_text()) is not None and "Collect in cash" in rows.first.inner_text())
        else:
            print("   (no delivery waiting for a decision right now: Decide card not checked)")
        seller.screenshot(path=f"{SHOTS}/seller-orders-phone.png", full_page=True)

        # ── History: earlier days, newest first ──
        tabs.get_by_role("link", name="History").click()
        seller.wait_for_url(re.compile(r"/seller/orders/history"))
        settled(seller)
        check("History opens from the switch",
              seller.get_by_role("navigation", name="Orders views")
              .get_by_role("link", name="History").get_attribute("aria-current") == "page")
        hdates = run_dates(seller)
        check(f"History shows only earlier days ({len(hdates)} deliveries)", all(d < TODAY for d in hdates))
        check("History: newest day first", hdates == sorted(hdates, reverse=True))
        lists, ok = lists_newest_first(seller)
        check(f"History lists orders newest first ({len(lists)} lists with 2+ orders)", ok)
        if hdates:
            first = seller.locator("main li[data-run-date]").first
            check("History cards say what happened and show the items",
                  re.search(r"Completed|Not collected|Not decided|Moved|Cancelled", first.inner_text()) is not None)
            first.get_by_role("link", name="Delivery details →").click()
            seller.wait_for_url(re.compile(r"/seller/orders/[0-9a-f-]{36}"))
            settled(seller)
            back = seller.get_by_role("link", name="← History")
            check("An earlier delivery opens, with the way back to History", back.count() == 1)
            check("…and doesn't tell the seller to pack and deliver it",
                  "pack and deliver" not in seller.locator("main h1 + p").inner_text())
            seller.screenshot(path=f"{SHOTS}/seller-earlier-delivery-phone.png", full_page=True)
            back.click()
            seller.wait_for_url(re.compile(r"/seller/orders/history"))
            settled(seller)
        else:
            check("History with no orders says so", "No orders in these days." in seller.locator("main").inner_text())
        seller.screenshot(path=f"{SHOTS}/seller-history-phone.png", full_page=True)

        older = seller.get_by_role("link", name="Older →")
        if older.count():
            older.click()
            seller.wait_for_url(re.compile(r"before=\d{4}-\d{2}-\d{2}"))
            settled(seller)
            before = re.search(r"before=(\d{4}-\d{2}-\d{2})", seller.url).group(1)
            odates = run_dates(seller)
            check(f"Older week shows only days before {before}", all(d < before for d in odates))
            check("…and links back to newer weeks", seller.get_by_role("link", name="← Newer").count() == 1)
        else:
            print("   (nothing older than this week)")

        # A made-up date in the address falls back to the latest week.
        goto(seller, f"{BASE}/seller/orders/history?before=not-a-date")
        check("A bad date in the address shows the latest week",
              all(d < TODAY for d in run_dates(seller)) and seller.get_by_role("link", name="← Newer").count() == 0)

        # Laptop look.
        wide = browser.new_context(viewport={"width": 1280, "height": 900}).new_page()
        login(wide, "seller@kuncolim.test")
        goto(wide, f"{BASE}/seller/orders")
        wide.screenshot(path=f"{SHOTS}/seller-orders-laptop.png", full_page=True)
        goto(wide, f"{BASE}/seller/orders/history")
        wide.screenshot(path=f"{SHOTS}/seller-history-laptop.png", full_page=True)
    except Exception:
        traceback.print_exc()
        check("test ran to the end", False)
    finally:
        browser.close()

passed = sum(1 for _, ok in results if ok)
print(f"{passed}/{len(results)} passed")
sys.exit(0 if passed == len(results) else 1)
