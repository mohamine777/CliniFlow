import type { Locale } from './constants.js';

export interface TranslationDictionary {
  brand: string;
  tagline: string;
  navDirectory: string;
  navVisits: string;
  navAdmin: string;
  navLogin: string;
  navLogout: string;
  skipToContent: string;
  book: string;
  taken: string;
  call: string;
  offline: string;
  directoryTitle: string;
  directorySubtitle: string;
  filterWilaya: string;
  filterSpecialty: string;
  filterDate: string;
  allWilayas: string;
  allSpecialties: string;
  applyFilters: string;
  resetFilters: string;
  viewTimes: string;
  nextAvailable: string;
  noSlotsForDate: string;
  noResultsTitle: string;
  noResultsBody: string;
  availableSeats: string;
  feeLabel: string;
  roomLabel: string;
  languagesLabel: string;
  morningSlots: string;
  afternoonSlots: string;
  backToDirectory: string;
  bookingSummary: string;
  confirmOnce: string;
  confirming: string;
  signInToBook: string;
  bookingConfirmedTitle: string;
  bookingConfirmedBody: string;
  ticketLabel: string;
  viewMyVisits: string;
  chooseAnotherSlot: string;
  errorGeneric: string;
  errorSessionExpired: string;
  errorShiftFull: string;
  errorDuplicateBooking: string;
  errorPractitionerConflict: string;
  errorNotFound: string;
  errorForbidden: string;
  errorNetwork: string;
  retry: string;
  loading: string;
  loginTitle: string;
  loginSubtitle: string;
  loginIdentifier: string;
  loginPassword: string;
  loginSubmit: string;
  loginSubmitting: string;
  loginDemoNote: string;
  loginFailed: string;
  visitsTitle: string;
  visitsSubtitle: string;
  visitsEmptyTitle: string;
  visitsEmptyBody: string;
  cancelVisit: string;
  canceling: string;
  cancelConfirm: string;
  statusConfirmed: string;
  statusCanceled: string;
  statusWaiting: string;
  statusCalled: string;
  statusConsulting: string;
  statusCompleted: string;
  statusNoShow: string;
  statusMoved: string;
  checkinInstructions: string;
  adminTitle: string;
  adminSubtitle: string;
  adminBoundaryNote: string;
  adminSignInRequired: string;
  adminDenied: string;
  adminClinicInfo: string;
  adminPublication: string;
  adminPublished: string;
  adminUnpublished: string;
  adminPatientCount: string;
  specialtyCardiology: string;
  specialtyDentistry: string;
  languageSwitch: string;
  signedInAs: string;
  syntheticBadge: string;
  timeZoneNote: string;
}

export const TRANSLATIONS: Record<Locale, TranslationDictionary> = {
  ar: {
    brand: 'كليني فلو',
    tagline: 'منصة حجز المواعيد الطبية وإدارة العيادات المستقلة',
    navDirectory: 'البحث عن طبيب',
    navVisits: 'مواعيدي',
    navAdmin: 'مساحة العيادة',
    navLogin: 'تسجيل الدخول',
    navLogout: 'تسجيل الخروج',
    skipToContent: 'الانتقال إلى المحتوى الرئيسي',
    book: 'احجز موعدًا',
    taken: 'حُجز هذا الموعد للتو. اختر وقتًا آخر.',
    call: 'التذكرة {number}، الغرفة {room}',
    offline: 'انقطع الاتصال. بعد عودته، تحقّق من حالة العملية قبل تكرارها.',
    directoryTitle: 'اعثر على أقرب موعد مناسب',
    directorySubtitle:
      'قارن بين العيادات المنشورة حسب الولاية والتخصص والتاريخ والرسوم.',
    filterWilaya: 'الولاية',
    filterSpecialty: 'التخصص',
    filterDate: 'التاريخ',
    allWilayas: 'كل الولايات',
    allSpecialties: 'كل التخصصات',
    applyFilters: 'عرض النتائج',
    resetFilters: 'مسح الفلاتر',
    viewTimes: 'عرض الأوقات المتاحة',
    nextAvailable: 'أقرب موعد متاح',
    noSlotsForDate: 'لا توجد مواعيد متاحة في هذا التاريخ.',
    noResultsTitle: 'لا توجد عيادات مطابقة',
    noResultsBody: 'جرّب تغيير الولاية أو التخصص أو اختيار تاريخ آخر.',
    availableSeats: 'المواعيد المتاحة · {count}',
    feeLabel: 'التعرفة',
    roomLabel: 'الغرفة',
    languagesLabel: 'اللغات',
    morningSlots: 'الفترة الصباحية',
    afternoonSlots: 'الفترة المسائية',
    backToDirectory: 'العودة إلى الدليل',
    bookingSummary: 'ملخص الحجز',
    confirmOnce: 'تأكيد الحجز',
    confirming: 'جارٍ تأكيد الحجز...',
    signInToBook: 'سجّل الدخول لتأكيد الحجز',
    bookingConfirmedTitle: 'تم تأكيد موعدك',
    bookingConfirmedBody:
      'احتفظ برقم التذكرة وتوجّه إلى الاستقبال قبل الموعد بوقت مناسب.',
    ticketLabel: 'رقم التذكرة',
    viewMyVisits: 'الانتقال إلى مواعيدي',
    chooseAnotherSlot: 'اختيار وقت آخر',
    errorGeneric: 'تعذر إتمام الطلب. حاول مرة أخرى.',
    errorSessionExpired: 'انتهت جلستك. يرجى تسجيل الدخول مجددًا.',
    errorShiftFull: 'اكتمل عدد المقاعد المتاحة في هذه الفترة.',
    errorDuplicateBooking: 'لديك حجز قائم بالفعل في هذه الفترة.',
    errorPractitionerConflict: 'هذا الوقت غير متاح حاليًا لدى الطبيب.',
    errorNotFound: 'العنصر المطلوب غير موجود أو غير منشور.',
    errorForbidden: 'ليست لديك صلاحية لتنفيذ هذا الإجراء.',
    errorNetwork: 'تعذر الاتصال بالخادم المحلي. تحقق من التشغيل ثم أعد المحاولة.',
    retry: 'إعادة المحاولة',
    loading: 'جارٍ التحميل...',
    loginTitle: 'تسجيل الدخول',
    loginSubtitle: 'استخدم حسابك التجريبي المحلي للمتابعة.',
    loginIdentifier: 'المعرّف أو البريد التجريبي',
    loginPassword: 'كلمة المرور',
    loginSubmit: 'دخول',
    loginSubmitting: 'جارٍ التحقق...',
    loginDemoNote:
      'بيئة تجريبية محلية ببيانات اصطناعية فقط. لا تدخل بيانات مرضى حقيقية.',
    loginFailed: 'بيانات الدخول غير صحيحة.',
    visitsTitle: 'مواعيدي',
    visitsSubtitle: 'تابع حجوزاتك المؤكدة وأرقام التذاكر وإمكانية الإلغاء.',
    visitsEmptyTitle: 'لا توجد مواعيد مسجلة بعد',
    visitsEmptyBody: 'ابدأ بالبحث عن طبيب مناسب في الدليل لحجز أول موعد.',
    cancelVisit: 'إلغاء الموعد',
    canceling: 'جارٍ الإلغاء...',
    cancelConfirm: 'هل تريد إلغاء هذا الموعد؟ سيُفتح المقعد فورًا لمريض آخر.',
    statusConfirmed: 'مؤكد',
    statusCanceled: 'ملغى',
    statusWaiting: 'في الانتظار',
    statusCalled: 'تم النداء',
    statusConsulting: 'قيد الاستشارة',
    statusCompleted: 'مكتمل',
    statusNoShow: 'لم يحضر',
    statusMoved: 'تم تغيير الموعد',
    checkinInstructions: 'أبرز رقم التذكرة عند الاستقبال عند وصولك.',
    adminTitle: 'مساحة العيادة',
    adminSubtitle: 'عرض بيانات العيادة المصرح لك بإدارتها فقط.',
    adminBoundaryNote:
      'تظهر هنا بيانات العيادة المحددة فقط.',
    adminSignInRequired: 'سجّل الدخول بحساب مدير عيادة أو موظف مصرح له.',
    adminDenied: 'هذا الحساب لا يملك صلاحية الوصول إلى هذه العيادة.',
    adminClinicInfo: 'معلومات العيادة',
    adminPublication: 'حالة النشر',
    adminPublished: 'منشورة',
    adminUnpublished: 'مخفية',
    adminPatientCount: 'عدد ملفات المرضى ضمن هذه العيادة',
    specialtyCardiology: 'أمراض القلب',
    specialtyDentistry: 'طب الأسنان',
    languageSwitch: 'اللغة',
    signedInAs: 'مسجل الدخول باسم',
    syntheticBadge: 'بيانات تجريبية',
    timeZoneNote: 'التوقيت المحلي: Africa/Algiers',
  },
  fr: {
    brand: 'CliniFlow',
    tagline: 'Prise de rendez-vous médicaux et espaces cliniques indépendants',
    navDirectory: 'Trouver un médecin',
    navVisits: 'Mes visites',
    navAdmin: 'Espace clinique',
    navLogin: 'Connexion',
    navLogout: 'Déconnexion',
    skipToContent: 'Aller au contenu principal',
    book: 'Prendre rendez-vous',
    taken: 'Ce créneau vient d’être réservé. Choisissez un autre horaire.',
    call: 'Ticket {number}, salle {room}',
    offline: 'Hors ligne. Vérifiez le résultat après reconnexion avant de réessayer.',
    directoryTitle: 'Trouvez le prochain créneau adapté',
    directorySubtitle:
      'Comparez les cliniques publiées par wilaya, spécialité, date et tarif.',
    filterWilaya: 'Wilaya',
    filterSpecialty: 'Spécialité',
    filterDate: 'Date',
    allWilayas: 'Toutes les wilayas',
    allSpecialties: 'Toutes les spécialités',
    applyFilters: 'Rechercher',
    resetFilters: 'Réinitialiser',
    viewTimes: 'Voir les horaires',
    nextAvailable: 'Prochaine disponibilité',
    noSlotsForDate: 'Aucun créneau disponible pour cette date.',
    noResultsTitle: 'Aucune clinique trouvée',
    noResultsBody:
      'Modifiez la wilaya, la spécialité ou essayez une autre date.',
    availableSeats: 'Créneaux disponibles · {count}',
    feeLabel: 'Tarif',
    roomLabel: 'Salle',
    languagesLabel: 'Langues',
    morningSlots: 'Matin',
    afternoonSlots: 'Après-midi',
    backToDirectory: 'Retour à l’annuaire',
    bookingSummary: 'Récapitulatif',
    confirmOnce: 'Confirmer le rendez-vous',
    confirming: 'Confirmation...',
    signInToBook: 'Connectez-vous pour confirmer',
    bookingConfirmedTitle: 'Rendez-vous confirmé',
    bookingConfirmedBody:
      'Conservez votre numéro de ticket et présentez-vous à l’accueil.',
    ticketLabel: 'Numéro de ticket',
    viewMyVisits: 'Voir mes visites',
    chooseAnotherSlot: 'Choisir un autre créneau',
    errorGeneric: 'Impossible de traiter la demande. Réessayez.',
    errorSessionExpired: 'Votre session a expiré. Reconnectez-vous.',
    errorShiftFull: 'Cette vacation est complète.',
    errorDuplicateBooking: 'Vous avez déjà une réservation sur cette vacation.',
    errorPractitionerConflict:
      'Ce créneau n’est actuellement pas disponible pour ce praticien.',
    errorNotFound: 'Élément introuvable ou non publié.',
    errorForbidden: 'Vous n’avez pas l’autorisation pour cette action.',
    errorNetwork: 'Impossible de joindre le serveur local. Réessayez.',
    retry: 'Réessayer',
    loading: 'Chargement...',
    loginTitle: 'Connexion',
    loginSubtitle: 'Utilisez un compte de démonstration local pour continuer.',
    loginIdentifier: 'Identifiant de démonstration',
    loginPassword: 'Mot de passe',
    loginSubmit: 'Se connecter',
    loginSubmitting: 'Vérification...',
    loginDemoNote:
      'Environnement local avec données synthétiques uniquement. Aucun vrai patient.',
    loginFailed: 'Identifiants invalides.',
    visitsTitle: 'Mes visites',
    visitsSubtitle: 'Consultez vos réservations, tickets et annulations.',
    visitsEmptyTitle: 'Aucune visite enregistrée',
    visitsEmptyBody:
      'Parcourez l’annuaire pour réserver votre premier rendez-vous.',
    cancelVisit: 'Annuler le rendez-vous',
    canceling: 'Annulation...',
    cancelConfirm:
      'Voulez-vous annuler ce rendez-vous ? Le créneau sera immédiatement libéré.',
    statusConfirmed: 'Confirmé',
    statusCanceled: 'Annulé',
    statusWaiting: 'En attente',
    statusCalled: 'Appelé',
    statusConsulting: 'En consultation',
    statusCompleted: 'Terminé',
    statusNoShow: 'Absent',
    statusMoved: 'Déplacé',
    checkinInstructions: 'Présentez votre numéro de ticket à l’accueil.',
    adminTitle: 'Espace clinique',
    adminSubtitle: 'Données strictement limitées à la clinique autorisée.',
    adminBoundaryNote:
      'Seules les données de la clinique sélectionnée sont affichées.',
    adminSignInRequired:
      'Connectez-vous avec un compte administrateur ou staff autorisé.',
    adminDenied: 'Ce compte n’a pas accès à cette clinique.',
    adminClinicInfo: 'Informations de la clinique',
    adminPublication: 'Publication',
    adminPublished: 'Publiée',
    adminUnpublished: 'Masquée',
    adminPatientCount: 'Dossiers patients locaux',
    specialtyCardiology: 'Cardiologie',
    specialtyDentistry: 'Dentisterie',
    languageSwitch: 'Langue',
    signedInAs: 'Connecté en tant que',
    syntheticBadge: 'Données de démonstration',
    timeZoneNote: 'Fuseau horaire : Africa/Algiers',
  },
  en: {
    brand: 'CliniFlow',
    tagline: 'Public doctor marketplace and independent clinic workspaces',
    navDirectory: 'Find a doctor',
    navVisits: 'My visits',
    navAdmin: 'Clinic workspace',
    navLogin: 'Sign in',
    navLogout: 'Sign out',
    skipToContent: 'Skip to main content',
    book: 'Book a visit',
    taken: 'This slot was just taken. Choose another time.',
    call: 'Ticket {number}, room {room}',
    offline: 'Offline. Check the outcome after reconnecting before retrying.',
    directoryTitle: 'Find the next suitable appointment',
    directorySubtitle:
      'Compare published clinics by wilaya, specialty, date and fee.',
    filterWilaya: 'Wilaya',
    filterSpecialty: 'Specialty',
    filterDate: 'Date',
    allWilayas: 'All wilayas',
    allSpecialties: 'All specialties',
    applyFilters: 'Search',
    resetFilters: 'Reset',
    viewTimes: 'View available times',
    nextAvailable: 'Next available',
    noSlotsForDate: 'No available slots on this date.',
    noResultsTitle: 'No matching clinics',
    noResultsBody: 'Try another wilaya, specialty or date.',
    availableSeats: 'Available slots · {count}',
    feeLabel: 'Fee',
    roomLabel: 'Room',
    languagesLabel: 'Languages',
    morningSlots: 'Morning',
    afternoonSlots: 'Afternoon',
    backToDirectory: 'Back to directory',
    bookingSummary: 'Booking summary',
    confirmOnce: 'Confirm booking',
    confirming: 'Confirming...',
    signInToBook: 'Sign in to confirm',
    bookingConfirmedTitle: 'Appointment confirmed',
    bookingConfirmedBody:
      'Keep your ticket number and check in at reception on arrival.',
    ticketLabel: 'Ticket number',
    viewMyVisits: 'Go to my visits',
    chooseAnotherSlot: 'Choose another time',
    errorGeneric: 'Unable to complete the request. Please try again.',
    errorSessionExpired: 'Your session expired. Please sign in again.',
    errorShiftFull: 'This session has reached capacity.',
    errorDuplicateBooking: 'You already have an active booking in this session.',
    errorPractitionerConflict:
      'This time is currently unavailable for this doctor.',
    errorNotFound: 'The requested item was not found or is unpublished.',
    errorForbidden: 'You do not have permission for this action.',
    errorNetwork: 'Cannot reach the local API server. Please retry.',
    retry: 'Retry',
    loading: 'Loading...',
    loginTitle: 'Sign in',
    loginSubtitle: 'Use a local synthetic demo account to continue.',
    loginIdentifier: 'Demo identifier',
    loginPassword: 'Password',
    loginSubmit: 'Sign in',
    loginSubmitting: 'Verifying...',
    loginDemoNote:
      'Local demo environment with synthetic data only. Do not enter real patient info.',
    loginFailed: 'Invalid credentials.',
    visitsTitle: 'My visits',
    visitsSubtitle: 'Track confirmed bookings, ticket numbers and cancellations.',
    visitsEmptyTitle: 'No visits booked yet',
    visitsEmptyBody: 'Browse the directory to book your first appointment.',
    cancelVisit: 'Cancel visit',
    canceling: 'Canceling...',
    cancelConfirm: 'Cancel this appointment? The seat will reopen immediately.',
    statusConfirmed: 'Confirmed',
    statusCanceled: 'Canceled',
    statusWaiting: 'Waiting',
    statusCalled: 'Called',
    statusConsulting: 'Consulting',
    statusCompleted: 'Completed',
    statusNoShow: 'No-show',
    statusMoved: 'Moved',
    checkinInstructions: 'Show your ticket number at reception when you arrive.',
    adminTitle: 'Clinic workspace',
    adminSubtitle: 'Scoped strictly to the clinic you are authorized to manage.',
    adminBoundaryNote:
      'Only records from the selected clinic are shown.',
    adminSignInRequired: 'Sign in with an authorized clinic admin or staff account.',
    adminDenied: 'This account does not have access to this clinic.',
    adminClinicInfo: 'Clinic details',
    adminPublication: 'Publication status',
    adminPublished: 'Published',
    adminUnpublished: 'Hidden',
    adminPatientCount: 'Local patient records in this clinic',
    specialtyCardiology: 'Cardiology',
    specialtyDentistry: 'Dentistry',
    languageSwitch: 'Language',
    signedInAs: 'Signed in as',
    syntheticBadge: 'Synthetic demo',
    timeZoneNote: 'Local time zone: Africa/Algiers',
  },
};

export function t(
  locale: Locale,
  key: keyof TranslationDictionary,
  vars?: Record<string, string | number>,
): string {
  let value = TRANSLATIONS[locale][key];
  if (vars) {
    for (const [k, v] of Object.entries(vars)) {
      value = value.replaceAll(`{${k}}`, String(v));
    }
  }
  return value;
}
