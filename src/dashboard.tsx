import { FormEvent, ReactNode, useState } from 'react'
import { Cage, Rabbit, Exit } from './db'
import { t, formatDate } from './i18n'
import { births } from './births'
import { pregnancies } from './reminders'

const today = () => new Date().toLocaleDateString('en-CA')
const kits = (r: Rabbit) => r.kits + births(r).reduce((n, b) => n + b.born, 0)
const litters = (r: Rabbit) => r.litters + births(r).length
const age = (d: string) => {
  if (!d) return t('none')
  const n = Math.floor((Date.parse(today()) - Date.parse(d)) / 864e5)
  return n < 60 ? t('days', n) : t('months', Math.floor(n / 30.44))
}
// Every total is derived from saved records; nothing is typed in or stored
function collect(rabbits: Rabbit[], cages: Cage[]) {
  const cage = (id: string) => cages.find(c => c.id === id)?.name ?? ''
  const mothers = rabbits.filter(r => kits(r) || litters(r))
  const pregnant = pregnancies(rabbits, cages)
  const males = rabbits.filter(r => r.sex === 'Male' && !r.exit)
  const deaths = [
    ...rabbits.filter(r => r.exit?.type === 'dead').map(r => ({ key: r.id, id: r.id, who: `${r.name} · ${r.tag}`, cage: cage(r.cageId), date: r.exit!.date, cause: r.exit!.cause, notes: r.exit!.notes, n: 1 })),
    ...rabbits.flatMap(r => births(r).filter(b => b.died).map(b => ({ key: b.id, id: r.id, who: t('litterOf', r.name) + ' × ' + b.died, cage: cage(b.cageId), date: b.date, cause: '', notes: b.notes, n: b.died }))),
  ].sort((a, b) => b.date.localeCompare(a.date))
  return { cage, mothers, pregnant, males, deaths }
}
export function Tiles({ rabbits, cages }: { rabbits: Rabbit[]; cages: Cage[] }) {
  const d = collect(rabbits, cages)
  const tiles = [['births', '🐣', 'sBirths', rabbits.reduce((n, r) => n + kits(r), 0)], ['pregnant', '🐇', 'sPreg', d.pregnant.length],
    ['males', '♂️', 'sMales', d.males.length], ['deaths', '💔', 'sDead', d.deaths.reduce((n, x) => n + x.n, 0)]] as const
  const sold = rabbits.filter(r => r.exit?.type === 'sold')
  return <>
    <div className="tiles">{tiles.map(([id, icon, label, n]) => <a key={id} className={'tile ' + id} href={`#/sec/${id}`}><i aria-hidden="true">{icon}</i><b>{n}</b>{t(label)}</a>)}</div>
    {!!sold.length && <details><summary>{t('soldList')}: {sold.length}</summary>{sold.map(r => <p key={r.id}><a href={`#/rabbit/${r.id}`}>{r.name} · {r.tag}</a> · {formatDate(r.exit!.date)}</p>)}</details>}
  </>
}
const Row = ({ id, title, lines }: { id: string; title: string; lines: [string, ReactNode?][] }) =>
  <a className="card" href={`#/rabbit/${id}`}><span><strong><bdi>{title}</bdi></strong>
    {lines.map(([k, v], i) => <div key={i}>{k}{v !== undefined && <>: <bdi>{v || t('none')}</bdi></>}</div>)}</span><b>{t('open')}</b></a>

export function Section({ id, rabbits, cages, onAddMale }: { id: string; rabbits: Rabbit[]; cages: Cage[]; onAddMale: (cageId: string) => void }) {
  const d = collect(rabbits, cages)
  const base = (r: Rabbit): [string, ReactNode?][] => [[t('idN', r.tag)], [t('rCage'), d.cage(r.cageId)]]
  const title = id === 'births' ? 'sBirths' : id === 'pregnant' ? 'sPreg' : id === 'males' ? 'sMales' : 'sDead'
  const rows = id === 'births' ? d.mothers.map(r => <Row key={r.id} id={r.id} title={r.name} lines={[...base(r), [t('totBirths'), litters(r)], [t('totKits'), kits(r)]]} />)
    : id === 'pregnant' ? d.pregnant.map(p => <Row key={p.r.id} id={p.r.id} title={p.r.name} lines={[...base(p.r), [t('mating'), formatDate(p.r.lastMating)], [t('rExpected'), formatDate(p.due)],
      [p.left < 0 ? t('overdue') : t('daysLeft', p.left)], [t('status'), t(p.left < 0 ? 'overdue' : p.left <= 3 ? 'soon' : 'pregnant')]]} />)
    : id === 'males' ? d.males.map(r => <Row key={r.id} id={r.id} title={r.name} lines={[...base(r), [t('birth'), formatDate(r.birthDate)], [age(r.birthDate)], [t('status'), t('active')]]} />)
    : d.deaths.map(x => <Row key={x.key} id={x.id} title={x.who} lines={[[t('rCage'), x.cage], [t('evDate'), formatDate(x.date)], [t('cause'), x.cause], [t('notes'), x.notes]]} />)
  return <>
    <a href="#/">{t('backAll')}</a>
    <h1>{t(title)}</h1>
    {rows.length ? rows : <p>{t('empty')}</p>}
    {id === 'males' && !!cages.length && <label>{t('addMale')}<select value="" onChange={e => onAddMale(e.target.value)}>
      <option value="" disabled>{t('pickCage')}</option>{cages.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>}
  </>
}
export function ExitControls({ rabbit, onSave }: { rabbit: Rabbit; onSave: (r: Rabbit) => void }) {
  const [type, setType] = useState<Exit['type']>()
  const [f, setF] = useState({ date: today(), cause: '', notes: '', price: '' })
  const x = rabbit.exit
  if (x) return <div>
    <p className="error">{t(x.type)} · {formatDate(x.date)}</p>
    {[x.cause, x.price, x.notes].filter(Boolean).map((v, i) => <p key={i}><bdi>{v}</bdi></p>)}
    <button onClick={() => onSave({ ...rabbit, exit: undefined })}>{t('undo')}</button>
  </div>
  const field = (label: string, k: keyof typeof f, kind = 'text') => <label>{label}<input type={kind} required={k === 'date'} max={kind === 'date' ? today() : undefined} value={f[k]} onChange={e => setF({ ...f, [k]: e.target.value })} /></label>
  const submit = (e: FormEvent) => { e.preventDefault(); onSave({ ...rabbit, exit: { type: type!, ...f } }) }
  return <>
    <div className="row"><button className="rec-dead" onClick={() => setType('dead')}>{t('recDeath')}</button><button className="rec-sold" onClick={() => setType('sold')}>{t('recSale')}</button></div>
    {type && <form onSubmit={submit}>
      <h3>{t(type === 'dead' ? 'recDeath' : 'recSale')}</h3>
      {field(t('evDate'), 'date', 'date')}{type === 'dead' ? field(t('cause'), 'cause') : field(t('price'), 'price', 'number')}{field(t('notes'), 'notes')}
      <button className="danger">{t('save')}</button>
    </form>}
  </>
}
