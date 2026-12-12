'use client'
export default function GlobalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="en"><body style={{ fontFamily: 'system-ui', padding: '3rem', maxWidth: 480, margin: '0 auto' }}>
      <h1>Spreadcraft hit an unexpected error</h1>
      <p>Reload the page. Trades are atomic: either one went through completely or it did not happen at all, so your play-money balance is consistent.</p>
      <button onClick={reset}>Try again</button>
    </body></html>
  )
}
