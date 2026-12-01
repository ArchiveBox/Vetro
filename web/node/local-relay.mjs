// Connect one guest hostname to a second VM in this browser. All other
// destinations keep using the ordinary public networking relay.
import { decode, encode } from '../../relay/src/protocol.mjs';
import { parseQuery, failAnswer } from '../../relay/src/dns.mjs';

export const LOCAL_HOST = 'live.archivebox.io';
export const LOCAL_IP = '198.18.0.42';

export class LocalRelay {
  constructor(onData) {
    this.onData = onData;
    this.connections = new Set();
    this.pending = [];
    this.port = null;
  }
  attach(port) {
    this.port?.close();
    this.port = port;
    port.onmessage = ({data}) => {
      if (typeof data === 'string') {
        let message;
        try { message = JSON.parse(data); } catch { return; }
        if (message?.type === 'bye') {
          // MessagePorts remain open when a lane expires. Close the guest's
          // old sockets and renew the lane, just as the WebSocket client does,
          // or every later connect disappears into the closed lane forever.
          for (const id of this.connections) this.onData(encode.close(id, true, true));
          this.reset();
        }
        return;
      }
      if (!(data instanceof Uint8Array || data instanceof ArrayBuffer)) return;
      const frame = new Uint8Array(data);
      const message = decode(frame);
      if (message?.type === 'refused' || message?.type === 'close') this.connections.delete(message.id);
      this.onData(frame);
    };
    for (const frame of this.pending.splice(0)) port.postMessage(frame);
  }
  send(frame) {
    if (this.port) this.port.postMessage(frame);
    else this.pending.push(frame);
  }
  route(bytes) {
    const f = decode(bytes);
    if (!f) return false;
    if (f.type === 'dns') {
      const q = parseQuery(f.msg);
      if (q?.name !== LOCAL_HOST) return false;
      const empty = failAnswer(f.msg, 0);
      // RFC 2544's virtual-network range never leaves the browser. AAAA gets
      // NODATA so Android uses the A record, rather than an external IPv6 route.
      const answer = q.qtype === 1 ? new Uint8Array(empty.length + 16) : empty;
      if (q.qtype === 1) {
        answer.set(empty);
        answer[7] = 1;
        answer.set([0xc0,12,0,1,0,1,0,0,2,88,0,4,198,18,0,42], empty.length);
      }
      this.onData(encode.dnsAnswer(f.id, answer));
      return true;
    }
    if ((f.type === 'connect' && f.ip === LOCAL_IP) || (f.type === 'connectName' && f.name === LOCAL_HOST)) {
      if (f.port !== 80) this.onData(encode.refused(f.id, 'port'));
      else {
        this.connections.add(f.id);
        this.send(encode.connect(f.id, LOCAL_IP, 80));
      }
      return true;
    }
    if (!this.connections.has(f.id)) return false;
    this.send(bytes);
    if (f.type === 'close') this.connections.delete(f.id);
    return true;
  }
  reset() {
    this.connections.clear();
    this.pending.length = 0;
    this.port?.postMessage({type:'reset'});
  }
}
