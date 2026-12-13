import type { Metadata } from 'next';
import '@bookkaro/ui/tokens.css';

export const metadata: Metadata = {
  title: 'BOOKKARO — Hotels, Restaurants & Salon Bookings in Patna, Bihar',
  description:
    'Explore hotels, reserve restaurant tables, and book salon & spa appointments across Patna, Bihar with transparent provider confirmation.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
