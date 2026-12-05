import { Capacitor } from '@capacitor/core'

/**
 * Save a text file for the user. In the browser it downloads; in the Android app
 * (where a WebView cannot download blobs) the file is written to the app cache and
 * the system share sheet opens, so it can go to Files, Drive, Telegram, e-mail…
 */
export async function saveTextFile(filename: string, content: string, mime: string): Promise<void> {
  if (Capacitor.isNativePlatform()) {
    const [{ Filesystem, Directory, Encoding }, { Share }] = await Promise.all([import('@capacitor/filesystem'), import('@capacitor/share')])
    const res = await Filesystem.writeFile({ path: filename, data: content, directory: Directory.Cache, encoding: Encoding.UTF8 })
    await Share.share({ title: filename, url: res.uri, dialogTitle: filename })
    return
  }
  const blob = new Blob([content], { type: mime })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
