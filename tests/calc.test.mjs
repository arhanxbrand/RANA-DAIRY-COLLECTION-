import { buildReport, dayMatrix, balances } from '../js/calc.js';
import assert from 'node:assert';
const customers=[{id:'a',name:'Ahmed',is_supplier:true},{id:'l',name:'Ali',is_supplier:true},{id:'h',name:'Ahmed Hotel',is_buyer:true}];
const e=(c,d,s,q,r,extra={})=>({customer_id:c,entry_date:d,shift:s,quantity_kg:q,rate:r,amount:q*(r||0),...extra});
const collections=[e('a','2026-12-01','morning',3,100),e('a','2026-12-01','evening',2,100),e('l','2026-12-01','morning',4,100),e('l','2026-12-02','evening',3,null)];
const sales=[e('h','2026-12-01','morning',10,150,{paid:false}),e('h','2026-12-02','evening',2,150,{paid:true})];
const r=buildReport({customers,collections,sales},'2026-12-01','2026-12-07');
assert.equal(r.totals.collected,12); assert.equal(r.totals.collMorning,7); assert.equal(r.totals.collEvening,5);
assert.equal(r.totals.sold,12); assert.equal(r.totals.remaining,0);
assert.equal(r.totals.purchaseAmt,900); assert.equal(r.totals.saleAmt,1800);
assert.equal(r.totals.profit,900); assert.equal(r.totals.paidAmt,300); assert.equal(r.totals.unpaidAmt,1500);
assert.equal(r.oversoldDays.length,1); assert.equal(r.oversoldDays[0].date,'2026-12-01'); // 10 sold vs 9 collected
assert.equal(r.days.length,7); assert.equal(r.suppliers[0].name,'Ahmed'); assert.equal(r.suppliers[0].total,5);
assert.equal(buildReport({customers,collections:[e('a','2026-12-01','morning',3,null)],sales},'2026-12-01','2026-12-01').totals.profit,null);
const m=dayMatrix(collections,customers,'2026-12-01',{from:'2026-12-01',to:'2026-12-07'});
assert.deepEqual([m[0].morning,m[0].evening,m[0].day,m[0].week],[3,2,5,5]);
const b=balances({customers,collections,sales,payments:[{customer_id:'a',direction:'paid',amount:200}]});
assert.equal(b.find(x=>x.customer.id==='a').payable,300); assert.equal(b.find(x=>x.customer.id==='h').unpaidSales,1500);
console.log('calc OK');
