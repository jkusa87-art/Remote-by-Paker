const assert=require("node:assert/strict");
const B=require("../shared/contacts.js");
const legacy={id:"123456789",alias:"Salon",os:"enigma2",enc:"sealed-old",fav:true};
assert(B.isContact(legacy));assert.equal(B.typeOf(legacy),"enigma2");
const list=Array.from({length:60},(_,i)=>({id:String(200000000+i)}));
assert.equal(B.trimHistory([...list,legacy]).length,51);
assert(B.trimHistory([...list,legacy]).includes(legacy));
const row=B.upsert([legacy],{id:"234 567 890",owner:"Klient",alias:"Laptop",type:"computer",notes:"test"},"sealed-new");
assert.equal(row[0].id,"234567890");assert.equal(row[0].enc,"sealed-new");
assert.equal(row[0].owner,"Klient");assert.equal(B.search(row,"klient")[0].id,"234567890");
assert.throws(()=>B.upsert(row,{id:"234567890"},undefined),/duplicate/);
assert.throws(()=>B.upsert(row,{id:"000000000"},undefined),/id/);
assert.throws(()=>B.upsert(row,{id:"234567891"},undefined,"234567890"),/id/);
const kept=B.upsert(row,{id:"234567890",owner:"K",alias:"Nowa nazwa",type:"tv"},undefined,"234567890");
assert.equal(kept[0].enc,"sealed-new");
const forgot=B.upsert(kept,{id:"234567890",owner:"K",alias:"Nowa nazwa",type:"tv"},null,"234567890");
assert.equal(forgot[0].enc,undefined);assert.equal(forgot[0].saved,true);
const observed=B.remember(kept,"234567890","hostname","win32",42);
assert.equal(observed[0].type,"tv");assert.equal(observed[0].os,"win32");assert.equal(observed[0].enc,"sealed-new");assert.equal(observed[0].owner,"K");
assert(!("password" in observed[0]));
console.log("OK – contacts, migration, search, duplicate prevention, encrypted value preservation, independent history");

// Verify every address-book label has a nonempty translation in the supported languages.
const I=require("../shared/i18n.js");
const labels=["Zapisane połączenia","Dodaj kontakt","Szukaj kontaktu","Komputery","Dekodery Enigma2","Telefony i tablety","Telewizory","Inne urządzenia","Edytuj kontakt","Brak zapisanych połączeń","Nazwa urządzenia","Rodzaj urządzenia","Uwagi","Usuń zapisane hasło","Nieprawidłowy identyfikator","Nie udało się bezpiecznie zapisać hasła","Nieprawidłowy identyfikator lub urządzenie jest już zapisane","ID drugiego urządzenia","Użytkownik","Hasło","Zapamiętaj hasło na tym urządzeniu","Przypnij na górze","Usuń z listy","Anuluj","Usuń","Zapisz"];
assert.equal(Object.keys(I.NAMES).length,14);
for(const key of labels){assert.equal(I.D[key]?.length,I.CODES.length,key);for(const lang of Object.keys(I.NAMES)){assert(I.translator(lang)(key).trim(),lang+": "+key);}}
console.log("OK – contact labels in all 14 languages");
