declare module 'big.js' {
  type BigSource = number | string | bigint | Big
  interface Big {
    mul(n: BigSource): Big
    toString(): string
  }
  const Big: (n: BigSource) => Big
  export default Big
}
