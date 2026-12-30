// CI-only throwaway credentials; no provider account or real device.
import { randomBytes } from "node:crypto";
import { writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { digest } from "../protocol.mjs";
const require=createRequire(import.meta.url);
const {TOPIC}=require("../../shared/rtc.js");
const host="pakerrd-123456789", client="pakerrd-c0123456789abcdef";
const users=[["host",host,client],["client",client,host]];
const credentials={}, accounts=[];
for(const [user,me,peer] of users) {
 const password=randomBytes(32).toString("hex");
 credentials[user]=password;
 accounts.push({user,hash:await digest(password),expires:Date.now()+3600000,read:[TOPIC(me)],write:[TOPIC(peer)]});
}
writeFileSync(new URL("../.dev.vars",import.meta.url),`PILOT_ENABLED=1\nPILOT_ACCOUNTS='${JSON.stringify(accounts)}'\n`,{mode:0o600});
writeFileSync(new URL("../pilot-accounts-local-test.json",import.meta.url),JSON.stringify({host,client,credentials}),{mode:0o600});
