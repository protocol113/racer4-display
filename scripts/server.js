import { connect, drone } from "./drone.js";
await connect();
import http from "node:http";
import { readFile } from "node:fs/promises";
const types = {
  html: "text/html",
  js: "text/javascript",
  css: "text/css",
  bin: "application/octet-stream",
  json: "application/json",
  gif: "image/gif",
  svg: "image/svg+xml",
};
const port = Number(process.env.PORT || 4184);
http
  .createServer(async (req, res) => {
    const path = req.url.split("?")[0];
    if (
      path.startsWith("/drone/") &&
      ["localhost:" + port, "127.0.0.1:" + port].includes(req.headers.host)
    )
      return drone(req, res);
    const name = path === "/" ? "index.html" : path.slice(1);
    if (
      !["localhost:" + port, "127.0.0.1:" + port].includes(req.headers.host) ||
      !/^((assets|build)\/)?[A-Za-z0-9_-]+\.(html|css|js|json|svg|bin|gif)$/.test(
        name,
      )
    ) {
      res.writeHead(403);
      return res.end();
    }
    try {
      const data = await readFile("web/" + name);
      res.writeHead(200, {
        "Content-Type": types[name.split(".").pop()],
        "Cache-Control": "no-store",
        "X-Frame-Options": "DENY",
        "Referrer-Policy": "no-referrer",
        "Content-Security-Policy":
          "default-src 'self'; connect-src 'self' https://raw.githubusercontent.com; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; style-src 'self' 'unsafe-inline'",
      });
      res.end(data);
    } catch {
      res.writeHead(404);
      res.end();
    }
  })
  .listen(port, "127.0.0.1", () => console.log("http://127.0.0.1:" + port));
