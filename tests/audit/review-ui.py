from playwright.sync_api import sync_playwright
import os,uuid,tempfile
from PIL import Image
PW=os.environ['DEMO_USER_PASSWORD']
def open_as(b,lang,login,page,session_size=(1440,980)):
    a=b.new_page(base_url=os.environ.get('AUDIT_WEB_URL','http://127.0.0.1:3018'),viewport={'width':session_size[0],'height':session_size[1]})
    a.set_default_timeout(10000)
    a.on('dialog',lambda d:d.accept())
    a.on('pageerror',lambda e:print('PAGE ERROR',str(e),flush=True))
    a.goto('/'+lang+'/login',wait_until='networkidle')
    a.fill('#login-identifier',login);a.fill('#login-password',PW);a.press('#login-password','Enter');a.wait_for_url('**/'+page)
    return a
def panel(a,title):return a.locator('.care-panel').filter(has=a.get_by_role('heading',name=title,exact=True))
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_EXECUTABLE') or None,args=['--no-sandbox','--disable-gpu'])
 # Administration in FR: real create/edit/delete through controls.
 a=open_as(b,'fr','adminA','admin')
 a.get_by_text('Équipe & Opérations',exact=True).first.click()
 a.get_by_role('button',name='Équipe',exact=True).click()
 a.get_by_text('Créer un compte médecin',exact=True).click()
 form=a.locator('details').filter(has=a.get_by_text('Créer un compte médecin',exact=True)).locator('form')
 n='UI Doctor '+uuid.uuid4().hex[:6];email=uuid.uuid4().hex+'@example.test';pw=uuid.uuid4().hex
 form.locator('[name=name]').fill(n);form.locator('[name=email]').fill(email);form.locator('[name=specialty]').select_option('pediatrics');form.locator('[name=fee]').fill('1200');form.locator('[name=password]').fill(pw);form.locator('[name=confirmation]').fill(pw);form.get_by_role('button',name='Créer le compte').click()
 row=a.locator('.oprow').filter(has_text=n);row.get_by_role('button',name='Modifier',exact=True).click()
 form=row.locator('form');n2=n+' Edited'
 form.locator('[name=name]').fill(n2);form.locator('[name=fee]').fill('1500');form.locator('[name=adminPassword]').fill(PW);form.get_by_role('button',name='Enregistrer',exact=True).click()
 row=a.locator('.oprow').filter(has_text=n2);row.wait_for()
 row.get_by_role('button',name='Supprimer le compte').click()
 row.locator('[name=name]').fill(n2);row.locator('[name=adminPassword]').fill(PW);row.locator('button[type=submit]').click();row.wait_for(state='detached')
 a.get_by_text('Soins & services',exact=True).first.click();panel(a,'Paiements et factures').wait_for()
 print('Admin FR: create/edit/delete doctor, billing page PASS',flush=True);a.close()
 # Doctor in AR: edit profile, verify private chart and surgery cancellation.
 a=open_as(b,'ar','doctorD1','admin')
 a.get_by_text('الرعاية والخدمات',exact=True).first.click();panel(a,'الملف الطبي والوصفات').wait_for()
 profile=panel(a,'الملف المهني');profile.locator('textarea').first.fill('نبذة اختبارية مهنية');profile.get_by_role('button',name='حفظ الملف المهني').click()
 a.get_by_text('تم الحفظ بنجاح.',exact=True).wait_for()
 # photo: synthetic small JPEG generated via pillow
 with tempfile.NamedTemporaryFile(suffix='.jpg',delete=False) as tmp: photo=tmp.name
 Image.new('RGB',(96,96),(35,120,180)).save(photo)
 profile.locator('input[type=file]').set_input_files(photo)
 os.unlink(photo)
 profile.locator('img.care-avatar').wait_for()
 profile.get_by_role('button',name='حفظ الملف المهني').click()
 a.wait_for_timeout(600)
 chart=panel(a,'الملف الطبي والوصفات');chart.locator('select').select_option('70000000-0000-4000-8000-000000000001')
 chart.get_by_text('ملف معتمد',exact=True).wait_for()
 assert chart.locator('textarea').nth(1).input_value()=='PRIVATE TEST NOTE'
 # print: create real popup but suppress system print dialog in the test browser only
 a.context.add_init_script("window.print=()=>{}")
 with a.expect_popup() as popup:
  chart.get_by_role('button',name='طباعة',exact=True).click()
 pop=popup.value;pop.wait_for_load_state('domcontentloaded');assert 'Synthetic prescription content' in pop.locator('body').inner_text();assert 'PRIVATE TEST NOTE' not in pop.locator('body').inner_text();pop.close()
 surgery=panel(a,'جدولة العمليات الجراحية');surgery.get_by_text('Synthetic procedure',exact=True).wait_for();surgery.get_by_role('button',name='إلغاء',exact=True).last.click();surgery.get_by_role('button',name='إلغاء',exact=True).last.wait_for(state='detached');assert 'ملغاة' in surgery.inner_text()
 a.get_by_role('button',name='الوضع الليلي',exact=True).click();assert a.locator('html').get_attribute('data-theme')=='dark';a.reload(wait_until='networkidle');assert a.locator('html').get_attribute('data-theme')=='dark'
 print('Doctor AR: profile, photo upload, prescription printing, surgery cancellation, theme PASS',flush=True);a.close()
 # Reception in EN: direct account UI and finance/queue screens.
 a=open_as(b,'en','receptionA','admin')
 a.get_by_text('Care & services',exact=True).first.click();accounts=panel(a,'Create patient account');accounts.wait_for();assert panel(a,'Payments and invoices').count()==1
 assert panel(a,'Medical record and prescriptions').count()==0
 a.get_by_text('Team & Operations',exact=True).first.click();a.get_by_role('button',name='Reception & QR',exact=True).click()
 a.get_by_text('New file without account',exact=True).click();new_name='UI Patient '+uuid.uuid4().hex[:6]
 f=a.locator('details').filter(has=a.get_by_text('New file without account',exact=True)).locator('form')
 f.locator('[name=fullName]').fill(new_name);f.locator('button[type=submit],button').last.click()
 a.get_by_text(new_name,exact=False).first.wait_for()
 a.get_by_text('Care & services',exact=True).first.click();accounts=panel(a,'Create patient account');accounts.wait_for()
 accounts.locator('select').select_option(label=new_name);accounts.locator('input[type=email]').fill(uuid.uuid4().hex+'@example.test')
 accounts.locator('input[type=password]').first.fill(pw);accounts.locator('input[type=password]').nth(1).fill(pw);accounts.get_by_role('checkbox').check();accounts.get_by_role('button',name='Create account').click()
 a.get_by_text('Saved successfully.',exact=True).wait_for()
 print('Reception EN: patient file + account forms, finance page, clinical access hidden PASS',flush=True);a.close()
 # Patient mobile: family creation and changing paid appointment in full shift through the UI.
 a=open_as(b,'en','patientOne','visits',(390,844))
 a.get_by_text('My medical record and services',exact=True).click()
 family=panel(a,'Family members');family.wait_for();family.get_by_text('Add a family member',exact=True).click();family.locator('input').first.fill('UI Dependent');family.get_by_role('checkbox').check();family.get_by_role('button',name='Add',exact=True).click()
 family.get_by_text('UI Dependent',exact=False).wait_for()
 move=panel(a,'Reschedule appointments');sel=move.locator('select').first
 sel.select_option(label=next(t for t in sel.locator('option').all_text_contents() if 'Review dependent' in t))
 move.locator('input[type=date]').fill('2027-01-06');move.get_by_role('button',name='Find times').click()
 move.get_by_label('New time').wait_for();opts=move.get_by_label('New time').locator('option');assert opts.count()>=2
 move.get_by_label('New time').select_option(index=1);move.get_by_role('button',name='Confirm change').click();a.get_by_text('Saved successfully.',exact=True).wait_for()
 a.get_by_role('button',name='Dark mode',exact=True).click();assert a.locator('html').get_attribute('data-theme')=='dark'
 assert a.evaluate('document.documentElement.scrollWidth<=window.innerWidth+2')
 print('Patient EN mobile: family, reschedule in full shift, dark mode and no overflow PASS',flush=True);a.close()
 # Quick role/language check (all 12 combinations).
 sections={'ar':('الرعاية والخدمات','ملفي الطبي والخدمات','الوضع الليلي'),'fr':('Soins & services','Mon dossier et mes services','Mode sombre'),'en':('Care & services','My medical record and services','Dark mode')}
 for lang,(care,patient,mode) in sections.items():
  for username in ['adminA','doctorD1','receptionA','patientOne']:
   a=open_as(b,lang,username,'visits' if username=='patientOne' else 'admin')
   a.get_by_text(patient if username=='patientOne' else care,exact=True).first.click()
   a.locator('.care-panel').first.wait_for()
   a.get_by_role('button',name=mode,exact=True).click()
   assert a.locator('html').get_attribute('data-theme')=='dark'
   a.close()
  print(lang,'all four roles and theme PASS',flush=True)
 b.close()
