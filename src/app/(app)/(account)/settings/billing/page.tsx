import { ActionForm, Field, Input } from '@/components/ui/form'
import { Badge, Panel, Table, Td, Th, fmtDate } from '@/components/ui/bits'
import { listCards, listInvoices } from '@/server/billing'
import { requireViewer } from '@/server/session'
import { money } from '@/lib/plans'
import { addCardAction, removeCardAction } from '../actions'

export const metadata = { title: 'Cards and invoices' }
export const dynamic = 'force-dynamic'

export default async function Billing() {
  const v = await requireViewer()
  const [cards, invoices] = await Promise.all([listCards(v.user.id), listInvoices(v.user.id)])
  return (
    <div className="max-w-4xl space-y-6">
      <p className="rounded border border-line bg-surface-2 p-3 text-sm text-ink-2">Billing is a simulation. No money moves, no card number is stored (only the brand and last four digits), and invoices are records inside this app. Use the card 4242 4242 4242 4242.</p>
      <Panel title="Payment cards">
        {cards.length === 0 ? <p className="mb-4 text-sm text-muted">No card on file. A paid plan needs one.</p> : (
          <ul className="mb-4 divide-y divide-line text-sm">
            {cards.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center justify-between gap-3 py-2">
                <span>{c.brand} ending <span className="num">{c.last4}</span>, expires <span className="num">{String(c.exp_month).padStart(2, '0')}/{c.exp_year}</span> {c.is_default && <Badge>default</Badge>}</span>
                <details><summary className="cursor-pointer text-err">Remove</summary>
                  <div className="mt-2 w-64"><ActionForm action={removeCardAction} submit="Remove card" variant="danger" keep><input type="hidden" name="id" value={c.id} /><Field label="Password" htmlFor={`rc-${c.id}`}><Input id={`rc-${c.id}`} name="password" type="password" autoComplete="current-password" required /></Field></ActionForm></div>
                </details>
              </li>
            ))}
          </ul>
        )}
        <ActionForm action={addCardAction} submit="Add card" keep className="grid gap-4 sm:grid-cols-3 [&_p]:sm:col-span-3 [&>button]:sm:w-fit">
          <Field label="Card number" htmlFor="cn"><Input id="cn" name="number" inputMode="numeric" autoComplete="off" placeholder="4242 4242 4242 4242" required /></Field>
          <Field label="Expiry (MM/YY)" htmlFor="ce"><Input id="ce" name="exp" autoComplete="off" placeholder="12/30" required /></Field>
          <Field label="Name on card" htmlFor="ch"><Input id="ch" name="holder" autoComplete="off" required /></Field>
        </ActionForm>
      </Panel>
      <Panel title="Invoices" className="[&>div]:p-0">
        {invoices.length === 0 ? <p className="p-4 text-sm text-muted">No invoices yet.</p> : (
          <Table caption="Invoices">
            <thead><tr><Th>Number</Th><Th>Date</Th><Th>Description</Th><Th>Card</Th><Th right>Amount</Th><Th>Status</Th></tr></thead>
            <tbody>{invoices.map((i) => <tr key={i.id}><Td mono>{i.number}</Td><Td className="text-muted">{fmtDate(i.created_at, v.user.timezone)}</Td><Td>{i.description}</Td><Td mono>{i.card_last4 ?? '-'}</Td><Td right mono>{money(i.amount_cents)}</Td><Td><Badge tone="ok">{i.status} (simulated)</Badge></Td></tr>)}</tbody>
          </Table>
        )}
      </Panel>
    </div>
  )
}
