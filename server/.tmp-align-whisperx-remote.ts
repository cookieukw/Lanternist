import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { transcribeWithWhisperx, buildAlignmentArtifact } from './services/whisperx.js';
const root='/mnt/devhd/Lanternist';
const secrets=JSON.parse(await fs.readFile(path.join(process.env.HOME!,'.lanternist/secrets.json'),'utf8'));
const cfg=secrets.whisperx;
if(!cfg?.endpoint) throw new Error('WhisperX remote endpoint is not configured');
let endpoint=String(cfg.endpoint).replace(/\/+$/,'');
if(new URL(endpoint).pathname==='/' || new URL(endpoint).pathname==='') endpoint+='/api';
const config={endpoint,apiKey:String(cfg.api_key??'')};
for(const slug of ['banana-tower-nyc','ponte-melbourne-colapso','torre-billionaires-row']){
 const dir=path.join(root,'video/episodios',slug);
 const narration=JSON.parse(await fs.readFile(path.join(dir,'narracao.json'),'utf8'));
 const production=JSON.parse(await fs.readFile(path.join(dir,'production.json'),'utf8'));
 if(narration.source_sha256!==production.script_sha256) throw new Error(`${slug}: narration/script hash mismatch`);
 const audio=path.join(dir,narration.voice_track_audio||'audio/narracao.wav');
 console.log(`${slug}: enviando à API WhisperX (${endpoint.replace(/\/api$/,'')}/api/jobs)…`);
 const {words,jobId}=await transcribeWithWhisperx({config,audioPath:audio,language:'pt',onProgress:m=>console.log(`${slug}: ${m}`)});
 const hash=crypto.createHash('sha256').update(await fs.readFile(audio)).digest('hex');
 const artifact=buildAlignmentArtifact({episode:slug,narration,words,audioHash:hash});
 const target=path.join(dir,'audio/word-timestamps.json'); const temp=target+'.tmp';
 await fs.writeFile(temp,JSON.stringify(artifact,null,2)+'\n'); await fs.rename(temp,target);
 production.gates={...(production.gates??{}),sync:false,master:false};
 await fs.writeFile(path.join(dir,'production.json'),JSON.stringify(production,null,2)+'\n');
 console.log(`${slug}: API job ${jobId}; ${artifact.words.length} palavras, similaridade ${artifact.mean_similarity}; vazios=${artifact.empty_segments.length}, avisos=${artifact.warnings.length}`);
}
