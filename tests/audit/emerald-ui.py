"""Live UI smoke and public doctor photo regression, using synthetic fixtures only."""
from playwright.sync_api import sync_playwright, expect
from PIL import Image
from io import BytesIO
import os
BASE=os.environ.get('AUDIT_WEB_URL','http://127.0.0.1:3018')
PW=os.environ['DEMO_USER_PASSWORD']
AFF='31000000-0000-4000-8000-000000000001'
def login(browser,lang,username,destination,route='login',width=1440):
    page=browser.new_page(base_url=BASE,viewport={'width':width,'height':980})
    page.set_default_timeout(12000)
    page.goto('/'+lang+'/'+route,wait_until='networkidle')
    page.fill('#login-identifier',username)
    page.fill('#login-password',PW)
    page.press('#login-password','Enter')
    page.wait_for_url('**/'+destination)
    return page
def png(color):
    buf=BytesIO();Image.new('RGB',(96,96),color).save(buf,format='PNG')
    return {'name':'synthetic.png','mimeType':'image/png','buffer':buf.getvalue()}
def no_overflow(page):
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth+2'), 'Unexpected horizontal document overflow'
def shot(page,name):
    folder=os.environ.get('EMERALD_SCREENSHOTS')
    if folder:
        os.makedirs(folder,exist_ok=True)
        page.screenshot(path=os.path.join(folder,name+'.png'),full_page=False)
with sync_playwright() as p:
    b=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_EXECUTABLE') or None,args=['--no-sandbox','--disable-gpu'])
    doc=login(b,'en','doctorD1','admin')
    doc.get_by_role('button',name='Edit professional profile').click()
    profile=doc.locator('.care-panel').filter(has=doc.get_by_role('heading',name='Professional profile',exact=True))
    profile.wait_for()
    def save():
        profile.get_by_role('button',name='Save profile',exact=True).click()
        expect(doc.get_by_text('Saved successfully.',exact=True)).to_be_visible()
        doc.wait_for_timeout(300)
    profile.locator('input[type=file]').set_input_files(png((20,117,100)))
    expect(profile.locator('img.care-avatar')).to_be_visible()
    save()
    uploaded=doc.request.get('/api/v1/care/profile/'+AFF).json().get('photo')
    assert uploaded and uploaded.startswith('data:image/jpeg;base64,')
    for lang in ['ar','fr','en']:
        guest=b.new_page(base_url=BASE,viewport={'width':1440,'height':980})
        guest.set_default_timeout(12000)
        guest.goto('/'+lang+'?wilaya=Tissemsilt&specialty=cardiology&date=2027-01-05',wait_until='networkidle')
        assert guest.locator('html').get_attribute('dir')==('rtl' if lang=='ar' else 'ltr')
        card=guest.locator('.cf-doc-card').filter(has=guest.locator('a[href*="'+AFF+'"]'))
        expect(card.locator('img.emerald-doctor-photo')).to_have_attribute('src',uploaded)
        no_overflow(guest)
        if lang=='fr':
            guest.goto('/fr',wait_until='networkidle')
            expect(guest.locator('.cf-doc-card').first).to_be_visible()
            shot(guest,'home-fr')
        guest.goto('/'+lang+'/affiliations/'+AFF+'?date=2027-01-05',wait_until='networkidle')
        expect(guest.locator('.emerald-booking-doctor img')).to_have_attribute('src',uploaded)
        expect(guest.locator('.emerald-booking')).to_be_visible()
        no_overflow(guest)
        guest.locator('.cf-time-btn').first.click()
        expect(guest.locator('.cf-time-btn.is-selected')).to_have_count(1)
        if lang=='fr': shot(guest,'booking-fr')
        for route in ['login','register','forgot-password']:
            guest.goto('/'+lang+'/'+route,wait_until='networkidle')
            expect(guest.locator('.emerald-auth-card')).to_have_count(3)
            expect(guest.locator('#login-identifier')).to_be_visible()
            expect(guest.locator('#reg-email')).to_be_visible()
            expect(guest.locator('#reg-phone')).to_be_visible()
            expect(guest.locator('#reg-pw')).to_be_visible()
            expect(guest.locator('#reg-confirm')).to_be_visible()
            expect(guest.locator('#contact')).to_be_visible()
            no_overflow(guest)
        if lang=='fr':shot(guest,'auth-fr')
        guest.set_viewport_size({'width':390,'height':844})
        guest.goto('/'+lang+'/register',wait_until='networkidle');no_overflow(guest)
        guest.goto('/'+lang,wait_until='networkidle');no_overflow(guest)
        guest.close()
        patient=login(b,lang,'patientOne','visits',route='forgot-password')
        expect(patient.locator('.emerald-visit-columns')).to_be_visible()
        expect(patient.locator('.emerald-visit-list')).to_be_visible()
        expect(patient.locator('.emerald-patient-care .care-panel').first).to_be_visible()
        expect(patient.locator('.emerald-visit-section').first).to_be_visible()
        no_overflow(patient)
        if lang=='fr':
            shot(patient,'visits-fr')
            patient.locator('.emerald-visit-stats summary').click()
            expect(patient.locator('.emerald-visit-stats dd')).to_have_count(4)
            confirmed=patient.locator('.cf-appt-card[data-status=confirmed]').first
            expect(confirmed).to_be_visible()
            confirmed.get_by_role('button',name='Générer',exact=True).click()
            expect(confirmed.locator('.emerald-qr-preview svg:not([class])')).to_have_count(1)
            confirmed.get_by_role('button',name='Imprimer',exact=True).click()
            expect(confirmed.locator('dialog[open]')).to_be_visible()
            expect(confirmed.locator('dialog[open] svg:not([class])')).to_have_count(1)
            confirmed.locator('dialog').get_by_role('button',name='Fermer',exact=True).click()
            confirmed.get_by_role('button',name='Reprogrammer',exact=True).click()
            move=patient.locator('.care-panel').filter(has=patient.get_by_role('heading',name='Modification des rendez-vous',exact=True))
            expect(move).to_be_visible()
            assert move.locator('select').first.input_value()
            print('FR confirmed appointment: real QR issuance, print dialog, direct reschedule selection PASS',flush=True)
        patient.set_viewport_size({'width':390,'height':844});no_overflow(patient)
        patient.close()
        print(lang+': directory, public profile, booking, all auth routes, recovery-card login, patient columns, responsive UI PASS',flush=True)
    profile.get_by_role('button',name='Remove photo',exact=True).click()
    save()
    assert not doc.request.get('/api/v1/care/profile/'+AFF).json().get('photo')
    guest=b.new_page(base_url=BASE)
    guest.goto('/en?wilaya=Tissemsilt&specialty=cardiology&date=2027-01-05',wait_until='networkidle')
    card=guest.locator('.cf-doc-card').filter(has=guest.locator('a[href*="'+AFF+'"]'))
    expect(card).to_be_visible()
    expect(card.locator('img.emerald-doctor-photo')).to_have_count(0)
    guest.goto('/en/affiliations/'+AFF+'?date=2027-01-05',wait_until='networkidle')
    expect(guest.locator('.emerald-booking-doctor img')).to_have_count(0)
    print('Doctor photo: replacement persisted, actual public image in all languages, removal persisted and initials restored PASS',flush=True)
    b.close()
