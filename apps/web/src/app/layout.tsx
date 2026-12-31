import '@fontsource-variable/plus-jakarta-sans';
import '@fontsource-variable/noto-sans-arabic';
import type { Metadata } from 'next';
import './globals.css';
import './operations.css';
import './live.css';
import './billing.css';
import './chart.css';
import './market.css';
import './regions.css';

export const metadata: Metadata = {
  title: 'CliniFlow',
  description: 'Public doctor marketplace and independent clinic workspaces',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
