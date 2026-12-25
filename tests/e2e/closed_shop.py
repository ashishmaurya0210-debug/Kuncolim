"""Closed shop (owner rule, 24 Dec 2026): students can't add its items. Items already in the cart
stay, can only go down or be removed, and the cart says the shop is closed.

Usage: TEST_ACCOUNT_PASSWORD=… python3 tests/e2e/closed_shop.py http://127.0.0.1:8787
The seller test account closes Kirana Store for about a minute and always reopens it.
"""
import os
import re
import sys
import traceback

from playwright.sync_api import expect, sync_playwright

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8787"
PASSWORD = os.environ["TEST_ACCOUNT_PASSWORD"]
SHOTS = os.environ.get("SHOTS_DIR", "/tmp/kc-shots")
CHROME = os.environ.get("CHROME_PATH")
os.makedirs(SHOTS, exist_ok=True)
results = []


def check(name, cond):
    results.append((name, bool(cond)))
    print(("PASS " if cond else "FAIL ") + name, flush=True)


def login(page, email):
    page.goto(f"{BASE}/login")
    page.fill("input[name=email]", email)
    page.fill("input[name=password]", PASSWORD)
    page.click("button[type=submit]")
    page.wait_for_load_state("networkidle")


def goto(page, url):
    page.goto(url)
    page.wait_for_load_state("networkidle")


def empty_cart(page):
    goto(page, f"{BASE}/cart")
    for _ in range(20):
        remove = page.get_by_role("button", name=re.compile(r"^Remove (?!one )"))
        if remove.count() == 0:
            return
        with page.expect_response(lambda r: r.request.method == "POST"):
            remove.first.click()
        page.wait_for_load_state("networkidle")


def shop_switch(seller, state):
    """The "Taking orders" switch in the given state ("open" = on)."""
    return seller.get_by_role("switch", name="Taking orders", checked=(state == "open"))


def set_shop(seller, open_):
    """Flips the seller's Taking orders switch and checks the change was saved (after a reload)."""
    want, other = ("open", "closed") if open_ else ("closed", "open")
    goto(seller, f"{BASE}/seller/orders")
    if shop_switch(seller, other).count():
        with seller.expect_response(lambda r: r.request.method == "POST"):
            shop_switch(seller, other).click()
    goto(seller, f"{BASE}/seller/orders")
    return shop_switch(seller, want).count() == 1


with sync_playwright() as p:
    launch = {"args": ["--no-sandbox"]}
    if CHROME:
        launch["executable_path"] = CHROME
    browser = p.chromium.launch(**launch)
    phone = {"viewport": {"width": 390, "height": 844}, "device_scale_factor": 2}
    seller = browser.new_context(**phone).new_page()
    student = browser.new_context(**phone).new_page()
    login(seller, "seller@kuncolim.test")
    login(student, "student@kuncolim.test")
    empty_cart(student)

    closed = False
    try:
        check("Kirana Store starts open", set_shop(seller, True))
        # Something already in the cart while the shop is open.
        goto(student, f"{BASE}/mart/groceries?q=Instant%20Noodles")
        with student.expect_response(lambda r: r.request.method == "POST"):
            student.get_by_role("button", name="Add Instant Noodles to cart").click()
        student.wait_for_load_state("networkidle")

        closed = set_shop(seller, False)
        check("Seller closes the shop (saved)", closed)

        goto(student, f"{BASE}/mart/groceries?q=Glucose")
        card = student.get_by_role("article", name="Glucose Biscuits")
        check("Closed shop: the card says Shop closed", "Shop closed" in card.inner_text())
        check("Closed shop: no Add button",
              student.get_by_role("button", name="Add Glucose Biscuits to cart").count() == 0)
        student.screenshot(path=f"{SHOTS}/closed-shop-card-phone.png")

        goto(student, f"{BASE}/mart/groceries?q=Instant%20Noodles")
        check("Item already in the cart can't go up",
              student.get_by_role("button", name="Add one more Instant Noodles").is_disabled())
        check("…but can go down",
              student.get_by_role("button", name="Remove one Instant Noodles").is_enabled())

        goto(student, f"{BASE}/cart")
        section = student.locator("section", has_text="Kirana Store").first
        check("Cart says the shop is closed", "Kirana Store is closed right now" in section.inner_text())
        check("Cart: + is disabled for the closed shop",
              student.get_by_role("button", name="Add one more Instant Noodles").is_disabled())
        student.screenshot(path=f"{SHOTS}/closed-shop-cart-phone.png", full_page=True)
        with student.expect_response(lambda r: r.request.method == "POST"):
            student.get_by_role("button", name="Remove Instant Noodles", exact=True).click()
        student.wait_for_load_state("networkidle")
        goto(student, f"{BASE}/cart")
        check("Cart: the closed shop's item can be removed",
              "Instant Noodles" not in student.locator("main").inner_text())
    except Exception:
        traceback.print_exc()
        check("Test ran to the end without an error", False)
    finally:
        if closed:
            check("Seller reopens the shop (saved)", set_shop(seller, True))
        try:
            goto(student, f"{BASE}/mart/groceries?q=Glucose")
            check("Reopened: Add is back",
                  student.get_by_role("button", name="Add Glucose Biscuits to cart").count() == 1)
            empty_cart(student)
        except Exception:
            traceback.print_exc()
        browser.close()

failed = [n for n, ok in results if not ok]
print(f"\n{len(results) - len(failed)}/{len(results)} passed")
sys.exit(1 if failed else 0)
