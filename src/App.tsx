import { useEffect, useRef, useState, type CSSProperties } from 'react'
import './App.css'

function findCheckerboardShades(
  image: ImageData,
  width: number,
  height: number,
  intensity: number,
): [number, number] | null {
  const stride = Math.max(1, Math.ceil(Math.max(width, height) / 6000))
  const bins = new Map<number, number>()
  let edgeSamples = 0

  const sample = (x: number, y: number) => {
    edgeSamples++
    const i = (y * width + x) * 4
    const r = image.data[i]
    const g = image.data[i + 1]
    const b = image.data[i + 2]
    const gray = (r + g + b) / 3
    if (gray < 140 || Math.max(r, g, b) - Math.min(r, g, b) > 22) return
    const bin = Math.round(gray / 8)
    bins.set(bin, (bins.get(bin) ?? 0) + 1)
  }

  for (let x = 0; x < width; x += stride) {
    sample(x, 0)
    if (height > 1) sample(x, height - 1)
  }
  for (let y = stride; y < height - 1; y += stride) {
    sample(0, y)
    if (width > 1) sample(width - 1, y)
  }

  const candidates = [...bins]
    .filter(([, count]) => count >= edgeSamples * 0.08)
    .map(([bin]) => bin * 8)
    .sort((a, b) => b - a)
  let shades: [number, number] | null = null

  for (const light of candidates) {
    const dark = candidates.find((shade) => light - shade >= 14 && light - shade <= 100)
    if (dark !== undefined) {
      shades = [light, dark]
      break
    }
  }
  if (!shades) return null

  const alternates = (horizontal: boolean, edge: number) => {
    let matched = 0
    let changes = 0
    let previous = -1
    const length = horizontal ? width : height

    for (let point = 0; point < length; point += stride) {
      const x = horizontal ? point : edge
      const y = horizontal ? edge : point
      const i = (y * width + x) * 4
      const r = image.data[i]
      const g = image.data[i + 1]
      const b = image.data[i + 2]
      const gray = (r + g + b) / 3
      const shade = Math.abs(gray - shades![0]) < Math.abs(gray - shades![1]) ? 0 : 1
      if (
        Math.max(r, g, b) - Math.min(r, g, b) > 26 ||
        Math.abs(gray - shades[shade]) > 4 + intensity * 0.12
      ) {
        previous = -1
        continue
      }
      matched++
      if (previous !== -1 && shade !== previous) changes++
      previous = shade
    }

    return matched / Math.ceil(length / stride) >= 0.65 && changes >= 3
  }

  const edges = [
    alternates(true, 0),
    alternates(true, height - 1),
    alternates(false, 0),
    alternates(false, width - 1),
  ]
  return edges.filter(Boolean).length >= 2 ? shades : null
}

function App() {
  const [file, setFile] = useState<File | null>(null)
  const [sourceUrl, setSourceUrl] = useState('')
  const [resultUrl, setResultUrl] = useState('')
  const [intensity, setIntensity] = useState(50)
  const [isDragging, setIsDragging] = useState(false)
  const [isProcessing, setIsProcessing] = useState(false)
  const [error, setError] = useState('')
  const sourceUrlRef = useRef('')

  useEffect(() => () => {
    if (sourceUrlRef.current) URL.revokeObjectURL(sourceUrlRef.current)
  }, [])

  useEffect(() => {
    if (!sourceUrl) return
    let cancelled = false
    let outputUrl = ''
    const image = new Image()

    image.onload = () => {
      try {
        const canvas = document.createElement('canvas')
        canvas.width = image.naturalWidth
        canvas.height = image.naturalHeight
        const context = canvas.getContext('2d', { willReadFrequently: true })
        if (!context) throw new Error('No se pudo procesar la imagen.')

        context.drawImage(image, 0, 0)
        const pixels = context.getImageData(0, 0, canvas.width, canvas.height)
        const tolerance = 8 + intensity * 0.82
        const checker = findCheckerboardShades(pixels, canvas.width, canvas.height, intensity)
        const checkerTolerance = 4 + intensity * 0.12

        for (let i = 0; i < pixels.data.length; i += 4) {
          const r = pixels.data[i]
          const g = pixels.data[i + 1]
          const b = pixels.data[i + 2]
          const gray = (r + g + b) / 3
          const chroma = Math.max(r, g, b) - Math.min(r, g, b)
          const distance = Math.max(255 - r, 255 - g, 255 - b)
          const fade = tolerance * 0.48
          let alpha = Math.min(1, Math.max(0, (distance - fade) / (tolerance - fade)))

          if (checker && chroma <= 26) {
            const shadeDistance = Math.min(Math.abs(gray - checker[0]), Math.abs(gray - checker[1]))
            alpha = Math.min(alpha, Math.min(1, Math.max(0, (shadeDistance - checkerTolerance * 0.6) / (checkerTolerance * 0.4))))
          }
          pixels.data[i + 3] = Math.round(pixels.data[i + 3] * alpha)
        }

        context.putImageData(pixels, 0, 0)
        canvas.toBlob((blob) => {
          if (cancelled) return
          if (!blob) {
            setError('No se pudo guardar la imagen procesada.')
            setIsProcessing(false)
            return
          }
          outputUrl = URL.createObjectURL(blob)
          setResultUrl(outputUrl)
          setIsProcessing(false)
        }, 'image/png')
      } catch {
        if (!cancelled) {
          setError('No se pudo procesar esta imagen.')
          setIsProcessing(false)
        }
      }
    }
    image.onerror = () => {
      if (!cancelled) {
        setError('No se pudo abrir esta imagen.')
        setIsProcessing(false)
      }
    }
    image.src = sourceUrl

    return () => {
      cancelled = true
      if (outputUrl) URL.revokeObjectURL(outputUrl)
    }
  }, [sourceUrl, intensity])

  const selectFile = (file?: File) => {
    if (!file) return
    if (!file.type.startsWith('image/')) {
      setError('Elige un archivo de imagen.')
      return
    }
    if (file.size > 20 * 1024 * 1024) {
      setError('La imagen supera el límite de 20 MB.')
      return
    }
    if (sourceUrlRef.current) URL.revokeObjectURL(sourceUrlRef.current)
    sourceUrlRef.current = URL.createObjectURL(file)
    setFile(file)
    setSourceUrl(sourceUrlRef.current)
    setResultUrl('')
    setError('')
    setIsProcessing(true)
  }

  const download = () => {
    if (!resultUrl || !file) return
    const link = document.createElement('a')
    link.href = resultUrl
    link.download = `${file.name.replace(/\.[^.]+$/, '') || 'imagen'}-sin-fondo.png`
    link.click()
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <a className="brand" href="/" aria-label="Blanco fuera, inicio">blanco<span>fuera</span></a>
      </header>

      <main className="main-content">
        <section className="intro" aria-labelledby="page-title">
          <h1 className="visually-hidden" id="page-title">Eliminador de fondos blancos</h1>
        </section>

        <section className="editor" aria-label="Editor de fondo">
          <aside className="controls">
            <h2>Subir imagen</h2>
            <label
              className={`upload-zone${isDragging ? ' is-dragging' : ''}`}
              htmlFor="image-upload"
              onDragOver={(event) => {
                event.preventDefault()
                setIsDragging(true)
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={(event) => {
                event.preventDefault()
                setIsDragging(false)
                selectFile(event.dataTransfer.files[0])
              }}
            >
              <strong>{file ? 'Cambiar imagen' : 'Arrastra la imagen aquí'}</strong>
              <span>o explora tus archivos</span>
              <small>PNG, JPG o WebP · máx. 20 MB</small>
            </label>
            <input
              className="visually-hidden"
              id="image-upload"
              type="file"
              accept="image/*"
              onChange={(event) => {
                selectFile(event.target.files?.[0])
                event.target.value = ''
              }}
            />
            {file && <p className="filename">{file.name}</p>}

            <h2>Intensidad <output>{intensity}%</output></h2>
            <label className="range-labels" htmlFor="intensity"><span>Suave</span><span>Fuerte</span></label>
            <input
              className="intensity"
              id="intensity"
              type="range"
              min="1"
              max="100"
              value={intensity}
              disabled={!file}
              style={{ '--progress': `${intensity}%` } as CSSProperties}
              onChange={(event) => {
                setResultUrl('')
                setIsProcessing(true)
                setIntensity(Number(event.target.value))
              }}
              aria-label="Intensidad de eliminación"
            />
            <p className="hint">Quita cuadros falsos y tonos blancos cercanos.</p>
            <button className="download" type="button" disabled={!resultUrl} onClick={download}>
              {isProcessing ? 'Procesando…' : 'Descargar PNG'}
            </button>
            {error && <p className="error" role="alert">{error}</p>}
          </aside>

          <section className="preview" aria-label="Vista previa">
            <h2>Vista previa</h2>
            <div className="preview-stage">
              {resultUrl ? (
                <img src={resultUrl} alt="Imagen sin fondo" />
              ) : sourceUrl ? (
                <img className="processing-image" src={sourceUrl} alt="Imagen original" />
              ) : (
                <p>Selecciona o arrastra una imagen</p>
              )}
              {isProcessing && file && <span className="processing">Procesando imagen…</span>}
            </div>
          </section>
        </section>
      </main>
      <footer className="footer">miaumiau</footer>
    </div>
  )
}

export default App
