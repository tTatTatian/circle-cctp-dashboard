import {createPublicClient,createWalletClient,http,fallback,custom,parseAbi,decodeEventLog,getAddress,type Hex,type EIP1193Provider} from 'viem';
import {baseSepolia,sepolia} from 'viem/chains';
import {lookupTestnetAttestation} from './attestation';
import {validateV2Message} from './settlement';
import {withRecoveryLock} from './recoveryLock';
import {TransferJournal} from './journal';
const transmitter='0xE737e5cEBEEBa77EFE34D4aa090756590b1CE275';
const sourceToken='0x036CbD53842c5426634e7929541eC2318f3dCF7e';
const destinationToken='0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238';
const abi=parseAbi(['function usedNonces(bytes32) view returns (uint256)','function receiveMessage(bytes message, bytes attestation) returns (bool)','event MessageSent(bytes message)']);
const transferAbi=parseAbi(['event Transfer(address indexed from,address indexed to,uint256 value)']);
export async function recoverTestnetMint(provider:EIP1193Provider,id:string,onProgress:(s:string)=>void){
 return withRecoveryLock(async()=>{
 const journal=new TransferJournal(window.localStorage);
 const record=journal.outstanding().find(r=>r.id===id);
 if(!record?.sourceTx||record.destinationTx||!/^0x[0-9a-fA-F]{64}$/.test(record.sourceTx))throw new Error('Existing destination evidence or missing source hash; inspect before retry');
 const source=createPublicClient({chain:baseSepolia,transport:http('https://base-sepolia-rpc.publicnode.com')});
 const dest=createPublicClient({chain:sepolia,transport:fallback([http('https://ethereum-sepolia-rpc.publicnode.com'),http('https://sepolia.drpc.org')])});
 if(await source.getChainId()!==84532||await dest.getChainId()!==11155111)throw new Error('RPC chain mismatch');
 const receipt=await source.getTransactionReceipt({hash:record.sourceTx as Hex});
 if(receipt.status!=='success'||receipt.blockNumber>(await source.getBlock({blockTag:'finalized'})).number!)throw new Error('Source burn not finalized');
 if((await source.getBlock({blockNumber:receipt.blockNumber})).hash!==receipt.blockHash)throw new Error('Source receipt not canonical');
 const tx=await source.getTransaction({hash:record.sourceTx as Hex});
 const account=getAddress(tx.from);
 const accounts=await provider.request({method:'eth_requestAccounts'});
 if(!accounts[0]||getAddress(accounts[0])!==account)throw new Error('Connect original source wallet');
 const data=await lookupTestnetAttestation(6,record.sourceTx,AbortSignal.timeout(15000)) as {messages:{status:string;message:Hex;attestation:Hex}[]};
 if(data.messages.length!==1)throw new Error('Expected exactly one Circle message');
 const {status,message,attestation}=data.messages[0];
 if(status!=='complete'||!/^0x(?:[0-9a-fA-F]{2})+$/.test(attestation))throw new Error('Attestation unavailable');
 const amount=BigInt('0x'+message.slice(434,498));
 if(amount<=0n)throw new Error('Invalid testnet amount');
 const evidence=validateV2Message(message,{sourceDomain:6,destinationDomain:0,recipient:account,amount,burnToken:sourceToken});
 const matches=receipt.logs.filter(l=>l.address.toLowerCase()===transmitter.toLowerCase()).filter(l=>{try{const sent=decodeEventLog({abi,eventName:'MessageSent',data:l.data,topics:l.topics}).args.message.toLowerCase();const m=message.toLowerCase();return sent.length===m.length&&sent.slice(0,26)===m.slice(0,26)&&sent.slice(90,290)===m.slice(90,290)&&sent.slice(298,626)===m.slice(298,626)&&sent.slice(754)===m.slice(754);}catch{return false;}});
 // Circle can populate execution fields after the burn; fail closed if exact binding is unavailable.
 if(matches.length!==1)throw new Error('Source message binding unavailable; no mint submitted');
 if(evidence.feeExecuted>=amount)throw new Error('Invalid fee');
 const nonce=evidence.nonce as Hex;
 if(await dest.readContract({address:transmitter,abi,functionName:'usedNonces',args:[nonce]})!==0n)throw new Error('Nonce already consumed; inspect destination receipt');
 await provider.request({method:'wallet_switchEthereumChain',params:[{chainId:'0xaa36a7'}]});
 if(Number(await provider.request({method:'eth_chainId'}))!==11155111)throw new Error('Destination chain mismatch');
 const simulation=await dest.simulateContract({address:transmitter,abi,functionName:'receiveMessage',args:[message,attestation],account});
 if(!simulation.result)throw new Error('Mint simulation rejected');
 const current=await provider.request({method:'eth_accounts'});
 if(!current[0]||getAddress(current[0])!==account||Number(await provider.request({method:'eth_chainId'}))!==11155111)throw new Error('Wallet changed');
 const wallet=createWalletClient({chain:sepolia,transport:custom(provider)});
 onProgress('Approve destination mint in wallet — no new burn');
 const hash=await wallet.writeContract(simulation.request);
 journal.recordHash(id,'destinationTx',hash);
 onProgress('Destination broadcast: '+hash);
 const minted=await dest.waitForTransactionReceipt({hash,timeout:120000});
 if(minted.status!=='success')throw new Error('Destination transaction failed; inspect recorded hash');
 const transfers=minted.logs.filter(l=>l.address.toLowerCase()===destinationToken.toLowerCase()).filter(l=>{try{const a=decodeEventLog({abi:transferAbi,eventName:'Transfer',data:l.data,topics:l.topics}).args;return a.from==='0x0000000000000000000000000000000000000000'&&getAddress(a.to)===account&&a.value===amount-evidence.feeExecuted;}catch{return false;}});
 if(transfers.length!==1||await dest.readContract({address:transmitter,abi,functionName:'usedNonces',args:[nonce]})!==1n)throw new Error('Mint receipt requires further inspection');
 onProgress('Mint receipt verified; waiting for finality');
 for(let i=0;i<60;i++){const finalized=await dest.getBlock({blockTag:'finalized'});if(finalized.number>=minted.blockNumber){if((await dest.getBlock({blockNumber:minted.blockNumber})).hash!==minted.blockHash)throw new Error('Destination receipt not canonical');journal.advance(id,'settled');onProgress('Settled — new transfers unlocked');return;}await new Promise(resolve=>setTimeout(resolve,15000));}
 onProgress('Mint verified; finality pending. Preserve destination hash.');
 });
}
