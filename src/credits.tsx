import { FormEvent, useState } from 'react'
import { Cage, Rabbit, Money, put, newId } from './db'
import { t, formatDate } from './i18n'
import { Modal } from './forms'
import { MoneyForm, saveMoney, today, dh, left, paidOf, owed } from './finance'

// Pays whatever remains, dated today. The fixed id means confirming twice can never add a second entry.
function settle(m: Money) {
  const id = 'settle-' + m.id, others = (m.payments ?? []).filter(p => p.id !== id)
  if (left(m) <= 0) return Promise.resolve()
  return put('money', { ...m, payments: [...others, { id, date: today(), amount: left(m), notes: '' }] })
}
function PayForm({ m, onDone, onCancel }: { m: Money; onDone: () => void; onCancel: () => void }) {
  const [f, setF] = useState({ date: today(), amount: '', notes: '' })
  const [id] = useState(newId)
  const [error, setError] = useState<'badPay' | 'svErr'>()
  const [busy, setBusy] = useState(false)
  async function submit(e: FormEvent) {
    e.preventDefault()
    const amount = Math.round(Number(f.amount) * 100) / 100
    if (!(amount > 0) || amount > left(m) || !f.date || f.date < m.date || f.date > today()) return setError('badPay')
    setBusy(true)
    try { await put('money', { ...m, payments: [...(m.payments ?? []), { id, date: f.date, amount, notes: f.notes.trim() }] }); onDone() }
    catch { setError('svErr'); setBusy(false) }
  }
  const field = (label: string, k: keyof typeof f, type: string) => <label>{label}<input type={type} step="0.01" value={f[k]} onChange={e => setF({ ...f, [k]: e.target.value })} /></label>
  return <form className="pay" onSubmit={submit}>
    {field(t('evDate'), 'date', 'date')}{field(`${t(m.kind === 'due' ? 'got' : 'paid')} (${t('dh')})`, 'amount', 'number')}{field(t('notes'), 'notes', 'text')}
    {error && <p className="error">{t(error)}</p>}
    <button className="primary" disabled={busy}>{t('save')}</button>
    <button type="button" className="full" onClick={onCancel}>{t('cancel')}</button>
  </form>
}

function QuickForm({ kind, old, onDone, onMore }: { kind: 'debt' | 'due'; old?: Money; onDone: () => void; onMore?: () => void }) {
  const [id] = useState(() => old?.id ?? newId())
  const [description, setDescription] = useState(old?.description ?? '')
  const [amount, setAmount] = useState(old ? String(old.amount) : '')
  const [error, setError] = useState<'badExp' | 'svErr'>()
  const [busy, setBusy] = useState(false)
  async function submit(e: FormEvent) {
    e.preventDefault()
    const n = Math.round(Number(amount) * 100) / 100, text = description.trim()
    if (!(n > 0) || (old && n < paidOf(old)) || (!text && !old?.buyer && !old?.rabbitIds.length)) return setError('badExp')
    setBusy(true)
    const record: Money = old ?? { id, kind, date: today(), amount: n, category: 'other', qty: 1, rabbitIds: [], cageId: '', buyer: '', description: text, notes: '', payments: [], createdAt: Date.now() }
    try { await put('money', { ...record, description: text, amount: n }); onDone() }
    catch { setError('svErr'); setBusy(false) }
  }
  return <form className="profile" onSubmit={submit}>
    <label>{t('desc')}<input autoFocus value={description} onChange={e => setDescription(e.target.value)} /></label>
    <label>{t('totalAmt')} ({t('dh')})<input type="number" min="0.01" step="0.01" inputMode="decimal" value={amount} onChange={e => setAmount(e.target.value)} /></label>
    {error && <p className="error">{error === 'svErr' ? t('svErr') : `${t('desc')} + ${t('totalAmt')} ?`}</p>}
    <button className="primary" disabled={busy}>{t('save')}</button>
    <button type="button" className="danger" onClick={onDone}>{t('cancel')}</button>
    {onMore && <button type="button" className="link" onClick={onMore}>{t('more')}</button>}
  </form>
}

export function Credits({ view, money, cages, rabbits, young, reload }: { view?: string; money: Money[]; cages: Cage[]; rabbits: Rabbit[]; young: (c: string) => number; reload: () => Promise<void> }) {
  const [form, setForm] = useState<{ kind: Money['kind']; old?: Money }>()
  const [quick, setQuick] = useState<{ old?: Money }>()
  const [settling, setSettling] = useState<Money>()
  const [paying, setPaying] = useState('')
  const [asking, setAsking] = useState('')
  const [error, setError] = useState(false)
  const done = () => { setForm(undefined); setQuick(undefined); setPaying(''); setAsking(''); setSettling(undefined); reload() }
  if (form) return <MoneyForm {...form} cages={cages} rabbits={rabbits} young={young} onDone={done} />
  const act = (p: Promise<unknown>) => p.then(done, () => setError(true))
  const all = money.filter(m => m.kind === 'debt' || m.kind === 'due').sort((a, b) => b.date.localeCompare(a.date))
  const confirm = (key: string, text: string, run: () => Promise<unknown>) => asking === key && <><p className="error">{text}</p><div className="row">
    <button className="yes" onClick={() => act(run())}>{t('yes')}</button><button onClick={() => setAsking('')}>{t('cancel')}</button></div></>
  const kind: 'debt' | 'due' | undefined = view === 'debt' ? 'debt' : view === 'due' ? 'due' : undefined
  if (!kind) return <>
    <a href="#/">{t('backAll')}</a>
    <h1>{t('credits')}</h1>
    <div className="duo">{(['debt', 'due'] as const).map(k => <a key={k} className={'big ' + k} href={`#/credits/${k}`}>
      <i aria-hidden="true">{k === 'debt' ? '💸' : '👛'}</i>
      <h2>{t(k === 'debt' ? 'cDebt' : 'cDue')}</h2>
      <b>{dh(owed(money, k))}</b>
      <span>{t('nUnpaid', all.filter(m => m.kind === k && left(m) > 0).length)}</span>
    </a>)}</div>
  </>
  const record = (m: Money) => {
    const debt = m.kind === 'debt', paid = paidOf(m), rest = left(m), percent = Math.floor(paid / m.amount * 100 + 1e-6)
    const status = rest <= 0 ? (debt ? 'sFull' : 'sFullG') : paid > 0 ? (debt ? 'sPart' : 'sPartG') : debt ? 'sUnpaid' : 'sWait'
    const last = (m.payments ?? []).map(p => p.date).sort().pop()
    return <article className={'entry ' + (debt ? 'expense' : 'sale')} key={m.id}>
      <div className="line"><bdi>{[m.buyer, m.description, ...rabbits.filter(r => m.rabbitIds.includes(r.id)).map(r => r.name)].filter(Boolean).join(' · ')}</bdi></div>
      <small>{formatDate(m.date)}{m.notes && <> · <bdi>{m.notes}</bdi></>}</small><br />
      <span className={'status ' + (rest > 0 ? 'open' : 'done')}>{t(status)}{rest <= 0 && last && ` · ${formatDate(last)}`}</span>
      <dl className="nums">{([['orig', m.amount], [debt ? 'tPaid' : 'tGot', paid], ['left', rest]] as const).map(([k, v]) => <div key={k}><dt>{t(k)}</dt><dd>{dh(v)}</dd></div>)}</dl>
      <div className="bar"><progress max={100} value={percent} /><b>{percent}%</b></div>
      {rest > 0 && (paying === m.id ? <PayForm m={m} onDone={done} onCancel={() => setPaying('')} /> : <>
        <button className="primary pay-part" onClick={() => setPaying(m.id)}>{t(debt ? 'bPay' : 'bGet')}</button>
        <button className="full" onClick={() => setSettling(m)}>{t(debt ? 'cPay' : 'cGot')}</button></>)}
      {!!m.payments?.length && <details><summary>{t('hist')} ({m.payments.length})</summary>
        <ul>{m.payments.map(p => <li key={p.id}>{formatDate(p.date)}: {dh(p.amount)} <bdi>{p.notes}</bdi> <button className="x" aria-label={t('delete')} onClick={() => setAsking(p.id)}>✕</button>
          {confirm(p.id, t('delPay'), () => put('money', { ...m, payments: m.payments!.filter(x => x.id !== p.id) }))}</li>)}</ul>
      </details>}
      <div className="acts"><button className="edit" onClick={() => setQuick({ old: m })}>{t('edit')}</button><button className="del" onClick={() => setAsking(m.id)}>{t('delete')}</button></div>
      {confirm(m.id, t('delCredit'), () => saveMoney(undefined, m, rabbits))}
    </article>
  }
  const mine = all.filter(m => m.kind === kind), open = mine.filter(m => left(m) > 0), settled = mine.filter(m => left(m) <= 0)
  return <>
    <a href="#/credits">{document.documentElement.dir === 'rtl' ? '→' : '←'} {t('credits')}</a>
    <h1>{t(kind === 'debt' ? 'cDebt' : 'cDue')}</h1>
    <p className="sum">{dh(owed(money, kind))}</p>
    {error && <p className="error">{t('chErr')}</p>}
    {quick ? <QuickForm key={quick.old?.id ?? 'new'} kind={kind} old={quick.old} onDone={done} onMore={quick.old ? undefined : () => { setQuick(undefined); setForm({ kind }) }} />
      : <button className="primary" onClick={() => setQuick({})}>+ {t('addRec')}</button>}
    <div className="list">{open.length ? open.map(record) : <p>{t('empty')}</p>}</div>
    {!!settled.length && <details open><summary>{t('settled')}: {settled.length}</summary>{settled.map(record)}</details>}
    {settling && <Modal title={t(settling.kind === 'debt' ? 'cPay' : 'cGot')} onClose={() => setSettling(undefined)}>
      <p>{t(settling.kind === 'debt' ? 'qPay' : 'qGot')}</p>
      <p><bdi>{settling.description || settling.buyer}</bdi> · <b>{dh(left(settling))}</b></p>
      <button className="primary yes" onClick={() => act(settle(settling))}>{t(settling.kind === 'debt' ? 'yPay' : 'yGot')}</button>
      <button className="danger" onClick={() => setSettling(undefined)}>{t('cancel')}</button>
    </Modal>}
  </>
}
