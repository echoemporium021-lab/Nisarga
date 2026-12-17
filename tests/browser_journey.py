"""Run against an ephemeral local server with a fresh owner and anonymous mobile browser."""
import os
from pathlib import Path
import secrets
import socket
import subprocess
import sys
import tempfile
import time

import httpx
from playwright.sync_api import expect, sync_playwright
from tests.qr_decode import decode_png


def exercise(url):
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH") or None)
        owner = browser.new_context(viewport={"width": 1280, "height": 880})
        visitor = browser.new_context(**pw.devices["Pixel 7"])
        p, v = owner.new_page(), visitor.new_page()
        errors = []
        for page in (p, v):
            page.on("pageerror", lambda error: errors.append(str(error)))
        p.goto(url + "/register")
        p.locator("#auth-email").fill("owner@example.test")
        p.locator("#auth-password").fill(secrets.token_urlsafe(20))
        p.locator("#auth-submit").click()
        p.wait_for_url("**/dashboard*")
        p.goto(url + "/dashboard#profile")
        for field, value in {"full_name":"Anjali Shah","company":"Field Studio","slug":"field-studio",
                             "services":"Exhibition lighting","email":"hidden@example.test"}.items():
            p.locator(f"[name={field}]").fill(value)
        # An expired session or a successful HTML access page cannot acknowledge a save.
        def intercept(route):
            if route.request.method == "PUT":
                route.fulfill(status=200, content_type="text/html", body="<html>Sign in</html>")
            else:
                route.continue_()

        p.route("**/api/profile", intercept)
        p.get_by_role("button",name="Publish profile").click()
        expect(p.locator(".actionError")).to_contain_text("did not confirm")
        expect(p.locator("[name=company]")).to_have_value("Field Studio")
        p.unroute("**/api/profile", intercept)
        p.route("**/api/profile", lambda route: route.fulfill(status=401, json={"detail":"Session expired"}))
        p.get_by_role("button",name="Publish profile").click()
        expect(p.locator(".actionError a")).to_have_attribute("href","/login")
        expect(p.locator("[name=company]")).to_have_value("Field Studio")
        p.unroute("**/api/profile")
        p.get_by_role("button",name="Publish profile").click()
        expect(p.get_by_role("button",name="Save changes")).to_be_visible()
        p.locator("[name=designation]").fill("Director")
        with p.expect_response(lambda r: r.url.endswith("/api/profile") and r.request.method == "PUT"):
            p.get_by_role("button",name="Save changes").click()
        p.reload()
        expect(p.locator("[name=designation]")).to_have_value("Director")
        p.goto(url + "/dashboard#share")
        with p.expect_download() as download:
            p.get_by_text("Download PNG", exact=True).click()
        destination = decode_png(Path(download.value.path()).read_bytes())
        assert destination == url + "/u/field-studio?via=qr"
        assert v.goto(destination).status == 200
        expect(v.locator("#profile-name")).to_have_text("Anjali Shah")
        assert "hidden@example.test" not in v.content()
        assert not visitor.cookies()
        v.locator("#open-chat").click()
        v.locator("#chat-question").fill("What services are available?")
        v.locator("#chat-form button[type=submit]").click()
        expect(v.locator("#chatlog")).to_contain_text("Exhibition lighting")
        v.locator("#chat-dialog [data-close]").first.click()
        v.locator("#open-connect").click()
        v.locator("#visitor-name").fill("Asha Mehta")
        v.locator("#share-email").check()
        v.locator("#visitor-email").fill("asha@example.test")
        v.locator("#visitor-consent").check()
        v.locator("#connect-form button[type=submit]").click()
        expect(v.locator("#request-success")).to_be_visible()
        assert v.evaluate("document.documentElement.scrollWidth <= innerWidth")
        p.goto(url + "/dashboard#requests")
        expect(p.locator(".requestcard")).to_contain_text("Asha Mehta")
        p.get_by_text("Sharing consent").click()
        expect(p.locator(".requestcard")).to_contain_text("name, email")
        p.get_by_role("button",name="Accept", exact=True).click()
        expect(p.locator(".requestcard")).to_have_count(0)
        p.goto(url + "/dashboard#connections")
        p.locator("[data-action=contact]").click()
        p.locator("[name=notes]").fill("Discussed booth lighting")
        p.locator("[name=tags]").fill("Bharat Mandapam")
        p.locator("[name=stage]").select_option("New")
        p.get_by_role("button",name="Save contact").click()
        expect(p.locator("#modal")).not_to_be_visible()
        p.goto(url + "/dashboard#leads")
        expect(p.locator("#contactRows")).to_contain_text("Asha Mehta")
        p.goto(url + "/dashboard#assistant")
        p.locator("#chatForm [name=message]").fill("Find my recent leads")
        p.get_by_role("button",name="Ask assistant").click()
        expect(p.locator("#chatLog")).to_contain_text("Asha Mehta")
        p.locator("[name=contact_id]").select_option(index=1)
        p.get_by_role("button",name="Generate draft").click()
        expect(p.locator("[name=generatedDraft]")).to_have_value(__import__("re").compile(".*Asha.*", __import__("re").S))
        assert not errors, errors
        browser.close()
        print("Verified registration, publish/edit/reload, decoded QR, anonymous mobile profile, public chat, consent, CRM, lead, private summary and WhatsApp draft.")


def run():
    with tempfile.TemporaryDirectory() as directory, socket.socket() as sock:
        sock.bind(("127.0.0.1",0))
        port = sock.getsockname()[1]
        sock.close()
        url = f"http://127.0.0.1:{port}"
        env = {**os.environ,"DATABASE_URL":"","NISARGA_DB_PATH":directory+"/app.db","SITE_ORIGIN":url,"OPENAI_API_KEY":""}
        proc = subprocess.Popen([sys.executable,"-m","uvicorn","main:app","--port",str(port),"--log-level","warning"],env=env)
        try:
            for _ in range(100):
                try:
                    if httpx.get(url+"/health",trust_env=False).status_code == 200:
                        break
                except httpx.TransportError:
                    time.sleep(.1)
            exercise(url)
        finally:
            proc.terminate()
            proc.wait(timeout=10)


if __name__ == "__main__":
    run()
