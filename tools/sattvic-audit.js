/* Checks every recipe for non-sattvic ingredients. Run: node tools/sattvic-audit.js */
global.window=global;['meals','meals-home'].forEach(f=>require(require('path').join(__dirname,'..','content',f+'.js')));
const bad=/\b(onions?|garlic|leeks?|shallots?|scallions?|chives?|mushrooms?|meat|chicken|beef|pork|fish|eggs?|alcohol|wine|beer|vinegar|chil(i|li|e)s?|cayenne|jalape|hot sauce|tomato(es)?|yeast|miso|soy sauce|coffee|feta|olives?(?! oil))\b/i;
const fruit=/\b(banana|berr(y|ies)|mango|strawberr|apple|pear|grape|orange|pineapple)/i, dairy=/\b(milk|yogurt|lassi|cream|paneer)\b/i;
let n=0;
for(const m of [...PRANA.meals,...PRANA.homeMeals]){
  const txt=[m.name,m.portion,...m.items,...m.steps].join(' | ');
  const hit=txt.match(bad); if(hit){console.log('FORBIDDEN',m.id,hit[0]);n++}
  const ing=m.items.join(' ');
  if(fruit.test(ing)&&dairy.test(ing.replace(/almond milk|coconut milk/gi,''))){console.log('FRUIT+DAIRY',m.id);n++}
  if(/honey/i.test(ing)&&/(simmer|boil|bake|cook)/i.test(m.steps.join(' '))&&!/not heat|cooled|never heat/i.test(m.steps.join(' ')+m.why)) {console.log('CHECK HONEY',m.id);}
}
console.log(n?n+' problems':'Sattvic audit passed: '+(PRANA.meals.length+PRANA.homeMeals.length)+' recipes');
