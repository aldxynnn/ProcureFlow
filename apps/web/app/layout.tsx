import type { Metadata, Viewport } from 'next';
import { JetBrains_Mono, Plus_Jakarta_Sans } from 'next/font/google';
import './globals.css';
import { QueryProvider } from '../lib/query-client';
import { AuthProvider } from '../lib/auth';
import { ThemeProvider } from '../lib/theme';

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['300', '400', '500', '600', '700'],
  display: 'swap',
  variable: '--font-sans',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  display: 'swap',
  variable: '--font-mono',
});

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#e6e7ea' },
    { media: '(prefers-color-scheme: dark)', color: '#131417' },
  ],
};

export const metadata: Metadata = {
  metadataBase: new URL('https://procureflow-hq.vercel.app'),
  title: {
    default: 'ProcureFlow — Procurement Command & 3-Way Match Control',
    template: '%s | ProcureFlow',
  },
  description:
    'Multi-tenant enterprise procurement, spend governance, and automated 3-Way Match & Anomaly Audit control plane.',
  icons: {
    icon: '/icon.svg',
    shortcut: '/procureflow-logo.svg',
  },
  openGraph: {
    title: 'ProcureFlow — Procurement Command & 3-Way Match Control',
    description:
      'Traceable source-to-pay control plane with 3-Way Match & Anomaly Audit, budget commitments, and RBAC.',
    url: 'https://procureflow-hq.vercel.app',
    siteName: 'ProcureFlow',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'ProcureFlow — Procurement Command & 3-Way Match Control',
    description:
      'Multi-tenant procurement & automated 3-Way Match Audit control plane.',
  },
};

const themeInitScript = `
(function(){
  try {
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
      data-theme="light"
      suppressHydrationWarning
      className={`${plusJakartaSans.variable} ${jetbrainsMono.variable}`}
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
