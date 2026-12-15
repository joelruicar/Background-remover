import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import './App.css'
import { EditHistory } from './editHistory'
import { removeWhiteBackground } from './removeBackground'

type BrushMode = 'remove' | 'restore'

type BrushPoint = {
  stageX: number
  stageY: number
  imageX: number
  imageY: number
  scale: number
}

type SourceImage = {
  width: number
  height: number
  alpha: Uint8Array
}

function getContainedImageLayout(
  stageWidth: number,
  stageHeight: number,
  imageWidth: number,
  imageHeight: number,
) {
  const scale = Math.min(stageWidth / imageWidth, stageHeight / imageHeight)
  const width = imageWidth * scale
  const height = imageHeight * scale
  return {
    left: (stageWidth - width) / 2,
    top: (stageHeight - height) / 2,
    width,
    height,
    scale,
  }
}

function App() {
  const [file, setFile] = useState<File | null>(null)
  const [sourceUrl, setSourceUrl] = useState('')
  const [intensity, setIntensity] = useState(50)
  const [brushMode, setBrushMode] = useState<BrushMode>('remove')
  const [brushSize, setBrushSize] = useState(24)
  const [isDragging, setIsDragging] = useState(false)
  const [isProcessing, setIsProcessing] = useState(false)
  const [maskReady, setMaskReady] = useState(false)
  const [canUndo, setCanUndo] = useState(false)
  const [canRedo, setCanRedo] = useState(false)
  const [error, setError] = useState('')
  const [editHistory] = useState(() => new EditHistory())
  const sourceImageRef = useRef<SourceImage | null>(null)
  const resultPixelsRef = useRef<ImageData | null>(null)
  const stageRef = useRef<HTMLDivElement | null>(null)
  const overlayCanvasRef = useRef<HTMLCanvasElement | null>(null)
  const paintingRef = useRef<{ pointerId: number; point: BrushPoint } | null>(null)

  useEffect(() => {
    if (!sourceUrl) return
    return () => URL.revokeObjectURL(sourceUrl)
  }, [sourceUrl])

  const drawMaskOverlay = useCallback(() => {
    const source = sourceImageRef.current
    const result = resultPixelsRef.current
    const stage = stageRef.current
    const canvas = overlayCanvasRef.current
    if (!source || !result || !stage || !canvas) return

    const stageWidth = stage.clientWidth
    const stageHeight = stage.clientHeight
    if (!stageWidth || !stageHeight) return

    const ratio = window.devicePixelRatio || 1
    canvas.width = Math.round(stageWidth * ratio)
    canvas.height = Math.round(stageHeight * ratio)
    const context = canvas.getContext('2d')
    if (!context) return

    const imageLayout = getContainedImageLayout(stageWidth, stageHeight, source.width, source.height)
    const overlay = context.createImageData(canvas.width, canvas.height)

    for (let y = 0; y < canvas.height; y++) {
      const imageY = Math.floor((y / ratio - imageLayout.top) / imageLayout.scale)
      if (imageY < 0 || imageY >= source.height) continue
      for (let x = 0; x < canvas.width; x++) {
        const imageX = Math.floor((x / ratio - imageLayout.left) / imageLayout.scale)
        if (imageX < 0 || imageX >= source.width) continue
        const pixel = imageY * source.width + imageX
        const sourceAlpha = source.alpha[pixel]
        if (!sourceAlpha) continue
        const removed = sourceAlpha - result.data[pixel * 4 + 3]
        if (removed <= 0) continue
        const index = (y * canvas.width + x) * 4
        overlay.data[index] = 28
        overlay.data[index + 1] = 132
        overlay.data[index + 2] = 255
        overlay.data[index + 3] = Math.round((removed / sourceAlpha) * 145)
      }
    }

    context.putImageData(overlay, 0, 0)
  }, [])

  useEffect(() => {
    if (!maskReady || !stageRef.current) return
    const observer = new ResizeObserver(drawMaskOverlay)
    observer.observe(stageRef.current)
    drawMaskOverlay()
    return () => observer.disconnect()
  }, [drawMaskOverlay, maskReady])

  useEffect(() => {
    if (!sourceUrl) return
    let cancelled = false
    const image = new Image()

    image.onload = () => {
      try {
        const canvas = document.createElement('canvas')
        canvas.width = image.naturalWidth
        canvas.height = image.naturalHeight
        const context = canvas.getContext('2d', { willReadFrequently: true })
        if (!context) throw new Error('No se pudo procesar la imagen.')

        context.drawImage(image, 0, 0)
        const sourcePixels = context.getImageData(0, 0, canvas.width, canvas.height)
        const resultPixels = new ImageData(
          sourcePixels.data.slice(),
          canvas.width,
          canvas.height,
        )
        removeWhiteBackground(resultPixels.data, canvas.width, canvas.height, intensity)
        const sourceAlpha = new Uint8Array(canvas.width * canvas.height)
        for (let pixel = 0; pixel < sourceAlpha.length; pixel++) {
          sourceAlpha[pixel] = sourcePixels.data[pixel * 4 + 3]
        }

        if (cancelled) return
        sourceImageRef.current = { width: canvas.width, height: canvas.height, alpha: sourceAlpha }
        resultPixelsRef.current = resultPixels
        editHistory.clear()
        setCanUndo(false)
        setCanRedo(false)
        drawMaskOverlay()
        setMaskReady(true)
        setIsProcessing(false)
        setError('')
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
    }
  }, [drawMaskOverlay, editHistory, intensity, sourceUrl])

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
    setFile(file)
    setSourceUrl(URL.createObjectURL(file))
    editHistory.clear()
    setCanUndo(false)
    setCanRedo(false)
    sourceImageRef.current = null
    resultPixelsRef.current = null
    setMaskReady(false)
    setIsProcessing(true)
    setError('')
  }

  const download = () => {
    const pixels = resultPixelsRef.current
    if (!pixels || !file) return
    const canvas = document.createElement('canvas')
    canvas.width = pixels.width
    canvas.height = pixels.height
    const context = canvas.getContext('2d')
    if (!context) {
      setError('No se pudo preparar la descarga.')
      return
    }
    context.putImageData(pixels, 0, 0)
    canvas.toBlob((blob) => {
      if (!blob) {
        setError('No se pudo guardar la imagen procesada.')
        return
      }
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `${file.name.replace(/\.[^.]+$/, '') || 'imagen'}-sin-fondo.png`
      link.click()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    }, 'image/png')
  }

  const getBrushPoint = (event: ReactPointerEvent<HTMLCanvasElement>, clamp: boolean) => {
    const source = sourceImageRef.current
    const canvas = overlayCanvasRef.current
    if (!source || !canvas) return null

    const bounds = canvas.getBoundingClientRect()
    const imageLayout = getContainedImageLayout(bounds.width, bounds.height, source.width, source.height)
    const stageX = event.clientX - bounds.left
    const stageY = event.clientY - bounds.top
    const inside =
      stageX >= imageLayout.left &&
      stageX <= imageLayout.left + imageLayout.width &&
      stageY >= imageLayout.top &&
      stageY <= imageLayout.top + imageLayout.height
    if (!inside && !clamp) return null

    const boundedX = Math.max(imageLayout.left, Math.min(imageLayout.left + imageLayout.width, stageX))
    const boundedY = Math.max(imageLayout.top, Math.min(imageLayout.top + imageLayout.height, stageY))
    return {
      stageX: boundedX,
      stageY: boundedY,
      imageX: (boundedX - imageLayout.left) / imageLayout.scale,
      imageY: (boundedY - imageLayout.top) / imageLayout.scale,
      scale: imageLayout.scale,
    }
  }

  const applyBrush = (from: BrushPoint, to: BrushPoint, mode: BrushMode) => {
    const source = sourceImageRef.current
    const result = resultPixelsRef.current
    if (!source || !result) return

    const radius = brushSize / (2 * to.scale)
    const left = Math.max(0, Math.floor(Math.min(from.imageX, to.imageX) - radius))
    const right = Math.min(source.width - 1, Math.ceil(Math.max(from.imageX, to.imageX) + radius))
    const top = Math.max(0, Math.floor(Math.min(from.imageY, to.imageY) - radius))
    const bottom = Math.min(source.height - 1, Math.ceil(Math.max(from.imageY, to.imageY) + radius))
    const dx = to.imageX - from.imageX
    const dy = to.imageY - from.imageY
    const lengthSquared = dx * dx + dy * dy

    for (let y = top; y <= bottom; y++) {
      for (let x = left; x <= right; x++) {
        const along = lengthSquared
          ? Math.max(0, Math.min(1, ((x - from.imageX) * dx + (y - from.imageY) * dy) / lengthSquared))
          : 0
        const distanceX = x - (from.imageX + along * dx)
        const distanceY = y - (from.imageY + along * dy)
        if (distanceX * distanceX + distanceY * distanceY > radius * radius) continue
        const pixel = y * source.width + x
        const alpha = mode === 'remove' ? 0 : source.alpha[pixel]
        editHistory.recordPixel(pixel, alpha, result.data)
      }
    }
  }

  const drawBrush = (from: BrushPoint, to: BrushPoint, mode: BrushMode, dot = false) => {
    const canvas = overlayCanvasRef.current
    const stage = stageRef.current
    const context = canvas?.getContext('2d')
    if (!canvas || !stage || !context) return

    const ratio = canvas.width / stage.clientWidth
    context.save()
    context.setTransform(ratio, 0, 0, ratio, 0, 0)
    context.globalCompositeOperation = mode === 'remove' ? 'source-over' : 'destination-out'
    context.lineWidth = brushSize
    context.lineCap = 'round'
    context.lineJoin = 'round'
    const color = mode === 'remove' ? 'rgba(28, 132, 255, 0.58)' : 'rgba(0, 0, 0, 1)'
    context.strokeStyle = color
    context.fillStyle = color
    if (dot) {
      context.beginPath()
      context.arc(to.stageX, to.stageY, brushSize / 2, 0, Math.PI * 2)
      context.fill()
    } else {
      context.beginPath()
      context.moveTo(from.stageX, from.stageY)
      context.lineTo(to.stageX, to.stageY)
      context.stroke()
    }
    context.restore()
  }

  const startPainting = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (!maskReady) return
    const point = getBrushPoint(event, false)
    if (!point) return
    event.currentTarget.setPointerCapture(event.pointerId)
    editHistory.beginStroke()
    paintingRef.current = { pointerId: event.pointerId, point }
    applyBrush(point, point, brushMode)
    drawBrush(point, point, brushMode, true)
  }

  const continuePainting = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    const painting = paintingRef.current
    if (!painting || painting.pointerId !== event.pointerId) return
    const point = getBrushPoint(event, true)
    if (!point) return
    applyBrush(painting.point, point, brushMode)
    drawBrush(painting.point, point, brushMode)
    paintingRef.current = { pointerId: event.pointerId, point }
  }

  const stopPainting = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (paintingRef.current?.pointerId !== event.pointerId) return
    paintingRef.current = null
    const result = resultPixelsRef.current
    if (result) editHistory.commitStroke(result.data)
    setCanUndo(editHistory.canUndo)
    setCanRedo(editHistory.canRedo)
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }
  }

  const undo = useCallback(() => {
    const result = resultPixelsRef.current
    if (!result || paintingRef.current || !editHistory.undo(result.data)) return
    drawMaskOverlay()
    setCanUndo(editHistory.canUndo)
    setCanRedo(editHistory.canRedo)
  }, [drawMaskOverlay, editHistory])

  const redo = useCallback(() => {
    const result = resultPixelsRef.current
    if (!result || paintingRef.current || !editHistory.redo(result.data)) return
    drawMaskOverlay()
    setCanUndo(editHistory.canUndo)
    setCanRedo(editHistory.canRedo)
  }, [drawMaskOverlay, editHistory])

  useEffect(() => {
    if (!maskReady) return

    const handleKeyDown = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey) return
      const target = event.target
      if (
        target instanceof HTMLElement &&
        (target.isContentEditable || target.matches('input, textarea, select'))
      ) {
        return
      }

      const key = event.key.toLowerCase()
      if (key === 'z') {
        event.preventDefault()
        if (event.shiftKey) redo()
        else undo()
      } else if (key === 'y' || (key === 'v' && !event.shiftKey)) {
        event.preventDefault()
        redo()
      }
    }

    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [maskReady, redo, undo])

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
              onChange={(event) => {
                setIsProcessing(true)
                setMaskReady(false)
                setIntensity(Number(event.target.value))
              }}
              aria-label="Intensidad de eliminación"
            />
            <p className="hint">Azul = se eliminará. Pinta para quitar o conservar zonas.</p>

            <h2 className="brush-title">Perfilar con pincel</h2>
            <div className="history-controls" role="group" aria-label="Historial de cambios">
              <button type="button" disabled={!canUndo || !maskReady} onClick={undo} aria-label="Deshacer (Ctrl+Z)">
                Deshacer
              </button>
              <button type="button" disabled={!canRedo || !maskReady} onClick={redo} aria-label="Rehacer (Ctrl+Y, Ctrl+Shift+Z o Ctrl+V)">
                Rehacer
              </button>
            </div>
            <div className="brush-modes" role="group" aria-label="Modo del pincel">
              <button
                type="button"
                aria-pressed={brushMode === 'remove'}
                disabled={!maskReady}
                onClick={() => setBrushMode('remove')}
              >
                Quitar
              </button>
              <button
                type="button"
                aria-pressed={brushMode === 'restore'}
                disabled={!maskReady}
                onClick={() => setBrushMode('restore')}
              >
                Conservar
              </button>
            </div>
            <label className="brush-size-label" htmlFor="brush-size">
              Tamaño del pincel <output>{brushSize}px</output>
            </label>
            <input
              className="intensity"
              id="brush-size"
              type="range"
              min="6"
              max="60"
              value={brushSize}
              disabled={!maskReady}
              onChange={(event) => setBrushSize(Number(event.target.value))}
              aria-label="Tamaño del pincel"
            />
            <button className="download" type="button" disabled={!maskReady || isProcessing} onClick={download}>
              {isProcessing ? 'Procesando…' : 'Descargar PNG'}
            </button>
            {error && <p className="error" role="alert">{error}</p>}
          </aside>

          <section className="preview" aria-label="Vista previa">
            <h2>Vista previa</h2>
            <div className="preview-stage" ref={stageRef}>
              {sourceUrl ? (
                <img
                  src={sourceUrl}
                  alt="Imagen original con máscara de eliminación"
                />
              ) : (
                <p>Selecciona o arrastra una imagen</p>
              )}
              {sourceUrl && (
                <canvas
                  ref={overlayCanvasRef}
                  className={`mask-overlay${maskReady ? ' is-editable' : ''}`}
                  aria-label="Máscara azul editable: pinta para quitar o conservar"
                  onPointerDown={startPainting}
                  onPointerMove={continuePainting}
                  onPointerUp={stopPainting}
                  onPointerCancel={stopPainting}
                />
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
