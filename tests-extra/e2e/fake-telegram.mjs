// A stand-in for api.telegram.org: remembers the messages it is sent, and can be told to fail.
import http from "node:http";
let messages = [];
let failNext = 0;
http.createServer((req, res) => {
  const url = new URL(req.url, "http://x");
  const send = (code, body) => { res.writeHead(code, { "content-type": "application/json" }); res.end(JSON.stringify(body)); };
  if (url.pathname === "/messages") return send(200, messages);
  if (url.pathname === "/reset") { messages = []; failNext = 0; return send(200, { ok: true }); }
  if (url.pathname === "/fail") { failNext = Number(url.searchParams.get("n") || 1); return send(200, { ok: true }); }
  if (/^\/bot[^/]+\/sendMessage$/.test(url.pathname) && req.method === "POST") {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      if (failNext > 0) { failNext--; return send(500, { ok: false }); }
      messages.push(JSON.parse(body));
      send(200, { ok: true });
    });
    return;
  }
  send(404, {});
}).listen(3999, "127.0.0.1", () => console.log("fake telegram up"));
