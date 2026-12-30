import { FormEvent, useState } from 'react'
import { Cage, Rabbit, Money, commit, newId } from './db'
import { t, formatDate, lang } from './i18n'

export const today = () => new Date().toLocaleDateString('en-CA')
export const cats = ['feed', 'med', 'equip', 'other'] as const
export const dh = (n: number) => `${new Intl.NumberFormat(lang === 'ar' ? 'ar-MA' : lang, { maximumFractionDigits: 2 }).format(n)} ${t('dh')}`
const total = (list: Money[], kind: Money['kind'], prefix = '') => list.filter(m => m.kind === kind && m.date.startsWith(prefix)).reduce((n, m) => n + Math.round(m.amount * 100), 0) / 100
export const paidOf = (m: Money) => (m.payments ?? []).reduce((n, p) => n + Math.round(p.amount * 100), 0) / 100
export const left = (m: Money) => Math.round((m.amount - paidOf(m)) * 100) / 100
export const owed = (money: Money[], kind: 'debt' | 'due') => money.filter(m => m.kind === kind).reduce((n, m) => n + Math.round(left(m) * 100), 0) / 100
export const unnamedSold = (money: Money[], cageId: string) => money.filter(m => (m.kind === 'sale' || m.kind === 'due') && m.cageId === cageId).reduce((n, m) => n + m.qty - m.rabbitIds.length, 0)

// Cash movements: paid sales and expenses, plus each payment made on a credit (derived, never stored)
export const cashOf = (money: Money[]): Money[] => money.flatMap(m => m.kind === 'sale' || m.kind === 'expense' ? [m]
  : (m.payments ?? []).map(p => ({ ...m, id: p.id, creditId: m.id, kind: m.kind === 'due' ? 'sale' as const : 'expense' as const, date: p.date, amount: p.amount, notes: p.notes, qty: 0, rabbitIds: [], cageId: '', payments: undefined })))

export function MoneyCards({ money: all }: { money: Money[] }) {
  const money = cashOf(all)
  const month = today().slice(0, 7)
  const net = total(money, 'sale') - total(money, 'expense')
  const card = (kind: 'sale' | 'expense', icon: string, label: string) => <a className={'mcard ' + kind} href={`#/money/${kind}`}>
    <span>{icon} {label}</span><b>{dh(total(money, kind))}</b><small>{t('month')}: {dh(total(money, kind, month))}</small></a>
  return <div className="money">
    {card('sale', '💰', t('sales'))}{card('expense', '👛', t('expenses'))}
    <a className="mcard profit" href="#/money/all"><span>⚖️ {t('result')}</span>
      <span className={net < 0 ? 'loss' : 'gain'}>{t(net < 0 ? 'loss' : 'profit')}<b><bdi dir="ltr">{dh(net)}</bdi></b></span>
      <small>{t('month')}: <bdi dir="ltr">{dh(total(money, 'sale', month) - total(money, 'expense', month))}</bdi></small></a>
    <a className="mcard net" href="#/credits"><span>🤝 {t('credits')}</span>
      <span className="two"><span className="loss">{t('iOwe')}<b>{dh(owed(all, 'debt'))}</b></span><span className="gain">{t('owedMe')}<b>{dh(owed(all, 'due'))}</b></span></span>
      <span>{t('sumAll')}: {dh(owed(all, 'debt') + owed(all, 'due'))} · {t('balance')}: <bdi dir="ltr">{dh(owed(all, 'due') - owed(all, 'debt'))}</bdi></span>
      <small>{t('nOpen', all.filter(m => (m.kind === 'debt' || m.kind === 'due') && left(m) > 0).length)}</small></a>
  </div>
}

// Saves the record and updates the linked rabbits in one transaction
export function saveMoney(next: Money | undefined, old: Money | undefined, rabbits: Rabbit[]) {
  const ids = next?.rabbitIds ?? [], touched = [...ids, ...(old?.rabbitIds ?? [])]
  const changed = rabbits.filter(r => touched.includes(r.id)).map(r => ({ ...r,
    exit: ids.includes(r.id) ? { type: 'sold' as const, date: next!.date, cause: '', notes: next!.notes, price: '' } : undefined }))
  return commit([...changed.map(r => ['rabbits', r] as const), ...(next ? [['money', next] as const] : [])], next ? [] : [['money', old!.id] as const])
}

export function MoneyForm({ old, kind, cages, rabbits, young, onDone }: { old?: Money; kind: Money['kind']; cages: Cage[]; rabbits: Rabbit[]; young: (c: string) => number; onDone: () => void }) {
  const [m, setM] = useState<Money>(old ?? { id: newId(), kind, date: today(), amount: 0, category: 'feed', qty: 1, rabbitIds: [], cageId: '', buyer: '', description: '', notes: '', createdAt: Date.now() })
  const [per, setPer] = useState(false)
  const [price, setPrice] = useState(old ? String(old.amount) : '')
  const [error, setError] = useState<'badSale' | 'badExp' | 'svErr'>()
  const [busy, setBusy] = useState(false)
  const set = (p: Partial<Money>) => setM(x => ({ ...x, ...p }))
  const sale = m.kind === 'sale' || m.kind === 'due'
  const credit = m.kind === 'debt' || m.kind === 'due'
  const [paid, setPaid] = useState('')
  async function submit(e: FormEvent) {
    e.preventDefault()
    const amount = Math.round(Number(price) * (sale && per ? m.qty : 1) * 100) / 100
    const unnamed = m.qty - m.rabbitIds.length
    const room = young(m.cageId) + (old && old.cageId === m.cageId ? old.qty - old.rabbitIds.length : 0)
    if (!m.date || m.date > today() || price === '' || !(amount >= 0)) return setError(sale ? 'badSale' : 'badExp')
    if (sale && (!Number.isInteger(m.qty) || m.qty < 1 || unnamed < 0 || (m.cageId && unnamed > room))) return setError('badSale')
    const first = Math.round(Number(paid) * 100) / 100, done = old?.payments?.reduce((n, p) => n + p.amount, 0) ?? 0
    if (credit && (amount <= 0 || !(first >= 0) || first > amount || amount < done - 0.001 || old?.payments?.some(p => p.date < m.date))) return setError('badExp')
    if (!sale && amount <= 0) return setError('badExp')
    setBusy(true)
    try { await saveMoney({ ...m, amount, payments: credit ? old?.payments ?? (first ? [{ id: newId(), date: m.date, amount: first, notes: '' }] : []) : undefined }, old, rabbits); onDone() } catch { setError('svErr'); setBusy(false) }
  }
  const text = (label: string, k: 'buyer' | 'description' | 'notes') => <label>{label}<input value={m[k]} onChange={e => set({ [k]: e.target.value })} /></label>
  const choices = rabbits.filter(r => (!r.exit || old?.rabbitIds.includes(r.id)) && (!m.cageId || r.cageId === m.cageId || m.rabbitIds.includes(r.id)))
  return <form className="profile" onSubmit={submit}>
    <h2>{t(credit ? sale ? 'addDue' : 'addDebt' : sale ? 'recSale' : 'addExp')}</h2>
    <label>{t('evDate')}<input type="date" max={today()} value={m.date} onChange={e => set({ date: e.target.value })} /></label>
    {sale ? <>
      <label>{t('rCage')}<select value={m.cageId} onChange={e => set({ cageId: e.target.value })}><option value="">—</option>{cages.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
      <div className="picks">{choices.map(r => <label key={r.id}><input type="checkbox" checked={m.rabbitIds.includes(r.id)} onChange={e => {
        const rabbitIds = e.target.checked ? [...m.rabbitIds, r.id] : m.rabbitIds.filter(i => i !== r.id)
        set({ rabbitIds, qty: Math.max(1, rabbitIds.length) }) }} /><bdi>{r.name} · {r.tag}</bdi></label>)}</div>
      <label>{t('qty')}<input type="number" min="1" value={m.qty || ''} onChange={e => set({ qty: Number(e.target.value) })} /></label>
      <label>{t('priceMode')}<select value={per ? '1' : ''} onChange={e => setPer(!!e.target.value)}><option value="">{t('totalAmt')}</option><option value="1">{t('perOne')}</option></select></label>
    </> : <label>{t('cat')}<select value={m.category} onChange={e => set({ category: e.target.value as Money['category'] })}>{cats.map(c => <option key={c} value={c}>{t(c)}</option>)}</select></label>}
    <label>{t('price').length && sale ? t('price') : t('totalAmt')} ({t('dh')})<input type="number" min="0" step="0.01" inputMode="decimal" value={price} onChange={e => setPrice(e.target.value)} /></label>
    {(sale || credit) && text(t(sale ? 'buyer' : 'supplier'), 'buyer')}{(!sale || credit) && text(t('desc'), 'description')}{credit && !old && <label>{t(sale ? 'got' : 'paid')} ({t('dh')})<input type="number" min="0" step="0.01" placeholder="0" value={paid} onChange={e => setPaid(e.target.value)} /></label>}{text(t('notes'), 'notes')}
    {error && <p className="error">{t(error)}</p>}
    <button className="primary" disabled={busy}>{t('save')}</button>
    <button type="button" className="danger" onClick={onDone}>{t('cancel')}</button>
  </form>
}

// Three fields only. Editing keeps everything else saved on the record (rabbits, category, buyer, notes).
function EntryForm({ kind, old, rabbits, onDone, onMore }: { kind: 'sale' | 'expense'; old?: Money; rabbits: Rabbit[]; onDone: () => void; onMore?: () => void }) {
  const [id] = useState(() => old?.id ?? newId())
  const [description, setDescription] = useState(old?.description ?? '')
  const [amount, setAmount] = useState(old ? String(old.amount) : '')
  const [date, setDate] = useState(old?.date ?? today())
  const [error, setError] = useState(false)
  const [busy, setBusy] = useState(false)
  async function submit(e: FormEvent) {
    e.preventDefault()
    const n = Math.round(Number(amount) * 100) / 100, text = description.trim()
    if (!(n > 0) || !date || date > today() || (!old && !text)) return setError(true)
    setBusy(true)
    const base: Money = old ?? { id, kind, date, amount: n, category: 'other', qty: kind === 'sale' ? 1 : 0, rabbitIds: [], cageId: '', buyer: '', description: text, notes: '', createdAt: Date.now() }
    try { await saveMoney({ ...base, date, amount: n, description: text }, old, rabbits); onDone() } catch { setError(true); setBusy(false) }
  }
  return <form className="profile" onSubmit={submit}>
    <h2>{t(kind === 'sale' ? 'addSale' : 'addExp')}</h2>
    <label>{t('desc')}<input autoFocus value={description} onChange={e => setDescription(e.target.value)} /></label>
    <label>{t('totalAmt')} ({t('dh')})<input type="number" min="0.01" step="0.01" inputMode="decimal" value={amount} onChange={e => setAmount(e.target.value)} /></label>
    <label>{t('evDate')}<input type="date" max={today()} value={date} onChange={e => setDate(e.target.value)} /></label>
    {error && <p className="error">{t('badExp')}</p>}
    <button className="primary" disabled={busy}>{t('save')}</button>
    <button type="button" className="danger" onClick={onDone}>{t('cancel')}</button>
    {onMore && <button type="button" className="link" onClick={onMore}>{t('more')}</button>}
  </form>
}

export function Finance({ view, money, cages, rabbits, young, reload }: { view: string; money: Money[]; cages: Cage[]; rabbits: Rabbit[]; young: (c: string) => number; reload: () => Promise<void> }) {
  const [form, setForm] = useState<{ old?: Money; full?: boolean }>()
  const [asking, setAsking] = useState('')
  const [error, setError] = useState(false)
  const [f, setF] = useState({ cat: '', from: '', to: '' })
  const done = () => { setForm(undefined); reload() }
  const back = <a href="#/">{t('backAll')}</a>

  if (view !== 'sale' && view !== 'expense') {
    const table = (rows: [string, string][]) => <div className="scroll"><table><thead><tr><th></th><th>{t('sales')}</th><th>{t('expenses')}</th><th>{t('result')}</th></tr></thead>
      <tbody>{rows.map(([label, p]) => <tr key={label}><th>{label}</th><td>{dh(total(money, 'sale', p))}</td><td>{dh(total(money, 'expense', p))}</td><td><bdi dir="ltr">{dh(total(money, 'sale', p) - total(money, 'expense', p))}</bdi></td></tr>)}</tbody></table></div>
    const periods = (n: number) => [...new Set(money.map(m => m.date.slice(0, n)))].sort().reverse().map(p => [p, p] as [string, string])
    return <>{back}<h1>{t('result')}</h1>
      {table([[t('today'), today()], [t('month'), today().slice(0, 7)], [t('year'), today().slice(0, 4)], [t('all'), '']])}
      <h2>{t('summary')}</h2>{table([...periods(7), ...periods(4)])}
    </>
  }

  const kind = view, sale = kind === 'sale'
  if (form?.full) return <MoneyForm kind={kind} cages={cages} rabbits={rabbits} young={young} onDone={done} />
  const mine = money.filter(m => m.kind === kind)
  const list = mine.filter(m => (!f.cat || m.category === f.cat) && (!f.from || m.date >= f.from) && (!f.to || m.date <= f.to))
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt)
  const title = (m: Money) => [m.description, m.buyer, ...rabbits.filter(r => m.rabbitIds.includes(r.id)).map(r => r.name), cages.find(c => c.id === m.cageId)?.name,
    m.kind === 'sale' && m.qty > 1 ? `${t('qty')}: ${m.qty}` : '', m.kind === 'expense' && m.category !== 'other' && !m.creditId ? t(m.category) : '', m.notes].filter(Boolean).join(' · ')
  return <>
    {back}
    <h1>{t(sale ? 'sales' : 'expenses')}</h1>
    <p className="sum">{dh(total(money, kind))}</p>
    <p>{t('month')}: {dh(total(money, kind, today().slice(0, 7)))}</p>
    {form ? <EntryForm key={form.old?.id ?? 'new'} kind={kind} old={form.old} rabbits={rabbits} onDone={done} onMore={form.old ? undefined : () => setForm({ full: true })} />
      : <button className="primary" onClick={() => setForm({})}>+ {t(sale ? 'addSale' : 'addExp')}</button>}
    <details><summary>{t('filter')}</summary>
      {!sale && <label>{t('cat')}<select value={f.cat} onChange={e => setF({ ...f, cat: e.target.value })}><option value="">—</option>{cats.map(c => <option key={c} value={c}>{t(c)}</option>)}</select></label>}
      <div className="row">{(['from', 'to'] as const).map(k => <label key={k}>{t(k)}<input type="date" value={f[k]} onChange={e => setF({ ...f, [k]: e.target.value })} /></label>)}</div>
      <p>{dh(total(list, kind))}</p>
    </details>
    {error && <p className="error">{t('chErr')}</p>}
    {!list.length && <p>{t('empty')}</p>}
    {list.map(m => <article className={'entry ' + m.kind} key={m.id}>
      <div className="line"><bdi>{title(m)}</bdi><b>{dh(m.amount)}</b></div>
      <small>{formatDate(m.date)}</small><br />
      {asking === m.id ? <><p className="error">{t('delMoney')}</p><div className="row">
        <button className="yes" onClick={() => saveMoney(undefined, m, rabbits).then(reload, () => setError(true))}>{t('yes')}</button><button onClick={() => setAsking('')}>{t('cancel')}</button></div></>
        : m.creditId ? <a href={`#/credits/${sale ? 'due' : 'debt'}`}>{t('credits')}</a>
          : <div className="acts"><button className="edit" onClick={() => setForm({ old: m })}>{t('edit')}</button><button className="del" onClick={() => setAsking(m.id)}>{t('delete')}</button></div>}
    </article>)}
  </>
}
