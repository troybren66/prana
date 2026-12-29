/* Grocery list, grouped by aisle so it works in any store.
   at: where it is easy to find. 'any' = most supermarkets (Kroger, Publix, Safeway, Target, Walmart, H-E-B…).
   f: 'w' weekly, 'm' monthly, 'once' one-time.
   home: true = only needed for the Home cooking recipes (hidden for people who cook Quick and simple).
   Brands are suggestions. A clean-label equivalent is always fine. */
window.PRANA = window.PRANA || {};

/* Shared by the grocery list and the notes under recipe ingredients. */
PRANA.ingredientNotes = {
 bread:{name:'Chapati (roti)', match:/\b(?:chapatis?|rotis?)\b/i, note:'A thin, soft flatbread usually made from whole-wheat flour. Look for plain chapatis or rotis in the freezer at an Indian grocery.'},
 atta:{name:'Atta', match:/\batta\b/i, note:'Finely milled whole-wheat flour used to make chapati. Look for bags labeled whole-wheat atta.'},
 paneer:{name:'Paneer', match:/\bpaneer\b/i, note:'A fresh, mild Indian cheese that holds its shape when cooked. Look for a chilled block you can cut into cubes.',
  photo:'paneer',alt:'A pale block of fresh paneer cheese beside several cut cubes.'},
 ghee:{name:'Ghee', match:/\bghee\b/i, note:'Clarified butter with a nutty flavor. It comes in a jar and is made from milk.',
  photo:'ghee',alt:'A clear jar and a spoon of pale golden ghee.'},
 semolina:{name:'Fine semolina (sooji or rava)', match:/\b(?:semolina|sooji|rava)\b/i, note:'Ground wheat used to make upma. Look for a fine grind labeled sooji, rava, or fine semolina.'},
 poha:{name:'Poha', match:/\bpoha\b/i, note:'Rice pressed into thin flakes. Look for thick poha for this recipe, so the flakes stay intact after rinsing.'},
 besan:{name:'Besan', match:/\b(?:besan|chickpea flour)\b/i, note:'Flour made from ground chickpeas. Look for besan or gram flour.'},
 millet:{name:'Millet', match:/\bmillet\b/i, note:'A small, round grain with a mild flavor. It softens into porridge as it cooks.'},
 moong:{name:'Split yellow moong dal', match:/\b(?:moong|mung) dal\b/i, note:'Split, hulled mung beans that cook soft. Look for a bag of small yellow halves. Whole green mung beans are sold separately.'},
 toor:{name:'Toor dal', match:/\btoor(?: dal)?\b/i, note:'Split pigeon peas. Look for a bag labeled toor or arhar dal.'},
 hing:{name:'Hing (asafoetida)', match:/\b(?:hing|asafoetida)\b/i, note:'A strong savory seasoning used by the pinch. Some blends contain wheat. If you avoid gluten, look for one labeled gluten-free.'},
 curry:{name:'Curry leaves', match:/\bcurry leaves\b/i, note:'Aromatic leaves used to flavor hot oil or ghee. Look for packets of fresh curry leaves in the produce section at an Indian grocery.'},
 tahini:{name:'Tahini', match:/\btahini\b/i, note:'A smooth paste made from ground sesame seeds. Look for a plain jar among the nut butters or near Middle Eastern ingredients.'},
 tulsi:{name:'Tulsi tea', match:/\btulsi\b/i, note:'An herbal tea made with holy basil. Look for plain tulsi tea bags in the herbal tea aisle.'},
 polenta:{name:'Polenta', match:/\b(?:polenta|cornmeal)\b/i, note:'Cornmeal that cooks into a thick porridge. Buy dry polenta or cornmeal for this recipe.'},
 makhana:{name:'Makhana (fox nuts)', match:/\b(?:makhana|fox nuts)\b/i, note:'Small white puffs with a popcorn-like crunch when toasted. Look for plain makhana in an Indian grocery.'}
};

PRANA.stores = {
 any:{name:'Any supermarket',short:'Most supermarkets'},
 wf:{name:'Whole Foods',short:'Whole Foods',q:'Whole Foods Market'},
 tj:{name:'Trader Joe\'s',short:'Trader Joe\'s',q:'Trader Joe\'s'},
 sp:{name:'Sprouts',short:'Sprouts',q:'Sprouts Farmers Market'},
 co:{name:'Costco',short:'Costco',q:'Costco'},
 in:{name:'Indian grocery',short:'Indian grocery',q:'Indian grocery store'},
 fm:{name:'Farmers market',short:'Farmers market',q:'farmers market'},
 on:{name:'Online',short:'Online'}
};

/* Buttons in "Find stores near me". Each opens your phone's map app with that search. */
PRANA.nearby = [
 {q:'Indian grocery store',label:'Indian grocery',why:'Best prices on dal, basmati, ghee, hing and whole spices. Patel Brothers is a national chain.'},
 {q:'farmers market',label:'Farmers market',why:'The freshest produce and local raw honey. Check the season and hours.'},
 {q:'Whole Foods Market',label:'Whole Foods',why:'Organic pantry, dairy, ghee and frozen vegetables.'},
 {q:'Trader Joe\'s',label:'Trader Joe\'s',why:'Frozen rice and quinoa, steamed lentils, cheap produce.'},
 {q:'Sprouts Farmers Market',label:'Sprouts',why:'Bulk bins for grains, nuts and spices.'},
 {q:'natural food co-op',label:'Health food co-op',why:'Bulk spices, local produce and good staff advice.'},
 {q:'Costco',label:'Costco',why:'Big bags of nuts, dates, frozen vegetables and ghee.'}
];

PRANA.shop = [
 {cat:'Fresh produce',items:[
  {id:'greens',n:'Leafy greens: baby spinach or mixed greens',size:'1 large tub',f:'w',at:['any','tj','wf','fm']},
  {id:'cucumber',n:'Cucumbers',size:'3',f:'w',at:['any','fm']},
  {id:'avocado',n:'Avocados',size:'3',f:'w',at:['any','tj','co']},
  {id:'lemon',n:'Lemons and limes',size:'4 + 2',f:'w',at:['any']},
  {id:'sweetpotato',n:'Sweet potatoes',size:'3 medium',f:'w',at:['any','fm']},
  {id:'fruit',n:'Seasonal sweet fruit: apples, pears, papaya, berries, mango',size:'7–10 pieces',f:'w',at:['any','fm']},
  {id:'cilantro',n:'Fresh cilantro and ginger root',size:'1 bunch + 1 knob',f:'w',at:['any','in']},
  {id:'herbs',n:'Fresh herbs: mint or basil',size:'1 bunch',f:'w',at:['fm','any']},
  {id:'carrot',n:'Carrots',size:'2 lb',f:'w',at:['any','fm','co'],home:true},
  {id:'zucchini',n:'Zucchini',size:'3',f:'w',at:['any','fm'],home:true},
  {id:'beans',n:'Green beans',size:'1 lb',f:'w',at:['any','fm'],home:true},
  {id:'cauli',n:'Cauliflower or broccoli',size:'1 head',f:'w',at:['any','fm'],home:true},
  {id:'squash',n:'Butternut squash (or pre-cut cubes)',size:'1',f:'w',at:['any','tj','fm'],home:true},
  {id:'fennel',n:'Fennel bulb and celery',size:'1 each',f:'w',at:['any','wf'],home:true},
  {id:'kale',n:'Kale or chard',size:'1 bunch',f:'w',at:['any','fm'],home:true},
  {id:'apples',n:'Apples for stewing',size:'4',f:'w',at:['any','fm'],home:true},
  {id:'parsley',n:'Parsley',size:'2 bunches',f:'w',at:['any','fm'],home:true},
  {id:'curry',n:'Fresh curry leaves (freeze the extra)',size:'1 pack',f:'m',at:['in'],home:true}
 ]},
 {cat:'Dairy',items:[
  {id:'milk',n:'Whole milk',rec:'Straus, Organic Valley, or store organic',size:'½ gallon',f:'w',at:['any','wf']},
  {id:'greek',n:'Plain whole-milk Greek yogurt',rec:'Straus, Maple Hill, Fage',size:'32 oz',f:'w',at:['any','tj','co']},
  {id:'paneer',n:'Paneer',rec:'Gopi, Nanak, or any fresh paneer',size:'8 oz',f:'w',at:['in','wf','sp']},
  {id:'yogurt',n:'Extra plain yogurt, for raita, lassi and buttermilk',size:'32 oz',f:'w',at:['any','in','co'],home:true},
  {id:'almondmilk',n:'Unsweetened almond milk (optional, for vegan swaps)',size:'½ gallon',f:'w',at:['any','tj','co']},
  {id:'ghee',n:'Ghee',rec:'4th & Heart, Ancient Organics, Kirkland, or Indian-grocery ghee',size:'1 jar',f:'m',at:['any','in','tj','co']}
 ]},
 {cat:'Grains & legumes',items:[
  {id:'basmati',n:'White basmati rice',rec:'Lundberg, Royal, or Indian-grocery basmati',size:'2 lb bag',f:'m',at:['any','in','co']},
  {id:'moong',n:'Split yellow moong dal',rec:'Indian grocery is cheapest',size:'2 lb bag',f:'m',at:['in','on']},
  {id:'oats',n:'Rolled or quick oats',rec:'Bob\'s Red Mill or store brand',size:'1 bag',f:'m',at:['any']},
  {id:'frozenrice',n:'Frozen rice pouches (brown or jasmine)',size:'2 boxes',f:'w',at:['tj','wf','co']},
  {id:'quinoa',n:'Quinoa (frozen or dry)',size:'1 bag',f:'m',at:['any','tj','co']},
  {id:'lentils',n:'Steamed lentils, ready to eat',rec:'Trader Joe\'s or Melissa\'s; or canned lentils, rinsed',size:'2 packages',f:'w',at:['tj','any']},
  {id:'chickpeas',n:'Chickpeas, no salt added',rec:'Eden Organic or store brand',size:'3 cans',f:'m',at:['any']},
  {id:'semolina',n:'Semolina (sooji or rava), fine',size:'2 lb',f:'m',at:['in','on'],home:true},
  {id:'poha',n:'Thick poha (flattened rice)',size:'2 lb',f:'m',at:['in','on'],home:true},
  {id:'besan',n:'Besan (chickpea flour)',size:'2 lb',f:'m',at:['in','any','sp'],home:true},
  {id:'atta',n:'Whole-wheat atta flour, for chapati',size:'5 lb',f:'m',at:['in'],home:true},
  {id:'toor',n:'Toor dal',size:'2 lb',f:'m',at:['in','on'],home:true},
  {id:'mung',n:'Whole green mung beans, for soup and sprouting',size:'2 lb',f:'m',at:['in','sp','on'],home:true},
  {id:'millet',n:'Millet',size:'1 lb',f:'m',at:['sp','wf','in','on'],home:true},
  {id:'polenta',n:'Polenta (cornmeal)',size:'1 bag',f:'m',at:['any','tj'],home:true},
  {id:'pasta',n:'Whole-wheat pasta',size:'1 box',f:'m',at:['any','tj'],home:true},
  {id:'cannellini',n:'Cannellini beans',size:'2 cans',f:'m',at:['any'],home:true},
  {id:'bread',n:'Whole-wheat chapatis or rotis',rec:'Frozen, from the Indian grocery freezer; choose plain, unleavened ones',size:'1 pack; keep frozen',f:'m',at:['in']}
 ]},
 {cat:'Frozen',items:[
  {id:'frozenveg',n:'Plain frozen vegetables: broccoli, green beans, peas, spinach',size:'4 bags',f:'w',at:['any','co']},
  {id:'steamveg',n:'Plain steam-in-bag vegetables (unseasoned)',size:'2 bags',f:'w',at:['any']}
 ]},
 {cat:'Nuts, seeds & sweet',items:[
  {id:'nuts',n:'Raw almonds and walnuts',size:'1 bag each',f:'m',at:['any','co','tj']},
  {id:'dates',n:'Medjool dates',size:'1 container',f:'m',at:['any','co','tj']},
  {id:'seeds',n:'Hemp hearts or pumpkin seeds',size:'1 bag',f:'m',at:['any','co']},
  {id:'almondbutter',n:'Almond butter',rec:'Justin\'s, 365, or Kirkland',size:'1 jar',f:'m',at:['any','co']},
  {id:'tahini',n:'Tahini',rec:'Soom, Artisana, or store brand',size:'1 jar',f:'m',at:['any','in']},
  {id:'honey',n:'Raw honey, local if you can',size:'1 jar',f:'m',at:['fm','any']},
  {id:'cashews',n:'Raw cashews',size:'1 bag',f:'m',at:['any','co','in'],home:true},
  {id:'coconut',n:'Unsweetened shredded coconut',size:'1 bag',f:'m',at:['any','in'],home:true},
  {id:'makhana',n:'Makhana (fox nuts)',size:'1 bag',f:'m',at:['in','on'],home:true},
  {id:'sesame',n:'Sesame seeds and toasted sesame oil',rec:'Toasted oil is for cooking only',size:'1 each',f:'m',at:['any','in'],home:true},
  {id:'coconutmilk',n:'Coconut milk',size:'2 cans',f:'m',at:['any','tj','co'],home:true}
 ]},
 {cat:'Spices & oils',items:[
  {id:'spices',n:'Cumin seed, ground coriander, turmeric, cardamom, cinnamon, fennel seed, ground ginger',rec:'Indian grocery is a fraction of the supermarket price',size:'1 each',f:'m',at:['in','any','sp']},
  {id:'hing',n:'Hing (asafoetida): the classic swap for onion and garlic',size:'1 small jar',f:'m',at:['in','on']},
  {id:'kitchari',n:'Kitchari spice mix (optional)',rec:'Banyan Botanicals',size:'1 bag',f:'m',at:['on']},
  {id:'salt',n:'Pink or sea salt',size:'1 jar',f:'m',at:['any']},
  {id:'pepper',n:'Black pepper',size:'1 jar',f:'m',at:['any']},
  {id:'olive',n:'Extra-virgin olive oil',size:'1 bottle',f:'m',at:['any','co']},
  {id:'mustard',n:'Black mustard seeds, ajwain, bay leaves',size:'1 each',f:'m',at:['in','on'],home:true},
  {id:'whole',n:'Whole spices: cardamom pods, cinnamon sticks, cloves',size:'1 each',f:'m',at:['in','any'],home:true},
  {id:'nutmeg',n:'Nutmeg, dried oregano, rosemary',size:'1 each',f:'m',at:['any'],home:true},
  {id:'saffron',n:'Saffron (optional)',size:'1 small pack',f:'m',at:['in','tj','co'],home:true},
  {id:'coconutoil',n:'Coconut oil, for vegan cooking',size:'1 jar',f:'m',at:['any','tj','co'],home:true}
 ]},
 {cat:'Drinks',items:[
  {id:'tulsi',n:'Tulsi tea',rec:'Organic India: Original, Sweet Rose or Ginger. Pregnant or on blood-sugar medicine? Ask your doctor first.',size:'2 boxes',f:'m',at:['any','wf','sp']},
  {id:'goldenmilk',n:'Golden milk blend (optional)',rec:'Gaia Herbs',size:'1 jar',f:'m',at:['wf','sp','on']},
  {id:'coconutwater',n:'Unsweetened coconut water',size:'2 bottles',f:'w',at:['any','tj','co']}
 ]},
 {cat:'Purification kit',items:[
  {n:'Tongue scraper (stainless steel or copper)',size:'1',f:'once',at:['any','on']},
  {n:'Neti pot + saline packets',rec:'Any pharmacy (CVS, Walgreens)',size:'1 pot + 1 box',f:'once',at:['any','on']},
  {n:'Distilled water, for neti',size:'1 gallon',f:'m',at:['any']},
  {n:'Dry brush or raw-silk gloves, for dry brushing',rec:'Natural bristle (sisal, cactus or boar), soft to medium, with a long handle',size:'1',f:'once',at:['any','wf','on']},
  {n:'Unscented candle for trataka',size:'1',f:'once',at:['any']},
  {n:'Sesame or coconut oil for self-massage and oil pulling',rec:'Plain sesame oil, light gold and not toasted. Any pure brand, organic is fine',size:'1 bottle',f:'m',at:['any','in']}
 ]},
 {cat:'Kitchen kit (one time)',items:[
  {n:'Pressure cooker (Instant Pot 6-qt) or a heavy pot with a lid',size:'1',f:'once',at:['co','on','any']},
  {n:'Electric kettle',rec:'Optional. A small saucepan works too.',size:'1',f:'once',at:['any','on']},
  {n:'Single-serve blender',size:'1',f:'once',at:['any','on']},
  {n:'Glass storage containers',size:'1 set',f:'once',at:['any','co']}
 ]}
];

/* Which shopping items each recipe needs. Used by "Build my list from this week's menu".
   Keys are meal ids (content/meals.js and meals-home.js); values are shop item ids above. */
PRANA.needs = {
 b1:['oats','dates','ghee','spices','nuts'], b2:['fruit','nuts'], b3:['greek','honey','seeds','spices'], b4:['bread','almondbutter','tulsi','honey','spices'], b5:['milk','dates','almondbutter','spices'],
 l1:['moong','basmati','kitchari','spices','hing','ghee','salt','frozenveg','lemon','cilantro'], l2:['frozenrice','lentils','greens','ghee','spices','salt','lemon'],
 l3:['greens','cucumber','avocado','chickpeas','seeds','olive','lemon','salt','spices'], l4:['sweetpotato','quinoa','tahini','greens','lemon','salt','spices'], l5:['paneer','frozenveg','spices','hing','salt','frozenrice','ghee'],
 d1:['moong','basmati','kitchari','spices','hing','ghee','salt','frozenveg','lemon','cilantro'], d2:['steamveg','frozenrice','ghee','salt','lemon','spices'], d3:['sweetpotato','greens','ghee','salt','spices','lentils'], d4:['lentils','frozenveg','kitchari','ghee','salt','lemon','spices'],
 s1:['fruit'], s2:['dates','nuts'], s3:['coconutwater','lemon','salt'], e1:['milk','goldenmilk','ghee','honey'], e2:['tulsi'],
 hb1:['semolina','ghee','mustard','spices','curry','hing','cilantro','carrot','frozenveg','beans','cashews','salt','lemon'], hb2:['poha','ghee','mustard','spices','curry','hing','frozenveg','cashews','salt','lemon','cilantro','coconut'],
 hb3:['besan','spices','mustard','hing','salt','cilantro','greens','ghee','herbs','coconut','lemon'], hb4:['apples','ghee','spices','whole','dates'], hb5:['millet','milk','dates','spices','nuts','ghee'],
 hb6:['basmati','cilantro','salt','kale','sesame'], hb7:['quinoa','milk','dates','spices','seeds','ghee'],
 hl1:['toor','spices','salt','ghee','hing','cilantro','curry','basmati','cauli','beans','frozenveg','yogurt','cucumber','herbs','lemon'], hl2:['greens','paneer','ghee','spices','hing','cilantro','cashews','salt','lemon'],
 hl3:['basmati','ghee','mustard','cashews','curry','hing','spices','cilantro','lemon','salt'], hl4:['quinoa','ghee','spices','mustard','whole','carrot','beans','frozenveg','salt','cilantro','lemon'],
 hl5:['carrot','beans','zucchini','sweetpotato','coconutmilk','coconutoil','spices','curry','hing','cilantro','salt','lemon','basmati'], hl6:['mung','cucumber','carrot','coconut','cilantro','lemon','spices','salt','pepper'],
 hl7:['atta','salt','ghee','moong','spices','hing','cilantro','lemon'], hl8:['quinoa','zucchini','carrot','chickpeas','olive','spices','nutmeg','salt','cucumber','parsley','herbs','tahini','lemon'],
 hl9:['quinoa','parsley','herbs','cucumber','chickpeas','lemon','olive','salt','spices'], hl10:['pasta','zucchini','frozenveg','herbs','seeds','lemon','olive','salt'],
 hd1:['mung','spices','salt','carrot','greens','ghee','hing','cilantro','lemon'], hd2:['carrot','ghee','cilantro','spices','salt','coconutmilk','lemon'], hd3:['squash','ghee','cilantro','spices','nutmeg','salt','seeds'],
 hd4:['olive','fennel','carrot','zucchini','kale','cannellini','salt','nutmeg','herbs','lemon'], hd5:['basmati','cauli','carrot','beans','zucchini','tahini','lemon','spices','salt','sesame'], hd6:['polenta','milk','salt','ghee','kale','nutmeg','lemon'],
 hs1:['yogurt','honey','spices'], hs2:['yogurt','spices','salt','cilantro'], hs3:['spices'], hs4:['dates','nuts','cashews','coconut','spices','salt'], hs5:['makhana','ghee','spices','salt'], hs6:['milk','nuts','saffron','spices']
};
