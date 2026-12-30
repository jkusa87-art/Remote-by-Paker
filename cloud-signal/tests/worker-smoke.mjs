// Only local Cloudflare emulator. No public traffic or production credentials.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import assert from "node:assert/strict";
const {Signal,MqttConn,TOPIC}=createRequire(import.meta.url)("../../shared/rtc.js");
const {host,client,credentials}=JSON.parse(readFileSync(new URL("../pilot-accounts-local-test.json",import.meta.url)));
const base="ws://127.0.0.1:8793/mqtt";
const url=(user,pw)=>base.replace("ws://",`ws://${user}:${pw}@`);
const delay=ms=>new Promise(r=>setTimeout(r,ms));
async function waitFor(fn) { for(let i=0;i<100;i++){ if(fn())return; await delay(50); } throw Error("timeout"); }
const a=new Signal({id:host,keyId:host,signal:url("host",credentials.host)});
const b=new Signal({id:client,keyId:host,signal:url("client",credentials.client)});
try{
 let received=0;
 a.on("msg",(src,type,payload)=>{if(src===client&&type==="OFFER"&&payload.sdp==="v=0")received++;});
 a.connect(); b.connect(); await waitFor(()=>a.open&&b.open);
 assert.equal(b.send(host,"OFFER",{sdp:"v=0"}),true);
 await waitFor(()=>received===1);
 // No cross-topic publication from a scoped account.
 assert.equal(b.conns[0].publish("pakerrd/v1/"+"f".repeat(32),new Uint8Array(32)),true);
 await waitFor(()=>!b.open);
 assert.equal(received,1);
}finally{a.close();b.close();}
await delay(100);
const wrong=new MqttConn(url("host","0".repeat(64)),TOPIC(host));
const forbidden=new MqttConn(url("client",credentials.client),TOPIC(host));
try {
 wrong.connect(); forbidden.connect();
 await delay(750);
 assert.equal(wrong.ready,false); assert.equal(forbidden.ready,false);
}finally{wrong.close();forbidden.close();}
console.log("PASS: real local WebSocket MQTT signal exchange; cross-topic and invalid credentials rejected");
