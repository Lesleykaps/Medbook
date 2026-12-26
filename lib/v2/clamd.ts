import { createConnection } from "node:net";

export type ScanVerdict = "clean" | "rejected" | "quarantined";

// ClamAV's INSTREAM endpoint must be reachable on the same private worker host.
// The protocol has no authentication, so a public or remote TCP host is forbidden.
export function scanWithClamd(bytes: Buffer): Promise<ScanVerdict> {
  const port = Number(process.env.MEDBOOK_V2_CLAMD_PORT || 3310);
  if (!Number.isInteger(port) || port < 1 || port > 65535 || bytes.length > 5_000_000)
    return Promise.resolve("quarantined");
  return new Promise(resolve => {
    const socket = createConnection({ host: "127.0.0.1", port });
    let reply = Buffer.alloc(0);
    let done = false;
    const finish = (verdict: ScanVerdict) => {
      if (done) return;
      done = true;
      clearTimeout(deadline);
      socket.destroy();
      resolve(verdict);
    };
    const deadline = setTimeout(() => finish("quarantined"), 5000);
    socket.once("error", () => finish("quarantined"));
    socket.once("close", () => finish("quarantined"));
    socket.once("connect", () => {
      const size = Buffer.alloc(4);
      size.writeUInt32BE(bytes.length);
      socket.write(Buffer.concat([Buffer.from("zINSTREAM\0"), size, bytes, Buffer.alloc(4)]));
    });
    socket.on("data", (part: Buffer) => {
      if (reply.length + part.length > 4096) return finish("quarantined");
      reply = Buffer.concat([reply,part]);
      const end = reply.indexOf(0);
      if (end < 0) return;
      const response = reply.toString("utf8",0,end);
      if (response === "stream: OK") return finish("clean");
      if (/^stream: .+ FOUND$/.test(response)) return finish("rejected");
      finish("quarantined");
    });
  });
}
