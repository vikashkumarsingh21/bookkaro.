export interface NavLinkItem {
  label: string;
  href: string;
}

export interface NavigationProps {
  selectedCity: string;
  links: NavLinkItem[];
}

export function Navigation({ selectedCity, links }: NavigationProps) {
  return (
    <header
      style={{
        backgroundColor: 'var(--bk-surface)',
        borderBottom: '1px solid var(--bk-divider)',
      }}
    >
      <div
        style={{
          maxWidth: '1200px',
          margin: '0 auto',
          padding: '12px 20px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '16px',
          flexWrap: 'wrap',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
          <a
            href="#top"
            style={{
              fontSize: '1.25rem',
              fontWeight: 800,
              letterSpacing: '0.04em',
              color: 'var(--bk-primary)',
              textDecoration: 'none',
              minHeight: '44px',
              display: 'inline-flex',
              alignItems: 'center',
            }}
          >
            BOOKKARO
          </a>
          <span
            aria-label={`Selected city: ${selectedCity}`}
            style={{
              fontSize: '0.875rem',
              fontWeight: 600,
              color: 'var(--bk-text)',
              backgroundColor: 'var(--bk-surface-muted)',
              border: '1px solid var(--bk-divider)',
              borderRadius: 'var(--bk-radius-sm)',
              padding: '6px 10px',
            }}
          >
            City: {selectedCity}
          </span>
        </div>

        <nav aria-label="Primary navigation">
          <ul
            style={{
              listStyle: 'none',
              margin: 0,
              padding: 0,
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              flexWrap: 'wrap',
            }}
          >
            {links.map((link) => (
              <li key={link.href}>
                <a
                  href={link.href}
                  className="bk-btn bk-btn--ghost"
                  style={{ color: 'var(--bk-text)', fontWeight: 600 }}
                >
                  {link.label}
                </a>
              </li>
            ))}
          </ul>
        </nav>
      </div>
    </header>
  );
}
