// Imitates Supabase's /rest/v1 in front of PostgREST (port 3000), on port 54321.
import http from "node:http";
http.createServer((req, res) => {
  if (!req.url.startsWith("/rest/v1/")) { res.writeHead(404); res.end(); return; }
  const upstream = http.request({ host: "localhost", port: 3000, path: req.url.replace("/rest/v1", ""), method: req.method, headers: req.headers }, (r) => { res.writeHead(r.statusCode, r.headers); r.pipe(res); });
  upstream.on("error", () => { res.writeHead(502); res.end("bad gateway"); });
  req.pipe(upstream);
}).listen(54321, () => console.log("proxy up"));
