import { Capacitor } from '@capacitor/core'
import { App } from '@capacitor/app'

if (Capacitor.isNativePlatform()) {
  App.addListener('backButton', ({ canGoBack }) => {
    const close = document.querySelector<HTMLButtonElement>('.modal header button')
    if (close) return close.click()
    if (['', '#', '#/'].includes(location.hash)) return void App.exitApp()
    if (canGoBack) history.back()
    else location.hash = '#/'
  })
}
