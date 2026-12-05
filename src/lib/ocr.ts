/**
 * Text recognition for screenshots, in the browser (tesseract.js, loaded only when used).
 * Languages: English + Swedish (å ä ö) + Ukrainian. The image never leaves the device;
 * the engine and the language data are served by this site (public/ocr) and cached by the browser.
 */
export async function recognizeImage(file: Blob, onProgress?: (p: number) => void): Promise<string> {
  const { createWorker } = await import('tesseract.js')
  const base = `${import.meta.env.BASE_URL}ocr/`
  const worker = await createWorker(['eng', 'swe', 'ukr'], 1, {
    workerPath: `${base}worker.min.js`,
    corePath: `${base}core`,
    langPath: `${base}lang`,
    workerBlobURL: false,
    logger: (m: { status: string; progress: number }) => {
      if (m.status === 'recognizing text') onProgress?.(m.progress)
    },
  })
  try {
    const { data } = await worker.recognize(file)
    return data.text
  } finally {
    await worker.terminate()
  }
}
