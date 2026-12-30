export type Mode = 'light' | 'dark'
// Saved choice first; on the very first launch follow the device
function initial(): Mode {
  try { const s = localStorage.getItem('mode'); if (s === 'light' || s === 'dark') return s } catch { /* storage blocked */ }
  return matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}
export let mode: Mode = initial()
document.documentElement.dataset.mode = mode
export function setMode(m: Mode) {
  mode = m
  document.documentElement.dataset.mode = m
  try { localStorage.setItem('mode', m) } catch { /* lasts for this visit */ }
}
