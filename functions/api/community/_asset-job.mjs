const issuer = "https://token.actions.githubusercontent.com";
const repo = "fifagosuofficial-cmd/fifagosu";
const workflow = repo + "/.github/workflows/asset-daily.yml@refs/heads/main";
const audience = "https://fifagosu.com/api/community/assets/daily";

function decode(input) {
  return Uint8Array.from(atob(input.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));
}

export async function validJob(authorization, {workflowRef = workflow, endpoint = audience} = {}) {
  if (!authorization?.startsWith("Bearer ") || authorization.length > 8000) return false;
  const token = authorization.slice(7);
  const parts = token.split(".");
  if (parts.length !== 3 || !parts.every(p => /^[a-zA-Z0-9_-]+$/.test(p))) return false;
  try {
    const text = new TextDecoder();
    const [head, body, sig] = parts;
    const header = JSON.parse(text.decode(decode(head)));
    const claims = JSON.parse(text.decode(decode(body)));
    const now = Date.now() / 1000;
    if (header.alg !== "RS256" || typeof header.kid !== "string" ||
        claims.iss !== issuer || claims.aud !== endpoint ||
        claims.repository !== repo || claims.repository_id !== "1466217205" ||
        claims.ref !== "refs/heads/main" || claims.workflow_ref !== workflowRef ||
        !["schedule","workflow_dispatch"].includes(claims.event_name) ||
        !Number.isFinite(claims.exp) || claims.exp <= now ||
        !Number.isFinite(claims.nbf) || claims.nbf > now ||
        !Number.isFinite(claims.iat) || claims.iat > now + 10 || now - claims.iat > 600) return false;
    const response = await fetch(issuer + "/.well-known/jwks", {
      cf:{cacheEverything:true,cacheTtl:120}, signal:AbortSignal.timeout(4000)
    });
    if (!response.ok) return false;
    const jwk = (await response.json()).keys.find(x => x.kid === header.kid && x.kty === "RSA");
    if (!jwk) return false;
    const algorithm = {name:"RSASSA-PKCS1-v1_5",hash:"SHA-256"};
    const key = await crypto.subtle.importKey("jwk",jwk,algorithm,false,["verify"]);
    return crypto.subtle.verify(algorithm,key,decode(sig),new TextEncoder().encode(head + "." + body));
  } catch { return false; }
}
