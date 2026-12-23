// Only PF2e currency stacks count here. Never include ordinary treasure or crafting stock.
const rates={pp:1000,gp:100,sp:10,cp:1};
const split=cp=>({gp:Math.floor(cp/100),sp:Math.floor(cp%100/10),cp:cp%10});
function balance(actor){
  const cp=(actor.inventory.currency??actor.inventory.coins)?.copperValue;
  if(!Number.isSafeInteger(cp)||cp<0)throw Error('Cannot verify the character’s coin balance.');
  return cp;
}
export async function refund(actor,cp){
  if(!cp)return;
  const inv=actor.inventory,before=balance(actor);
  await (inv.addCurrency??inv.addCoins).call(inv,split(cp));
  if(balance(actor)!==before+cp)throw Error('Coin refund incomplete. Check the character inventory before retrying.');
}
function stacks(actor){
  return (actor.itemTypes?.treasure??[]).filter(i=>i.isCurrency&&Object.hasOwn(rates,i.unit)&&i.quantity>0);
}
// Spend smaller denominations first, then break one larger coin if needed.
async function spendStacks(actor,rows,cp){
  let due=cp;
  for(const row of rows.sort((a,b)=>rates[a.unit]-rates[b.unit])){
    if(!due)break;
    const unit=rates[row.unit],qty=row.quantity,take=Math.min(qty,Math.ceil(due/unit));
    if(actor.items.get(row.id)?.quantity!==qty)throw Error('Coin stack changed.');
    if(qty===take)await row.delete();
    else await row.update({'system.quantity':qty-take});
    const live=actor.items.get(row.id);
    if((live?.quantity??0)!==qty-take)throw Error('Coin stack update cancelled.');
    due-=take*unit;
    if(due<0){await refund(actor,-due);return;}
  }
  if(due)throw Error('Insufficient coins.');
}
export async function pay(actor,cp){
  if(!Number.isSafeInteger(cp)||cp<0)throw Error('Invalid coin payment.');
  if(!cp)return false;
  const before=balance(actor);
  if(before<cp)throw Error('Insufficient coins.');
  try{
    const rows=stacks(actor);
    if(rows.length&&rows.reduce((n,i)=>n+rates[i.unit]*i.quantity,0)===before){
      await spendStacks(actor,rows,cp);
    }else{
      const inv=actor.inventory;
      const ok=await (inv.removeCurrency??inv.removeCoins).call(inv,split(cp),{byValue:true});
      if(ok===false)throw Error('Insufficient coins.');
    }
    if(balance(actor)!==before-cp)throw Error('Coin balance did not decrease by the exact cost. Payment stopped.');
    return true;
  }catch(error){
    const removed=before-balance(actor);
    if(removed>0&&removed<=cp+999)await refund(actor,removed);
    else if(removed!==0)throw Error('Unexpected inventory change. Check coins with the GM before retrying.',{cause:error});
    throw error;
  }
}
