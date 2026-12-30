/* Local address book on top of the existing encrypted recent-connection store. */
(function(root,factory){if(typeof module==="object"&&module.exports)module.exports=factory();else root.PakerContacts=factory();})(typeof self!=="undefined"?self:this,function(){
  "use strict";
  const TYPES=["computer","enigma2","phone","tv","homeassistant","other"];
  const clean=(v,n)=>String(v==null?"":v).trim().slice(0,n);
  const idOf=v=>String(v||"").replace(/[\s-]/g,"");
  const validId=v=>/^[1-9]\d{8}$/.test(idOf(v));
  const isContact=r=>!!(r&&(r.saved||r.fav||r.alias||r.enc));
  function typeOf(r){
    if(TYPES.includes(r.type))return r.type;
    if(r.os==="enigma2"||r.os==="homeassistant")return r.os;
    if(r.os==="android")return "phone";
    if(r.os==="androidtv")return "tv";
    if(["win32","linux","darwin","desktop"].includes(r.os))return "computer";
    return "other";
  }
  function trimHistory(rows,limit=50){
    let n=0; return rows.filter(r=>isContact(r)||n++<limit);
  }
  function remember(rows,id,name,os,now=Date.now()){
    const prev=rows.find(r=>r.id===id)||{};
    return trimHistory([{...prev,id,name,os,t:now},...rows.filter(r=>r.id!==id)]);
  }
  function upsert(rows,input,encrypted,previousId){
    const id=idOf(input.id);
    if(!validId(id))throw Error("id");
    if(previousId&&previousId!==id)throw Error("id");
    const prev=rows.find(r=>r.id===id);
    if(!previousId&&prev&&isContact(prev))throw Error("duplicate");
    if(encrypted!==undefined&&encrypted!==null&&(typeof encrypted!=="string"||!encrypted))throw Error("encrypted");
    const next={...(prev||{}),id,saved:true,owner:clean(input.owner,60),alias:clean(input.alias,60),type:TYPES.includes(input.type)?input.type:"other",notes:clean(input.notes,200)};
    // undefined = preserve existing sealed value; null = explicit removal.
    // The form must encrypt through the platform bridge before calling here.
    if(encrypted===null)delete next.enc; else if(encrypted!==undefined)next.enc=encrypted;
    delete next.password; delete next.pw;
    return [next,...rows.filter(r=>r.id!==id)];
  }
  function search(rows,q){
    const needle=clean(q,100).toLocaleLowerCase();
    return rows.filter(isContact).filter(r=>!needle||[r.id,r.owner,r.alias,r.name,r.notes,r.type,r.os].some(v=>String(v||"").toLocaleLowerCase().includes(needle)))
      .sort((a,b)=>Number(!!b.fav)-Number(!!a.fav)||String(a.owner||a.alias||a.name||a.id).localeCompare(String(b.owner||b.alias||b.name||b.id)));
  }
  return {TYPES,validId,idOf,isContact,typeOf,trimHistory,remember,upsert,search};
});
