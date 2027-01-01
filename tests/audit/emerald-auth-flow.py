"""Use the real UI and the audit-only mail capture (no live email)."""
import os,re,json,uuid,random
from playwright.sync_api import sync_playwright,expect
BASE=os.environ['AUDIT_WEB_URL']
def captured_code(email):
    with open(os.environ['AUDIT_MAIL_FILE'],encoding='utf8') as f:
        candidates=[json.loads(line) for line in f if line.strip()]
    message=next(m for m in reversed(candidates) if any(a.get('address')==email for a in m.get('to',[])))
    return re.search(r'\b[0-9]{6}\b',message['text']).group(0)
with sync_playwright() as p:
    b=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_EXECUTABLE') or None,args=['--no-sandbox','--disable-gpu'])
    for lang in ['fr','ar','en']:
        page=b.new_page(base_url=BASE,viewport={'width':1440,'height':980})
        page.set_default_timeout(12000)
        email=uuid.uuid4().hex+'@example.test'
        phone='06'+str(random.randrange(10000000,99999999))
        password=uuid.uuid4().hex
        new_password=uuid.uuid4().hex
        page.goto('/'+lang+'/register',wait_until='networkidle')
        page.fill('#reg-name','Synthetic UI patient')
        page.fill('#reg-phone',phone)
        page.fill('#reg-email',email)
        page.fill('#reg-pw',password)
        page.fill('#reg-confirm',password)
        page.locator('[data-auth=register] form button[type=submit]').click()
        expect(page.locator('#email-code')).to_be_visible()
        page.fill('#email-code',captured_code(email))
        page.locator('[data-auth=register] form button[type=submit]').click()
        page.wait_for_url('**/'+lang+'/visits')
        expect(page.locator('.emerald-account')).to_be_visible()
        expect(page.locator('.cf-auth-btns')).to_have_count(0)
        page.close()
        page=b.new_page(base_url=BASE,viewport={'width':1440,'height':980});page.set_default_timeout(12000)
        page.goto('/'+lang+'/forgot-password',wait_until='networkidle')
        page.fill('#contact',email)
        page.locator('[data-auth=recovery] button[type=submit]').click()
        expect(page.locator('#contact-otp')).to_be_visible()
        page.fill('#contact-otp',captured_code(email))
        page.fill('#reset-password',new_password);page.fill('#reset-confirm',new_password)
        page.locator('[data-auth=recovery] button[type=submit]').click()
        expect(page.locator('[data-auth=recovery] p[role=status]')).to_be_visible()
        # Sign in with phone and the new password in the same three-card page.
        page.fill('#login-identifier',phone);page.fill('#login-password',new_password)
        page.press('#login-password','Enter')
        page.wait_for_url('**/'+lang+'/visits')
        expect(page.locator('.cf-auth-btns')).to_have_count(0)
        print(lang+': UI registration (email OTP + phone + password confirmation), email OTP reset, phone login and session navigation PASS',flush=True)
        page.close()
    b.close()
