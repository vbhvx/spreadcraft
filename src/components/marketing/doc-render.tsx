import type { Block } from '@/lib/docs'

export function DocBlocks({ blocks }: { blocks: Block[] }) {
  return (
    <div className="prose-doc">
      {blocks.map((b, i) => {
        switch (b.t) {
          case 'p': return <p key={i}>{b.text}</p>
          case 'h': return <h2 key={i}>{b.text}</h2>
          case 'h3': return <h3 key={i}>{b.text}</h3>
          case 'ul': return <ul key={i}>{b.items.map((x) => <li key={x}>{x}</li>)}</ul>
          case 'code': return <pre key={i} tabIndex={0}><code>{b.text}</code></pre>
          case 'table': return (
            <div key={i} className="overflow-x-auto" tabIndex={0} role="region" aria-label="Table"><table><thead><tr>{b.head.map((h) => <th key={h}>{h}</th>)}</tr></thead><tbody>{b.rows.map((r, j) => <tr key={j}>{r.map((c, k) => <td key={k}>{c}</td>)}</tr>)}</tbody></table></div>
          )
        }
      })}
    </div>
  )
}
