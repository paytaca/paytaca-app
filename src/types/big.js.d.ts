declare module 'big.js' {
  type BigSource = number | string | bigint | Big
  interface Big {
    add(n: BigSource): Big
    mul(n: BigSource): Big
    toString(): string
    valueOf(): string
  }
  const Big: (n: BigSource) => Big
  export default Big
}
