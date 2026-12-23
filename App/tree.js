/* ============================================================
   A tiny decision tree (ID3) that decides which store aisle an
   ingredient belongs in. It trains in the browser, in a few
   milliseconds, from labeled examples below plus any corrections
   the user makes on the grocery list.

   How it works, in one breath:
   1. Turn each item name into yes/no features:
        w:pepper      the name contains the word "pepper"
        last:powder   the name ends with "powder" (usually the noun)
        kw:Spices     the old keyword list thinks "Spices"
   2. Grow the tree: at each node, pick the one question that best
      separates the aisles (highest information gain), split the
      examples into "yes" and "no", and repeat until a node is pure.
   3. To classify, start at the root and answer questions until you
      reach a leaf. The path you took *is* the explanation.
   ============================================================ */

const TRAINING = {
  'Produce': `onion|red onion|yellow onion|garlic|garlic clove|shallot|tomato|cherry tomatoes|roma tomatoes|lettuce|romaine lettuce|
    spinach|baby spinach|bell pepper|red bell pepper|green bell pepper|jalapeno|jalapeno pepper|serrano pepper|poblano pepper|carrot|
    potato|sweet potato|russet potatoes|lime|lemon|lime juice|lemon juice|lemon zest|cilantro|parsley|flat-leaf parsley|avocado|
    cucumber|celery|celery stalks|broccoli|cauliflower|mushrooms|cremini mushrooms|apple|banana|ginger|scallions|green onions|kale|
    zucchini|basil|basil leaves|thyme sprigs|rosemary sprigs|mint leaves|dill|corn on the cob|cabbage|asparagus|green beans|eggplant|
    butternut squash|strawberries|blueberries|arugula|leek|radish|orange|mango|peach`,
  'Meat & Seafood': `chicken breast|chicken breasts|chicken thighs|whole chicken|chicken wings|ground beef|beef chuck|flank steak|steak|
    pork chops|pork shoulder|pork tenderloin|bacon|italian sausage|sausage|ground turkey|turkey breast|shrimp|salmon fillet|salmon|
    cod|white fish|tilapia|ham|prosciutto|chorizo|lamb|baby back ribs|scallops|tofu|firm tofu|ground pork`,
  'Dairy & Eggs': `milk|whole milk|butter|unsalted butter|salted butter|cheddar cheese|shredded cheddar|parmesan|parmesan cheese|mozzarella|
    fresh mozzarella|feta|feta cheese|goat cheese|ricotta|cream cheese|heavy cream|whipping cream|sour cream|greek yogurt|plain yogurt|
    egg|eggs|egg yolks|egg whites|buttermilk|half and half|monterey jack cheese`,
  'Bakery': `bread|sourdough bread|baguette|flour tortillas|corn tortillas|tortillas|hamburger buns|dinner rolls|bagels|pita|pita bread|
    naan|pizza dough|ciabatta|brioche buns|english muffins|crusty bread`,
  'Frozen': `frozen peas|peas|frozen corn|frozen spinach|frozen berries|ice cream|vanilla ice cream|frozen shrimp|frozen puff pastry|
    puff pastry|frozen mixed vegetables|frozen pie crust|frozen broccoli`,
  'Pantry': `flour|all-purpose flour|bread flour|sugar|brown sugar|powdered sugar|olive oil|extra-virgin olive oil|vegetable oil|sesame oil|
    canola oil|coconut oil|rice|white rice|jasmine rice|basmati rice|pasta|spaghetti|penne|black beans|kidney beans|chickpeas|
    chicken broth|chicken stock|beef broth|vegetable stock|vegetable broth|soy sauce|fish sauce|hot sauce|worcestershire sauce|
    balsamic vinegar|red wine vinegar|apple cider vinegar|tomato paste|tomato sauce|crushed tomatoes|canned tuna|honey|maple syrup|
    baking powder|baking soda|vanilla extract|yeast|egg noodles|rice noodles|lentils|rolled oats|oats|cornstarch|ketchup|
    dijon mustard|mayonnaise|peanut butter|coconut milk|breadcrumbs|panko breadcrumbs|chocolate chips|cocoa powder|walnuts|almonds|
    pecans|raisins|quinoa|couscous|salsa|marinara sauce|capers|olives|anchovies|chipotle peppers in adobo`,
  'Spices': `salt|kosher salt|sea salt|black pepper|pepper|cumin|paprika|smoked paprika|oregano|dried oregano|cinnamon|chili powder|
    garlic powder|onion powder|turmeric|cayenne pepper|cayenne|bay leaves|bay leaf|nutmeg|italian seasoning|taco seasoning|
    dried thyme|dried basil|curry powder|garam masala|coriander|whole cloves|allspice|red pepper flakes|everything bagel seasoning`
};

/* ---------- features ---------- */
function stem(w){
  if(w.length>4 && w.endsWith('ies')) return w.slice(0,-3)+'y';     // berries -> berry
  if(w.length>4 && w.endsWith('oes')) return w.slice(0,-2);         // tomatoes -> tomato
  if(w.length>3 && w.endsWith('s') && !/(ss|us)$/.test(w)) return w.slice(0,-1);
  return w;
}
function tokens(name){
  return String(name||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'')
    .replace(/[^a-z\s]/g,' ').split(/\s+/).filter(Boolean).map(stem);
}
function features(name){
  const f = new Set();
  const ws = tokens(name);
  ws.forEach(w=>f.add('w:'+w));
  if(ws.length) f.add('last:'+ws[ws.length-1]);
  // the old hand-written keyword rules become just another input the tree can trust or overrule
  const t = String(name||'').toLowerCase();
  if(typeof CATEGORY_KEYWORDS!=='undefined')
    for(const cat in CATEGORY_KEYWORDS) if(CATEGORY_KEYWORDS[cat].some(k=>t.includes(k))) f.add('kw:'+cat);
  return f;
}
function describeFeature(f){
  const [kind,val] = [f.slice(0,f.indexOf(':')), f.slice(f.indexOf(':')+1)];
  if(kind==='w') return `mention “${val}”`;
  if(kind==='last') return `end with “${val}”`;
  return `match a ${val} keyword`;
}

/* ---------- learning ---------- */
function entropy(counts, total){
  let h=0; for(const k in counts){ const p=counts[k]/total; if(p>0) h-=p*Math.log2(p); } return h;
}
function tally(exs){
  const c={}; let n=0; for(const e of exs){ c[e.label]=(c[e.label]||0)+e.weight; n+=e.weight; } return {c,n};
}
function majority(c){ return Object.keys(c).sort((a,b)=>c[b]-c[a])[0]; }

function grow(exs, depth){
  const {c,n} = tally(exs);
  const leaf = { leaf:true, label:majority(c), counts:c, n:exs.length };
  if(Object.keys(c).length<=1 || depth>=14) return leaf;
  const base = entropy(c,n);
  const candidates = new Set(); exs.forEach(e=>e.f.forEach(x=>candidates.add(x)));
  let best=null, bestGain=1e-9;
  for(const feat of candidates){
    const yes=[], no=[];
    for(const e of exs) (e.f.has(feat)?yes:no).push(e);
    if(!yes.length || !no.length) continue;
    const ty=tally(yes), tn=tally(no);
    const gain = base - (ty.n/n)*entropy(ty.c,ty.n) - (tn.n/n)*entropy(tn.c,tn.n);
    // ties: prefer the feature that sorts first, so training is deterministic
    if(gain>bestGain+1e-12 || (Math.abs(gain-bestGain)<=1e-12 && best && feat<best.feat)){
      bestGain=gain; best={feat,yes,no};
    }
  }
  if(!best) return leaf;   // identical features but different labels: majority vote (user corrections weigh more)
  return { feat:best.feat, yes:grow(best.yes,depth+1), no:grow(best.no,depth+1) };
}

/* labels: {itemName: category} from the user's own corrections */
function trainTree(labels){
  labels = labels||{};
  const userKeys = new Set(Object.keys(labels).map(k=>tokens(k).join(' ')));
  const exs = [];
  for(const cat in TRAINING){
    for(const raw of TRAINING[cat].split('|')){
      const name = raw.trim(); if(!name) continue;
      if(userKeys.has(tokens(name).join(' '))) continue;   // the user's answer replaces ours
      exs.push({ name, label:cat, weight:1, f:features(name) });
    }
  }
  for(const name in labels) exs.push({ name, label:labels[name], weight:5, f:features(name), mine:true });
  const root = grow(exs, 0);
  const vocab = new Set(); exs.forEach(e=>e.f.forEach(x=>vocab.add(x)));
  return { root, vocab, examples:exs.length, mine:Object.keys(labels).length, ...shape(root) };
}
function shape(node, d=0){
  if(node.leaf) return { leaves:1, depth:d };
  const a=shape(node.yes,d+1), b=shape(node.no,d+1);
  return { leaves:a.leaves+b.leaves, depth:Math.max(a.depth,b.depth) };
}

/* ---------- deciding ---------- */
function decide(model, name){
  const f = features(name);
  const path = [];
  let node = model.root;
  while(!node.leaf){
    const ans = f.has(node.feat);
    path.push({ feat:node.feat, ans });
    node = ans ? node.yes : node.no;
  }
  // not one of its words appeared in training: the tree has never seen anything like this item
  if(![...f].some(x=>model.vocab.has(x))) return { label:'Other', path, leaf:node, unknown:true };
  return { label:node.label, path, leaf:node, unknown:false };
}
