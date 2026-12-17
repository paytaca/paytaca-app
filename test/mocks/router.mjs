export default function Router () {
  return {
    resolve: (to) => ({ to, href: `#/${to?.name || ''}` }),
    push: (to) => (
      globalThis.__ROUTER_PUSH__
        ? globalThis.__ROUTER_PUSH__(to)
        : Promise.resolve()
    ),
  }
}
