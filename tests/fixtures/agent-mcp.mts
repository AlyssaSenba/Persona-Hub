export const stdio = `
let changed=false;
require('readline').createInterface({input:process.stdin}).on('line',line=>{
 const {id,method,params}=JSON.parse(line)
 if(id==null)return;
 let result
 if(method==='server/discover')result={supportedVersions:['2026-07-28'],capabilities:{tools:{}},ttlMs:0,cacheScope:'private'}
 if(method==='initialize')result={protocolVersion:'2025-11-25',capabilities:{tools:{}},serverInfo:{name:'test',version:'1'}}
 if(method==='tools/list')result={tools:[{name:params?.cursor?'other':'echo',description:changed?'changed':'echo',inputSchema:{type:'object',required:['text'],properties:{text:{type:'string'}}}}],nextCursor:params?.cursor?undefined:'p2'}
 if(method==='tools/call'){
  const text=params.arguments.text;
  if(text==='wait')return;
  if(text==='change')changed=true;
  if(text==='drop'){require('fs').appendFileSync('count','1');process.exit(1)}
  result={content:[{type:'text',text}],isError:text==='fail'};
 }
 if(process.argv[1]==='modern')Object.assign(result,{resultType:'complete',ttlMs:0,cacheScope:'private'})
 console.log(JSON.stringify({jsonrpc:'2.0',id,result}));
})`;
