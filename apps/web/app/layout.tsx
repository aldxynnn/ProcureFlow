import type { Metadata, Viewport } from 'next';
import { IBM_Plex_Mono, IBM_Plex_Sans } from 'next/font/google';
import './globals.css';
import { QueryProvider } from '../lib/query-client';
import { AuthProvider } from '../lib/auth';
import { ThemeProvider } from '../lib/theme';

const ibmPlexSans = IBM_Plex_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  display: 'swap',
  variable: '--font-sans',
});

const ibmPlexMono = IBM_Plex_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  display: 'swap',
  variable: '--font-mono',
});

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#f6f5f0' },
    { media: '(prefers-color-scheme: dark)', color: '#121518' },
  ],
};

export const metadata: Metadata = {
  metadataBase: new URL('https://procureflow-hq.vercel.app'),
  title: {
    default: 'ProcureFlow — Procurement Control & 3-Way Match Ledger',
    template: '%s | ProcureFlow',
  },
  description:
    'Multi-tenant enterprise procurement, spend governance, and automated 3-Way Match & Anomaly Audit ledger.',
  icons: {
    icon: '/icon.svg',
    shortcut: '/procureflow-logo.svg',
  },
  openGraph: {
    title: 'ProcureFlow — Procurement Control & 3-Way Match Ledger',
    description:
      'Traceable source-to-pay control plane with 3-Way Match & Anomaly Audit, budget commitments, and RBAC.',
    url: 'https://procureflow-hq.vercel.app',
    siteName: 'ProcureFlow',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'ProcureFlow — Procurement Control & 3-Way Match Ledger',
    description:
      'Multi-tenant procurement & automated 3-Way Match Audit ledger.',
  },
};

const themeInitScript = `
(function(){
  try {
    var t = localStorage.getItem('pf_theme');
    if (t === 'light' || t === 'dark') {
      document.documentElement.setAttribute('data-theme', t);
    }
  } catch (e) {}
})();
`;

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${ibmPlexSans.variable} ${ibmPlexMono.variable}`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body className="font-sans antialiased">
        <ThemeProvider>
          <QueryProvider>
            <AuthProvider>{children}</AuthProvider>
          </QueryProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
