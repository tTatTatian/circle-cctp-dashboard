import {keccak256,toRlp,type Hex} from 'viem';
type Node=Hex|Node[];
type Entry={key:string;value:Hex};
const compact=(path:string,leaf:boolean):Hex=>('0x'+(path.length%2?(leaf?'3':'1')+path:(leaf?'20':'00')+path)) as Hex;
const reference=(node:Node[]):Node=>{const raw=toRlp(node);return raw.length<66?node:keccak256(raw);};
function build(entries:Entry[],offset:number):Node[]{
 if(entries.length===1)return [compact(entries[0].key.slice(offset),true),entries[0].value];
 let shared=0;
 while(entries.every(e=>e.key.length>offset+shared&&e.key[offset+shared]===entries[0].key[offset+shared]))shared++;
 if(shared)return [compact(entries[0].key.slice(offset,offset+shared),false),reference(build(entries,offset+shared))];
 const branch:Node[]=Array(17).fill('0x');
 for(let i=0;i<16;i++){
  const group=entries.filter(e=>e.key[offset]===i.toString(16));
  if(group.length)branch[i]=reference(build(group,offset+1));
 }
 const terminal=entries.find(e=>e.key.length===offset);
 if(terminal)branch[16]=terminal.value;
 return branch;
}
export function indexedTrieRoot(values:readonly Hex[]):Hex{
 if(values.length>8192||values.some(v=>!/^0x(?:[0-9a-f]{2})+$/i.test(v)||v.length>4194306)||values.reduce((n,v)=>n+v.length,0)>67108864)throw Error('Indexed trie limits');
 if(!values.length)return keccak256('0x80');
 const entries=values.map((value,index)=>({key:toRlp(index===0?'0x':('0x'+index.toString(16).padStart(Math.ceil(index.toString(16).length/2)*2,'0')) as Hex).slice(2),value}));
 return keccak256(toRlp(build(entries,0)));
}
