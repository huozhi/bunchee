import { tokenize } from '@csstools/css-tokenizer'

/** Whitespace next to these never has a meaning. */
const PUNCTUATION = new Set(['{', '}', ';', ','])

/**
 * Removes comments, except `/*! … *\/`, and whitespace without a meaning.
 *
 * It works on the tokens of the CSS syntax specification and writes each one
 * as it was, so it needs no knowledge of the rules and properties: a feature it
 * has never heard of comes out intact. CSS that is malformed is returned as is,
 * since how browsers recover depends on the exact text.
 */
export function minifyCss(css: string): string {
  let malformed = false
  const tokens = tokenize({ css }, { onParseError: () => (malformed = true) })
  if (malformed) return css

  let output = ''
  let previous = ''
  let hasSpace = false
  let hasComment = false
  for (const [type, text] of tokens) {
    if (type === 'EOF-token') break
    if (type === 'whitespace-token') {
      hasSpace = true
      continue
    }
    if (type === 'comment' && !text.startsWith('/*!')) {
      hasComment = true
      continue
    }
    const isNextToPunctuation =
      !previous || PUNCTUATION.has(previous) || PUNCTUATION.has(text)
    if (hasSpace) {
      // `--x: ;` is an empty value, which older browsers reject as `--x:;`.
      if (!isNextToPunctuation || previous === ':') output += ' '
    } else if (hasComment && !isNextToPunctuation) {
      // The comment keeps two tokens apart, where a space could mean something.
      output += '/**/'
    }
    if (text === '}' && previous === ';') output = output.slice(0, -1)
    output += text
    previous = text
    hasSpace = hasComment = false
  }
  return output
}
