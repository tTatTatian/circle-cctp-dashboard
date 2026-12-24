import {createPublicClient,createWalletClient,http,fallback,custom,parseAbi,decodeEventLog,getAddress,type Hex,type EIP1193Provider} from 'viem';
import {baseSepolia,sepolia} from 'viem/chains';
import {lookupTestnetAttestation} from './attestation';
import {validateV2Message} from './settlement';
import {withRecoveryLock} from './recoveryLock';
import {deliveryStatus} from './deliveryStatus';
import {bindSavedTestnetIntent} from './testnetIntent';
import {bindReservedSourceIfPresent} from './testnetBurnRecovery';
import {scanNonceReceipt} from './nonceReceiptScan';
import {TransferJournal} from './journal';
const transmitter='0xE737e5cEBEEBa77EFE34D4aa090756590b1CE275';
const sourceToken='0x036CbD53842c5426634e7929541eC2318f3dCF7e';
const destinationToken='0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238';
const abi=parseAbi(['function usedNonces(bytes32) view returns (uint256)','function receiveMessage(bytes message, bytes attestation) returns (bool)','event MessageSent(bytes message)']);
const transferAbi=parseAbi(['event Transfer(address indexed from,address indexed to,uint256 value)']);
const received=parseAbi(['event MessageReceived(address indexed caller,uint32 sourceDomain,bytes32 indexed nonce,bytes32 sender,uint32 indexed finalityThresholdExecuted,bytes messageBody)'])[0];
export async function reconcileTestnetMint(id:string){
 return withRecoveryLock(async()=>{
 const journal=new TransferJournal(window.localStorage);
 const record=journal.list().filter(r=>['submitted','recovery-required','delivered'].includes(r.state)).find(r=>r.id===id);
 if(!record?.sourceTx)return 'Awaiting source transaction';
 const source=createPublicClient({chain:baseSepolia,transport:http('https://base-sepolia-rpc.publicnode.com',{timeout:10000,retryCount:0})});
 const dest=createPublicClient({chain:sepolia,transport:fallback([http('https://ethereum-sepolia-rpc.publicnode.com',{timeout:10000,retryCount:0}),http('https://sepolia.drpc.org',{timeout:10000,retryCount:0})],{retryCount:0})});
 if(await source.getChainId()!==84532||await dest.getChainId()!==11155111)throw new Error('RPC chain mismatch');
 const receipt=await source.getTransactionReceipt({hash:record.sourceTx as Hex});
 if(receipt.transactionHash.toLowerCase()!==record.sourceTx.toLowerCase()||receipt.status!=='success')throw new Error('Source burn unsuccessful');
 const sourceFinalized=receipt.blockNumber<=(await source.getBlock({blockTag:'finalized'})).number;
 if((await source.getBlock({blockNumber:receipt.blockNumber})).hash!==receipt.blockHash)throw new Error('Source receipt not canonical');
 const tx=await source.getTransaction({hash:record.sourceTx as Hex});
 if(tx.hash.toLowerCase()!==record.sourceTx.toLowerCase()||tx.blockHash!==receipt.blockHash||tx.blockNumber!==receipt.blockNumber)throw new Error('Source transaction and receipt mismatch');
 const account=getAddress(tx.from);
 const data=await lookupTestnetAttestation(6,record.sourceTx,AbortSignal.timeout(15000)) as {messages:{status:string;message:Hex;attestation:Hex}[]};
 if(data.messages.length!==1)throw new Error('Expected exactly one Circle message');
 const {status,message,attestation}=data.messages[0];
 if(status!=='complete'||!/^0x(?:[0-9a-fA-F]{2})+$/.test(attestation))throw new Error('Attestation unavailable');
 const amount=BigInt('0x'+message.slice(434,498));
 if(amount<=0n)throw new Error('Invalid testnet amount');
 bindSavedTestnetIntent(window.localStorage,id,account,amount,message);
 bindReservedSourceIfPresent(window.localStorage,id,tx,message);
 const evidence=validateV2Message(message,{sourceDomain:6,destinationDomain:0,recipient:account,amount,burnToken:sourceToken});
 const matches=receipt.logs.filter(l=>l.address.toLowerCase()===transmitter.toLowerCase()).filter(l=>{try{const sent=decodeEventLog({abi,eventName:'MessageSent',data:l.data,topics:l.topics}).args.message.toLowerCase();const m=message.toLowerCase();return sent.length===m.length&&sent.slice(0,26)===m.slice(0,26)&&sent.slice(90,290)===m.slice(90,290)&&sent.slice(298,626)===m.slice(298,626)&&sent.slice(754)===m.slice(754);}catch{return false;}});
 // Circle can populate execution fields after the burn; fail closed if exact binding is unavailable.
 if(matches.length!==1)throw new Error('Source message binding unavailable; no mint submitted');
 if(evidence.feeExecuted>=amount)throw new Error('Invalid fee');
 const nonce=evidence.nonce as Hex;
 if(await dest.readContract({address:transmitter,abi,functionName:'usedNonces',args:[nonce]})!==1n)return 'Awaiting destination mint';

 const finalized=await dest.getBlock({blockTag:'finalized'});
 let hash=record.destinationTx as Hex|undefined;
 if(!hash){
 const timestamp=(await source.getBlock({blockNumber:receipt.blockNumber})).timestamp;
 const latest=await dest.getBlockNumber();
 const scanned=await scanNonceReceipt(window.localStorage,id,[record.sourceTx.toLowerCase(),receipt.blockHash,nonce.toLowerCase()].join(':'),timestamp,{latest,finalized:finalized.number},{
 block:async n=>{const block=await dest.getBlock({blockNumber:n});return {number:block.number,hash:block.hash,timestamp:block.timestamp};},
 logs:(fromBlock,toBlock)=>dest.getLogs({address:transmitter,event:received,args:{nonce},fromBlock,toBlock,strict:true})
 });
 hash=scanned.hash;
 if(!hash)return 'Destination nonce consumed — searching bounded receipt ranges (next block '+scanned.nextBlock+')';
 }
 if(!hash)return 'Destination nonce consumed — locating receipt';
 const minted=await dest.getTransactionReceipt({hash});
 if(minted.transactionHash.toLowerCase()!==hash.toLowerCase()||minted.status!=='success')throw new Error('Destination receipt failed');
 const matching=minted.logs.filter(l=>l.address.toLowerCase()===transmitter.toLowerCase()).filter(l=>{try{const a=decodeEventLog({abi:[received],data:l.data,topics:l.topics}).args;return a.nonce.toLowerCase()===nonce.toLowerCase()&&a.sourceDomain===6&&a.finalityThresholdExecuted===Number(BigInt('0x'+message.slice(290,298)))&&a.sender.toLowerCase()===('0x'+message.slice(90,154)).toLowerCase()&&a.messageBody.toLowerCase()===('0x'+message.slice(298)).toLowerCase();}catch{return false;}});
 const transfers=minted.logs.filter(l=>l.address.toLowerCase()===destinationToken.toLowerCase()).filter(l=>{try{const a=decodeEventLog({abi:transferAbi,eventName:'Transfer',data:l.data,topics:l.topics}).args;return a.from==='0x0000000000000000000000000000000000000000'&&getAddress(a.to)===account&&a.value===amount-evidence.feeExecuted;}catch{return false;}});
 if(matching.length!==1||transfers.length!==1)throw new Error('Destination receipt binding failed: MessageReceived='+matching.length+', USDC mint='+transfers.length);
 if((await dest.getBlock({blockNumber:minted.blockNumber})).hash!==minted.blockHash)throw new Error('Destination receipt not canonical');
 if(!record.destinationTx)journal.recordHash(id,'destinationTx',hash);
 if(deliveryStatus({receiptVerified:true,canonical:true,finalityVerified:sourceFinalized&&finalized.number>=minted.blockNumber})==='Completed'){if(record.state!=='delivered')journal.advance(id,'delivered');return 'Completed — destination mint verified; finality pending (finalized block '+finalized.number+' / required '+minted.blockNumber+')';}
 journal.advance(id,'settled');return 'Settled — new transfers unlocked';
 });
}
