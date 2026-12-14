// Adapter evidence must be independently verified for the selected protocol,
// token, recipient, amount and canonical destination transaction.
export type DeliveryEvidence={receiptVerified:boolean;canonical:boolean;finalityVerified:boolean};
export type DeliveryStatus='Processing'|'Completed'|'Finalized';
export function deliveryStatus(e:DeliveryEvidence):DeliveryStatus{
 if(!e.receiptVerified||!e.canonical)return 'Processing';
 return e.finalityVerified?'Finalized':'Completed';
}
