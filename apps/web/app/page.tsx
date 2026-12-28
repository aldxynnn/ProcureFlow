'use client';
import { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { BrandLogo } from '../components/brand-logo';
import { ThemeToggle } from '../components/theme-toggle';
import { Ribbons } from '../components/ribbons';
import { LanguageToggle, useLanguage } from '../components/language';
import { useAuth } from '../lib/auth';

export default function Home() {
  const { user, loading, startDemo } = useAuth();
  const router = useRouter();
  const { t, lang } = useLanguage();
  const [step, setStep] = useState(-1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [wakeup, setWakeup] = useState('');
  const pages = [
    [
      'Rp190.000.000',
      t(
        'Vanguard agrees to supply 20 units at Rp9.500.000 each. The order sets the agreed price.',
        'Vanguard menyepakati 20 unit seharga Rp9.500.000 per unit. Pesanan menjadi acuan harga.',
      ),
      t('See receipt', 'Lihat penerimaan'),
    ],
    [
      'Rp114.000.000',
      t(
        'Only 12 of 20 units arrived. At the agreed rate, the delivery is worth Rp114.000.000.',
        'Baru 12 dari 20 unit diterima. Sesuai harga pesanan, nilainya Rp114.000.000.',
      ),
      t('See invoice', 'Lihat tagihan'),
    ],
    [
      'Rp205.200.000',
      t(
        'The supplier billed all 20 units at a higher price. Investigate the Rp91.200.000 difference before paying.',
        'Pemasok menagih 20 unit dengan harga lebih tinggi. Periksa selisih Rp91.200.000 sebelum membayar.',
      ),
      t('Review invoice', 'Periksa tagihan'),
    ],
  ];
  const tour = step >= 0;
  const destination = step === 2 ? '/dashboard?review=4103' : '/dashboard';
  useEffect(() => {
    if (user && !busy) router.replace('/dashboard');
  }, [user, router, busy]);
  async function open() {
    if (busy || loading) return;
    if (tour && step < 2) {
      setStep(step + 1);
      return;
    }
    setBusy(true);
    setError('');
    setWakeup('');
    try {
      await startDemo('ADMIN', ({ attempt, maxAttempts }) =>
        setWakeup(
          t('Waking up demo server', 'Menghubungkan ke server demo') +
            ' (' +
            attempt +
            '/' +
            maxAttempts +
            ')…',
        ),
      );
      router.replace(destination);
    } catch {
      setBusy(false);
      setWakeup('');
      setError(
        t(
          'Demo unavailable. Please try again in a moment.',
          'Demo belum tersedia. Coba lagi sebentar.',
        ),
      );
    }
  }
  return (
    <main className="pf-home" lang={lang}>
      <header className="pf-public-bar">
        <Link href="/" onClick={() => setStep(-1)}>
          <BrandLogo showTagline={false} />
        </Link>
        <div className="pf-utilities">
          <LanguageToggle />
          <ThemeToggle />
          <Link href="/login" className="pf-btn">
            {t('Sign in', 'Masuk')}
          </Link>
        </div>
      </header>
      <section className="pf-intro">
        {tour && (
          <nav
            className="pf-tabs"
            aria-label={t('Purchase journey', 'Alur pembelian')}
          >
            {[
              t('Order', 'Pesanan'),
              t('Receipt', 'Penerimaan'),
              t('Invoice', 'Tagihan'),
            ].map((label, i) => (
              <button
                key={i}
                disabled={busy}
                onClick={() => setStep(i)}
                aria-pressed={step === i}
              >
                0{i + 1} {label}
              </button>
            ))}
          </nav>
        )}
        <div aria-live="polite">
          <h1>
            {tour ? (
              pages[step][0]
            ) : (
              <>
                {t('Procurement in sync', 'Pengadaan terpadu')}
                <span>.</span>
              </>
            )}
          </h1>
          <p>
            {tour
              ? pages[step][1]
              : t(
                  'Connect orders, deliveries, and invoices. Catch billing errors before you pay.',
                  'Cocokkan pesanan, barang yang diterima, dan tagihan. Temukan selisih sebelum membayar.',
                )}
          </p>
        </div>
        <div className="pf-start">
          <button
            type="button"
            className="pf-btn pf-btn-primary"
            disabled={busy || loading}
            onClick={open}
          >
            {busy
              ? t('Opening workspace…', 'Membuka ruang kerja…')
              : tour
                ? pages[step][2]
                : t('Explore demo', 'Coba demo')}
            {busy ? (
              <span className="pf-spinner" />
            ) : (
              <svg
                width="19"
                height="19"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.7"
                strokeLinecap="round"
                aria-hidden="true"
              >
                <path d="M4 12h16m-7-7 7 7-7 7" />
              </svg>
            )}
          </button>
          <button
            className="pf-tour"
            disabled={busy}
            onClick={() => {
              setError('');
              setStep(tour ? -1 : 0);
            }}
          >
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              stroke="currentColor"
              fill="none"
              strokeWidth="1.6"
              aria-hidden="true"
            >
              <circle cx="12" cy="12" r="10" />
              {tour ? (
                <path d="M8 8l8 8M8 16l8-8" />
              ) : (
                <path d="m10 8.7 5.1 3.3-5.1 3.3Z" fill="currentColor" />
              )}
            </svg>
            {tour
              ? t('Exit tour', 'Tutup tur')
              : t('How it works', 'Cara kerja')}
          </button>
        </div>
        {wakeup && (
          <p role="status">
            <strong>{t('Starting demo environment', 'Menyiapkan demo')}</strong>{' '}
            · {wakeup}
          </p>
        )}
        {error && <p role="alert">{error}</p>}
      </section>
      <div className="pf-stage">
        <Ribbons phase={tour ? [-1, 0.33, 1.62][step] : 0} />
      </div>
    </main>
  );
}
