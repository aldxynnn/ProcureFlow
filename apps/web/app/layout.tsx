import type { Metadata, Viewport } from 'next';
import './globals.css';
import './sync.css';
import './review.css';
import './records.css';
import { DocumentLanguage } from '../components/language';
import { QueryProvider } from '../lib/query-client';
import { AuthProvider } from '../lib/auth';
import { ThemeProvider } from '../lib/theme';

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#ffffff' },
    { media: '(prefers-color-scheme: dark)', color: '#101116' },
  ],
};

export const metadata: Metadata = {
  metadataBase: new URL('https://procureflow-hq.vercel.app'),
  title: {
    default: 'ProcureFlow — Procurement in sync',
    template: '%s | ProcureFlow',
  },
  description:
    'Connect orders, deliveries, and invoices. Catch billing errors before you pay.',
  icons: {
    icon: '/icon.svg',
    shortcut: '/procureflow-logo.svg',
  },
  openGraph: {
    title: 'ProcureFlow — Procurement in sync',
    description:
      'Traceable source-to-pay control plane with 3-Way Match & Anomaly Audit, budget commitments, and RBAC.',
    url: 'https://procureflow-hq.vercel.app',
    siteName: 'ProcureFlow',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'ProcureFlow — Procurement in sync',
    description:
      'Multi-tenant procurement & automated 3-Way Match Audit control plane.',
  },
};

const themeInitScript = `
(function(){
  try {
    document.documentElement.lang=localStorage.getItem('pf_language')==='id'?'id':'en';
    var t = localStorage.getItem('pf_theme');
    document.documentElement.setAttribute('data-theme', t === 'dark' ? 'dark' : 'light');
  } catch (e) {
    document.documentElement.setAttribute('data-theme', 'light');
  }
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
      data-scroll-behavior="smooth"
      data-theme="light"
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body className="font-sans antialiased">
        <DocumentLanguage />
        <ThemeProvider>
          <QueryProvider>
            <AuthProvider>{children}</AuthProvider>
          </QueryProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
