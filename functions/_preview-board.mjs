// Keep preview reads anonymous and limited to the public production board.
const origin = "https://fifagosu.com";
const previewHost = /^[a-z0-9-]+\.fifagosu\.pages\.dev$/;
const listKeys = ["category", "page", "q", "search", "card"];

export function isBoardPreview(url) {
  return url.protocol === "https:" && !url.port && previewHost.test(url.hostname);
}

export async function readPreviewBoard(route, params) {
  if (route !== "posts" && route !== "post") throw new Error("Unsupported public board route");
  const url = new URL("/api/community/" + route, origin);
  for (const key of route === "post" ? ["id"] : listKeys) {
    const value = params.get(key);
    if (value !== null) url.searchParams.set(key, value.slice(0, 100));
  }
  const response = await fetch(url.href, {
    headers: {accept: "application/json"},
    redirect: "error",
    signal: AbortSignal.timeout(5000),
  });
  if (![200, 400, 404].includes(response.status)) throw new Error("Public board request failed");
  return {status: response.status, body: await response.json()};
}
