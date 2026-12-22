/* eslint-disable no-bitwise */
// Generated colour palettes for notes, slates and team gradients.
import { Meteor } from 'meteor/meteor'
import { DDPRateLimiter } from 'meteor/ddp-rate-limiter'
import uniq from 'lodash.uniq'
import tinycolor from 'tinycolor2'
import tinygradient from 'tinygradient'
import CONSTANTS from '../../imports/api/common/constants'
import { colorText } from '../common/color-text.mjs'

const method = {}

// The opposite color, '#rrggbb' in and out: each channel flipped (255 - value). It used to be handed '#rrggbb' and parse
// '0x1#rrggbb', which is no number, so the shades always ended at black.
function invertHex(hex) {
  const digits = String(hex ?? '').replace(/^#/, '')
  if (!/^[0-9a-f]{6}$/i.test(digits)) return '#000000'
  return `#${(Number.parseInt(digits, 16) ^ 0xffffff).toString(16).padStart(6, '0')}`
}

// The stops go in as strings, not tinycolor objects. tinycolor2 ships a CommonJS and an ES module copy, and which one
// this file and tinygradient each get depends on the loader (node --test with tinygradient 1 gave them different
// copies). tinycolor() does not recognize the other copy's object and reads it as no color (black). A string reads
// the same in either copy.
function shades(base) {
  return tinygradient([base.toHexString(), invertHex(base.toHexString())])
    .rgb(18)
    .map((p) => p.toHexString())
}

method[CONSTANTS.methods.colors.buildColorPalette] = async (opts) => {
  if (!Meteor.userId() || !opts) return null
  // two options, and no other: the kind, and the color to start from
  const { type, base: from } = opts
  switch (type) {
    case 'palette':
    case 'shades': {
      const baseColors = [
        '#FF6F61', // Coral Red
        '#6B5B95', // Elegant Purple
        '#88B04B', // Fresh Green
        '#F7CAC9', // Soft Pink
        '#92A8D1', // Cool Blue
        '#955251', // Warm Brown
        '#B565A7', // Vibrant Orchid
        '#009B77', // Teal
        '#DD4124', // Fiery Orange
        '#45B8AC', // Aqua Mint
      ]
      const base = from
        ? tinycolor(colorText(from))
        : tinycolor(baseColors[Math.floor(Math.random() * baseColors.length)])
      if (type === 'shades') {
        return shades(base)
      }
      // palette
      const palette = []
      base.analogous().forEach((t) => {
        palette.push(t.toHexString())
      })
      if (uniq(palette).length === 1) {
        return shades(base)
      }
      palette.forEach((p) => {
        tinycolor(p)
          .analogous()
          .forEach((tc, i) => {
            palette.push(tc.toHexString())
          })
      })
      return uniq(palette).slice(0, 18)
    }
    case 'viaImage': {
      return null
    }
    default:
      return null
  }
}

Meteor.methods(method)

// one per background tried in the brand kit, one per slate made from a prompt: far below this
DDPRateLimiter.addRule({ type: 'method', name: CONSTANTS.methods.colors.buildColorPalette, userId: () => true }, 60, 60000)
