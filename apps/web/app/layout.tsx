import type { Metadata } from 'next';
import './globals.css';
import { QueryProvider } from '../lib/query-client';
import { AuthProvider } from '../lib/auth';

export const metadata: Metadata = {
  title: {
    default: 'ProcureFlow',
    template: '%s | ProcureFlow',
  },
  description: 'Multi-tenant Procurement & Spend Management Platform',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <QueryProvider>
          <AuthProvider>{children}</AuthProvider>
        </QueryProvider>
      </body>
    </html>
  );
}
