import { createHmac } from "node:crypto";
const secret = "super-secret-jwt-key-for-local-testing-only-32chars";
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const sign = (payload) => { const h = b64({ alg: "HS256", typ: "JWT" }); const p = b64(payload); const s = createHmac("sha256", secret).update(`${h}.${p}`).digest("base64url"); return `${h}.${p}.${s}`; };
const exp = 4102444800; // year 2100: these keys are for local tests only
console.log(JSON.stringify({ secret, anon: sign({ role: "anon", iss: "supabase", exp }), service: sign({ role: "service_role", iss: "supabase", exp }) }));
