import { DurableObject } from "cloudflare:workers";
import { frame, packet, connect, subscribe, publish, loadAccounts, authorize, budget } from "./protocol.mjs";

const MAX_SOCKETS=32, MAX_PENDING=8, AUTH_TIMEOUT=10000;
function send(ws, bytes) { try { ws.send(bytes); return true; } catch { return false; } }
function close(ws, code=1008) { try { ws.close(code,""); } catch {} }
function mqttRequest(req) {
  return req.method==="GET" && new URL(req.url).pathname==="/mqtt" &&
    req.headers.get("Upgrade")?.toLowerCase()==="websocket" &&
    req.headers.get("Sec-WebSocket-Protocol")?.split(",").some(x=>x.trim()==="mqtt");
}
export default {
  async fetch(req, env) {
    // Default disabled; no public anonymous service and no fallback credentials.
    if (env.PILOT_ENABLED!=="1" || !mqttRequest(req)) return new Response("Not available",{status:404});
    try { loadAccounts(env.PILOT_ACCOUNTS); } catch { return new Response("Unavailable",{status:503}); }
    return env.SIGNAL.get(env.SIGNAL.idFromName("private-pilot")).fetch(req);
  }
};

export class SignalPilot extends DurableObject {
  async fetch(req) {
    if (this.env.PILOT_ENABLED!=="1" || !mqttRequest(req)) return new Response("Not available",{status:404});
    let accounts; try { accounts=loadAccounts(this.env.PILOT_ACCOUNTS); } catch { return new Response("Unavailable",{status:503}); }
    let count=0,pending=0; const now=Date.now();
    for(const ws of this.ctx.getWebSockets()) {
      if(ws.readyState!==1) continue;
      const s=ws.deserializeAttachment();
      if(!s || (s.phase!=="ready" && now-s.created>AUTH_TIMEOUT) || (s.phase==="ready" && (!accounts.get(s.user) || s.expires<=now))) { close(ws); continue; }
      count++; if(s.phase!=="ready") pending++;
    }
    if(count>=MAX_SOCKETS || pending>=MAX_PENDING) return new Response("Busy",{status:503});
    const pair=new WebSocketPair(), client=pair[0], server=pair[1];
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({phase:"new",created:now,window:now,messages:0,bytes:0});
    return new Response(null,{status:101,webSocket:client,headers:{"Sec-WebSocket-Protocol":"mqtt"}});
  }
  async webSocketMessage(ws,message) {
    try {
      if(this.env.PILOT_ENABLED!=="1") return close(ws);
      const f=frame(message), now=Date.now(), s=ws.deserializeAttachment(), accounts=loadAccounts(this.env.PILOT_ACCOUNTS);
      if(!s || !budget(s,f.body.length+5,now)) return close(ws,1008);
      ws.serializeAttachment(s);
      if (s.phase==="new") {
        if(f.type!==0x10 || now-s.created>AUTH_TIMEOUT) return close(ws);
        let c; try { c=connect(f.body); } catch { send(ws,packet(0x20,Uint8Array.of(0,5))); return close(ws); }
        ws.serializeAttachment({...s,phase:"auth"});
        const a=await authorize(accounts,c.user,c.password,now);
        if(ws.readyState!==1 || ws.deserializeAttachment()?.phase!=="auth") return close(ws);
        const duplicate=this.ctx.getWebSockets().some(peer=>peer!==ws && peer.readyState===1 && peer.deserializeAttachment()?.user===c.user);
        if(!a || duplicate) { send(ws,packet(0x20,Uint8Array.of(0,5))); return close(ws); }
        // Keep only authorization metadata, not passwords or hashes supplied by clients.
        ws.serializeAttachment({...s,...a,phase:"ready",version:accounts.get(a.user).hash,subscription:null});
        send(ws,packet(0x20,Uint8Array.of(0,0))); return;
      }
      const account=accounts.get(s.user);
      if(s.phase!=="ready" || !account || s.expires<=now || account.expires<=now || s.version!==account.hash) return close(ws);
      if(f.type===0x82) {
        const {id,topic}=subscribe(f.body), ok=s.read.includes(topic)&&account.read.includes(topic);
        if(ok) { s.subscription=topic; ws.serializeAttachment(s); }
        send(ws,packet(0x90,Uint8Array.of(id>>8,id&255,ok?0:128)));
        if(!ok) close(ws); return;
      }
      if(f.type===0x30) {
        const {topic}=publish(f.body);
        if(!s.write.includes(topic)||!account.write.includes(topic)) return close(ws);
        for(const peer of this.ctx.getWebSockets()) {
          if(peer===ws||peer.readyState!==1) continue;
          const p=peer.deserializeAttachment(), live=accounts.get(p?.user);
          if(p?.phase==="ready"&&p.subscription===topic&&p.expires>now&&live?.expires>now&&live.hash===p.version&&live.read.includes(topic)) send(peer,packet(0x30,f.body));
        }
        return;
      }
      if(f.type===0xc0 && f.body.length===0) { send(ws,packet(0xd0)); return; }
      if(f.type===0xe0 && f.body.length===0) return close(ws,1000);
      close(ws);
    } catch { close(ws,1002); }
  }
  webSocketClose(ws) { close(ws,1000); }
  webSocketError(ws) { close(ws,1011); }
}
