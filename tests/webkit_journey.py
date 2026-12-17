"""Alternative native WebKitGTK UI journey. Requires X11, WebKitGTK 4.1 and libzbar."""
import base64
import ctypes as c
from ctypes.util import find_library
import json
import time
import secrets

from tests import browser_journey
from tests.qr_decode import decode_png

P, I, S = c.c_void_p, c.c_int, c.c_char_p
CALLBACK = c.CFUNCTYPE(None, P, P, P)
gtk = c.CDLL(find_library("gtk-3"))
wk = c.CDLL(find_library("webkit2gtk-4.1"))
js = c.CDLL(find_library("javascriptcoregtk-4.1"))
glib = c.CDLL(find_library("glib-2.0"))
gobject = c.CDLL(find_library("gobject-2.0"))


def bind(lib, name, result, *args):
    fn = getattr(lib, name)
    fn.argtypes, fn.restype = args, result
    return fn


gtk_init = bind(gtk, "gtk_init_check", I, P, P)
window = bind(gtk, "gtk_window_new", P, I)
resize = bind(gtk, "gtk_window_set_default_size", None, P, I, I)
add = bind(gtk, "gtk_container_add", None, P, P)
show = bind(gtk, "gtk_widget_show_all", None, P)
iterate = bind(glib, "g_main_context_iteration", I, P, I)
ephemeral = bind(wk, "webkit_web_context_new_ephemeral", P)
view = bind(wk, "webkit_web_view_new_with_context", P, P)
navigate = bind(wk, "webkit_web_view_load_uri", None, P, S)
evaluate = bind(wk, "webkit_web_view_evaluate_javascript", None, P,S,c.c_ssize_t,S,S,P,CALLBACK,P)
finish = bind(wk,"webkit_web_view_evaluate_javascript_finish",P,P,P,P)
string = bind(js,"jsc_value_to_string",P,P)
free = bind(glib,"g_free",None,P)
unref = bind(gobject,"g_object_unref",None,P)


def until(check, timeout=14):
    end = time.monotonic()+timeout
    while time.monotonic() < end:
        while iterate(None, 0):
            pass
        if check():
            return
        time.sleep(.035)
    raise TimeoutError("WebKit timed out waiting for " + str(check))


class Page:
    def __init__(self, width, height):
        self.win, self.context = window(0), ephemeral()
        self.web = view(self.context)
        resize(self.win,width,height)
        add(self.win,self.web)
        show(self.win)

    def go(self,url):
        navigate(self.web,url.encode())
        self.wait("location.href === " + json.dumps(url) + " && document.readyState === 'complete'")

    def eval(self,code):
        output = []
        @CALLBACK
        def done(source, result, _):
            value = finish(source,result,None)
            if value:
                data = string(value)
                output.append(c.string_at(data).decode())
                free(data)
                unref(value)
            else:
                output.append(None)
        evaluate(self.web,code.encode(),-1,None,None,None,done,None)
        until(lambda: bool(output))
        return output[0]

    def wait(self,condition):
        try:
            until(lambda:self.eval("Boolean("+condition+")")=="true")
        except TimeoutError as exc:
            text=self.eval("document.body?.innerText?.slice(-450)")
            raise AssertionError(f"Condition failed: {condition}, page={text}") from exc

    def click(self,selector):
        sel=json.dumps(selector)
        self.wait(f"document.querySelector({sel}) && !document.querySelector({sel}).disabled")
        self.eval(f"document.querySelector({sel}).click()")

    def fill(self,selector,value):
        sel=json.dumps(selector)
        self.wait(f"document.querySelector({sel})")
        self.eval(f"(()=>{{const e=document.querySelector({sel});e.value={json.dumps(value)};e.dispatchEvent(new Event('input',{{bubbles:true}}));e.dispatchEvent(new Event('change',{{bubbles:true}}))}})()")


def exercise(url):
    assert gtk_init(None,None), "X11 display required"
    p, v = Page(1200,850), Page(390,844)
    p.go(url+"/register")
    p.fill("#auth-email","event-qa@example.test")
    p.fill("#auth-password",secrets.token_urlsafe(20))
    p.click("#auth-submit")
    p.wait("location.pathname==='/dashboard'")
    p.click('#menu a[href="#profile"]')
    for name,value in {"full_name":"Anjali Shah","company":"Field Studio","slug":"field-studio","services":"Exhibition lighting","email":"hidden@example.test"}.items():
        p.fill(f"[name={name}]",value)
    p.click("button[value=publish]")
    p.wait("document.body.innerText.includes('Save changes')")
    p.fill("[name=designation]","Director")
    p.click("button[value=publish]")
    p.wait("!document.querySelector('#profileForm button[value=publish]')?.disabled")
    time.sleep(.3)
    p.eval("window.oldDocument=true;location.reload()")
    p.wait("!window.oldDocument && document.readyState==='complete'")
    p.wait("document.querySelector('[name=designation]')?.value==='Director'")
    p.click('#menu a[href="#share"]')
    p.wait("document.querySelector('.qrwrap img')?.naturalWidth>0")
    p.eval("fetch(document.querySelector('a[download]').href).then(r=>r.blob()).then(b=>{const r=new FileReader();r.onload=()=>window.qrData=r.result;r.readAsDataURL(b)})")
    p.wait("window.qrData")
    qr=decode_png(base64.b64decode(p.eval("window.qrData.split(',')[1]")))
    assert qr==url+"/u/field-studio?via=qr"
    v.go(qr)
    v.wait("document.querySelector('#profile-name')?.textContent==='Anjali Shah'")
    assert "hidden@example.test" not in v.eval("document.documentElement.outerHTML")
    v.eval("fetch('/api/auth/me').then(r=>window.testStatus=r.status)")
    v.wait("window.testStatus===401")
    v.click("#open-chat")
    v.fill("#chat-question","What services are available?")
    v.click("#chat-form button[type=submit]")
    v.wait("document.querySelector('#chatlog').textContent.includes('Exhibition lighting')")
    v.click("#chat-dialog [data-close]")
    v.click("#open-connect")
    v.fill("#visitor-name","Asha Mehta")
    v.click("#share-email")
    v.fill("#visitor-email","asha@example.test")
    v.click("#visitor-consent")
    v.click("#connect-form button[type=submit]")
    v.wait("!document.querySelector('#request-success').hidden")
    assert v.eval("innerWidth") == "390"
    assert v.eval("document.documentElement.scrollWidth<=innerWidth") == "true"
    p.click('#menu a[href="#requests"]')
    p.wait("document.querySelector('.requestcard')?.textContent.includes('Asha Mehta')")
    p.wait("document.querySelector('.requestcard')?.textContent.includes('name, email')")
    p.click("button[data-action=accept]")
    p.wait("!document.querySelector('.requestcard')")
    p.click('#menu a[href="#connections"]')
    p.click("[data-action=contact]")
    p.fill("[name=notes]","Discussed booth lighting")
    p.fill("[name=tags]","Bharat Mandapam")
    p.fill("[name=stage]","New")
    p.click("#modal form button[type=submit], #modal form button.primary")
    p.wait("!document.querySelector('#modal').open")
    p.click('#menu a[href="#leads"]')
    p.wait("document.querySelector('#contactRows')?.textContent.includes('Asha Mehta')")
    p.click("[data-action=contact]")
    p.wait("document.querySelector('[name=notes]')?.value==='Discussed booth lighting'")
    p.wait("document.querySelector('[name=tags]')?.value.includes('Bharat Mandapam')")
    p.click("#closeDialog")
    p.click('#menu a[href="#assistant"]')
    p.fill("#chatForm [name=message]","Find my recent leads")
    p.click("#chatForm button.primary")
    p.wait("document.querySelector('#chatLog')?.textContent.includes('Asha Mehta')")
    p.wait("document.querySelector('[name=contact_id]')?.options.length>1")
    p.fill("[name=contact_id]",p.eval("document.querySelector('[name=contact_id]').options[1].value"))
    p.click("#draftForm button.primary")
    p.wait("document.querySelector('[name=generatedDraft]')?.value.includes('Asha')")
    print("PASS: WebKitGTK isolated desktop owner and 390px guest, saved profile edit/reload, independently decoded QR, public chat, explicit consent, CRM accept, saved notes/tags/lead, private summary and draft.",flush=True)


if __name__=="__main__":
    browser_journey.exercise=exercise
    browser_journey.run()
