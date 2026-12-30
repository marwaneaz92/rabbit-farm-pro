import { Capacitor } from '@capacitor/core'
import { LocalNotifications } from '@capacitor/local-notifications'
import { Cage, Rabbit } from './db'
import { t, formatDate } from './i18n'
export const PREGNANCY_DAYS = 31, NOTICE_DAYS = 3
export const native = Capacitor.isNativePlatform()
const addDays = (d: string, n: number) => new Date(Date.parse(d + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10)
const hash = (s: string) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 7) & 0x7fffffff
const read = (k: string) => { try { return localStorage.getItem(k) } catch { return null } }
const write = (k: string, v: string) => { try { localStorage.setItem(k, v) } catch { /* blocked */ } }
export const isEnabled = () => read('remind') === 'on'

// One reminder per female, derived from the saved mating date. A later birth record closes it.
// Awaiting birth: alive female, mated, no later birth. Dropped 14 days after the due date.
export function pregnancies(rabbits: Rabbit[], cages: Cage[]) {
  const today = new Date().toLocaleDateString('en-CA')
  return rabbits.filter(r => r.sex === 'Female' && !r.exit && r.lastMating && !r.births?.some(b => b.date > r.lastMating))
    .map(r => {
      const due = addDays(r.lastMating, PREGNANCY_DAYS)
      return { r, due, left: Math.round((Date.parse(due) - Date.parse(today)) / 864e5), on: addDays(due, -NOTICE_DAYS), cage: cages.find(c => c.id === r.cageId)?.name ?? '' }
    }).filter(p => p.left >= -14).sort((a, b) => a.due.localeCompare(b.due))
}
export const plan = (rabbits: Rabbit[], cages: Cage[]) => pregnancies(rabbits, cages).filter(p => p.left >= 0)
type Item = ReturnType<typeof plan>[number]
const text = (p: Item, late: boolean) =>
  `${t('rFemale')}: ${p.r.name}\n${t('rCage')}: ${p.cage}\n${late ? `${t('rExpected')}: ${formatDate(p.due)}` : t('rIn3')}\n${t('rPrep')}`

let queue: Promise<unknown> = Promise.resolve()
// Replaces all scheduled notifications, so edits never leave old or duplicate ones
export function sync(items: Item[]) {
  if (!native) return
  queue = queue.then(async () => {
    const { notifications } = await LocalNotifications.getPending()
    if (notifications.length) await LocalNotifications.cancel({ notifications })
    if (!isEnabled()) return
    await LocalNotifications.createChannel({ id: 'births', name: t('rToggle'), importance: 5 })
    const now = Date.now()
    const list = items.flatMap(p => {
      let at = new Date(p.on + 'T09:00:00').getTime()
      const late = at <= now
      if (late) { // recorded late: alert once, a minute from now
        const key = `late:${p.r.id}:${p.r.lastMating}`
        at = Number(read(key)) || now + 60000
        write(key, String(at))
      }
      if (at <= now) return []
      const body = text(p, late)
      return [{ id: hash(p.r.id), channelId: 'births', title: '⚠️ ' + t('rTitle'), body, largeBody: body, schedule: { at: new Date(at), allowWhileIdle: true } }]
    })
    if (list.length) await LocalNotifications.schedule({ notifications: list })
  }).catch(e => console.error('Reminder scheduling failed', e))
}
export async function setEnabled(on: boolean) {
  if (on && native && (await LocalNotifications.requestPermissions()).display !== 'granted') return false
  write('remind', on ? 'on' : 'off')
  return true
}
const calendar = (p: Item) => {
  const day = p.on.replace(/-/g, '')
  return 'https://calendar.google.com/calendar/render?' + new URLSearchParams({ action: 'TEMPLATE', text: `${t('rTitle')}: ${p.r.name}`, details: text(p, true), dates: `${day}T090000/${day}T093000` })
}
export const Upcoming = ({ items }: { items: Item[] }) => !items.length ? null : <section className="profile">
  <h2>🔔 {t('rList')}</h2>
  {items.map(p => <article key={p.r.id}>
    <h3><a href={`#/rabbit/${p.r.id}`}><bdi>{p.r.name}</bdi></a> · <bdi>{p.cage}</bdi></h3>
    <p>{t('rExpected')}: {formatDate(p.due)}<br />{t('rOn')}: {formatDate(p.on)}</p>
    {!native && <a href={calendar(p)} target="_blank" rel="noreferrer">{t('gcal')}</a>}
  </article>)}
</section>
