'use client';
import Link from 'next/link';
import { BrandLogo } from './brand-logo';
import { ThemeToggle } from './theme-toggle';
import { Ribbons } from './ribbons';
import { LanguageToggle, useLanguage } from './language';

export function AccessFrame({
  children,
  preview,
  register = false,
  phase = 0,
}: {
  children: React.ReactNode;
  preview?: React.ReactNode;
  register?: boolean;
  phase?: number;
}) {
  const { t } = useLanguage();
  return (
    <main className="pf-access">
      <aside>
        <Link href="/">
          <BrandLogo showTagline={false} />
        </Link>
        <div className="pf-access-info">
          {preview ?? (
            <>
              <h2>
                {t('Procurement', 'Pengadaan')}
                <br />
                {t('in sync', 'terpadu')}
                <span className="text-accent">.</span>
              </h2>
              <p>
                {t(
                  'From purchase request to verified invoice, keep every decision in one place.',
                  'Pantau setiap keputusan, dari permintaan pembelian hingga verifikasi tagihan.',
                )}
              </p>
            </>
          )}
        </div>
        <div className="pf-stage">
          <Ribbons compact phase={phase} />
        </div>
      </aside>
      <section>
        <header>
          <Link className="pf-access-back" href={register ? '/login' : '/'}>
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              stroke="currentColor"
              fill="none"
              strokeWidth="1.7"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M20 12H4m6 6-6-6 6-6" />
            </svg>
            {register
              ? t('Back to sign in', 'Kembali ke login')
              : t('Back to home', 'Kembali ke beranda')}
          </Link>
          <div className="pf-utilities">
            <LanguageToggle />
            <ThemeToggle />
          </div>
        </header>
        <Link href="/" className="pf-access-mobile-logo">
          <BrandLogo size="sm" showTagline={false} />
        </Link>
        {children}
      </section>
    </main>
  );
}
