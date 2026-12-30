import { test } from "node:test";
import assert from "node:assert/strict";
import { frame, packet, connect, subscribe, publish, digest, authorize, loadAccounts, budget, MAX_PACKET } from "../protocol.mjs";
const enc=new TextEncoder(), topic="pakerrd/v1/"+"a".repeat(32), other="pakerrd/v1/"+"b".repeat(32), pass="c".repeat(64);
const str=s=>{const b=enc.encode(s);return [b.length>>8,b.length&255,...b];};
test("MQTT handshake, exact subscription, binary payload",()=>{
 const c=frame(packet(0x10,Uint8Array.of(...str("MQTT"),4,0xc2,0,60,...str("pk123"),...str("pilot"),...str(pass))));
 assert.deepEqual(connect(c.body),{user:"pilot",password:pass});
 assert.deepEqual(subscribe(Uint8Array.of(0,1,...str(topic),0)),{id:1,topic});
 const p=publish(Uint8Array.of(...str(other),...new Uint8Array(32))); assert.equal(p.topic,other); assert.equal(p.payload.length,32);
});
test("reject malformed frames, anonymous CONNECT, wildcard, QoS, oversize",()=>{
 for(const b of [[],[0x30,128,0],[0x30,128,128,128,128,0],[0x30,2,1],[0x30,0,0]]) assert.throws(()=>frame(Uint8Array.from(b)));
 assert.throws(()=>frame(packet(0x30,new Uint8Array(MAX_PACKET+1))));
 assert.throws(()=>frame("text"));
 assert.throws(()=>connect(Uint8Array.of(...str("MQTT"),4,2,0,60,...str("pk123"))));
 for(const t of ["#","pakerrd/v1/+","wrong"]) assert.throws(()=>subscribe(Uint8Array.of(0,1,...str(t),0)));
 assert.throws(()=>subscribe(Uint8Array.of(0,1,...str(topic),1)));
 assert.throws(()=>publish(Uint8Array.of(...str(topic),1)));
});
test("credentials, expiry, exact ACL and default-deny configuration",async()=>{
 const hash=await digest(pass), expires=10000;
 const a={user:"pilot",hash,expires,read:[topic],write:[other]};
 const accounts=loadAccounts(JSON.stringify([a]));
 assert.deepEqual(await authorize(accounts,"pilot",pass,500),{user:"pilot",expires,read:[topic],write:[other]});
 assert.equal(await authorize(accounts,"pilot","d".repeat(64),500),null);
 assert.equal(await authorize(accounts,"missing",pass,500),null);
 assert.equal(await authorize(accounts,"pilot",pass,expires),null);
 for(const raw of ["", "[]", "{}",JSON.stringify([a,a]),JSON.stringify([{...a,read:["#"]}]),JSON.stringify([{...a,hash:"secret"}])]) assert.throws(()=>loadAccounts(raw));
});
test("bounded packet rate and traffic budget",()=>{
 const s={window:100,messages:0,bytes:0};
 for(let i=0;i<80;i++) assert.equal(budget(s,1,100),true);
 assert.equal(budget(s,1,100),false);
 assert.equal(budget(s,1048576,10100),true);
 assert.equal(budget(s,1,10100),false);
});
