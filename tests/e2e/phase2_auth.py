"""Phase 2 browser checks against a running Kuncolim server (dev test accounts)."""
import os
import sys
from playwright.sync_api import sync_playwright

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8787"
PASSWORD = os.environ["TEST_ACCOUNT_PASSWORD"]
SHOTS = os.environ.get("SHOTS_DIR", "/tmp")
results = []


def check(name, cond):
    results.append((name, bool(cond)))
    print(("PASS " if cond else "FAIL ") + name)

def visible(locator, timeout=15000):
    """Waits for the element: pages stream in after an instant loading screen."""
    try:
        locator.first.wait_for(state="visible", timeout=timeout)
        return True
    except Exception:
        return False


def login(page, email, next_path="/mart"):
    page.goto(f"{BASE}/login?next={next_path}")
    page.fill("input[name=email]", email)
    page.fill("input[name=password]", PASSWORD)
    page.click("button[type=submit]")
    page.wait_for_load_state("networkidle")


with sync_playwright() as p:
    browser = p.chromium.launch(args=["--no-sandbox"])
    phone = {"viewport": {"width": 390, "height": 844}, "device_scale_factor": 2}

    # 1. Signed out: protected pages redirect to login with a return path.
    ctx = browser.new_context(**phone)
    page = ctx.new_page()
    page.goto(f"{BASE}/seller")
    check("signed-out /seller redirects to login", "/login?next=%2Fseller" in page.url)
    page.goto(f"{BASE}/mart")
    check("signed-out header shows Sign in", visible(page.get_by_role("link", name="Sign in")))

    # 2. Sign-up with a non-college email is refused before any email is sent.
    page.goto(f"{BASE}/signup")
    page.fill("input[name=fullName]", "Outsider")
    page.fill("input[name=email]", "someone@gmail.com")
    page.fill("input[name=password]", "longenough1")
    page.click("button[type=submit]")
    page.wait_for_selector("text=Use your NIT Goa student email address")
    check("non-college email rejected", True)
    page.screenshot(path=f"{SHOTS}/phase2-signup-rejected.png")

    # 3. Wrong password.
    page.goto(f"{BASE}/login")
    page.fill("input[name=email]", "student@kuncolim.test")
    page.fill("input[name=password]", "wrong-password")
    page.click("button[type=submit]")
    page.wait_for_selector("text=Email or password is incorrect.")
    check("wrong password shows a generic error", True)
    ctx.close()

    # 4. Student: signs in, returns to the requested page, cannot open seller/admin.
    ctx = browser.new_context(**phone)
    page = ctx.new_page()
    login(page, "student@kuncolim.test", "/account")
    check("student returns to /account after login", page.url.endswith("/account"))
    check("student header shows initials TS", page.get_by_role("link", name="Your account").inner_text().strip() == "TS")
    check("student role shown", visible(page.get_by_text("Student", exact=True)))
    page.screenshot(path=f"{SHOTS}/phase2-account-student.png", full_page=True)

    page.fill("input[name=phone]", "12345")
    page.click("text=Save details")
    page.wait_for_selector("text=Enter a 10-digit mobile number.")
    check("invalid phone rejected", True)
    page.fill("input[name=phone]", "98765 43210")
    page.click("text=Save details")
    page.wait_for_selector("text=Saved.")
    page.reload()
    check("phone saved and normalised", page.input_value("input[name=phone]") == "9876543210")

    page.goto(f"{BASE}/seller")
    check("student blocked from seller workspace", visible(page.get_by_text("have access to the seller workspace")))
    page.goto(f"{BASE}/admin")
    check("student blocked from admin workspace", visible(page.get_by_text("have access to the admin workspace")))
    page.screenshot(path=f"{SHOTS}/phase2-student-denied.png")

    page.goto(f"{BASE}/account")
    page.click("text=Sign out")
    page.wait_for_load_state("networkidle")
    page.goto(f"{BASE}/account")
    check("after sign-out /account redirects to login", "/login" in page.url)
    ctx.close()

    # 5. Seller and admin reach their own workspaces only.
    ctx = browser.new_context(**phone)
    page = ctx.new_page()
    login(page, "seller@kuncolim.test", "/seller")
    check("seller opens seller workspace (Orders)",
          "/seller/orders" in page.url and page.get_by_role("heading", name="Orders", exact=True).count() == 1)
    page.goto(f"{BASE}/admin")
    check("seller blocked from admin", visible(page.get_by_text("have access to the admin workspace")))
    ctx.close()

    ctx = browser.new_context(**phone)
    page = ctx.new_page()
    login(page, "admin@kuncolim.test", "/admin")
    check("admin opens admin workspace (Today)",
          page.url.rstrip("/").endswith("/admin") and visible(page.get_by_role("heading", name="Today", exact=True)))
    page.goto(f"{BASE}/food")
    page.screenshot(path=f"{SHOTS}/phase2-food-signed-in.png")
    ctx.close()

    # 6. Open redirect attempt is neutralised.
    ctx = browser.new_context(**phone)
    page = ctx.new_page()
    for bad in ("//evil.example", "https://evil.example", "/%2F%2Fevil.example"):
        login(page, "student@kuncolim.test", bad)
        check(f"open redirect blocked ({bad})", page.url.startswith(BASE) and "evil" not in page.url)
        page.goto(f"{BASE}/account")
        page.click("text=Sign out")
        page.wait_for_load_state("networkidle")
    ctx.close()

    browser.close()

failed = [n for n, ok in results if not ok]
print(f"\n{len(results) - len(failed)}/{len(results)} passed")
sys.exit(1 if failed else 0)
