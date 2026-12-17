declare module '*.css' {
  const sheet: CSSStyleSheet
  export default sheet
}

declare module '*.svg' {
  const url: string
  export default url
}
