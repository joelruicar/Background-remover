type CheckerPattern = {
  shades: [number, number]
  tileWidth: number
  tileHeight: number
  offsetX: number
  offsetY: number
  base: number
}

function findCheckerboard(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  intensity: number,
): CheckerPattern | null {
  const stride = Math.max(1, Math.ceil(Math.max(width, height) / 3000))
  const histogram = new Map<number, number>()
  let totalSamples = 0

  for (let y = 0; y < height; y += stride) {
    for (let x = 0; x < width; x += stride) {
      totalSamples++
      const i = (y * width + x) * 4
      const r = data[i]
      const g = data[i + 1]
      const b = data[i + 2]
      const gray = (r + g + b) / 3
      if (gray < 140 || Math.max(r, g, b) - Math.min(r, g, b) > 22) continue
      const bin = Math.round(gray / 8)
      histogram.set(bin, (histogram.get(bin) ?? 0) + 1)
    }
  }

  const colors = [...histogram]
    .filter(([, count]) => count >= totalSamples * 0.04)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([bin]) => bin * 8)
  let shades: [number, number] | null = null
  for (let i = 0; i < colors.length && !shades; i++) {
    for (let j = i + 1; j < colors.length; j++) {
      const difference = Math.abs(colors[i] - colors[j])
      if (difference >= 14 && difference <= 100) {
        shades = colors[i] > colors[j] ? [colors[i], colors[j]] : [colors[j], colors[i]]
        break
      }
    }
  }
  if (!shades) return null

  const shadeAt = (x: number, y: number) => {
    const i = (y * width + x) * 4
    const r = data[i]
    const g = data[i + 1]
    const b = data[i + 2]
    const gray = (r + g + b) / 3
    if (Math.max(r, g, b) - Math.min(r, g, b) > 26) return -1
    const lightDistance = Math.abs(gray - shades![0])
    const darkDistance = Math.abs(gray - shades![1])
    const shade = lightDistance <= darkDistance ? 0 : 1
    return Math.min(lightDistance, darkDistance) <= 4 + intensity * 0.12 ? shade : -1
  }

  const scanLine = (horizontal: boolean, fixed: number) => {
    const length = horizontal ? width : height
    const transitions: number[] = []
    let previous = -1
    let gap = 0
    for (let point = 0; point < length; point += stride) {
      const shade = shadeAt(horizontal ? point : fixed, horizontal ? fixed : point)
      if (shade < 0) {
        gap += stride
        if (gap > Math.max(3, stride * 2)) previous = -1
      } else {
        if (previous >= 0 && shade !== previous) transitions.push(point)
        previous = shade
        gap = 0
      }
    }
    return transitions
  }

  const scanPositions = (length: number) =>
    [...new Set(Array.from({ length: 9 }, (_, i) => Math.round(((i + 0.5) * length) / 9)))]
  const estimateAxis = (lines: number[][], length: number) => {
    const gaps = new Map<number, number>()
    let usableLines = 0
    for (const line of lines) {
      if (line.length < 3) continue
      usableLines++
      for (let i = 1; i < line.length; i++) {
        const gap = line[i] - line[i - 1]
        if (gap >= stride && gap <= length / 2) gaps.set(gap, (gaps.get(gap) ?? 0) + 1)
      }
    }

    const dominantGap = [...gaps].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]?.[0]
    if (usableLines < 2 || !dominantGap) return null
    const tolerance = Math.max(1, stride * 2)
    let weightedGaps = 0
    let gapCount = 0
    for (const [gap, count] of gaps) {
      if (Math.abs(gap - dominantGap) > tolerance) continue
      weightedGaps += gap * count
      gapCount += count
    }
    return gapCount ? weightedGaps / gapCount : null
  }

  const horizontal = scanPositions(height).map((y) => scanLine(true, y))
  const vertical = scanPositions(width).map((x) => scanLine(false, x))
  const tileWidth = estimateAxis(horizontal, width)
  const tileHeight = estimateAxis(vertical, height)
  if (!tileWidth || !tileHeight) return null

  const scoreStride = Math.max(stride, Math.ceil(Math.sqrt((width * height) / 10000)))
  const samples: { x: number; y: number; shade: number }[] = []
  for (let y = 0; y < height; y += scoreStride) {
    for (let x = 0; x < width; x += scoreStride) {
      const shade = shadeAt(x, y)
      if (shade < 0) continue
      samples.push({ x, y, shade })
    }
  }
  if (!samples.length) return null

  let bestScore = 0
  let offsetX = 0
  let offsetY = 0
  let base = 0
  for (let xStep = 0; xStep < Math.ceil(tileWidth * 2); xStep++) {
    const candidateX = xStep / 2
    for (let yStep = 0; yStep < Math.ceil(tileHeight * 2); yStep++) {
      const candidateY = yStep / 2
      let matching = 0
      for (const { x, y, shade } of samples) {
        const parity =
          (Math.floor((x + candidateX) / tileWidth) +
            Math.floor((y + candidateY) / tileHeight)) %
          2
        if (shade === parity) matching++
      }
      const score = Math.max(matching, samples.length - matching)
      if (score <= bestScore) continue
      bestScore = score
      offsetX = candidateX
      offsetY = candidateY
      base = matching >= samples.length - matching ? 0 : 1
    }
  }
  if (bestScore / samples.length < 0.65) return null

  return {
    shades,
    tileWidth,
    tileHeight,
    offsetX,
    offsetY,
    base,
  }
}

export function removeWhiteBackground(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  intensity: number,
): void {
  const tolerance = 8 + intensity * 0.82
  const checker = findCheckerboard(data, width, height, intensity)
  const checkerTolerance = 4 + intensity * 0.12

  if (checker) {
    const columns = Math.floor((width - 1 + checker.offsetX) / checker.tileWidth) + 1
    const rows = Math.floor((height - 1 + checker.offsetY) / checker.tileHeight) + 1
    const tiles = columns * rows
    const matches = new Uint32Array(tiles)
    const totals = new Uint32Array(tiles)
    const checkerPixels = new Uint8Array(Math.ceil((width * height) / 8))
    const isCheckerPixel = (pixel: number) =>
      (checkerPixels[pixel >> 3] & (1 << (pixel & 7))) !== 0
    const tileIndex = (x: number, y: number) =>
      Math.floor((y + checker.offsetY) / checker.tileHeight) * columns +
      Math.floor((x + checker.offsetX) / checker.tileWidth)
    const pixelMatchesChecker = (x: number, y: number) => {
      const i = (y * width + x) * 4
      const r = data[i]
      const g = data[i + 1]
      const b = data[i + 2]
      const gray = (r + g + b) / 3
      if (Math.max(r, g, b) - Math.min(r, g, b) > 26) return false
      const parity =
        (Math.floor((x + checker.offsetX) / checker.tileWidth) +
          Math.floor((y + checker.offsetY) / checker.tileHeight) +
          checker.base) %
        2
      return Math.abs(gray - checker.shades[parity]) <= checkerTolerance
    }

    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const pixel = y * width + x
        const tile = tileIndex(x, y)
        totals[tile]++
        if (pixelMatchesChecker(x, y)) {
          matches[tile]++
          checkerPixels[pixel >> 3] |= 1 << (pixel & 7)
        }
      }
    }

    const tileBackground = new Uint8Array(tiles)
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < columns; x++) {
        const index = y * columns + x
        if (matches[index] / totals[index] < 0.72) continue
        let neighbors = 0
        let matchingNeighbors = 0
        for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
          const nx = x + dx
          const ny = y + dy
          if (nx < 0 || nx >= columns || ny < 0 || ny >= rows) continue
          neighbors++
          const neighbor = ny * columns + nx
          if (matches[neighbor] / totals[neighbor] >= 0.72) matchingNeighbors++
        }
        if (!neighbors || matchingNeighbors / neighbors >= 0.75) tileBackground[index] = 1
      }
    }

    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const pixel = y * width + x
        const i = (y * width + x) * 4
        if (!tileBackground[tileIndex(x, y)] || !isCheckerPixel(pixel)) continue
        let supported = 0
        let total = 0
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const nx = x + dx
            const ny = y + dy
            if (nx < 0 || nx >= width || ny < 0 || ny >= height) continue
            total++
            if (isCheckerPixel(ny * width + nx)) supported++
          }
        }
        if (supported / total < 0.75) continue

        const gray = (data[i] + data[i + 1] + data[i + 2]) / 3
        const parity =
          (Math.floor((x + checker.offsetX) / checker.tileWidth) +
            Math.floor((y + checker.offsetY) / checker.tileHeight) +
            checker.base) %
          2
        const shadeDistance = Math.abs(gray - checker.shades[parity])
        const alpha = Math.min(
          1,
          Math.max(0, (shadeDistance - checkerTolerance * 0.6) / (checkerTolerance * 0.4)),
        )
        data[i + 3] = Math.round(data[i + 3] * alpha)
      }
    }
  }

  const scale = Math.max(1, Math.ceil(Math.max(width, height) / 2000))
  const maskWidth = Math.ceil(width / scale)
  const maskHeight = Math.ceil(height / scale)
  const removeConnectedRegions = (
    distanceFromTarget: (pixel: number) => number,
    threshold: number,
    fadeRatio: number,
  ) => {
    const background = new Uint8Array(maskWidth * maskHeight)

    for (let y = 0; y < maskHeight; y++) {
      for (let x = 0; x < maskWidth; x++) {
        const left = x * scale
        const top = y * scale
        const right = Math.min(width - 1, left + scale - 1)
        const bottom = Math.min(height - 1, top + scale - 1)
        const center = (Math.floor((top + bottom) / 2) * width + Math.floor((left + right) / 2)) * 4
        const matches =
          Number(distanceFromTarget((top * width + left) * 4) <= threshold) +
          Number(distanceFromTarget((top * width + right) * 4) <= threshold) +
          Number(distanceFromTarget((bottom * width + left) * 4) <= threshold) +
          Number(distanceFromTarget((bottom * width + right) * 4) <= threshold) +
          Number(distanceFromTarget(center) <= threshold)
        if (matches >= 4) background[y * maskWidth + x] = 1
      }
    }

    const queue = new Int32Array(background.length)
    let head = 0
    let tail = 0
    const enqueue = (index: number) => {
      if (background[index] !== 1) return
      background[index] = 2
      queue[tail++] = index
    }

    for (let x = 0; x < maskWidth; x++) {
      enqueue(x)
      enqueue((maskHeight - 1) * maskWidth + x)
    }
    for (let y = 0; y < maskHeight; y++) {
      enqueue(y * maskWidth)
      enqueue(y * maskWidth + maskWidth - 1)
    }
    while (head < tail) {
      const index = queue[head++]
      const x = index % maskWidth
      if (x > 0) enqueue(index - 1)
      if (x + 1 < maskWidth) enqueue(index + 1)
      if (index >= maskWidth) enqueue(index - maskWidth)
      if (index + maskWidth < background.length) enqueue(index + maskWidth)
    }

    const componentQueue = new Int32Array(background.length)
    const minimumEnclosedArea = Math.max(16, Math.ceil(background.length * 0.001))
    for (let index = 0; index < background.length; index++) {
      if (background[index] !== 1) continue
      let componentHead = 0
      let componentTail = 0
      let grayTotal = 0
      let graySquaredTotal = 0
      background[index] = 3
      componentQueue[componentTail++] = index

      while (componentHead < componentTail) {
        const current = componentQueue[componentHead++]
        const x = current % maskWidth
        const y = Math.floor(current / maskWidth)
        const pixelX = Math.min(width - 1, x * scale + Math.floor(scale / 2))
        const pixelY = Math.min(height - 1, y * scale + Math.floor(scale / 2))
        const pixel = (pixelY * width + pixelX) * 4
        const gray = (data[pixel] + data[pixel + 1] + data[pixel + 2]) / 3
        grayTotal += gray
        graySquaredTotal += gray * gray

        if (x > 0 && background[current - 1] === 1) {
          background[current - 1] = 3
          componentQueue[componentTail++] = current - 1
        }
        if (x + 1 < maskWidth && background[current + 1] === 1) {
          background[current + 1] = 3
          componentQueue[componentTail++] = current + 1
        }
        if (y > 0 && background[current - maskWidth] === 1) {
          background[current - maskWidth] = 3
          componentQueue[componentTail++] = current - maskWidth
        }
        if (y + 1 < maskHeight && background[current + maskWidth] === 1) {
          background[current + maskWidth] = 3
          componentQueue[componentTail++] = current + maskWidth
        }
      }

      const mean = grayTotal / componentTail
      const variance = graySquaredTotal / componentTail - mean * mean
      const isLargeUniformRegion = componentTail >= minimumEnclosedArea && variance <= 400
      for (let i = 0; i < componentTail; i++) {
        background[componentQueue[i]] = isLargeUniformRegion ? 2 : 4
      }
    }

    const fade = threshold * fadeRatio
    const fadeRange = threshold - fade
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const pixel = (y * width + x) * 4
      if (background[Math.floor(y / scale) * maskWidth + Math.floor(x / scale)] !== 2) continue
        const distance = distanceFromTarget(pixel)
      if (distance > threshold) continue
        const alpha = Math.min(1, Math.max(0, (distance - fade) / fadeRange))
        data[pixel + 3] = Math.round(data[pixel + 3] * alpha)
      }
    }
  }

  const lightDistance = (pixel: number) => 255 - Math.min(data[pixel], data[pixel + 1], data[pixel + 2])
  const darkDistance = (pixel: number) => Math.max(data[pixel], data[pixel + 1], data[pixel + 2])
  removeConnectedRegions(lightDistance, tolerance, 0.48)
  removeConnectedRegions(darkDistance, tolerance, 0.72)
}
