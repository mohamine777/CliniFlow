// National numbering, including JORADP 40 (3 June 2026).
const names = `Adrar|أدرار
Chlef|الشلف
Laghouat|الأغواط
Oum El Bouaghi|أم البواقي
Batna|باتنة
Béjaïa|بجاية
Biskra|بسكرة
Béchar|بشار
Blida|البليدة
Bouira|البويرة
Tamanrasset|تمنراست|Tamanghasset
Tébessa|تبسة
Tlemcen|تلمسان
Tiaret|تيارت
Tizi Ouzou|تيزي وزو
Alger|الجزائر|Algiers|الجزائر العاصمة
Djelfa|الجلفة
Jijel|جيجل
Sétif|سطيف
Saïda|سعيدة
Skikda|سكيكدة
Sidi Bel Abbès|سيدي بلعباس
Annaba|عنابة
Guelma|قالمة
Constantine|قسنطينة
Médéa|المدية
Mostaganem|مستغانم
M’Sila|المسيلة
Mascara|معسكر
Ouargla|ورقلة
Oran|وهران
El Bayadh|البيض
Illizi|إليزي
Bordj Bou Arréridj|برج بوعريريج
Boumerdès|بومرداس
El Tarf|الطارف
Tindouf|تندوف
Tissemsilt|تيسمسيلت|تيسيمسيلت
El Oued|الوادي
Khenchela|خنشلة
Souk Ahras|سوق أهراس
Tipaza|تيبازة
Mila|ميلة
Aïn Defla|عين الدفلى
Naâma|النعامة
Aïn Témouchent|عين تموشنت
Ghardaïa|غرداية
Relizane|غليزان
Timimoun|تيميمون
Bordj Badji Mokhtar|برج باجي مختار
Ouled Djellal|أولاد جلال
Béni Abbès|بني عباس
In Salah|عين صالح|Ain Salah
In Guezzam|عين قزام|Ain Guezzam
Touggourt|تقرت
Djanet|جانت
El M’Ghaier|المغير|El Meghaier
El Meniaa|المنيعة|El Menia
Aflou|أفلو
Barika|بريكة
El Kantara|القنطرة
Bir El Ater|بئر العاتر
El Aricha|العريشة
Ksar Chellala|قصر الشلالة
Aïn Oussera|عين وسارة
Messaad|مسعد
Ksar El Boukhari|قصر البخاري
Bou Saâda|بوسعادة|Boussaada
El Abiodh Sidi Cheikh|الأبيض سيدي الشيخ`;
export const WILAYAS = names.split('\n').map((line, i) => {
  const [name = '', ar = '', ...aliases] = line.split('|');
  return { code: String(i + 1).padStart(2, '0'), name, ar, aliases };
});
export function regionKey(text: string) {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632))
    .replace(/[ـ\p{M}\p{P}\s]/gu, '');
}
export function findWilaya(text: string) {
  const key = regionKey(text);
  return key
    ? WILAYAS.find(
        (w) =>
          w.code === key.padStart(2, '0') ||
          [w.name, w.ar, ...w.aliases].some((v) => regionKey(v) === key),
      )
    : undefined;
}
