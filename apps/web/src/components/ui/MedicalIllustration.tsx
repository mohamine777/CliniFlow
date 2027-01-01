/**
 * Clean, modern vector healthcare SaaS visual (zero external images or fake data).
 */
export function MedicalIllustration({ variant = 'hero' }: { variant?: 'hero' | 'auth' }) {
  if (variant === 'auth') {
    return (
      <svg
        viewBox="0 0 380 280"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="cf-illustration"
        aria-hidden="true"
      >
        <rect x="20" y="24" width="340" height="232" rx="22" fill="#1E293B" stroke="#334155" />
        <rect x="44" y="48" width="110" height="12" rx="6" fill="#0D9488" fillOpacity="0.85" />
        <rect x="44" y="72" width="170" height="8" rx="4" fill="#475569" />
        <rect x="44" y="102" width="292" height="58" rx="14" fill="#0F172A" stroke="#334155" />
        <circle cx="76" cy="131" r="16" fill="#0D9488" fillOpacity="0.22" />
        <path d="M68 131h5l2.5-6.5 3.5 13 2.5-6.5h4" stroke="#2DD4BF" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
        <rect x="108" y="120" width="110" height="8" rx="4" fill="#E2E8F0" fillOpacity="0.85" />
        <rect x="108" y="136" width="70" height="7" rx="3.5" fill="#64748B" />
        <rect x="258" y="119" width="58" height="24" rx="12" fill="#10B981" fillOpacity="0.2" />
        <rect x="272" y="128" width="30" height="6" rx="3" fill="#34D399" />

        <rect x="44" y="176" width="138" height="56" rx="14" fill="#0F172A" stroke="#334155" />
        <rect x="60" y="192" width="54" height="7" rx="3.5" fill="#64748B" />
        <rect x="60" y="207" width="84" height="10" rx="5" fill="#38BDF8" fillOpacity="0.8" />

        <rect x="198" y="176" width="138" height="56" rx="14" fill="#0F172A" stroke="#334155" />
        <rect x="214" y="192" width="60" height="7" rx="3.5" fill="#64748B" />
        <rect x="214" y="207" width="72" height="10" rx="5" fill="#2DD4BF" fillOpacity="0.9" />
      </svg>
    );
  }

  return (
    <svg
      viewBox="0 0 460 360"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className="cf-illustration"
      aria-hidden="true"
    >
      <circle cx="245" cy="182" r="146" fill="#0D9488" fillOpacity="0.08" />
      <circle cx="290" cy="140" r="88" fill="#3B82F6" fillOpacity="0.07" />

      {/* Main calendar/clinic card */}
      <rect x="74" y="54" width="312" height="238" rx="24" fill="#FFFFFF" stroke="#E2E8F0" strokeWidth="1.5" />
      <rect x="98" y="78" width="130" height="14" rx="7" fill="#0F172A" fillOpacity="0.9" />
      <rect x="98" y="102" width="86" height="8" rx="4" fill="#94A3B8" />
      <rect x="314" y="76" width="48" height="48" rx="14" fill="#0D9488" fillOpacity="0.12" />
      <path d="M324 100h6.5l4-9.5 4.5 19 3.5-9.5H352" stroke="#0D9488" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />

      {/* Slot grid */}
      <rect x="98" y="142" width="80" height="36" rx="10" fill="#F1F5F9" />
      <rect x="190" y="142" width="80" height="36" rx="10" fill="#0D9488" />
      <rect x="282" y="142" width="80" height="36" rx="10" fill="#F1F5F9" />
      <rect x="118" y="156" width="40" height="8" rx="4" fill="#64748B" />
      <rect x="210" y="156" width="40" height="8" rx="4" fill="#FFFFFF" />
      <rect x="302" y="156" width="40" height="8" rx="4" fill="#64748B" />

      {/* Confirmed row */}
      <rect x="98" y="196" width="264" height="72" rx="16" fill="#F0FDFA" stroke="#99F6E4" />
      <circle cx="132" cy="232" r="18" fill="#0D9488" />
      <path d="M124 232l5.5 5.5L140 227" stroke="#FFFFFF" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
      <rect x="164" y="218" width="120" height="10" rx="5" fill="#0F172A" fillOpacity="0.85" />
      <rect x="164" y="236" width="84" height="8" rx="4" fill="#0F766E" fillOpacity="0.7" />
      <rect x="300" y="220" width="44" height="24" rx="8" fill="#FFFFFF" stroke="#99F6E4" />
      <rect x="310" y="229" width="24" height="6" rx="3" fill="#0D9488" />

      {/* Floating QR pill */}
      <rect x="34" y="224" width="110" height="88" rx="18" fill="#0F172A" />
      <rect x="52" y="242" width="28" height="28" rx="6" stroke="#2DD4BF" strokeWidth="3" />
      <rect x="61" y="251" width="10" height="10" rx="2" fill="#2DD4BF" />
      <rect x="90" y="246" width="36" height="7" rx="3.5" fill="#FFFFFF" fillOpacity="0.85" />
      <rect x="90" y="260" width="26" height="6" rx="3" fill="#94A3B8" />
      <rect x="52" y="284" width="74" height="10" rx="5" fill="#10B981" fillOpacity="0.9" />

      {/* Floating shield chip */}
      <rect x="320" y="28" width="112" height="44" rx="14" fill="#FFFFFF" stroke="#E2E8F0" strokeWidth="1.5" />
      <circle cx="344" cy="50" r="10" fill="#EFF6FF" />
      <path d="M344 43l5 2v4.5c0 3.2-2.1 5.6-5 6.5-2.9-.9-5-3.3-5-6.5V45l5-2z" fill="#3B82F6" />
      <rect x="362" y="42" width="52" height="7" rx="3.5" fill="#0F172A" fillOpacity="0.8" />
      <rect x="362" y="54" width="36" height="6" rx="3" fill="#64748B" />
    </svg>
  );
}
