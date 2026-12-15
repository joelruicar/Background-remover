import { describe, expect, it } from 'vitest'
import { EditHistory } from './editHistory'

describe('EditHistory', () => {
  it('undoes and redoes a brush stroke', () => {
    const history = new EditHistory()
    const data = new Uint8ClampedArray([10, 20, 30, 255, 40, 50, 60, 128])

    history.beginStroke()
    history.recordPixel(0, 0, data)
    history.recordPixel(1, 255, data)
    history.commitStroke(data)

    expect([data[3], data[7]]).toEqual([0, 255])
    expect(history.undo(data)).toBe(true)
    expect([data[3], data[7]]).toEqual([255, 128])
    expect(history.redo(data)).toBe(true)
    expect([data[3], data[7]]).toEqual([0, 255])
  })

  it('clears redo history when a new stroke is committed', () => {
    const history = new EditHistory()
    const data = new Uint8ClampedArray([10, 20, 30, 255])

    history.beginStroke()
    history.recordPixel(0, 0, data)
    history.commitStroke(data)
    history.undo(data)

    history.beginStroke()
    history.recordPixel(0, 100, data)
    history.commitStroke(data)

    expect(history.canRedo).toBe(false)
    expect(history.redo(data)).toBe(false)
    expect(data[3]).toBe(100)
  })

  it('does not create history for a stroke that leaves pixels unchanged', () => {
    const history = new EditHistory()
    const data = new Uint8ClampedArray([10, 20, 30, 255])

    history.beginStroke()
    history.recordPixel(0, 0, data)
    history.recordPixel(0, 255, data)
    history.commitStroke(data)

    expect(history.canUndo).toBe(false)
  })
})
