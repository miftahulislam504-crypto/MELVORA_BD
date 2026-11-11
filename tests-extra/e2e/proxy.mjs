import http from "node:http";
const users = {
  "token-alice": { id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", email: "alice@example.com", user_metadata: { full_name: "Alice Rahman" } },
  "token-bob": { id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", email: "bob@example.com", user_metadata: {} },
};
http.createServer((req, res) => {
  if (req.url.startsWith("/auth/v1/user")) {
    const token = (req.headers.authorization || "").replace(/^Bearer\s+/i, "");
    const user = users[token];
    res.writeHead(user ? 200 : 401, { "content-type": "application/json" });
    res.end(JSON.stringify(user ? { ...user, aud: "authenticated", role: "authenticated" } : { code: 401, msg: "invalid JWT" }));
    return;
  }
  if (req.url.startsWith("/rest/v1/")) {
    const upstream = http.request({ host: "localhost", port: 3000, path: req.url.replace("/rest/v1", ""), method: req.method, headers: req.headers }, (r) => {
      res.writeHead(r.statusCode, r.headers);
      r.pipe(res);
    });
    upstream.on("error", () => { res.writeHead(502); res.end("bad gateway"); });
    req.pipe(upstream);
    return;
  }
  res.writeHead(404); res.end();
}).listen(54321, () => console.log("proxy up"));
