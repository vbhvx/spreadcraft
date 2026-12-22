export function Sparkline({ values, label }: { values: number[]; label: string }) {
  const lo = Math.min(...values)
  const hi = Math.max(...values)
  const span = Math.max(1, hi - lo)
  const pts = values.map((v, i) => `${((i / Math.max(1, values.length - 1)) * 200).toFixed(1)},${(36 - ((v - lo) / span) * 32 - 2).toFixed(1)}`).join(' ')
  return (
    <svg viewBox="0 0 200 36" className="h-12 w-full" role="img" aria-label={`${label}: from ${values[0]} to ${values[values.length - 1]} cents`}>
      <polyline points={pts} fill="none" stroke="var(--ink)" strokeWidth="1.5" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
    </svg>
  )
}
