import { FormEvent, ReactNode, useState } from 'react'
import { Key, t } from './i18n'
import { Cage, Rabbit, newId } from './db'
export const Modal = ({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) => (
  <div className="overlay"><div className="modal" role="dialog" aria-modal="true" aria-label={title}>
    <header><h2>{title}</h2><button type="button" onClick={onClose}>{t('close')}</button></header>{children}
  </div></div>
)
export function CageForm({ cages, onSave }: { cages: Cage[]; onSave: (c: Cage) => Promise<void> }) {
  const [name, setName] = useState('')
  const [error, setError] = useState<Key>()
  async function submit(e: FormEvent) {
    e.preventDefault()
    const n = name.trim()
    if (!n) return setError('needCage')
    if (cages.some(c => c.name.toLowerCase() === n.toLowerCase())) return setError('dupCage')
    try { await onSave({ id: newId(), name: n, createdAt: Date.now() }) } catch { setError('svErr') }
  }
  return <form onSubmit={submit}>
    <label>{t('cageName')}<input autoFocus value={name} onChange={e => setName(e.target.value)} maxLength={40} /></label>
    {error && <p className="error">{t(error)}</p>}
    <button className="primary">{t('saveCage')}</button>
  </form>
}
// Shrinks photos so they do not fill the phone's storage
async function shrink(file: File) {
  const img = await createImageBitmap(file)
  const scale = Math.min(1, 800 / Math.max(img.width, img.height))
  const c = document.createElement('canvas')
  c.width = img.width * scale; c.height = img.height * scale
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height)
  return c.toDataURL('image/jpeg', 0.8)
}
export function RabbitForm({ initial, male, cageId, others, onSave }: { initial?: Rabbit; male?: boolean; cageId: string; others: Rabbit[]; onSave: (r: Rabbit) => Promise<void> }) {
  const [r, setR] = useState<Rabbit>(initial ?? { id: newId(), cageId, name: '', tag: '', sex: male ? 'Male' : 'Female', birthDate: '', litters: 0, kits: 0, lastMating: '', notes: '', photo: '', createdAt: Date.now() })
  const [error, setError] = useState<Key>()
  const [busy, setBusy] = useState(false)
  const set = (p: Partial<Rabbit>) => setR(old => ({ ...old, ...p }))
  const today = new Date().toLocaleDateString('en-CA')
  async function pickPhoto(file?: File) {
    if (!file) return
    setBusy(true)
    try { set({ photo: await shrink(file) }); setError(undefined) } catch { setError('badPhoto') }
    setBusy(false)
  }
  async function submit(e: FormEvent) {
    e.preventDefault()
    const clean = { ...r, name: r.name.trim(), tag: r.tag.trim(), litters: r.sex === 'Male' ? 0 : r.litters }
    if (!clean.name || !clean.tag) return setError('need')
    if (others.some(o => o.tag.toLowerCase() === clean.tag.toLowerCase())) return setError('dupTag')
    setBusy(true)
    try { await onSave(clean) } catch { setError('svErr'); setBusy(false) }
  }
  const count = (label: string, key: 'litters' | 'kits') =>
    <label>{label}<input type="number" min="0" inputMode="numeric" placeholder="0" value={r[key] || ''} onChange={e => set({ [key]: Number(e.target.value) })} /></label>
  const date = (label: string, key: 'birthDate' | 'lastMating') =>
    <label>{label}<input type="date" max={today} value={r[key]} onChange={e => set({ [key]: e.target.value })} /></label>
  return <form onSubmit={submit}>
    <label>{t('name')}<input autoFocus value={r.name} onChange={e => set({ name: e.target.value })} /></label>
    <label>{t('tag')}<input value={r.tag} onChange={e => set({ tag: e.target.value })} /></label>
    <label>{t('sex')}<select disabled={!!r.births?.length} value={r.sex} onChange={e => set({ sex: e.target.value as Rabbit['sex'] })}><option value="Female">{t('Female')}</option><option value="Male">{t('Male')}</option></select></label>
    {date(t('birth'), 'birthDate')}
    {r.sex === 'Female' && count(t('litters'), 'litters')}
    {count(t('kits'), 'kits')}
    {date(t('mating'), 'lastMating')}
    <label>{t('notes')}<textarea rows={3} value={r.notes} onChange={e => set({ notes: e.target.value })} /></label>
    <label className="file">{t('photo')}<span>{t('pick')}</span><input type="file" accept="image/*" onChange={e => pickPhoto(e.target.files?.[0])} /></label>
    {r.photo && <div className="preview"><img src={r.photo} alt="" /><button type="button" onClick={() => set({ photo: '' })}>{t('unpick')}</button></div>}
    {error && <p className="error">{t(error)}</p>}
    <button className="primary" disabled={busy}>{t('saveR')}</button>
  </form>
}
