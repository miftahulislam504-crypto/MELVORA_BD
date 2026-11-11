import { JSDOM } from "jsdom";
import React from "react";
import { createRequire } from "node:module";

const dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "http://localhost/" });
const w = dom.window as unknown as Record<string, unknown>;
const g = globalThis as unknown as Record<string, unknown>;
for (const key of Object.getOwnPropertyNames(dom.window)) {
  if (key in g || key.startsWith("_")) continue;
  try { Object.defineProperty(g, key, { value: w[key], configurable: true, writable: true }); } catch { /* skip */ }
}
for (const key of ["window", "document", "navigator", "localStorage", "sessionStorage"]) {
  Object.defineProperty(g, key, { value: w[key], configurable: true, writable: true });
}
g.IS_REACT_ACT_ENVIRONMENT = true;
g.React = React;

export const pushed: string[] = [];
const require_ = createRequire(import.meta.url ?? __filename);
const stub = (id: string, exports: unknown) => {
  const filename = require_.resolve(id);
  require_.cache[filename] = { id: filename, filename, loaded: true, exports, children: [], paths: [], parent: null, path: "" } as unknown as NodeJS.Module;
};
export const location_ = { path: "/" };
stub("next/navigation", { useRouter: () => ({ push: (u: string) => pushed.push(u), replace: (u: string) => pushed.push(u), refresh: () => {} }), usePathname: () => location_.path });
stub("next/link", { __esModule: true, default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => React.createElement("a", { href, ...rest }, children) });
stub("next/script", { __esModule: true, default: ({ id, src, children, strategy: _s, ...rest }: Record<string, unknown>) => React.createElement("script", { id, src, ...rest, dangerouslySetInnerHTML: children ? { __html: String(children) } : undefined }) });
stub("next/image", { __esModule: true, default: ({ src, alt }: { src: string; alt: string }) => React.createElement("img", { src, alt }) });
