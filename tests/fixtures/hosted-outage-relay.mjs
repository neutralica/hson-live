import { createConnection, createServer } from "node:net";
import { once } from "node:events";

export async function hostedOutageRelay(target) {
  const authority = new URL(target);
  let port;
  let server;
  const peers = new Set();
  async function restore() {
    server = createServer(client => {
      const upstream = createConnection({ host: authority.hostname, port: +authority.port });
      peers.add(client);
      peers.add(upstream);
      for (const [socket, other] of [[client, upstream], [upstream, client]]) {
        socket.on("error", () => other.destroy());
        socket.once("close", () => { peers.delete(socket); other.destroy(); });
      }
      client.pipe(upstream).pipe(client);
    });
    server.listen(port ?? 0, "127.0.0.1");
    await once(server, "listening");
    port = server.address().port;
  }
  async function interrupt() {
    if (server === undefined) return;
    const current = server;
    server = undefined;
    const closed = once(current, "close");
    current.close();
    for (const peer of peers) peer.destroy();
    await closed;
  }
  await restore();
  return { url: "http://127.0.0.1:" + port, interrupt, restore };
}
