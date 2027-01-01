'use client';
import { useEffect, useRef, useState } from 'react';
import { Maximize, Volume2, VolumeX, Radio } from 'lucide-react';
import type { Locale } from '@cliniflow/contracts';
type Call = {
  sequence: number;
  number: string;
  room: string;
  status: 'called';
};
export function Screen({ locale }: { locale: Locale }) {
  const l = (fr: string, ar: string, en: string) => ({ fr, ar, en })[locale];
  const [key, pair] = useState(''),
    [calls, set] = useState<Call[]>([]),
    [mode, status] = useState('connecting'),
    [audio, sound] = useState(false),
    [fault, error] = useState(false);
  const enabled = useRef(false);
  function voice(on: boolean) {
    enabled.current = on;
    sound(on);
    error(false);
    if (!on) window.speechSynthesis?.cancel();
    else if (!window.speechSynthesis) error(true);
  }
  useEffect(() => {
    pair(sessionStorage.getItem('cf-display') || '');
  }, []);
  useEffect(() => {
    if (!key) return;
    const [clinic, token] = key.split('.');
    let live = true,
      previous = 0,
      last = 0,
      timer: number;
    const controller = new AbortController();
    const reset = () => {
      set([]);
      last = 0;
      window.speechSynthesis?.cancel();
    };
    function disconnect() {
      reset();
      status('expired');
      pair('');
      sessionStorage.removeItem('cf-display');
    }
    async function poll() {
      if (
        !clinic ||
        !token ||
        !/^[0-9a-f-]{36}$/i.test(clinic) ||
        !/^[\w-]{43}$/.test(token)
      )
        return disconnect();
      try {
        const r = await fetch(
          '/api/v1/clinics/' + clinic + '/display/snapshot',
          {
            headers: { 'x-screen-key': token },
            credentials: 'omit',
            cache: 'no-store',
            signal: AbortSignal.any([
              controller.signal,
              AbortSignal.timeout(4500),
            ]),
          },
        );
        if (!live) return;
        if (r.status === 403) return disconnect();
        if (!r.ok) throw Error();
        const data = (await r.json()) as Call[];
        if (!live) return;
        const fresh = last > 0 && Date.now() - last < 6500;
        last = Date.now();
        set(data);
        status('live');
        for (const item of [...data].reverse()) {
          if (item.sequence <= previous) continue;
          previous = item.sequence;
          if (fresh && enabled.current && window.speechSynthesis) {
            const n = item.number.replace('-', ' '),
              room = item.room;
            const phrase = new SpeechSynthesisUtterance(
              locale === 'ar'
                ? 'الرقم ' + n + '، يرجى التوجه إلى القاعة ' + room
                : locale === 'fr'
                  ? 'Numéro ' + n + ', salle ' + room
                  : 'Ticket ' + n + ', please go to room ' + room,
            );
            phrase.lang = { ar: 'ar-DZ', fr: 'fr-FR', en: 'en-US' }[locale];
            phrase.onerror = (event) => {
              if (event.error !== 'canceled' && event.error !== 'interrupted')
                error(true);
            };
            window.speechSynthesis.speak(phrase);
          }
        }
      } catch {
        if (live) {
          reset();
          status('offline');
        }
      }
      if (live) timer = window.setTimeout(poll, 2000);
    }
    void poll();
    return () => {
      live = false;
      controller.abort();
      clearTimeout(timer);
      window.speechSynthesis?.cancel();
    };
  }, [key, locale]);
  const room = l('Salle', 'القاعة', 'Room');
  return (
    <main className="wall">
      <header>
        <b dir="ltr">
          <Radio />
          CliniFlow
        </b>
        {key && (
          <nav>
            <button onClick={() => voice(!audio)}>
              {audio ? <Volume2 /> : <VolumeX />}
              {l('Voix', 'الصوت', 'Voice')}
            </button>
            <button
              aria-label={l('Plein écran', 'ملء الشاشة', 'Full screen')}
              onClick={() =>
                document.fullscreenElement
                  ? document.exitFullscreen()
                  : document.documentElement.requestFullscreen()
              }
            >
              <Maximize />
            </button>
            <button
              onClick={() => {
                sessionStorage.removeItem('cf-display');
                pair('');
                set([]);
                voice(false);
                status('connecting');
              }}
            >
              {l('Quitter', 'خروج', 'Exit')}
            </button>
          </nav>
        )}
      </header>
      {!key ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const value = String(
              new FormData(e.currentTarget).get('code'),
            ).trim();
            if (value) {
              sessionStorage.setItem('cf-display', value);
              pair(value);
              status('connecting');
              voice(true);
            }
          }}
        >
          <h1>{l('Écran d’accueil', 'شاشة الانتظار', 'Waiting room')}</h1>
          {mode === 'expired' && (
            <p>
              {l(
                'Code invalide ou expiré',
                'الرمز غير صالح أو منتهي',
                'Invalid or expired code',
              )}
            </p>
          )}
          <label>
            {l(
              'Code fourni par la clinique',
              'رمز الربط من إدارة العيادة',
              'Clinic pairing code',
            )}
            <input type="password" name="code" required autoComplete="off" />
          </label>
          <button>
            {l(
              'Connecter avec le son',
              'ربط وتفعيل الصوت',
              'Connect with sound',
            )}
          </button>
        </form>
      ) : (
        <>
          {fault && (
            <p>
              {l('Voix indisponible', 'الصوت غير متاح', 'Speech unavailable')}
            </p>
          )}
          <h1>
            {mode !== 'live'
              ? l('Connexion…', 'جارٍ الاتصال…', 'Connecting…')
              : calls.length
                ? l('Appel en cours', 'النداء الحالي', 'Now calling')
                : l(
                    'En attente du prochain appel',
                    'في انتظار النداء التالي',
                    'Waiting for the next call',
                  )}
          </h1>
          <section>
            {calls.map((c) => (
              <article key={c.sequence}>
                <b dir="ltr">{c.number}</b>
                <span>
                  {room} <bdi>{c.room}</bdi>
                </span>
              </article>
            ))}
          </section>
        </>
      )}
    </main>
  );
}
