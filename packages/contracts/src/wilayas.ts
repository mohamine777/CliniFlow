import type { Locale } from './constants.js';

export type WilayaStatus = 'operational' | 'new';

export interface Wilaya {
  code: string;
  /** Canonical Latin identifier stored in the database and URL query params */
  value: string;
  ar: string;
  fr: string;
  en: string;
  /**
   * 'operational': Established wilayas (01–58).
   * 'new': Newly decreed wilayas (59–69) under Law No. 26-06 / Presidential Decree No. 26-206.
   */
  status: WilayaStatus;
  /** Official parent wilaya code for newly created wilayas (59–69). */
  parentCode?: string;
}

/**
 * Centralized, single-source-of-truth list of all 69 officially recognized
 * Algerian wilayas (01–58 operational + 59–69 newly decreed).
 * Canonical `value` entries preserve compatibility with existing DB records.
 */
export const ALGERIA_WILAYAS: readonly Wilaya[] = [
  { code: '01', value: 'Adrar', ar: 'أدرار', fr: 'Adrar', en: 'Adrar', status: 'operational' },
  { code: '02', value: 'Chlef', ar: 'الشلف', fr: 'Chlef', en: 'Chlef', status: 'operational' },
  { code: '03', value: 'Laghouat', ar: 'الأغواط', fr: 'Laghouat', en: 'Laghouat', status: 'operational' },
  { code: '04', value: 'Oum El Bouaghi', ar: 'أم البواقي', fr: 'Oum El Bouaghi', en: 'Oum El Bouaghi', status: 'operational' },
  { code: '05', value: 'Batna', ar: 'باتنة', fr: 'Batna', en: 'Batna', status: 'operational' },
  { code: '06', value: 'Béjaïa', ar: 'بجاية', fr: 'Béjaïa', en: 'Bejaia', status: 'operational' },
  { code: '07', value: 'Biskra', ar: 'بسكرة', fr: 'Biskra', en: 'Biskra', status: 'operational' },
  { code: '08', value: 'Béchar', ar: 'بشار', fr: 'Béchar', en: 'Bechar', status: 'operational' },
  { code: '09', value: 'Blida', ar: 'البليدة', fr: 'Blida', en: 'Blida', status: 'operational' },
  { code: '10', value: 'Bouira', ar: 'البويرة', fr: 'Bouira', en: 'Bouira', status: 'operational' },
  { code: '11', value: 'Tamanrasset', ar: 'تمنراست', fr: 'Tamanrasset', en: 'Tamanrasset', status: 'operational' },
  { code: '12', value: 'Tébessa', ar: 'تبسة', fr: 'Tébessa', en: 'Tebessa', status: 'operational' },
  { code: '13', value: 'Tlemcen', ar: 'تلمسان', fr: 'Tlemcen', en: 'Tlemcen', status: 'operational' },
  { code: '14', value: 'Tiaret', ar: 'تيارت', fr: 'Tiaret', en: 'Tiaret', status: 'operational' },
  { code: '15', value: 'Tizi Ouzou', ar: 'تيزي وزو', fr: 'Tizi Ouzou', en: 'Tizi Ouzou', status: 'operational' },
  { code: '16', value: 'Alger', ar: 'الجزائر', fr: 'Alger', en: 'Algiers', status: 'operational' },
  { code: '17', value: 'Djelfa', ar: 'الجلفة', fr: 'Djelfa', en: 'Djelfa', status: 'operational' },
  { code: '18', value: 'Jijel', ar: 'جيجل', fr: 'Jijel', en: 'Jijel', status: 'operational' },
  { code: '19', value: 'Sétif', ar: 'سطيف', fr: 'Sétif', en: 'Setif', status: 'operational' },
  { code: '20', value: 'Saïda', ar: 'سعيدة', fr: 'Saïda', en: 'Saida', status: 'operational' },
  { code: '21', value: 'Skikda', ar: 'سكيكدة', fr: 'Skikda', en: 'Skikda', status: 'operational' },
  { code: '22', value: 'Sidi Bel Abbès', ar: 'سيدي بلعباس', fr: 'Sidi Bel Abbès', en: 'Sidi Bel Abbes', status: 'operational' },
  { code: '23', value: 'Annaba', ar: 'عنابة', fr: 'Annaba', en: 'Annaba', status: 'operational' },
  { code: '24', value: 'Guelma', ar: 'قالمة', fr: 'Guelma', en: 'Guelma', status: 'operational' },
  { code: '25', value: 'Constantine', ar: 'قسنطينة', fr: 'Constantine', en: 'Constantine', status: 'operational' },
  { code: '26', value: 'Médéa', ar: 'المدية', fr: 'Médéa', en: 'Medea', status: 'operational' },
  { code: '27', value: 'Mostaganem', ar: 'مستغانم', fr: 'Mostaganem', en: 'Mostaganem', status: 'operational' },
  { code: '28', value: "M'Sila", ar: 'المسيلة', fr: "M'Sila", en: "M'Sila", status: 'operational' },
  { code: '29', value: 'Mascara', ar: 'معسكر', fr: 'Mascara', en: 'Mascara', status: 'operational' },
  { code: '30', value: 'Ouargla', ar: 'ورقلة', fr: 'Ouargla', en: 'Ouargla', status: 'operational' },
  { code: '31', value: 'Oran', ar: 'وهران', fr: 'Oran', en: 'Oran', status: 'operational' },
  { code: '32', value: 'El Bayadh', ar: 'البيض', fr: 'El Bayadh', en: 'El Bayadh', status: 'operational' },
  { code: '33', value: 'Illizi', ar: 'إليزي', fr: 'Illizi', en: 'Illizi', status: 'operational' },
  { code: '34', value: 'Bordj Bou Arréridj', ar: 'برج بوعريريج', fr: 'Bordj Bou Arréridj', en: 'Bordj Bou Arreridj', status: 'operational' },
  { code: '35', value: 'Boumerdès', ar: 'بومرداس', fr: 'Boumerdès', en: 'Boumerdes', status: 'operational' },
  { code: '36', value: 'El Tarf', ar: 'الطارف', fr: 'El Tarf', en: 'El Tarf', status: 'operational' },
  { code: '37', value: 'Tindouf', ar: 'تندوف', fr: 'Tindouf', en: 'Tindouf', status: 'operational' },
  { code: '38', value: 'Tissemsilt', ar: 'تيسمسيلت', fr: 'Tissemsilt', en: 'Tissemsilt', status: 'operational' },
  { code: '39', value: 'El Oued', ar: 'الوادي', fr: 'El Oued', en: 'El Oued', status: 'operational' },
  { code: '40', value: 'Khenchela', ar: 'خنشلة', fr: 'Khenchela', en: 'Khenchela', status: 'operational' },
  { code: '41', value: 'Souk Ahras', ar: 'سوق أهراس', fr: 'Souk Ahras', en: 'Souk Ahras', status: 'operational' },
  { code: '42', value: 'Tipaza', ar: 'تيبازة', fr: 'Tipaza', en: 'Tipaza', status: 'operational' },
  { code: '43', value: 'Mila', ar: 'ميلة', fr: 'Mila', en: 'Mila', status: 'operational' },
  { code: '44', value: 'Aïn Defla', ar: 'عين الدفلى', fr: 'Aïn Defla', en: 'Ain Defla', status: 'operational' },
  { code: '45', value: 'Naâma', ar: 'النعامة', fr: 'Naâma', en: 'Naama', status: 'operational' },
  { code: '46', value: 'Aïn Témouchent', ar: 'عين تموشنت', fr: 'Aïn Témouchent', en: 'Ain Temouchent', status: 'operational' },
  { code: '47', value: 'Ghardaïa', ar: 'غرداية', fr: 'Ghardaïa', en: 'Ghardaia', status: 'operational' },
  { code: '48', value: 'Relizane', ar: 'غليزان', fr: 'Relizane', en: 'Relizane', status: 'operational' },
  { code: '49', value: 'Timimoun', ar: 'تيميمون', fr: 'Timimoun', en: 'Timimoun', status: 'operational' },
  { code: '50', value: 'Bordj Badji Mokhtar', ar: 'برج باجي مختار', fr: 'Bordj Badji Mokhtar', en: 'Bordj Badji Mokhtar', status: 'operational' },
  { code: '51', value: 'Ouled Djellal', ar: 'أولاد جلال', fr: 'Ouled Djellal', en: 'Ouled Djellal', status: 'operational' },
  { code: '52', value: 'Béni Abbès', ar: 'بني عباس', fr: 'Béni Abbès', en: 'Beni Abbes', status: 'operational' },
  { code: '53', value: 'In Salah', ar: 'عين صالح', fr: 'In Salah', en: 'In Salah', status: 'operational' },
  { code: '54', value: 'In Guezzam', ar: 'عين قزام', fr: 'In Guezzam', en: 'In Guezzam', status: 'operational' },
  { code: '55', value: 'Touggourt', ar: 'تقرت', fr: 'Touggourt', en: 'Touggourt', status: 'operational' },
  { code: '56', value: 'Djanet', ar: 'جانت', fr: 'Djanet', en: 'Djanet', status: 'operational' },
  { code: '57', value: "El M'Ghair", ar: 'المغير', fr: "El M'Ghair", en: "El M'Ghair", status: 'operational' },
  { code: '58', value: 'El Meniaa', ar: 'المنيعة', fr: 'El Meniaa', en: 'El Meniaa', status: 'operational' },
  { code: '59', value: 'Aflou', ar: 'أفلو', fr: 'Aflou', en: 'Aflou', status: 'new', parentCode: '03' },
  { code: '60', value: 'Barika', ar: 'بريكة', fr: 'Barika', en: 'Barika', status: 'new', parentCode: '05' },
  { code: '61', value: 'El Kantara', ar: 'القنطرة', fr: 'El Kantara', en: 'El Kantara', status: 'new', parentCode: '07' },
  { code: '62', value: 'Bir El Ater', ar: 'بئر العاتر', fr: 'Bir El Ater', en: 'Bir El Ater', status: 'new', parentCode: '12' },
  { code: '63', value: 'El Aricha', ar: 'العريشة', fr: 'El Aricha', en: 'El Aricha', status: 'new', parentCode: '13' },
  { code: '64', value: 'Ksar Chellala', ar: 'قصر الشلالة', fr: 'Ksar Chellala', en: 'Ksar Chellala', status: 'new', parentCode: '14' },
  { code: '65', value: 'Aïn Ouessara', ar: 'عين وسارة', fr: 'Aïn Ouessara', en: 'Ain Ouessara', status: 'new', parentCode: '17' },
  { code: '66', value: 'Messaad', ar: 'مسعد', fr: 'Messaad', en: 'Messaad', status: 'new', parentCode: '17' },
  { code: '67', value: 'Ksar El Boukhari', ar: 'قصر البخاري', fr: 'Ksar El Boukhari', en: 'Ksar El Boukhari', status: 'new', parentCode: '26' },
  { code: '68', value: 'Bou Saâda', ar: 'بوسعادة', fr: 'Bou Saâda', en: 'Bou Saada', status: 'new', parentCode: '28' },
  { code: '69', value: 'El Abiodh Sidi Cheikh', ar: 'الأبيض سيدي الشيخ', fr: 'El Abiodh Sidi Cheikh', en: 'El Abiodh Sidi Cheikh', status: 'new', parentCode: '32' },
] as const;

export const OPERATIONAL_WILAYAS = ALGERIA_WILAYAS.filter(
  (w) => w.status === 'operational',
);
export const NEW_WILAYAS = ALGERIA_WILAYAS.filter((w) => w.status === 'new');

export function findWilaya(valueOrCode: string): Wilaya | undefined {
  const trimmed = valueOrCode.trim();
  const needle = trimmed.toLowerCase();
  if (!needle) return undefined;
  return ALGERIA_WILAYAS.find(
    (w) =>
      w.code === needle ||
      w.value.toLowerCase() === needle ||
      w.ar === trimmed ||
      w.fr.toLowerCase() === needle ||
      w.en.toLowerCase() === needle,
  );
}

export function isValidWilaya(valueOrCode: string): boolean {
  return Boolean(findWilaya(valueOrCode));
}

export function normalizeWilaya(valueOrCode: string): string | undefined {
  return findWilaya(valueOrCode)?.value;
}

export function getWilayaLabel(value: string, locale: Locale): string {
  const match = findWilaya(value);
  if (!match) return value;
  return `${match.code} · ${match[locale]}`;
}

export function getWilayaName(value: string, locale: Locale): string {
  const match = findWilaya(value);
  return match ? match[locale] : value;
}
