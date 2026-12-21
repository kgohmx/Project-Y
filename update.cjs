const fs=require('node:fs'),{execFileSync}=require('node:child_process');
const state=fs.existsSync('state.json')?JSON.parse(fs.readFileSync('state.json')):{};
const props={getProperty:k=>process.env[k]||state[k],setProperty:(k,v)=>state[k]=v};
function request(url,options={}){
  const input=JSON.stringify({url,payload:options.payload});
  const code=`const {url,payload}=JSON.parse(require('fs').readFileSync(0,'utf8'));
  fetch(url,{signal:AbortSignal.timeout(45000),...(payload?{method:'POST',body:new URLSearchParams(payload)}:{})}).then(async r=>{if(!r.ok)throw Error();process.stdout.write(await r.text())}).catch(()=>process.exit(1))`;
  return JSON.parse(execFileSync(process.execPath,['-e',code],{input,maxBuffer:10000000}));
}
const day = 86400000;
const iso = t => new Date(t).toISOString().slice(0,10);
function search(d,c,token){
  const params={engine:'google_flights',departure_id:'SIN',arrival_id:'PVG,SHA',outbound_date:iso(d),return_date:iso(d+9*day),type:1,travel_class:c,stops:1,currency:'SGD',gl:'sg',hl:'en',adults:1,api_key:props.getProperty('SERPAPI_KEY')};
  if(token) params.departure_token=token;
  const r=request('https://serpapi.com/search.json?'+Object.entries(params).map(([k,v])=>k+'='+encodeURIComponent(v)).join('&'));
  if(r.error) throw Error('Search failed');
  return [...(r.best_flights||[]),...(r.other_flights||[])].filter(x=>x.price>0 && x.flights.length===1 && (c===1?/^economy$/i:/^business( class)?$/i).test(x.flights[0].travel_class));
}
function match(e,b){
  const key=x=>{const f=x.flights[0];return [f.flight_number,f.departure_airport.id,f.departure_airport.time,f.arrival_airport.id,f.arrival_airport.time].join('|')};
  return b.slice().sort((a,z)=>a.price-z.price).map(x=>[e.filter(y=>key(y)===key(x)).sort((a,z)=>a.price-z.price)[0],x]).find(([y])=>y);
}
function quote(d){
  const out=match(search(d,1),search(d,3));
  if(!out || !out.every(x=>x.departure_token)) return;
  const back=match(search(d,1,out[0].departure_token),search(d,3,out[1].departure_token));
  if(!back) return;
  const [e,b]=back.map(x=>Number(x.price));
  return {e,b,g:b-e,f:out[0].flights[0].flight_number+' / '+back[0].flights[0].flight_number};
}
if(!process.env.SERPAPI_KEY)throw Error('Set SERPAPI_KEY in Actions secrets')
const today=iso(Date.now()+8*3600000), t=Date.parse(today)
if(state.last===today)process.exit()
const rows=state.rows||{}
for(const k in rows)if(k<today||t-rows[k].seen>=7*day)delete rows[k]
let found=0
for(const offset of [1,42]){
 const d=t+day*(offset+(Math.floor(t/day)*13)%40)
 const q=quote(d)
 if(q){rows[iso(d)]={...q,seen:t};found++}
}
fs.writeFileSync('state.json',JSON.stringify({last:today,rows,found},null,2))
