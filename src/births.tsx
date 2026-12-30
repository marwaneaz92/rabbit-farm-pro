import { FormEvent, useState } from 'react'
import { Rabbit, Birth, newId } from './db'
import { t, formatDate } from './i18n'
export const stats = (list: [string, number][]) => <div className="stats">{list.map(([k, v]) => <div key={k}><b>{v}</b>{k}</div>)}</div>
export const births = (r: Rabbit) => r.births ?? []
export function BirthHistory({ rabbit, onSave }: { rabbit: Rabbit; onSave: (r: Rabbit) => Promise<void> }) {
  const empty = { date: '', born: '', died: '', notes: '' }
  const [f, setF] = useState(empty)
  const [show, setShow] = useState(false)
  const [error, setError] = useState<'badBirth' | 'svErr'>()
  const [busy, setBusy] = useState(false)
  const today = new Date().toLocaleDateString('en-CA')
  const list = [...births(rabbit)].sort((a, b) => a.date.localeCompare(b.date))
  const sum = (k: 'born' | 'died') => list.reduce((n, b) => n + b[k], 0)
  async function submit(e: FormEvent) {
    e.preventDefault()
    const born = Number(f.born), died = Number(f.died)
    if (!f.date || f.date > today || f.born === '' || !Number.isInteger(born) || !Number.isInteger(died) || died < 0 || born < died) return setError('badBirth')
    const birth: Birth = { id: newId(), cageId: rabbit.cageId, date: f.date, born, died, notes: f.notes.trim() }
    setBusy(true)
    try { await onSave({ ...rabbit, births: [...births(rabbit), birth] }); setF(empty); setShow(false); setError(undefined) }
    catch { setError('svErr') }
    setBusy(false)
  }
  const field = (label: string, key: 'date' | 'born' | 'died' | 'notes', type: string) =>
    <label>{label}<input type={type} min="0" max={type === 'date' ? today : undefined} value={f[key]} onChange={e => setF({ ...f, [key]: e.target.value })} /></label>
  return <section className="profile">
    <h2>{t('births')}</h2>
    {stats([[t('totBirths'), rabbit.litters + list.length], [t('totKits'), rabbit.kits + sum('born')], [t('kitsAlive'), sum('born') - sum('died')]])}
    <p>{t('earlier')}</p>
    {list.map((b, i) => <article key={b.id}>
      <h3>{t('birthNo', rabbit.litters + i + 1)} · {formatDate(b.date)}</h3>
      <p>{t('born')}: {b.born} · {t('alive')}: {b.born - b.died} · {t('died')}: {b.died}</p>
      {b.notes && <p><bdi>{b.notes}</bdi></p>}
    </article>)}
    {show ? <form onSubmit={submit}>
      {field(t('birth'), 'date', 'date')}{field(t('born'), 'born', 'number')}{field(t('died'), 'died', 'number')}{field(t('notes'), 'notes', 'text')}
      <p>{t('alive')}: {Math.max(0, Number(f.born) - Number(f.died))}</p>
      {error && <p className="error">{t(error)}</p>}
      <button className="primary" disabled={busy}>{t('saveBirth')}</button>
    </form> : !rabbit.exit && <button className="primary" onClick={() => setShow(true)}>{t('addBirth')}</button>}
  </section>
}
