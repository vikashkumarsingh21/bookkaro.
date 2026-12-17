export function RouteSkeleton({ title = 'Loading…' }: { title?: string }) {
  return (
    <main
      id="main-content"
      aria-busy="true"
      aria-label={title}
      style={{
        maxWidth: '1240px',
        margin: '0 auto',
        padding: '24px 16px',
        display: 'grid',
        gap: '16px',
      }}
    >
      <div
        style={{
          height: '28px',
          width: '240px',
          backgroundColor: 'var(--bk-divider)',
          borderRadius: 'var(--bk-radius-sm)',
        }}
      />
      <div
        style={{
          backgroundColor: 'var(--bk-surface)',
          border: '1px solid var(--bk-divider)',
          borderRadius: 'var(--bk-radius-md)',
          padding: '20px',
          display: 'grid',
          gap: '12px',
        }}
      >
        <div
          style={{
            height: '18px',
            width: '60%',
            backgroundColor: 'var(--bk-divider)',
            borderRadius: 'var(--bk-radius-sm)',
          }}
        />
        <div
          style={{
            height: '44px',
            width: '100%',
            backgroundColor: 'var(--bk-canvas)',
            borderRadius: 'var(--bk-radius-sm)',
          }}
        />
        <div
          style={{
            height: '44px',
            width: '100%',
            backgroundColor: 'var(--bk-canvas)',
            borderRadius: 'var(--bk-radius-sm)',
          }}
        />
      </div>
    </main>
  );
}
