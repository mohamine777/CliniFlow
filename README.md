# CliniFlow | دليل البدء

**Snapshot 0017 — Emerald UI + production readiness candidate.** Read [AUDIT-RUN.md](AUDIT-RUN.md) first for installation, credential setup, and the complete regression command. See [SECURITY-AUDIT.md](SECURITY-AUDIT.md) for the current test status. The earlier project specification follows.

منصة للبحث عن الأطباء وحجز المواعيد، مع نظام مستقل لإدارة كل عيادة. هذه حزمة مواصفات وتوجيهات قبل البرمجة. جميع الأسماء والزيارات في أمثلة الاختبار افتراضية.

1. فك الضغط وافتح مجلد CliniFlow نفسه في Antigravity كمساحة عمل محلية.
2. انسخ نص START_HERE.txt إلى محادثة الوكيل. التعليمات التقنية بالإنجليزية والتقارير بالعربية.
3. بعد التنفيذ اطلب رابط التجربة المحلي ونتيجة الاختبارات. جرّب البحث عن طبيب قلب في تيسمسيلت، احجز آخر مقعد، ثم تحقق من اختفائه من النتائج.
4. بعد نجاح المرحلة الأولى أرسل «تابع أول مرحلة غير مكتملة في TASKS.md، شغّل اختباراتها وحدّث سجل التقدم». افتح المجلد نفسه إذا غيّرت الوكيل.

## Project map
- [PRD](PRD.md) defines users, decisions and product boundaries.
- [Agent rules](AGENTS.md) and [Gemini entry](GEMINI.md) keep work consistent.
- [Architecture](ARCHITECTURE.md), [database](DATABASE.md) and [HTTP contract](API.md) guide implementation.
- [Design](DESIGN_SYSTEM.md) covers screens, languages and printing.
- [Tasks](TASKS.md), [test cases](ACCEPTANCE.md) and [fixtures](demo.json) define completion.
- [Release review](RELEASE.md) separates local demo work from real operations.

لا تستخدم بيانات مرضى حقيقية. لا توجد حسابات دخول جاهزة أو كلمات مرور في الحزمة.

## Emerald UI (2027-01-01)
The current source version applies the Emerald redesign. See [EMERALD-UI.md](EMERALD-UI.md) for the redesigned routes, doctor profile/photo editor, installation notes and regression evidence; see [SECURITY-AUDIT.md](SECURITY-AUDIT.md) for current security evidence and remaining deployment limitations. Existing synthetic-only boundary applies.

## Production Readiness (local candidate)
Read [PRODUCTION-READINESS.md](PRODUCTION-READINESS.md). Start with a separate staging deployment and complete the explicit release gates before any public healthcare use.
