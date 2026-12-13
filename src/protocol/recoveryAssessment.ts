import type {Address,Hex} from 'viem';
import {validateV2Message,type ExpectedBurn} from './settlement';
import {verifyAttesterSignatures} from './attesterVerification';
export async function assessRecovery(input:{message:Hex;attestation:Hex;expected:ExpectedBurn;enabledAttesters:readonly Address[];threshold:number}){
 const parsed=validateV2Message(input.message,input.expected);
 if(parsed.feeExecuted>=input.expected.amount)throw new Error('Invalid executed fee');
 const signers=await verifyAttesterSignatures(input.message,input.attestation,input.enabledAttesters,input.threshold);
 return {nonce:parsed.nonce,netAmount:input.expected.amount-parsed.feeExecuted,signers,status:'requires-onchain-binding' as const,executionEnabled:false as const};
}
// No settlement transition or retry: source receipt, trusted attester configuration,
// transmitter nonce consumption and destination event binding remain mandatory.
