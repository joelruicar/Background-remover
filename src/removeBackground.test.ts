import { describe, expect, it } from 'vitest'
import { removeWhiteBackground } from './removeBackground'

function makeImage(width: number, height: number, color: number[]) {
  const data = new Uint8ClampedArray(width * height * 4)
  for (let i = 0; i < data.length; i += 4) data.set(color, i)
  return data
}

function alphaAt(data: Uint8ClampedArray, width: number, x: number, y: number) {
  return data[(y * width + x) * 4 + 3]
}

function paintCheckerboard(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  options: {
    left?: number
    top?: number
    right?: number
    bottom?: number
    tileSize: number
    light?: number[]
    dark?: number[]
  },
) {
  const {
    left = 0,
    top = 0,
    right = width,
    bottom = height,
    tileSize,
    light = [255, 255, 255, 255],
    dark = [204, 204, 204, 255],
  } = options
  for (let y = top; y < bottom; y++) {
    for (let x = left; x < right; x++) {
      const shade = (Math.floor((x - left) / tileSize) + Math.floor((y - top) / tileSize)) % 2
      data.set(shade ? dark : light, (y * width + x) * 4)
    }
  }
}

describe('removeWhiteBackground', () => {
  it('removes white while keeping a colored subject opaque', () => {
    const data = makeImage(8, 8, [255, 255, 255, 255])
    data.set([220, 40, 30, 255], (4 * 8 + 4) * 4)

    removeWhiteBackground(data, 8, 8, 50)

    expect(alphaAt(data, 8, 0, 0)).toBe(0)
    expect(alphaAt(data, 8, 4, 4)).toBe(255)
  })

  it('preserves a light detail enclosed by the subject', () => {
    const data = makeImage(12, 12, [255, 255, 255, 255])
    for (let y = 3; y < 9; y++) {
      for (let x = 3; x < 9; x++) data.set([70, 55, 50, 255], (y * 12 + x) * 4)
    }
    for (let y = 5; y < 7; y++) {
      for (let x = 5; x < 7; x++) data.set([238, 238, 238, 255], (y * 12 + x) * 4)
    }

    removeWhiteBackground(data, 12, 12, 50)

    expect(alphaAt(data, 12, 0, 0)).toBe(0)
    expect(alphaAt(data, 12, 5, 5)).toBe(255)
  })

  it('removes a large enclosed white gap while retaining the surrounding subject', () => {
    const data = makeImage(48, 48, [255, 255, 255, 255])
    for (let y = 8; y < 40; y++) {
      for (let x = 8; x < 40; x++) {
        if (x < 16 || x >= 32 || y < 16 || y >= 32) {
          data.set([80, 65, 60, 255], (y * 48 + x) * 4)
        }
      }
    }

    removeWhiteBackground(data, 48, 48, 50)

    expect(alphaAt(data, 48, 0, 0)).toBe(0)
    expect(alphaAt(data, 48, 24, 24)).toBe(0)
    expect(alphaAt(data, 48, 12, 24)).toBe(255)
  })

  it('removes both tones of a flattened checkerboard', () => {
    const data = makeImage(8, 8, [0, 0, 0, 0])
    paintCheckerboard(data, 8, 8, { tileSize: 1 })
    data.set([220, 40, 30, 255], (3 * 8 + 3) * 4)

    removeWhiteBackground(data, 8, 8, 50)

    expect(alphaAt(data, 8, 0, 0)).toBe(0)
    expect(alphaAt(data, 8, 1, 0)).toBe(0)
    expect(alphaAt(data, 8, 3, 3)).toBe(255)
  })

  it('preserves a checkerboard-colored detail enclosed by the subject', () => {
    const data = makeImage(16, 16, [0, 0, 0, 0])
    paintCheckerboard(data, 16, 16, { tileSize: 1 })
    for (let y = 5; y < 11; y++) {
      for (let x = 5; x < 11; x++) data.set([70, 55, 50, 255], (y * 16 + x) * 4)
    }
    for (let y = 7; y < 9; y++) {
      for (let x = 7; x < 9; x++) data.set([204, 204, 204, 255], (y * 16 + x) * 4)
    }

    removeWhiteBackground(data, 16, 16, 50)

    expect(alphaAt(data, 16, 0, 0)).toBe(0)
    expect(alphaAt(data, 16, 1, 0)).toBe(0)
    expect(alphaAt(data, 16, 7, 7)).toBe(255)
  })

  it('detects an inset checkerboard and protects a gray subject region', () => {
    const data = makeImage(48, 48, [0, 0, 0, 255])
    paintCheckerboard(data, 48, 48, { left: 2, top: 2, right: 46, bottom: 46, tileSize: 8 })
    for (let y = 16; y < 32; y++) {
      for (let x = 16; x < 32; x++) data.set([204, 204, 204, 255], (y * 48 + x) * 4)
    }

    removeWhiteBackground(data, 48, 48, 50)

    expect(alphaAt(data, 48, 14, 14)).toBe(0)
    expect(alphaAt(data, 48, 24, 24)).toBe(255)
    expect(alphaAt(data, 48, 28, 20)).toBe(255)
  })

  it('continues removing edge-connected white when a checkerboard is detected', () => {
    const data = makeImage(48, 48, [255, 255, 255, 255])
    paintCheckerboard(data, 48, 48, { left: 2, top: 2, right: 46, bottom: 46, tileSize: 8 })
    for (let y = 18; y < 30; y++) {
      for (let x = 18; x < 30; x++) data.set([80, 65, 60, 255], (y * 48 + x) * 4)
    }

    removeWhiteBackground(data, 48, 48, 50)

    expect(alphaAt(data, 48, 0, 0)).toBe(0)
    expect(alphaAt(data, 48, 8, 8)).toBe(0)
    expect(alphaAt(data, 48, 22, 22)).toBe(255)
  })

  it('removes a dark grid background while preserving a small dark subject detail', () => {
    const width = 96
    const height = 96
    const data = makeImage(width, height, [20, 22, 24, 255])
    for (let point = 0; point < width; point += 16) {
      for (let thickness = 0; thickness < 2; thickness++) {
        for (let offset = 0; offset < height; offset++) {
          data.set([245, 245, 245, 255], (offset * width + point + thickness) * 4)
          data.set([245, 245, 245, 255], ((point + thickness) * width + offset) * 4)
        }
      }
    }
    for (let y = 26; y < 72; y++) {
      for (let x = 28; x < 68; x++) data.set([140, 110, 90, 255], (y * width + x) * 4)
    }
    for (let y = 39; y < 42; y++) {
      for (let x = 43; x < 46; x++) data.set([12, 12, 12, 255], (y * width + x) * 4)
    }

    removeWhiteBackground(data, width, height, 50)

    expect(alphaAt(data, width, 8, 8)).toBe(0)
    expect(alphaAt(data, width, 16, 8)).toBe(0)
    expect(alphaAt(data, width, 48, 48)).toBe(255)
    expect(alphaAt(data, width, 44, 40)).toBe(255)
  })

  it('detects checker squares with fractional pixel sizing around a subject', () => {
    const width = 385
    const height = 391
    const data = makeImage(width, height, [20, 22, 24, 255])
    paintCheckerboard(data, width, height, {
      left: 25,
      top: 55,
      right: 348,
      bottom: 347,
      tileSize: 13.5,
      dark: [224, 224, 224, 255],
    })
    for (let y = 100; y < 340; y++) {
      for (let x = 80; x < 300; x++) {
        if (((x - 190) / 90) ** 2 + ((y - 220) / 115) ** 2 < 1) {
          data.set([75, 82, 88, 255], (y * width + x) * 4)
        }
      }
    }

    removeWhiteBackground(data, width, height, 50)

    expect(alphaAt(data, width, 40, 100)).toBe(0)
    expect(alphaAt(data, width, 190, 220)).toBe(255)
  })

  it('uses the intensity to control near-white removal', () => {
    const soft = makeImage(2, 2, [238, 238, 238, 255])
    const strong = soft.slice()

    removeWhiteBackground(soft, 2, 2, 1)
    removeWhiteBackground(strong, 2, 2, 100)

    expect(alphaAt(soft, 2, 0, 0)).toBe(255)
    expect(alphaAt(strong, 2, 0, 0)).toBe(0)
  })

  it('keeps a uniform gray image when no checkerboard is detected', () => {
    const data = makeImage(8, 8, [204, 204, 204, 255])

    removeWhiteBackground(data, 8, 8, 50)

    expect(alphaAt(data, 8, 0, 0)).toBe(255)
  })
})
