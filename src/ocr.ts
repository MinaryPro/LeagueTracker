import { createWorker } from 'tesseract.js'
export async function readImage(src: string) {
  const root = new URL('./ocr/', document.baseURI).href
  const worker = await createWorker('eng', 1, {
    workerPath: root + 'worker.min.js',
    corePath: root + 'tesseract-core-lstm.wasm.js',
    langPath: root,
  })
  try {
    return (await worker.recognize(src)).data.text
  } finally {
    await worker.terminate()
  }
}
