// The Drink Finder's matching engine. Plain functions, no React: the quiz page
// (pages/Quiz.jsx) calls these. Nothing here talks to the network.
//
// Matching is deterministic. Every beer style has a trait profile (below), and a
// drink is scored against the visitor's answers from its style, ABV and body.
// There is no AI involved.

// Built from the Brewers Association 2026 Beer Style Guidelines. Each style gets a
// score from 0 to 5 on ten traits (order in DIMS). Bitterness comes from the BA IBU
// range; hop, malt, sweetness, roast, fruit, sour, spice and body are read from the
// BA style descriptions; "crisp" is computed from body, malt, roast and sweetness.
// "ba" is the official BA style name. Ciders, seltzer, radler and sparkling water
// are not BA styles, so they are hand-profiled.
const DIMS = ['hop','bitter','malt','sweet','roast','fruit','sour','spice','body','crisp'];
const STYLE_PROFILES = {
  "amber lager": {ba:"American-Style Amber Lager", fam:"malty lager", body:"medium", tags:["balanced"], d:[1.5, 1.7, 3, 2, 0.5, 0, 0, 0, 2.5, 1.7]},
  "amber/red ale": {ba:"American-Style Amber/Red Ale", fam:"amber brown", body:"medium", tags:["malty", "hoppy"], d:[3, 2.5, 3.5, 2.5, 0.5, 0.5, 0, 0, 3, 0.8]},
  "american adjunct lager": {ba:"American-Style Lager", fam:"pale lager", body:"light", tags:["crisp"], d:[0.5, 0.7, 1.5, 1, 0, 0, 0, 0, 1.5, 3.7]},
  "american blonde ale": {ba:"Golden or Blonde Ale", fam:"golden ale", body:"light", tags:["balanced"], d:[2, 1.4, 2, 1.5, 0, 0.5, 0, 0, 2, 2.8]},
  "blonde ale": {ba:"Golden or Blonde Ale", fam:"golden ale", body:"light", tags:["balanced"], d:[2, 1.4, 2, 1.5, 0, 0.5, 0, 0, 2, 2.8]},
  "american brown ale": {ba:"American-Style Brown Ale", fam:"amber brown", body:"medium", tags:["malty", "hoppy"], d:[3, 2.7, 3.5, 2.5, 2, 0, 0, 0, 3, 0.3]},
  "american light lager": {ba:"American-Style Light Lager", fam:"pale lager", body:"light", tags:["crisp"], d:[0.3, 0.5, 1, 0.5, 0, 0, 0, 0, 1, 4.5]},
  "american pale ale": {ba:"American-Style Pale Ale", fam:"hoppy", body:"medium", tags:["hoppy"], d:[3.8, 2.9, 2.5, 1.5, 0, 1, 0, 0, 2.5, 2.1]},
  "american porter": {ba:"Robust Porter", fam:"stout porter", body:"medium", tags:["malty", "roasty"], d:[2, 2.3, 4, 2.5, 3.5, 0, 0, 0, 3.5, 0]},
  "porter": {ba:"Robust Porter", fam:"stout porter", body:"medium", tags:["malty", "roasty"], d:[2, 2.3, 4, 2.5, 3.5, 0, 0, 0, 3.5, 0]},
  "american strong ale": {ba:"Strong Ale", fam:"amber brown", body:"full", tags:["malty", "sweet"], d:[2, 1.8, 4.5, 3.5, 0.5, 1, 0, 0, 4, 0]},
  "american wheat ale": {ba:"American-Style Wheat Beer", fam:"wheat", body:"light", tags:["balanced"], d:[1.5, 1.6, 2, 1.5, 0, 1, 0, 0, 2, 2.8]},
  "wheat ale": {ba:"American-Style Wheat Beer", fam:"wheat", body:"light", tags:["balanced"], d:[1.5, 1.6, 2, 1.5, 0, 1, 0, 0, 2, 2.8]},
  "american wild ale": {ba:"American-Style Sour Ale", fam:"sour", body:"light", tags:["sour", "fruity"], d:[0.5, 0.6, 0.5, 1, 0, 2.5, 3.5, 0, 2, 2.2]},
  "wild/sour": {ba:"American-Style Sour Ale", fam:"sour", body:"light", tags:["sour", "fruity"], d:[0.5, 0.6, 0.5, 1, 0, 2.5, 3.5, 0, 2, 2.2]},
  "belgian blonde ale": {ba:"Belgian-Style Blonde Ale", fam:"belgian", body:"medium", tags:["fruity"], d:[1, 2.0, 2.5, 2.5, 0, 2.5, 0, 2, 2.5, 1.6]},
  "belgian pale ale": {ba:"Belgian-Style Speciale Belge", fam:"belgian", body:"medium", tags:["balanced"], d:[1.5, 1.8, 3, 2, 0.5, 2, 0, 1.5, 2.5, 1.5]},
  "belgian strong dark ale": {ba:"Belgian-Style Strong Dark Ale", fam:"belgian", body:"full", tags:["malty", "fruity", "sweet", "spicy"], d:[1, 2.5, 4, 3.5, 1, 3.5, 0, 2.5, 4, 0]},
  "belgian strong pale ale": {ba:"Belgian-Style Strong Blonde Ale", fam:"belgian", body:"medium", tags:["fruity", "spicy"], d:[1.5, 2.5, 2.5, 2.5, 0, 3, 0, 3, 3, 1.1]},
  "black ipa": {ba:"American-Style Black Ale", fam:"hoppy", body:"medium", tags:["hoppy", "bitter", "roasty"], d:[4.5, 3.9, 2.5, 1, 3, 0, 0, 0, 3, 0.7]},
  "bock": {ba:"Traditional German-Style Bock", fam:"malty lager", body:"medium", tags:["malty", "sweet", "smooth"], d:[1, 1.8, 4, 3, 1, 0, 0, 0, 3.5, 0]},
  "british brown ale": {ba:"English-Style Brown Ale", fam:"amber brown", body:"medium", tags:["malty", "smooth"], d:[1, 1.3, 3.5, 2.5, 1.5, 0, 0, 0, 2.5, 1.0]},
  "cream ale": {ba:"American-Style Cream Ale", fam:"golden ale", body:"light", tags:["balanced"], d:[0.5, 1.1, 2, 2, 0, 0.5, 0, 0, 2, 2.7]},
  "czech pilsner": {ba:"Czech-Style Pale Lager", fam:"pale lager", body:"medium", tags:["hoppy"], d:[3, 2.3, 2.5, 1.5, 0, 0, 0, 0.5, 2.5, 2.2]},
  "dark lager": {ba:"American-Style Dark Lager", fam:"malty lager", body:"medium", tags:["smooth"], d:[0.5, 1.4, 3, 2, 1.5, 0, 0, 0, 2.5, 1.3]},
  "doppelbock": {ba:"German-Style Doppelbock", fam:"malty lager", body:"full", tags:["malty", "sweet", "smooth"], d:[0, 1.6, 5, 4, 1, 1.5, 0, 0, 4, 0]},
  "double ipa": {ba:"American-Style Imperial or Double India Pale Ale", fam:"hoppy", body:"full", tags:["hoppy", "bitter"], d:[5, 5, 3, 2, 0, 1.5, 0, 0, 3.7, 0.5]},
  "dubbel": {ba:"Belgian-Style Dubbel", fam:"belgian", body:"medium", tags:["malty", "sweet", "fruity"], d:[0.5, 2.1, 4, 3.5, 0.5, 3, 0, 1.5, 3.5, 0]},
  "dunkelweizen": {ba:"South German-Style Dunkel Weizen", fam:"wheat", body:"medium", tags:["malty", "fruity", "spicy", "smooth"], d:[0, 0.9, 3.5, 2.5, 1, 2.5, 0, 2.5, 3, 0.4]},
  "english pale ale": {ba:"Classic English-Style Pale Ale", fam:"amber brown", body:"medium", tags:["balanced"], d:[2.5, 2.1, 3, 1.5, 0, 0, 0, 0, 2.5, 2.1]},
  "english porter": {ba:"Brown Porter", fam:"stout porter", body:"medium", tags:["malty", "roasty", "smooth"], d:[2, 1.8, 3.5, 2, 3, 0, 0, 0, 3, 0.0]},
  "english stout": {ba:"Export-Style Stout", fam:"stout porter", body:"full", tags:["roasty", "malty", "bitter"], d:[2, 3.2, 3.5, 2.5, 4, 0, 0, 0, 3.7, 0]},
  "stout": {ba:"American-Style Stout", fam:"stout porter", body:"full", tags:["roasty", "malty", "bitter"], d:[2, 3.4, 3.5, 2.5, 4, 0, 0, 0, 3.7, 0]},
  "euro pale lager": {ba:"International-Style Pilsener", fam:"pale lager", body:"light", tags:["balanced"], d:[2, 2.0, 2, 1.5, 0, 0, 0, 0, 2, 2.9]},
  "flanders red ale": {ba:"Belgian-Style Flanders Oud Bruin or Oud Red Ale", fam:"sour", body:"medium", tags:["sour", "fruity"], d:[0, 0.8, 2.5, 2, 0.5, 3, 3.5, 0, 2.5, 0.5]},
  "fruit beer": {ba:"American-Style Fruit Beer", fam:"fruit", body:"light", tags:["fruity"], d:[0.5, 0.9, 1.5, 2.5, 0, 4, 0, 0, 2, 2.3]},
  "fruit/vegetable beer": {ba:"American-Style Fruit Beer", fam:"fruit", body:"light", tags:["fruity"], d:[0.5, 0.9, 1.5, 2.5, 0, 4, 0, 0, 2, 2.3]},
  "fruited ale": {ba:"American-Style Fruit Beer", fam:"fruit", body:"medium", tags:["fruity"], d:[1, 1.0, 2, 2.5, 0, 3.5, 0, 0, 2.5, 1.7]},
  "fruited lambic": {ba:"Belgian-Style Fruit Lambic", fam:"sour", body:"light", tags:["fruity", "sour", "sweet"], d:[0, 0.6, 0.5, 3, 0, 4.5, 3, 0, 1.5, 1.9]},
  "fruited sour ale": {ba:"American-Style Fruited Sour Ale", fam:"sour", body:"light", tags:["fruity", "sour"], d:[0.5, 0.6, 1, 2.5, 0, 4.5, 4, 0, 2, 1.2]},
  "fruited wheat ale": {ba:"Fruit Wheat Beer", fam:"fruit", body:"light", tags:["fruity"], d:[1, 1.0, 1.5, 2.5, 0, 3.5, 0, 0, 2, 2.3]},
  "german pilsner": {ba:"German-Style Pilsener", fam:"pale lager", body:"light", tags:["hoppy", "crisp"], d:[3, 2.7, 2, 1, 0, 0, 0, 0, 2, 3.0]},
  "gose": {ba:"Contemporary-Style Gose", fam:"sour", body:"light", tags:["crisp", "sour"], d:[0.5, 1.2, 1, 1, 0, 1, 2.5, 1.5, 1.5, 3.0]},
  "hazy ipa": {ba:"Juicy or Hazy India Pale Ale", fam:"hoppy", body:"medium", tags:["hoppy", "fruity"], d:[4.8, 2.5, 2, 1.5, 0, 3, 0, 0, 3, 1.6]},
  "hefeweizen": {ba:"South German-Style Hefeweizen", fam:"wheat", body:"medium", tags:["fruity", "spicy"], d:[0.5, 0.9, 2, 1.5, 0, 3, 0, 3, 3, 1.6]},
  "ipa": {ba:"American-Style India Pale Ale", fam:"hoppy", body:"medium", tags:["hoppy", "bitter"], d:[4.5, 4.3, 2.5, 1.5, 0, 1.5, 0, 0, 2.5, 2.1]},
  "imperial stout": {ba:"American-Style Imperial Stout", fam:"stout porter", body:"full", tags:["roasty", "bitter", "malty", "sweet"], d:[3, 4.6, 4.5, 4, 4.8, 0, 0, 0, 5, 0]},
  "irish stout": {ba:"Classic Irish-Style Dry Stout", fam:"stout porter", body:"medium", tags:["roasty"], d:[1, 2.5, 2.5, 1, 4, 0, 0, 0, 2.5, 0.8]},
  "kolsch": {ba:"German-Style Koelsch", fam:"golden ale", body:"light", tags:["crisp"], d:[1.5, 1.9, 1.5, 1, 0, 1.5, 0, 0, 1.8, 3.2]},
  "kristalweizen": {ba:"South German-Style Kristal Weizen", fam:"wheat", body:"medium", tags:["fruity", "spicy"], d:[0.5, 0.9, 1.5, 1.5, 0, 2.5, 0, 2.5, 2.5, 2.3]},
  "lager": {ba:"Contemporary American-Style Lager", fam:"pale lager", body:"light", tags:["crisp"], d:[1.5, 0.8, 1.5, 1, 0, 0, 0, 0, 1.5, 3.7]},
  "maibock": {ba:"German-Style Heller Bock/Maibock", fam:"malty lager", body:"medium", tags:["malty"], d:[1.5, 2.1, 3.5, 2.5, 0, 0, 0, 0, 3, 1.1]},
  "marzen": {ba:"German-Style Maerzen", fam:"malty lager", body:"medium", tags:["malty"], d:[1, 1.5, 4, 2.5, 0.5, 0, 0, 0, 3, 0.7]},
  "milk stout": {ba:"Sweet Stout or Cream Stout", fam:"stout porter", body:"full", tags:["sweet", "malty", "roasty", "smooth"], d:[0.5, 1.4, 4, 4.5, 3.5, 0, 0, 0, 4, 0]},
  "munich dunkel lager": {ba:"Munich-Style Dunkel", fam:"malty lager", body:"medium", tags:["malty", "smooth"], d:[0.5, 1.5, 4, 2.5, 1.5, 0, 0, 0, 3, 0.3]},
  "munich helles lager": {ba:"Munich-Style Helles", fam:"pale lager", body:"light", tags:["malty"], d:[1, 1.4, 3.5, 2, 0, 0, 0, 0, 2.2, 2.0]},
  "oatmeal stout": {ba:"Oatmeal Stout", fam:"stout porter", body:"full", tags:["roasty", "malty", "sweet", "smooth"], d:[1, 2.1, 3.5, 3, 3.5, 0, 0, 0, 3.8, 0]},
  "saison": {ba:"Saison", fam:"belgian", body:"light", tags:["spicy", "crisp", "fruity"], d:[2, 1.8, 1.5, 0.5, 0, 2.5, 0.5, 3.5, 1.5, 3.5]},
  "scottish ale": {ba:"Scottish-Style Heavy Ale", fam:"amber brown", body:"medium", tags:["malty", "sweet", "smooth"], d:[0.5, 1.1, 4, 3, 1, 0, 0, 0, 3, 0.4]},
  "session ipa": {ba:"Session India Pale Ale", fam:"hoppy", body:"light", tags:["hoppy", "crisp"], d:[3.8, 2.7, 2, 1, 0, 1.5, 0, 0, 1.8, 3.1]},
  "tripel": {ba:"Belgian-Style Tripel", fam:"belgian", body:"medium", tags:["fruity", "spicy", "sweet"], d:[1.5, 2.0, 3, 3, 0, 3.5, 0, 3, 3, 0.7]},
  "vienna lager": {ba:"Vienna-Style Lager", fam:"malty lager", body:"medium", tags:["malty"], d:[1, 1.6, 3.5, 2.5, 0.5, 0, 0, 0, 2.5, 1.4]},
  "weizenbock": {ba:"South German-Style Weizenbock", fam:"wheat", body:"full", tags:["malty", "fruity", "sweet", "spicy"], d:[0, 1.8, 4, 3.5, 0.5, 3.5, 0, 3, 4, 0]},
  "witbier": {ba:"Belgian-Style Witbier", fam:"wheat", body:"light", tags:["spicy", "fruity"], d:[0.5, 1.0, 1.5, 1.5, 0, 2.5, 0, 3, 2, 2.8]},
  "pumpkin ale": {ba:"Pumpkin/Squash Beer", fam:"fruit", body:"medium", tags:["spicy", "malty", "sweet"], d:[1, 1.4, 3.5, 3.5, 0.5, 2, 0, 3.5, 3, 0.3]},
  "scotch ale": {ba:"Scotch Ale or Wee Heavy", fam:"amber brown", body:"full", tags:["malty", "sweet", "smooth"], d:[0.5, 1.8, 4.5, 4, 1, 0, 0, 0, 4.2, 0]},
  "scottish export ale": {ba:"Scottish-Style Export Ale", fam:"amber brown", body:"medium", tags:["malty", "smooth"], d:[0.5, 1.4, 3.5, 2.5, 1, 0, 0, 0, 3, 0.7]},
  "british ipa": {ba:"British-Style India Pale Ale", fam:"hoppy", body:"medium", tags:["hoppy", "bitter"], d:[3.5, 3.5, 3, 2, 0, 1, 0, 0, 3, 1.3]},
  "strong pale ale": {ba:"American-Style Strong Pale Ale", fam:"hoppy", body:"medium", tags:["hoppy", "bitter"], d:[4, 3.2, 3, 2, 0, 1.5, 0, 0, 3, 1.2]},
  "cider": {ba:null, fam:"cider", body:"light", tags:["fruity", "sweet"], d:[0, 0, 0, 3, 0, 4, 1, 0, 1.5, 2.8]},
  "dry cider": {ba:null, fam:"cider", body:"light", tags:["fruity", "crisp"], d:[0, 0, 0, 1.5, 0, 3.5, 1.5, 0, 1.5, 3.2]},
  "semi-sweet cider": {ba:null, fam:"cider", body:"light", tags:["fruity", "sweet"], d:[0, 0, 0, 3, 0, 4, 0.8, 0, 1.5, 2.8]},
  "seltzer": {ba:null, fam:"cider", body:"light", tags:["crisp", "fruity"], d:[0, 0, 0, 0.5, 0, 2.5, 0, 0, 0.5, 5]},
  "sparkling water": {ba:null, fam:"cider", body:"light", tags:["crisp"], d:[0, 0, 0, 0, 0, 0.5, 0, 0, 0.3, 5]},
  "radler": {ba:null, fam:"fruit", body:"light", tags:["fruity", "crisp", "sweet"], d:[0, 0.2, 0.5, 3, 0, 3.5, 0.8, 0, 1, 3.2]},
};
const DEFAULT_PROFILE = {ba:null, fam:'other', body:'medium', tags:['balanced'], d:[2.5,2.5,2.5,2.5,0,0,0,0,2.5,2.5]};

// Overrides are matched on brewery and name, because ids are the database's own.
// Estrella Daura is deliberately not here: "gluten-removed" beer is not the same
// thing as gluten-free in the US, so it is treated like any other beer.
const ALLERGEN_OVERRIDES = {
  'left hand brewing co.|nitro milk stout': { dairy: true },
  'maplewood brewery|fat pug': { dairy: true },
  'rogue ales|hazelnut brown nectar': { nuts: true },
};

export function profileFor(style) {
  const p = STYLE_PROFILES[style.toLowerCase()] || DEFAULT_PROFILE;
  const dims = {};
  DIMS.forEach((k, i) => { dims[k] = p.d[i]; });
  return { tags: p.tags, body: p.body, ba: p.ba, fam: p.fam, dims };
}

// Allergens are a guess from the style, not from the recipe.
export function allergensFor(brewery, name, style) {
  const s = style.toLowerCase();
  let gluten = true, dairy = false, nuts = false;
  if (s.includes('cider') || s.includes('seltzer') || s.includes('sparkling water')) gluten = false;
  if (s.includes('milk stout')) dairy = true;
  return Object.assign({ gluten, dairy, nuts }, ALLERGEN_OVERRIDES[(brewery + '|' + name).toLowerCase()] || {});
}

// Normalizes a name so "Guinness" and "Guinness (bottle)" (or minor spacing
// differences) are recognized as the same drink.
export function baseKey(name) {
  return name.toLowerCase().replace(/\(.*?\)/g, '').replace(/[^a-z0-9]/g, '');
}

// A row from GET /beers becomes the shape the engine works with.
export function makeDrink(b, archived = false) {
  const style = b.style_name || '';
  const profile = profileFor(style);
  return {
    id: b.id,
    name: b.name,
    brewery: b.brewery_name,
    cc: b.country_code || '',
    style,
    abv: b.abv == null ? null : Number(b.abv),
    serving: b.serving_type === 'draft' ? 'tap' : 'bottle',
    archived,
    inStock: !archived, // rotated-off drinks can be picked, but are never recommended
    key: baseKey(b.name),
    body: profile.body,
    dims: profile.dims,
    ba: profile.ba,
    fam: profile.fam,
    flavorTags: profile.tags,
    allergens: allergensFor(b.brewery_name, b.name, style),
  };
}

export const ABV_RANGE = { low: [0, 5], mid: [5, 8], high: [8, 99] };
const DIM_W = { hop: 1.4, bitter: 1.2, malt: 1, sweet: 1, roast: 1.5, fruit: 1.1, sour: 1.6, spice: 0.9, body: 1, crisp: 0.8 };
const BODY_CENTER = { light: 1.5, medium: 3, full: 4.4 };
const ABV_CENTER = { low: 4.3, mid: 6.5, high: 9.5 };

export function emptyAnswers() {
  return { flavor: new Set(), body: new Set(), abv: new Set(), serving: new Set(), dietary: new Set() };
}

// ============ DIETARY FILTER (hard filter) ============
export function passesDietary(drink, dietarySet) {
  if (dietarySet.has('gluten') && drink.allergens.gluten) return false;
  if (dietarySet.has('dairy') && drink.allergens.dairy) return false;
  if (dietarySet.has('nuts') && drink.allergens.nuts) return false;
  return true;
}

// ============ QUIZ SCORING ============
// How strongly a drink fits one flavor choice, from 0 to 1.
function flavorAffinity(drink, key) {
  const p = drink.dims;
  switch (key) {
    case 'hoppy-bitter': return Math.max(p.hop, p.bitter * 0.8) / 5;
    case 'malty-sweet': return Math.max(p.malt, p.sweet) / 5;
    case 'fruity': return p.fruit / 5;
    case 'sour': return p.sour / 5;
    case 'crisp-light': return p.crisp / 5;
    case 'dark-roasty': return p.roast / 5;
  }
  return 0;
}

// Distance (in % ABV) outside the chosen strength band, 0 when inside.
function abvMiss(abv, val) {
  const [lo, hi] = ABV_RANGE[val];
  return abv < lo ? lo - abv : (abv >= hi ? abv - hi + 0.01 : 0);
}

// Best flavor fit among the chosen flavors (1 if none chosen).
function flavorRelevance(drink, answers) {
  if (!answers.flavor.size) return 1;
  let best = 0;
  answers.flavor.forEach((val) => { best = Math.max(best, flavorAffinity(drink, val)); });
  return best;
}

function scoreForQuiz(drink, answers) {
  let score = 0;
  answers.flavor.forEach((val) => { score += 4 * flavorAffinity(drink, val); });
  if (answers.body.size) {
    let best = 0;
    answers.body.forEach((b) => { best = Math.max(best, 1 - Math.abs(drink.dims.body - BODY_CENTER[b]) / 1.6); });
    score += 2 * Math.max(0, best);
  }
  if (answers.abv.size && drink.abv != null) {
    let best = 0;
    answers.abv.forEach((val) => {
      const miss = abvMiss(drink.abv, val);
      let s = Math.max(0, 1 - miss / 1.5);
      // inside the band, lean toward the middle of it so near-identical beers sort sensibly
      if (miss === 0) s += 0.2 * Math.max(0, 1 - Math.abs(drink.abv - ABV_CENTER[val]) / 3);
      best = Math.max(best, s);
    });
    score += 2 * best;
  }
  return score;
}

// Draft/bottle is a hard filter, not a scoring bonus: picking "Draft" should
// never show a bottle just because it scored well on other criteria.
function passesServing(drink, answers) {
  if (!answers.serving.size || answers.serving.has('either')) return true;
  return answers.serving.has(drink.serving);
}

export function joinNice(list) {
  return list.length < 2 ? list.join('') : list.slice(0, -1).join(', ') + ' and ' + list[list.length - 1];
}

// Does this drink match every answer (strict), miss by a little (close), or not fit at all?
function classifyForQuiz(d, answers) {
  if (answers.flavor.size && flavorRelevance(d, answers) < 0.45) return null;
  let bodyOK = true, bodyGap = 0;
  if (answers.body.size) {
    bodyOK = answers.body.has(d.body);
    if (!bodyOK) { bodyGap = 99; answers.body.forEach((b) => { bodyGap = Math.min(bodyGap, Math.abs(d.dims.body - BODY_CENTER[b])); }); }
  }
  let abvOK = true, abvGap = 0;
  if (answers.abv.size) {
    if (d.abv == null) { abvOK = false; abvGap = 99; }
    else { abvGap = 99; answers.abv.forEach((v) => { abvGap = Math.min(abvGap, abvMiss(d.abv, v)); }); abvOK = abvGap === 0; }
  }
  if (bodyOK && abvOK) return 'strict';
  return (bodyGap <= 1.3 && abvGap <= 1.5) ? 'close' : null;
}

// Says plainly where a close match differs from what was picked.
function quizNotes(d, answers) {
  const notes = [];
  if (answers.body.size && !answers.body.has(d.body)) {
    let near = null, gap = 99;
    answers.body.forEach((b) => { const g = Math.abs(d.dims.body - BODY_CENTER[b]); if (g < gap) { gap = g; near = b; } });
    notes.push(d.dims.body > BODY_CENTER[near] ? 'a bit heavier than you picked' : 'a bit lighter than you picked');
  }
  if (answers.abv.size && d.abv != null) {
    let best = null, gap = 99;
    answers.abv.forEach((v) => { const g = abvMiss(d.abv, v); if (g < gap) { gap = g; best = v; } });
    if (gap > 0) notes.push(d.abv < ABV_RANGE[best][0] ? 'lower in alcohol than your range (' + d.abv + '%)' : 'stronger than your range (' + d.abv + '%)');
  }
  return notes;
}

export function whyForQuiz(drink, answers) {
  const reasons = [];
  const LABEL = { 'hoppy-bitter': 'hoppy/bitter', 'malty-sweet': 'malty/sweet', fruity: 'fruity', sour: 'sour/tart', 'crisp-light': 'crisp', 'dark-roasty': 'roasty' };
  const hits = [];
  answers.flavor.forEach((val) => { if (flavorAffinity(drink, val) >= 0.5) hits.push(LABEL[val]); });
  if (hits.length) reasons.push(hits.join(', ') + ' notes');
  if (answers.body.has(drink.body)) reasons.push(drink.body + '-bodied');
  if (answers.abv.size && drink.abv != null) {
    for (const val of answers.abv) {
      if (abvMiss(drink.abv, val) === 0) { reasons.push('in your strength range'); break; }
    }
  }
  const notes = quizNotes(drink, answers);
  let text = reasons.length ? 'Matches ' + reasons.join(', ') + '.' : 'Closest overall match on the menu.';
  if (notes.length) text += ' Close match, but ' + joinNice(notes) + '.';
  return text;
}

// All four questions are required.
export function hasEnoughAnswers(answers) {
  return !!(answers.flavor.size && answers.body.size && answers.abv.size && answers.serving.size);
}

// Every drink that fits the quiz answers, best first. Each has a tier: strict or close.
export function quizCandidates(drinks, answers) {
  return drinks
    .filter((d) => d.inStock)
    .filter((d) => passesDietary(d, answers.dietary))
    .filter((d) => passesServing(d, answers))
    .map((d) => {
      const s = scoreForQuiz(d, answers);
      // Small random tiebreaker: many drinks share identical style-derived tags, so exact
      // ties are common. This only reorders true ties, because it is well under the
      // smallest real scoring increment.
      return { drink: d, rel: flavorRelevance(d, answers), tier: classifyForQuiz(d, answers), score: s > 0 ? s + Math.random() * 0.15 : 0 };
    })
    .filter((c) => c.tier)
    .sort((a, b) => b.score - a.score);
}

// ============ SIMILAR-TO ============
function scoreSimilarity(base, other) {
  // Weighted distance across the ten style traits, so a drink that tastes alike
  // ranks above one that only shares a label.
  let wsum = 0, dsum = 0;
  DIMS.forEach((k) => {
    const w = DIM_W[k], diff = (base.dims[k] - other.dims[k]) / 5;
    wsum += w; dsum += w * diff * diff;
  });
  const dist = Math.sqrt(dsum / wsum);
  let score = (1 - Math.min(1, dist * 1.6)) * 8;
  if (base.style === other.style) score += 2;
  else if (base.fam === other.fam) score += 1;
  if (base.abv != null && other.abv != null) {
    score += Math.max(0, 2 - Math.abs(base.abv - other.abv) / 3);
  }
  return score;
}

export function similarCandidates(drinks, picked, dietary) {
  return drinks
    .filter((d) => d.id !== picked.id && d.inStock)
    .filter((d) => d.key !== picked.key)
    .filter((d) => passesDietary(d, dietary))
    .map((d) => {
      const s = scoreSimilarity(picked, d);
      return { drink: d, score: s > 0 ? s + Math.random() * 0.05 : 0 };
    })
    .sort((a, b) => b.score - a.score);
}

export function whyForSimilar(d, picked) {
  const reasons = [];
  if (d.style && d.style === picked.style) reasons.push('is the same style (' + d.style.toLowerCase() + ')');
  const shared = d.flavorTags.filter((t) => picked.flavorTags.includes(t));
  if (shared.length) reasons.push('shares ' + shared.join('/') + ' notes');
  if (d.abv != null && picked.abv != null && Math.abs(d.abv - picked.abv) <= 1.5) reasons.push('has a similar strength');
  return reasons.length ? 'Because it ' + joinNice(reasons) + '.' : 'Closest overall match on the menu.';
}

// ============ WHAT GETS SHOWN ============
// Keeps one style from filling the whole list: at most `cap` per style on the
// first pass, then anything left over fills the remaining spots.
function diversify(list, cap, n) {
  const out = [], rest = [], count = {};
  for (const c of list) {
    const k = c.drink.style;
    if ((count[k] || 0) < cap) { count[k] = (count[k] || 0) + 1; out.push(c); } else rest.push(c);
    if (out.length === n) return out;
  }
  return out.concat(rest).slice(0, n);
}

// From the ranked candidates to the list on screen, plus a note when it needs one.
// `hadKeys` is the set of drinks the visitor marked as had.
export function pickView(all, cap, hadKeys) {
  // One entry per drink: if it is on both the tap list and the bottle list, show the draft.
  const seen = new Map();
  all.filter((c) => !hadKeys.has(c.drink.key)).forEach((c) => {
    const k = c.drink.key, prev = seen.get(k);
    if (!prev) seen.set(k, c);
    else if (prev.drink.serving === 'bottle' && c.drink.serving === 'tap') seen.set(k, Object.assign({}, c, { score: Math.max(prev.score, c.score) }));
  });
  const ranked = [...seen.values()].sort((a, b) => b.score - a.score);
  let list, note = '';
  if (ranked.some((c) => c.tier)) {
    // Quiz: show only drinks that match every answer. If fewer than 5 do, add the
    // closest near-misses, and each one says what is different.
    const strict = ranked.filter((c) => c.tier === 'strict');
    const close = ranked.filter((c) => c.tier === 'close');
    list = diversify(strict, cap || 3, 10);
    if (list.length < 5) {
      list = list.concat(close.slice(0, 5 - list.length));
      if (list.length) {
        const nStrict = list.filter((c) => c.tier === 'strict').length;
        note = nStrict === 0
          ? "Nothing on the menu matches every answer, so these are the closest. Each one says what's different."
          : 'Only ' + nStrict + (nStrict === 1 ? ' drink matches' : ' drinks match') + " every answer, so we added a few close ones. Each one says what's different.";
      }
    }
  } else {
    // Similar-to: drop weak matches (keep anything within 60% of the best, never fewer than 5).
    const top = ranked.length ? ranked[0].score : 0;
    const strong = ranked.filter((c, i) => i < 5 || c.score >= top * 0.6);
    list = diversify(strong, cap || 3, 10);
  }
  return { list, note };
}
