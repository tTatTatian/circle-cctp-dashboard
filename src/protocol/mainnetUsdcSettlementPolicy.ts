export type UsdcSettlementEvidence={
 sourceFinalized:boolean;destinationFinalized:boolean;sourceIdentityVerified:boolean;destinationIdentityVerified:boolean;
 tokenIdentityVerified:boolean;intentAuthenticated:boolean;independentReceiptAgreement:boolean;nonceConsumed:boolean;
 historicalAttestationVerified:boolean;transactionPrestateVerified:boolean;exactDeliveryVerified:boolean;
};
export function missingUsdcSettlementEvidence(e:Partial<UsdcSettlementEvidence>){
 const required:readonly (keyof UsdcSettlementEvidence)[]=['sourceFinalized','destinationFinalized','sourceIdentityVerified','destinationIdentityVerified','tokenIdentityVerified','intentAuthenticated','independentReceiptAgreement','nonceConsumed','historicalAttestationVerified','transactionPrestateVerified','exactDeliveryVerified'];
 return required.filter(k=>e[k]!==true);
}
// Diagnostic policy only. Caller-supplied booleans are not authenticated proof.
