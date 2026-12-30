import { connect, createServer, type Server, type Socket } from "node:net";

function listenOn(server: Server, port: number, host: string) {
  return new Promise<boolean>((resolve, reject) => {
    server.once("error", (error: NodeJS.ErrnoException) => {
      if (host === "::1" && (error.code === "EADDRNOTAVAIL" || error.code === "EAFNOSUPPORT")) {
        resolve(false);
      } else {
        reject(error);
      }
    });
    server.listen(port, host, () => resolve(true));
  });
}

/** Forwards loopback connections on `fromPort` to `127.0.0.1:toPort`, keeping the original Host header. */
export async function forwardPort(fromPort: number, toPort: number) {
  const sockets = new Set<Socket>();
  const servers: Server[] = [];

  try {
    for (const host of ["127.0.0.1", "::1"]) {
      const server = createServer((client) => {
        const upstream = connect(toPort, "127.0.0.1");
        sockets.add(client);
        sockets.add(upstream);
        const drop = () => {
          sockets.delete(client);
          sockets.delete(upstream);
          client.destroy();
          upstream.destroy();
        };
        client.on("error", drop).on("close", drop);
        upstream.on("error", drop).on("close", drop);
        client.pipe(upstream);
        upstream.pipe(client);
      });
      if (await listenOn(server, fromPort, host)) {
        servers.push(server);
      }
    }
  } catch (error) {
    await Promise.all(servers.map((server) => new Promise((done) => server.close(done))));
    throw error;
  }

  return {
    async close() {
      for (const socket of sockets) socket.destroy();
      await Promise.all(servers.map((server) => new Promise((done) => server.close(done))));
    },
  };
}
