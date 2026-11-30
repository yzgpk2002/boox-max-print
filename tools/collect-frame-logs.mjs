import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {decodeJournalRows} from '../desktop/frame-journal.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const logs=path.join(root,'logs');
await fs.mkdir(logs,{recursive:true});
const directory=await fs.mkdtemp(path.join(logs,'incident-'+new Date().toISOString().replace(/[:.]/g,'-')+'-'));
for(const stream of ['frames','network']){
  for(const suffix of ['.1','']){
    const name='image-'+stream+'.jsonl'+suffix;
    try{await fs.copyFile(path.join(logs,name),path.join(directory,name));}
    catch(error){if(error.code!=='ENOENT')throw error;}
  }
}
console.log('Diagnostic folder:',directory);
function entries(text){
  const rows=[];
  for(const line of text.split('\n')){
    if(!line.trimStart().startsWith('{'))continue;
    try{rows.push(JSON.parse(line));}catch{/* A power loss can leave an incomplete final record. */}
  }
  return rows;
}
async function pcHistory(stream){
  const result=[];
  for(const suffix of ['.1','']){
    try{result.push(...entries(await fs.readFile(path.join(directory,'image-'+stream+'.jsonl'+suffix),'utf8')));}
    catch(error){if(error.code!=='ENOENT')throw error;}
  }
  return result;
}
const pc=await pcHistory('frames'),network=await pcHistory('network');
const summary={collectedAt:new Date().toISOString(),pcLastSent:pc.findLast(r=>r.event==='sent')??null,
  pcLastAck:pc.findLast(r=>r.event==='ack')??null,pcLastFailure:pc.findLast(r=>r.event==='failed')??null,
  pcLastWifi:network.findLast(r=>r.event==='pc-wifi')??null,
  pcLastReceiverProbe:network.findLast(r=>r.event==='receiver')??null};
try{
  const adb=process.env.BOOX_ADB??'E:\\codexblender\\film-001\\tools\\platform-tools\\adb.exe';
  const serial=process.env.BOOX_SERIAL??'0123456789ABCDEF';
  const shell=async(args,timeout=30000)=>(await promisify(execFile)(adb,['-s',serial,'shell',...args],{windowsHide:true,timeout,maxBuffer:2*1024*1024})).stdout;
  // Collect basic kernel and interface state before contacting Android's app services.
  const uptime=await shell(['cat','/proc/uptime'],5000).catch(()=>'');
  summary.usbUptimeSeconds=Number.parseFloat(uptime)||null;
  const interfaces=await shell(['netcfg'],5000).catch(()=>'');
  summary.usbWlanInterface=/^wlan0\s+(UP|DOWN)\s+([\d./]+)/m.exec(interfaces)?.slice(1)??null;
  const sections=[];
  for(const name of ['network.jsonl.1','network.jsonl','frames.jsonl.1','frames.previous-service.jsonl','frames.jsonl']){
    const uri='content://net.booxmax.print.diagnostics/'+name;
    const stdout=await shell(['content','query','--uri',uri]);
    const data=decodeJournalRows(stdout,name);
    if(data){
      const section='file='+name+'\n'+data+'\n';
      sections.push(section);
      await fs.appendFile(path.join(directory,'boox.txt'),section);
    }
  }
  const body=sections.join('');
  const rows=entries(body).sort((a,b)=>a.atMs-b.atMs);
  summary.booxLastReceived=rows.findLast(r=>r.event==='received')??null;
  summary.booxLastAccepted=rows.findLast(r=>r.event==='accepted')??null;
  summary.booxLastWifi=rows.findLast(r=>['service-start','wifi-change','heartbeat','service-stop'].includes(r.event))??null;
  const previous=body.match(/file=frames\.previous-service\.jsonl\s*([\s\S]*?)(?=\s*file=|$)/);
  summary.previousServiceLastAccepted=previous?entries(previous[1]).findLast(r=>r.event==='accepted')??null:null;
  console.log('BOOX diagnostic journal collected over USB.');
}catch(error){
  summary.booxReadError=error.message;
  console.error('BOOX collection incomplete:',error.message);
  process.exitCode=1;
}
await fs.writeFile(path.join(directory,'summary.json'),JSON.stringify(summary,null,2)+'\n');
