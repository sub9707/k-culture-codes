/** Next.js 시작 훅. Node 런타임에서 IPv4 우선 조회를 강제해 D1 REST 호출이 IPv6 경로에서 멈추는 걸 막는다. */
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const dns = await import("node:dns");
    dns.setDefaultResultOrder("ipv4first");
  }
}
