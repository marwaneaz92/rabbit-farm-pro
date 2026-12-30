import { useEffect, useState } from 'react'
import { Key, Lang, dicts, names, lang, setLang, t, formatDate } from './i18n'
import { BirthHistory, births, stats } from './births'
import { Upcoming, plan, sync, isEnabled, setEnabled, native } from './reminders'
import { Tiles, Section, ExitControls } from './dashboard'
import { Credits } from './credits'
import { cashOf, MoneyCards, Finance, unnamedSold, saveMoney } from './finance'
import { Money } from './db'
import { mode, setMode } from './theme'
import { Cage, Rabbit, getAll, put, remove } from './db'
import { CageForm, Modal, RabbitForm } from './forms'
const Photo = ({ r }: { r: Rabbit }) => <img className="avatar" src={r.photo || './rabbit.svg'} alt="" />
export default function App() {
  const [data, setData] = useState<{ cages: Cage[]; rabbits: Rabbit[]; money: Money[] }>()
  const [hash, setHash] = useState(location.hash)
  const [modal, setModal] = useState<'cage' | 'add' | 'edit' | 'delete' | 'settings' | null>(null)
  const [error, setError] = useState<Key>()
  const [, setCurrent] = useState(lang)
  // The database is the source of truth; it is re-read after every change
  async function reload() {
    const [cages, rabbits] = await Promise.all([getAll<Cage>('cages'), getAll<Rabbit>('rabbits')])
    let money = await getAll<Money>('money')
    // Every sold rabbit has exactly one sale entry (also covers sales saved before this update)
    const missing = rabbits.filter(r => r.exit?.type === 'sold' && !money.some(m => m.rabbitIds.includes(r.id)))
    for (const r of missing) await put('money', { id: 'sale-' + r.id, kind: 'sale', date: r.exit!.date, amount: Number(r.exit!.price) || 0, category: 'other', qty: 1, rabbitIds: [r.id], cageId: r.cageId, buyer: '', description: '', notes: r.exit!.notes, createdAt: Date.now() })
    if (missing.length) money = await getAll<Money>('money')
    const byAge = (a: { createdAt: number }, b: { createdAt: number }) => a.createdAt - b.createdAt
    setData({ cages: cages.sort(byAge), rabbits: rabbits.sort(byAge), money })
  }
  const [maleCage, setMaleCage] = useState('')
  useEffect(() => {
    reload().catch(() => setError('dbErr'))
    navigator.storage?.persist?.()
    const onHash = () => { setHash(location.hash); setModal(null); setError(undefined); scrollTo(0, 0) }
    addEventListener('hashchange', onHash)
    addEventListener('focus', reload)
    return () => { removeEventListener('hashchange', onHash); removeEventListener('focus', reload) }
  }, [])
  const [theme, setTheme] = useState(mode)
  const [remind, setRemind] = useState(isEnabled)
  const [denied, setDenied] = useState(false)
  useEffect(() => { if (data) sync(plan(data.rabbits, data.cages)) }, [data, remind, lang])
  if (!data) return <main><p>{t(error ?? 'load')}</p></main>
  const { cages, rabbits, money } = data
  const [, page, id] = hash.split('/')
  const rabbit = page === 'rabbit' ? rabbits.find(r => r.id === id) : undefined
  const cage = cages.find(c => c.id === (rabbit ? rabbit.cageId : page === 'cage' ? id : ''))
  const inCage = (cageId: string) => rabbits.filter(r => r.cageId === cageId && !r.exit)
  const close = () => setModal(null)
  const allBirths = rabbits.flatMap(births)
  const inBirths = (cageId: string) => allBirths.filter(b => b.cageId === cageId)
  const young = (cageId: string) => inBirths(cageId).reduce((n, b) => n + b.born - b.died, 0) - unnamedSold(money, cageId)
  const total = (cageId: string) => inCage(cageId).length + young(cageId)
  async function change(action: () => Promise<unknown>) {
    try { await action(); await reload(); setError(undefined) } catch { setError('chErr') }
  }
  async function save(store: 'cages' | 'rabbits', v: Cage | Rabbit) { await put(store, v); await reload(); close() }
  const details = (r: Rabbit): [string, string | number][] => [[t('tag'), r.tag], [t('sex'), t(r.sex)], [t('birth'), formatDate(r.birthDate)],
    ...(r.sex === 'Female' ? [[t('litters'), r.litters] as [string, number]] : []),
    [t('kits'), r.kits], [t('mating'), formatDate(r.lastMating)], [t('notes'), r.notes]]
  return <>
    <header className="top"><a className="brand" href="#/"><img src="./rabbit.svg" alt="" /><span>{t('app')}</span></a>
      <button className="gear" onClick={() => setModal('settings')}><span aria-hidden="true">🌐</span> {t('settings')}</button></header>
    <main className={(page === 'money' && id === 'sale') || (page === 'credits' && id === 'due') ? 'in' : (page === 'money' && id === 'expense') || (page === 'credits' && id === 'debt') ? 'out' : ''}>
      {error && <p className="error">{t(error)}</p>}
      {rabbit && cage ? <>
        <a href={`#/cage/${cage.id}`}>{t('backTo', cage.name)}</a>
        <section className="profile">
          <Photo r={rabbit} /><h1>{rabbit.name}</h1>
          <dl>{details(rabbit).map(([k, v]) => <div key={k}><dt>{k}</dt><dd><bdi>{v === '' ? t('none') : v}</bdi></dd></div>)}</dl>
          {rabbit.sex === 'Female' && !rabbit.exit && <label>{t('mating1')}<input type="date" max={new Date().toLocaleDateString('en-CA')} value={rabbit.lastMating}
            onChange={e => { const lastMating = e.target.value; if (lastMating) change(() => put('rabbits', { ...rabbit, lastMating })) }} /></label>}
          <Upcoming items={plan([rabbit], cages)} />
          <button className="primary" onClick={() => setModal('edit')}>{t('editR')}</button>
          {rabbit.exit ? null : cages.length > 1 ? <label>{t('move')}
            <select value="" onChange={e => { const cageId = e.target.value; change(() => put('rabbits', { ...rabbit, cageId })) }}>
              <option value="" disabled>{t('pickCage')}</option>
              {cages.filter(c => c.id !== cage.id).map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select></label> : <p>{t('need2')}</p>}
          <ExitControls key={rabbit.id + !!rabbit.exit} rabbit={rabbit} onSave={r => {
            const sale = money.find(m => m.rabbitIds.includes(rabbit.id))
            if (!r.exit && sale) { if (sale.kind === 'due') location.hash = '#/credits/due'; else if (sale.qty > 1) location.hash = '#/money/sale'; else change(() => saveMoney(undefined, sale, rabbits)) }
            else change(() => put('rabbits', r))
          }} />
          {rabbit.exit ? null : births(rabbit).length || rabbit.kits || rabbit.litters ? <p>{t('keepHist')}</p> : <button className="danger" onClick={() => setModal('delete')}>{t('del')}</button>}
        </section>
        {rabbit.sex === 'Female' && <BirthHistory key={rabbit.id} rabbit={rabbit} onSave={async r => { await put('rabbits', r); await reload() }} />}
      </> : page === 'money' ? <Finance key={id} view={id} money={cashOf(money)} cages={cages} rabbits={rabbits} young={young} reload={reload} /> : page === 'credits' ? <Credits key={id} view={id} money={money} cages={cages} rabbits={rabbits} young={young} reload={reload} /> : page === 'sec' ? <Section id={id} rabbits={rabbits} cages={cages} onAddMale={c => { setMaleCage(c); setModal('add') }} /> : cage ? <>
        <a href="#/">{t('backAll')}</a>
        <h1>{cage.name}</h1>{stats([[t('adults'), inCage(cage.id).length], [t('young'), young(cage.id)], [t('total'), total(cage.id)], [t('histBirths'), inBirths(cage.id).length]])}
        {inCage(cage.id).map(r => <a className="card" key={r.id} href={`#/rabbit/${r.id}`}>
          <Photo r={r} /><span><strong>{r.name}</strong><bdi>{t('idN', r.tag)}</bdi> · {t(r.sex)}</span><b>{t('open')}</b></a>)}
        <button className="primary" onClick={() => setModal('add')}>{t('addR')}</button>
      </> : <>
        <MoneyCards money={money} />
        <Tiles rabbits={rabbits} cages={cages} />
        <h1>{t('cages')}</h1>
        {!cages.length && <p>{t('noCages')}</p>}
        {cages.map(c => <a className="card cage" key={c.id} href={`#/cage/${c.id}`}>
          <span><strong>{c.name}</strong>{t('count', total(c.id))}</span><b>{t('open')}</b></a>)}
        <button className="primary" onClick={() => setModal('cage')}>{t('addCage')}</button>
      </>}
    </main>
    {modal === 'cage' && <Modal title={t('addCage')} onClose={close}><CageForm cages={cages} onSave={c => save('cages', c)} /></Modal>}
    {(modal === 'add' || modal === 'edit') && (cage || maleCage) && <Modal title={t(modal === 'add' ? 'addR' : 'editR')} onClose={close}>
      <RabbitForm initial={modal === 'edit' ? rabbit : undefined} male={page === 'sec'} cageId={cage?.id ?? maleCage} others={rabbits.filter(r => modal === 'add' || r.id !== rabbit?.id)} onSave={r => save('rabbits', r)} />
    </Modal>}
    {modal === 'delete' && rabbit && cage && <Modal title={t('delQ', rabbit.name)} onClose={close}>
      <p>{t('delText')}</p>
      <button className="danger" onClick={() => change(async () => { await remove('rabbits', rabbit.id); location.hash = `#/cage/${cage.id}` })}>{t('yes')}</button>
      <button className="primary" onClick={close}>{t('keep')}</button>
    </Modal>}
    {modal === 'settings' && <Modal title={t('settings')} onClose={close}>
      <label className="toggle"><input type="checkbox" checked={remind} onChange={async e => {
        const on = e.target.checked, ok = await setEnabled(on); setDenied(!ok); if (ok) setRemind(on) }} />🔔 {t('rToggle')}</label>
      {denied && <p className="error">{t('rDenied')}</p>}
      {!native && <p>{t('rWeb')}</p>}
      <h3>{t('themeT')}</h3>
      <div className="langs">{(['light', 'dark'] as const).map(m =>
        <button key={m} data-set={m} aria-pressed={theme === m} onClick={() => { setMode(m); setTheme(m) }}>{m === 'light' ? '☀️' : '🌙'} {t(m === 'light' ? 'modeLight' : 'modeDark')}</button>)}</div>
      <h3>🌐 {t('lang')}</h3>
      <div className="langs">{(Object.keys(dicts) as Lang[]).map(l =>
        <button key={l} lang={l} aria-pressed={l === lang} onClick={() => { setLang(l); setCurrent(l) }}>{names[l]}</button>)}</div>
    </Modal>}
  </>
}
