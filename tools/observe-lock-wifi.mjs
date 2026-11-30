// Observe an operator's Win+L run without starting, pausing or replacing a live session.
import fs from 'node:fs/promises';
import path from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {setTimeout as delay} from 'node:timers/promises';
import {probeReceiver,readWifiConfig} from '../desktop/wifi.mjs';
import {computerWifi} from '../desktop/connection.mjs';

const exec=promisify(execFile);
const follow=process.argv[2]==='--follow-stall';
const throughStalls=process.argv[2]==='--through-stalls';
const dir=follow?process.argv[3]:await fs.mkdtemp('logs/lock-wifi-');
const firstRun=follow?JSON.parse(await fs.readFile(path.join(dir,'result.json'),'utf8')):null;
if(follow && firstRun.outcome!=='no-changing-frame-for-two-minutes')throw new Error('Expected a stopped lock test with a recorded stall');
const local=JSON.parse(await fs.readFile('.local/image-client.json','utf8'));
const sender='logs/sender.log';
let offset=follow?0:(await fs.stat(sender)).size,partial='';
const start=Date.now(),duration=90*60000;
let locked=0,lastChanged=0,lastSession='',lastFrame=0,lastHash='',changes=0,maxGap=0,lastSample=0;
if(follow){locked=Date.parse(firstRun.lockedAt);lastChanged=Date.parse(firstRun.lastChanged);}
const record=async row=>fs.appendFile(path.join(dir,follow?'follow.jsonl':'samples.jsonl'),JSON.stringify(row)+'\n');
async function senderLines(){
  const handle=await fs.open(sender);
  try{
    const size=(await handle.stat()).size;
    if(size<offset){offset=0;partial='';}
    const buf=Buffer.alloc(size-offset);
    const {bytesRead}=await handle.read(buf,0,buf.length,offset);
    offset+=bytesRead;const lines=(partial+buf.toString('utf8',0,bytesRead)).split('\n');
    partial=lines.pop();return lines;
  }finally{await handle.close();}
}
async function latestPc(){
  let f;
  try{f=await fs.open('logs/image-frames.jsonl');}catch(e){if(e.code==='ENOENT')return {};throw e;}
  try{
    const size=(await f.stat()).size,len=Math.min(32768,size),buf=Buffer.alloc(len);
    const {bytesRead}=await f.read(buf,0,len,size-len);
    const rows=[];
    for(const line of buf.toString('utf8',0,bytesRead).split('\n')){try{rows.push(JSON.parse(line));}catch{}}
    return Object.fromEntries(['attempt','sent','ack','failed'].map(event=>[event,rows.findLast(r=>r.event===event)??null]));
  }finally{await f.close();}
}
async function state(){
  try{
    const r=await fetch(local.url+'/state',{headers:{'X-Boox-Client':local.key},signal:AbortSignal.timeout(14000)});
    if(!r.ok)return {status:r.status};
    const {session,sequence,sha256,paused,viewerVisible,reason,wifiSsid,fullRefreshEvery,fullRefreshCount,acceptedFrames}=await r.json();
    return {status:r.status,session,sequence,sha256,paused,viewerVisible,reason,wifiSsid,fullRefreshEvery,fullRefreshCount,acceptedFrames};
  }catch(e){return {error:e.cause?.code??e.name};}
}
async function finish(outcome){
  const result={outcome,started:new Date(start),lockedAt:locked?new Date(locked):null,ended:new Date(),changes,maxGapMs:maxGap,lastChanged:lastChanged?new Date(lastChanged):null};
  await fs.writeFile(path.join(dir,follow?'follow-result.json':'result.json'),JSON.stringify(result,null,2));
  console.log(JSON.stringify(result));
}
console.log('Monitoring in '+dir);
while(true){
  const now=Date.now(),events=await senderLines();
  let unlocked=false;
  for(const line of events){
    if(follow && Date.parse(line.split(' ')[0])<=Date.parse(firstRun.ended))continue;
    if(/ session locked\s*$/.test(line)){
      locked=Date.parse(line.split(' ')[0]);lastChanged=locked;changes=0;maxGap=0;lastSample=0;
    }else if(locked&&/ session unlocked\s*$/.test(line))unlocked=true;
  }
  const config=await readWifiConfig('.local/wifi.json');
  const [s,health,pcWifi,pc]=await Promise.all([state(),probeReceiver(config.host,config,4000),computerWifi(),latestPc()]);
  const changed=s.status===200&&!s.paused&&s.viewerVisible&&s.sequence>0&&(s.session!==lastSession||s.sequence>lastFrame)&&s.sha256!==lastHash;
  if(locked&&lastSample)maxGap=Math.max(maxGap,now-lastSample);
  if(locked)lastSample=now;
  if(changed){lastSession=s.session;lastFrame=s.sequence;lastHash=s.sha256;lastChanged=now;if(locked)changes++;}
  const row={at:new Date(now),lockedAt:locked?new Date(locked):null,events,state:s,health:!!health,pcWifi,pc};
  if(!health||s.status!==200||locked&&now-lastChanged>=30000){
    try{const {stdout}=await exec('ping.exe',['-n','1','-w','1500',config.host],{timeout:3500,windowsHide:true});row.pingReply=/TTL=/i.test(stdout);}catch{row.pingReply=false;}
  }
  await record(row);
  if(unlocked){await finish('unlocked');break;}
  if(!follow&&!throughStalls&&locked&&now-lastChanged>=120000){await finish('no-changing-frame-for-two-minutes');break;}
  if(locked&&now-locked>=duration){await finish('observation-window-ended');break;}
  if(!locked&&now-start>30*60000){await finish('lock-not-observed');break;}
  await delay(10000);
}
