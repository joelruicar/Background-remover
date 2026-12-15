type HistoryEntry = {
  pixels: Uint32Array
  before: Uint8Array
  after: Uint8Array
}

export class EditHistory {
  private undoStack: HistoryEntry[] = []
  private redoStack: HistoryEntry[] = []
  private activeStroke: Map<number, number> | null = null

  get canUndo() {
    return this.undoStack.length > 0
  }

  get canRedo() {
    return this.redoStack.length > 0
  }

  beginStroke() {
    this.activeStroke = new Map()
  }

  recordPixel(pixel: number, alpha: number, data: Uint8ClampedArray) {
    if (!this.activeStroke) return
    const alphaIndex = pixel * 4 + 3
    const previousAlpha = data[alphaIndex]
    if (previousAlpha === alpha) return
    if (!this.activeStroke.has(pixel)) this.activeStroke.set(pixel, previousAlpha)
    data[alphaIndex] = alpha
  }

  commitStroke(data: Uint8ClampedArray) {
    const stroke = this.activeStroke
    this.activeStroke = null
    if (!stroke) return

    const changes = [...stroke].filter(
      ([pixel, before]) => data[pixel * 4 + 3] !== before,
    )
    if (!changes.length) return

    const entry: HistoryEntry = {
      pixels: new Uint32Array(changes.length),
      before: new Uint8Array(changes.length),
      after: new Uint8Array(changes.length),
    }
    changes.forEach(([pixel, before], index) => {
      entry.pixels[index] = pixel
      entry.before[index] = before
      entry.after[index] = data[pixel * 4 + 3]
    })
    this.undoStack.push(entry)
    this.redoStack = []
  }

  undo(data: Uint8ClampedArray) {
    const entry = this.undoStack.pop()
    if (!entry) return false
    this.apply(entry, entry.before, data)
    this.redoStack.push(entry)
    return true
  }

  redo(data: Uint8ClampedArray) {
    const entry = this.redoStack.pop()
    if (!entry) return false
    this.apply(entry, entry.after, data)
    this.undoStack.push(entry)
    return true
  }

  clear() {
    this.undoStack = []
    this.redoStack = []
    this.activeStroke = null
  }

  private apply(entry: HistoryEntry, alpha: Uint8Array, data: Uint8ClampedArray) {
    entry.pixels.forEach((pixel, index) => {
      data[pixel * 4 + 3] = alpha[index]
    })
  }
}
