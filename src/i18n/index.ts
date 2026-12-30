import en from './en'
import ar from './ar'
import fr from './fr'
import es from './es'
import de from './de'
import pt from './pt'
import tr from './tr'
import zh from './zh'
import hi from './hi'
import ru from './ru'
export type Dict = typeof en
export type Key = keyof Dict
export const dicts = { ar, en, fr, es, de, pt, tr, zh, hi, ru }
export type Lang = keyof typeof dicts
export const names: Record<Lang, string> = { ar: 'العربية', en: 'English', fr: 'Français', es: 'Español', de: 'Deutsch', pt: 'Português', tr: 'Türkçe', zh: '简体中文', hi: 'हिन्दी', ru: 'Русский' }
const supported = (c: string): c is Lang => c in dicts
function initial(): Lang {
  try { const s = localStorage.getItem('lang'); if (s && supported(s)) return s } catch { /* storage blocked */ }
  for (const tag of navigator.languages) {
    const c = tag.toLowerCase().split('-')[0]
    // Traditional Chinese readers are not given Simplified automatically
    if (supported(c) && !/^zh-(tw|hk|mo|hant)/i.test(tag)) return c
  }
  return 'en'
}
export let lang: Lang = initial()
function apply() {
  document.documentElement.lang = lang === 'zh' ? 'zh-CN' : lang
  document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr'
  document.title = dicts[lang].app
}
apply()
export function setLang(l: Lang) {
  lang = l
  try { localStorage.setItem('lang', l) } catch { /* choice lasts for this visit */ }
  apply()
}
export const t = (k: Key, x: string | number = '') => dicts[lang][k].replace('{x}', () => String(x))
export const formatDate = (d: string) => d && new Intl.DateTimeFormat(lang === 'ar' ? 'ar-MA' : lang, { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(d))
