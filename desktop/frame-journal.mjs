import fs from 'node:fs';
import path from 'node:path';

// KitKat's shell content command prints cursor rows. Reassemble bytes before
// UTF-8 decoding since a block boundary can split a multibyte SSID.
export function decodeJournalRows(stdout,name){
  const blocks=[];
  for(const line of stdout.split('\n')){
    const row=/^Row:\s*\d+\s+part=(-?\d+), data=(\S+)\s*$/.exec(line.trim());
    if(!row)continue;
    if(row[1]==='-1'&&row[2]==='END')return Buffer.concat(blocks).toString('utf8');
    if(Number(row[1])!==blocks.length || !/^[A-Za-z0-9+/]+={0,2}$/.test(row[2]))throw new Error('Invalid USB log block in '+name);
    blocks.push(Buffer.from(row[2],'base64'));
  }
  throw new Error('Incomplete USB log: '+name+'. Check receiver version and USB debugging.');
}

// A single bridge owns these files. Append-only records survive ordinary restarts.
export function frameJournal(directory, limit=2*1024*1024) {
  let lastWriteError=0;
  return (stream,event,fields={})=>{
    try {
      fs.mkdirSync(directory,{recursive:true});
      const file=path.join(directory,'image-'+stream+'.jsonl');
      if((fs.statSync(file,{throwIfNoEntry:false})?.size??0)>=limit){
        fs.renameSync(file,file+'.1');
      }
      const row={at:new Date().toISOString(),event,...fields};
      fs.appendFileSync(file,JSON.stringify(row)+'\n',{flush:true});
    } catch(error) {
      if(Date.now()-lastWriteError>60000){
        lastWriteError=Date.now();
        console.error('Cannot write image diagnostics:',error.code??error.name);
      }
    }
  };
}
