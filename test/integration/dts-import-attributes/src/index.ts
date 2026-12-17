import type sheet from './styles.css' with { type: 'css' }
export type { default as Sheet } from './styles.css' with { type: 'css' }
export type { default as Icon } from './icon.svg'

export type Styled = { sheet: typeof sheet }
export const value: number = 1
