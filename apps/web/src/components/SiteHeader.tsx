'use client';

import { useState } from 'react';
import Link from 'next/link';
import { DEFAULT_PLANNING_CITY } from '@bookkaro/contracts';

export interface SiteHeaderProps {
  selectedCity?: string;
  activePath?: string;
}

export function SiteHeader({
  selectedCity = DEFAULT_PLANNING_CITY,
  activePath = '/',
}: SiteHeaderProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const navItems = [
    { href: '/hotels', label: 'Hotels' },
    { href: '/restaurants', label: 'Restaurants' },
    { href: '/salon-spa', label: 'Salon & Spa' },
    { href: '/bookings', label: 'My bookings' },
    { href: '/notifications', label: 'Inbox' },
  ];

  return (
    <header
      style={{
        position: 'sticky',
        top: 0,
        zIndex: 40,
        backgroundColor: 'var(--bk-surface)',
        borderBottom: '1px solid var(--bk-divider)',
        boxShadow: 'var(--bk-shadow-subtle)',
      }}
    >
      <a href="#main-content" className="bk-skip-link">
        Skip to main content
      </a>

      <div
        style={{
          maxWidth: '1240px',
          margin: '0 auto',
          padding: '10px 16px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '12px',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flex: '1 1 auto', minWidth: 0, overflow: 'hidden' }}>
          <Link
            href="/"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '8px',
              textDecoration: 'none',
              minHeight: '44px',
              color: 'var(--bk-primary)',
              flexShrink: 0,
            }}
          >
            <svg
              width="28"
              height="28"
              viewBox="0 0 28 28"
              fill="none"
              aria-hidden="true"
              style={{ flexShrink: 0 }}
            >
              <rect width="28" height="28" rx="7" fill="#174D3B" />
              <path
                d="M8.5 7.5H15.2C17.6 7.5 19.2 8.9 19.2 10.9C19.2 12.3 18.3 13.4 17 13.8C18.7 14.2 19.8 15.5 19.8 17.2C19.8 19.4 18 20.8 15.4 20.8H8.5V7.5ZM11.3 12.8H14.8C15.9 12.8 16.5 12.2 16.5 11.3C16.5 10.4 15.9 9.8 14.8 9.8H11.3V12.8ZM11.3 18.4H15.1C16.3 18.4 17 17.8 17 16.8C17 15.8 16.3 15.2 15.1 15.2H11.3V18.4Z"
                fill="#FFFFFF"
              />
              <circle cx="21.5" cy="7.5" r="2.2" fill="#C98B43" />
            </svg>
            <span
              style={{
                fontSize: '1.125rem',
                fontWeight: 800,
                letterSpacing: '0.05em',
                color: 'var(--bk-primary)',
              }}
            >
              BOOKKARO
            </span>
          </Link>

          <span
            aria-label={`Selected city: ${selectedCity}`}
            style={{
              fontSize: '0.75rem',
              fontWeight: 600,
              color: 'var(--bk-text)',
              backgroundColor: 'var(--bk-canvas)',
              border: '1px solid var(--bk-divider)',
              borderRadius: 'var(--bk-radius-sm)',
              padding: '5px 8px',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              minWidth: 0,
            }}
          >
            {selectedCity}
          </span>
        </div>

        {/* Desktop navigation */}
        <nav aria-label="Primary navigation" className="bk-header-desktop-nav">
          <ul
            style={{
              listStyle: 'none',
              margin: 0,
              padding: 0,
              display: 'flex',
              alignItems: 'center',
              gap: '4px',
            }}
          >
            {navItems.map((item) => {
              const isActive = activePath === item.href;
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    className="bk-btn bk-btn--ghost"
                    aria-current={isActive ? 'page' : undefined}
                    style={{
                      color: isActive ? 'var(--bk-primary)' : 'var(--bk-text)',
                      backgroundColor: isActive ? 'var(--bk-sage)' : 'transparent',
                      padding: '8px 12px',
                    }}
                  >
                    {item.label}
                  </Link>
                </li>
              );
            })}
            <li>
              <Link
                href="/partner/apply"
                className="bk-btn bk-btn--ghost"
                aria-current={activePath === '/partner/apply' ? 'page' : undefined}
                style={{ padding: '8px 12px', color: 'var(--bk-text-secondary)' }}
              >
                List Your Business
              </Link>
            </li>
            <li>
              <Link
                href="/login"
                className="bk-btn bk-btn--primary"
                aria-current={activePath === '/login' ? 'page' : undefined}
                style={{ padding: '8px 14px' }}
              >
                Sign in
              </Link>
            </li>
          </ul>
        </nav>

        {/* Mobile menu button */}
        <button
          type="button"
          className="bk-btn bk-btn--secondary bk-header-mobile-toggle"
          aria-expanded={mobileMenuOpen}
          aria-controls="bk-mobile-nav"
          aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
          onClick={() => setMobileMenuOpen((prev) => !prev)}
          style={{ padding: '8px 12px', flexShrink: 0 }}
        >
          {mobileMenuOpen ? 'Close' : 'Menu'}
        </button>
      </div>

      {/* Mobile navigation drawer */}
      {mobileMenuOpen ? (
        <nav
          id="bk-mobile-nav"
          aria-label="Mobile navigation"
          style={{
            borderTop: '1px solid var(--bk-divider)',
            backgroundColor: 'var(--bk-surface)',
            padding: '12px 16px 16px',
          }}
        >
          <ul
            style={{
              listStyle: 'none',
              margin: 0,
              padding: 0,
              display: 'grid',
              gap: '6px',
            }}
          >
            {navItems.map((item) => {
              const isActive = activePath === item.href;
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    className="bk-btn bk-btn--ghost"
                    aria-current={isActive ? 'page' : undefined}
                    onClick={() => setMobileMenuOpen(false)}
                    style={{
                      width: '100%',
                      justifyContent: 'flex-start',
                      color: isActive ? 'var(--bk-primary)' : 'var(--bk-text)',
                      backgroundColor: isActive ? 'var(--bk-sage)' : 'transparent',
                    }}
                  >
                    {item.label}
                  </Link>
                </li>
              );
            })}
            <li style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', marginTop: '6px' }}>
              <Link
                href="/login"
                className="bk-btn bk-btn--primary"
                onClick={() => setMobileMenuOpen(false)}
              >
                Sign in
              </Link>
              <Link
                href="/partner/apply"
                className="bk-btn bk-btn--secondary"
                onClick={() => setMobileMenuOpen(false)}
              >
                List Your Business
              </Link>
            </li>
          </ul>
        </nav>
      ) : null}
    </header>
  );
}
