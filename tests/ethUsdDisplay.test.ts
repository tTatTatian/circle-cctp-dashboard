import {test} from 'node:test';import assert from 'node:assert/strict';import {formatEthUsd,validEthUsdRate} from '../src/protocol/ethUsdDisplay';
const now=1798210000000,rate={answer:300000000000n,decimals:8,updatedAt:now-1000,roundId:1n};
test('ETH USD display rounds cents without changing wei or inventing stale price',()=>{
 assert.equal(formatEthUsd(1000000000000000n,rate,now),'≈ $3.00');
 assert.equal(formatEthUsd(1n,rate,now),'≈ <$0.01');assert.equal(formatEthUsd(0n,rate,now),'≈ $0.00');
 assert.equal(formatEthUsd(1n,undefined,now),'USD estimate unavailable');assert.equal(formatEthUsd(1n,rate,now+7200000),'USD estimate unavailable');
 assert.equal(validEthUsdRate({...rate,answer:-1n},now),false);
});
