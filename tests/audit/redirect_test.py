"""Live browser: valid in-app redirects and rejected external or malformed targets."""
import os,sys,unittest
from urllib.parse import urlencode,urlparse
from playwright.sync_api import sync_playwright
BASE=os.environ.get('AUDIT_WEB_URL','http://127.0.0.1:3018')
class RedirectTests(unittest.TestCase):
 @classmethod
 def setUpClass(cls):
  cls.p=sync_playwright().start()
  cls.browser=cls.p.chromium.launch(executable_path=os.environ.get('CHROMIUM_EXECUTABLE') or None,args=['--no-sandbox','--disable-gpu'])
 @classmethod
 def tearDownClass(cls):
  cls.browser.close();cls.p.stop()
 def check_target(self,target,expected,locale='fr',identifier='patientOne'):
  context=self.browser.new_context(base_url=BASE)
  external=[]
  def route(r):
   if r.request.is_navigation_request() and not r.request.url.startswith(BASE+'/'):
    external.append(r.request.url);r.abort()
   else: r.continue_()
  context.route('**/*',route)
  p=context.new_page()
  try:
   p.goto('/'+locale+'/login?'+urlencode({'next':target}),wait_until='networkidle')
   p.fill('#login-identifier',identifier);p.fill('#login-password',os.environ['DEMO_USER_PASSWORD']);p.press('#login-password','Enter')
   try:p.wait_for_function("!location.pathname.endsWith('/login')",timeout=10000)
   except Exception: pass
   p.wait_for_timeout(400)
   path=urlparse(p.url).path+('?' + urlparse(p.url).query if urlparse(p.url).query else '')
   print('SEC-04 target:',repr(target),'observed path:',repr(path),'external attempts:',len(external),flush=True)
   self.assertFalse(external);self.assertEqual(path,expected)
  finally:context.close()
 def test_local_next(self):self.check_target('/fr/visits?audit=1','/fr/visits?audit=1')
 def test_absolute_url(self):self.check_target('https://example.invalid/','/fr/visits')
 def test_protocol_relative(self):self.check_target('//example.invalid/','/fr/visits')
 def test_javascript(self):self.check_target('javascript:void(0)','/fr/visits')
 def test_backslash(self):self.check_target('/fr/affiliations/\\example.invalid','/fr/visits')
 def test_wrong_locale(self):self.check_target('/en/visits','/fr/visits')
 def test_traversal_normalization(self):self.check_target('/fr/affiliations/%2e%2e','/fr/visits')
 def test_double_encoded_traversal(self):self.check_target('/fr/affiliations/%252e%252e','/fr/visits')
 def test_raw_traversal(self):self.check_target('/fr/affiliations/../admin','/fr/visits')
 def test_encoded_slash(self):self.check_target('/fr/affiliations/%2f%2fexample.invalid','/fr/visits')
 def test_prefix_confusion(self):self.check_target('/fr/visits-extra','/fr/visits')
 def test_invalid_affiliation(self):self.check_target('/fr/affiliations/not-a-uuid','/fr/visits')
 def test_control(self):self.check_target('/fr/visits\n','/fr/visits')
 def test_arabic_next(self):self.check_target('/ar/visits?audit=1','/ar/visits?audit=1','ar')
 def test_english_next(self):self.check_target('/en/visits?audit=1','/en/visits?audit=1','en')
 def test_admin(self):self.check_target('/fr/admin','/fr/admin','fr','adminA')
 def test_affiliation(self):self.check_target('/fr/affiliations/31000000-0000-4000-8000-000000000001?date=2027-01-05','/fr/affiliations/31000000-0000-4000-8000-000000000001?date=2027-01-05')
if __name__=='__main__':unittest.main(verbosity=2)
