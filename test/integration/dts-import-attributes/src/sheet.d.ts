// Written by hand: TypeScript before 7.1 drops import attributes from the
// declarations it emits, so they are tested where every version keeps them.
import type sheet from './styles.css' with { type: 'css' }
export type { default as Sheet } from './styles.css' with { type: 'css' }

export type Styled = { sheet: typeof sheet }
