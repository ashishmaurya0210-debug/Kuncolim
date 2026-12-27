"""Mart delivery cards (27 Dec 2026): the slim minimum card and the green delivery times card.

Checks, on a phone and a laptop, for every Mart department:
- the slim card sits above the categories and shows "₹X / ₹Y", the next delivery and its
  order-by time, in one of its three states (more to go, minimum reached, closed today);
- the green card lists up to four delivery times for the pickup point, the first marked Next,
  each with its order-by time, and agrees with the slim card;
- laptops: the green card sits right under the Categories card, the same width;
  phones: it comes after the last item, across the page;
- "All delivery times" jumps to the green card; nothing scrolls sideways on a phone.

Read-only and signed out. Usage: python3 tests/e2e/mart_delivery_cards.py http://127.0.0.1:8787
"""
import os
import re
import sys
import traceback

from playwright.sync_api import sync_playwright

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8787"
SHOTS = os.environ.get("SHOTS_DIR", "/tmp/kc-shots")
CHROME = os.environ.get("CHROME_PATH")
os.makedirs(SHOTS, exist_ok=True)
DEPARTMENTS = ["groceries", "fruit", "stationery", "healthcare"]
STATES = ("more to reach the minimum", "Minimum reached", "Closed today")
results = []


def check(name, cond):
    results.append((name, bool(cond)))
    print(("PASS " if cond else "FAIL ") + name, flush=True)


def settled(page):
    """Waits until the instant loading screen has been replaced by the page itself."""
    page.get_by_role("status", name="Loading", exact=True).first.wait_for(state="detached", timeout=20000)


def goto(page, url):
    page.goto(url)
    page.wait_for_load_state("networkidle")
    settled(page)


def bottom(box):
    return box["y"] + box["height"]


with sync_playwright() as p:
    launch = {"args": ["--no-sandbox"]}
    if CHROME:
        launch["executable_path"] = CHROME
    browser = p.chromium.launch(**launch)
    try:
        for device, viewport, mobile in [
            ("phone", {"width": 390, "height": 844}, True),
            ("laptop", {"width": 1440, "height": 900}, False),
        ]:
            page = browser.new_context(viewport=viewport, is_mobile=mobile).new_page()
            for dept in DEPARTMENTS:
                tag = f"[{device} {dept}]"
                goto(page, f"{BASE}/mart/{dept}")
                times = page.locator("section[aria-label$='delivery times']")
                if times.count() == 0:
                    print(f"   {tag} no shop for this department yet: skipped")
                    continue
                nav = page.get_by_role("navigation", name="Categories").bounding_box()
                ttext = times.inner_text()
                slots = times.locator("li")
                n = slots.count()
                check(f"{tag} green card names the pickup point", "To Hostel Gate" in ttext)
                if n:
                    texts = slots.all_inner_texts()
                    check(f"{tag} green card lists {n} delivery time(s), first marked Next",
                          n <= 4 and "Next" in texts[0] and not any("Next" in t for t in texts[1:])
                          and all("Order by" in t for t in texts))
                else:
                    check(f"{tag} green card says no delivery is open",
                          "No deliveries to" in ttext or "Delivery times coming soon" in ttext)

                card = page.locator("section[aria-label$='next delivery']")
                if n:
                    mtext = card.inner_text() if card.count() else ""
                    check(f"{tag} slim card shows the total, the next delivery and its order-by time",
                          card.count() == 1 and re.search(r"₹[\d,]+ / ₹[\d,]+", mtext)
                          and "Order by" in mtext and any(s in mtext for s in STATES))
                    if card.count():
                        check(f"{tag} slim card sits above the categories",
                              bottom(card.bounding_box()) <= nav["y"])
                        # "Today 5–6 PM" in the slim card ↔ "Today · 5–6 PM" in the first slot.
                        first = slots.first.inner_text().split("\n")[0].replace(" · ", " ")
                        check(f"{tag} slim card and green card agree on the next delivery",
                              first.strip() in mtext)
                        check(f"{tag} Closed today shows on both cards or neither",
                              ("Closed today" in mtext) == ("Closed today" in ttext))
                else:
                    check(f"{tag} no slim card without a delivery", card.count() == 0)

                tbox = times.bounding_box()
                if device == "laptop":
                    check(f"{tag} green card sits under the Categories card, same width",
                          abs(tbox["x"] - nav["x"]) <= 2 and tbox["y"] >= bottom(nav)
                          and abs(tbox["width"] - nav["width"]) <= 2)
                else:
                    last = page.locator("section[aria-labelledby='grid-heading'] li").last
                    after = last.count() == 0 or tbox["y"] >= bottom(last.bounding_box())
                    check(f"{tag} green card comes after the items, across the page",
                          after and tbox["width"] >= 300)
                    check(f"{tag} nothing scrolls sideways",
                          page.evaluate("document.documentElement.scrollWidth <= window.innerWidth"))

                if dept == "groceries":
                    page.screenshot(path=f"{SHOTS}/mart-cards-{device}.png", full_page=True)
                if card.count():
                    link = card.get_by_role("link", name="All delivery times")
                    check(f"{tag} All delivery times points at the green card",
                          link.get_attribute("href") == "#delivery-times")
                    if dept == "groceries":
                        link.click()
                        page.wait_for_timeout(600)
                        top = times.evaluate("el => el.getBoundingClientRect().top")
                        check(f"{tag} All delivery times jumps to the green card",
                              0 <= top < viewport["height"])
            page.context.close()
    except Exception:
        traceback.print_exc()
        check("test ran to the end", False)
    finally:
        browser.close()

passed = sum(1 for _, ok in results if ok)
print(f"{passed}/{len(results)} passed")
sys.exit(0 if passed == len(results) else 1)
