import type { Metadata } from 'next';
import { Inter, JetBrains_Mono } from 'next/font/google';
import './globals.css';
import { QueryProvider } from '../lib/query-client';
import { AuthProvider } from '../lib/auth';

const inter = Inter({
  subsets: ['latin'],
  display: 'swap',
  variable: '--font-inter',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  display: 'swap',
  variable: '--font-mono',
});

export const metadata: Metadata = {
  metadataBase: new URL('https://procureflow-hq.vercel.app'),
  title: {
    default: 'ProcureFlow — Enterprise Procurement & AI 3-Way Match Control',
    template: '%s | ProcureFlow',
  },
  description:
    'Multi-tenant enterprise procurement, spend governance, and automated AI 3-Way Match & Anomaly Audit platform.',
  icons: {
    icon: '/icon.svg',
    shortcut: '/procureflow-logo.svg',
  },
  openGraph: {
    title: 'ProcureFlow — Enterprise Procurement & AI 3-Way Match Control',
    description:
      'Traceable source-to-pay control plane with deterministic 3-Way Match & AI Anomaly Audit, transactional budget locks, and RBAC.',
    url: 'https://procureflow-hq.vercel.app',
    siteName: 'ProcureFlow',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'ProcureFlow — Enterprise Procurement & AI 3-Way Match Control',
    description:
      'Multi-tenant procurement & automated 3-Way Match Audit platform.',
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className={`${inter.variable} ${jetbrainsMono.variable}`}>
      <body className="font-sans antialiased">
        <QueryProvider>
          <AuthProvider>{children}</AuthProvider>
        </QueryProvider>
      </body>
    </html>
  );
}
