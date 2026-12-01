// Loads a small DEMO menu so the website has something to show before the
// real import from the iTap menu (spec §6.2) is done. Tap numbers are made up.
// It refuses to run if the beers table already has rows (unless --force).
//
//   node scripts/seed-demo.js

import { createPool } from '../src/db/pool.js';
import { loadSiteConfig } from '../src/site/site.config.js';

const STYLES = [
  ['Hefeweizen', 'Bavarian wheat beer: hazy, banana and clove from the yeast.'],
  ['Irish Dry Stout', 'Dark and roasty but light-bodied and dry.'],
  ['Pilsner', 'Crisp, pale lager with a clean, spicy hop bite.'],
  ['Belgian Pale Ale', 'Copper and dry, with Belgian yeast character.'],
  ['Belgian Strong Ale', 'Big, warming Belgian ales, golden or dark.'],
  ['Belgian Tripel', 'Strong golden ale, spicy and dry.'],
  ['IPA', 'Hop-forward: citrus, pine, and bitterness.'],
  ['Pale Ale', 'Balanced, hoppy, easy-drinking.'],
  ['Saison', 'Dry, fruity, peppery farmhouse ale.'],
  ['Imperial Stout', 'Strong, rich, roasty stout.'],
  ['Doppelbock', 'Strong, malty, bready German lager.'],
  ['Weizenbock', 'Strong dark wheat beer: dark fruit and spice.'],
  ['Flanders Red', 'Oak-aged sour red ale, fruity and tart.'],
];

const INGREDIENTS = [
  ['Pilsner malt', 'malt'], ['Wheat malt', 'malt'], ['Roasted barley', 'malt'], ['Munich malt', 'malt'],
  ['Caramel malt', 'malt'], ['Oats', 'malt'],
  ['Saaz hops', 'hop'], ['Hallertau hops', 'hop'], ['Citrus hops', 'hop'], ['Cascade hops', 'hop'],
  ['Centennial hops', 'hop'],
  ['Bavarian wheat yeast', 'yeast'], ['Belgian yeast', 'yeast'], ['Lager yeast', 'yeast'], ['Ale yeast', 'yeast'],
  ['Brettanomyces', 'yeast'],
  ['Coffee', 'adjunct'], ['Chocolate', 'adjunct'], ['Candi sugar', 'adjunct'], ['Oak', 'other'],
];

// name, brewery, country, city, style, abv, serving, tap, ingredients, history
const BEERS = [
  ['Weihenstephaner Hefeweissbier', 'Bayerische Staatsbrauerei Weihenstephan', 'DE', 'Freising', 'Hefeweizen', 5.4, 'draft', 1,
    ['Wheat malt', 'Pilsner malt', 'Hallertau hops', 'Bavarian wheat yeast'],
    'Weihenstephan traces brewing on its hill outside Munich back to a Benedictine monastery in 1040, and calls itself the oldest existing brewery in the world.'],
  ['Guinness Draught', 'Guinness', 'IE', 'Dublin', 'Irish Dry Stout', 4.2, 'draft', 2,
    ['Roasted barley', 'Pilsner malt', 'Ale yeast'],
    'Arthur Guinness took over the St. James\'s Gate brewery in Dublin in 1759. The nitrogen pour that gives Draught its creamy head arrived in the 1950s.'],
  ['Pilsner Urquell', 'Plzensky Prazdroj', 'CZ', 'Plzen', 'Pilsner', 4.4, 'draft', 3,
    ['Pilsner malt', 'Saaz hops', 'Lager yeast'],
    'First brewed in Plzen in 1842 by Bavarian brewer Josef Groll: the original golden pilsner that most of the world\'s lagers copy.'],
  ['Orval', 'Brasserie d\'Orval', 'BE', 'Villers-devant-Orval', 'Belgian Pale Ale', 6.2, 'draft', 4,
    ['Pilsner malt', 'Caramel malt', 'Hallertau hops', 'Belgian yeast', 'Brettanomyces', 'Candi sugar'],
    'A Trappist beer brewed inside Orval Abbey since 1931. Wild Brettanomyces yeast keeps changing its flavor as it ages.'],
  ['Delirium Tremens', 'Brouwerij Huyghe', 'BE', 'Melle', 'Belgian Strong Ale', 8.5, 'draft', 5,
    ['Pilsner malt', 'Belgian yeast', 'Saaz hops'],
    'Known for its pink elephant label. Fruity, spicy, and much stronger than it tastes.'],
  ['Two Hearted IPA', 'Bell\'s Brewery', 'US', 'Comstock, MI', 'IPA', 7.0, 'draft', 6,
    ['Pilsner malt', 'Caramel malt', 'Centennial hops', 'Ale yeast'],
    'Brewed with only Centennial hops and named for the Two Hearted River in Michigan\'s Upper Peninsula.'],
  ['Tank 7', 'Boulevard Brewing Co.', 'US', 'Kansas City, MO', 'Saison', 8.5, 'draft', 7,
    ['Pilsner malt', 'Wheat malt', 'Citrus hops', 'Belgian yeast'],
    'A Missouri farmhouse ale named after the fermentation tank that gave the brewers trouble until this beer came out of it.'],
  ['Founders Breakfast Stout', 'Founders Brewing Co.', 'US', 'Grand Rapids, MI', 'Imperial Stout', 8.3, 'draft', 8,
    ['Oats', 'Roasted barley', 'Coffee', 'Chocolate', 'Ale yeast'],
    'An oatmeal stout brewed with coffee and chocolate. Tastes like dessert, drinks like a nightcap.'],
  ['Ayinger Celebrator', 'Brauerei Aying', 'DE', 'Aying', 'Doppelbock', 6.7, 'draft', 9,
    ['Munich malt', 'Caramel malt', 'Hallertau hops', 'Lager yeast'],
    'A dark Bavarian doppelbock from a village brewery south of Munich. Look for the little plastic goat on the bottle.'],
  ['Sierra Nevada Pale Ale', 'Sierra Nevada Brewing Co.', 'US', 'Chico, CA', 'Pale Ale', 5.6, 'draft', 10,
    ['Pilsner malt', 'Caramel malt', 'Cascade hops', 'Ale yeast'],
    'First brewed in 1980. Its piney, grapefruit Cascade hops helped start the American craft beer boom.'],
  ['Rodenbach Grand Cru', 'Brouwerij Rodenbach', 'BE', 'Roeselare', 'Flanders Red', 6.0, 'draft', 11,
    ['Munich malt', 'Caramel malt', 'Ale yeast', 'Oak'],
    'Aged for two years in huge oak vats called foeders, which give it a tart, wine-like finish.'],
  ['Chimay Grande Reserve', 'Bieres de Chimay', 'BE', 'Baileux', 'Belgian Strong Ale', 9.0, 'bottle', null,
    ['Pilsner malt', 'Caramel malt', 'Belgian yeast', 'Candi sugar'],
    'The "blue" Chimay, brewed by Trappist monks at Scourmont Abbey. Rich, dark-fruity, and good for aging.'],
  ['Westmalle Tripel', 'Brouwerij der Trappisten van Westmalle', 'BE', 'Westmalle', 'Belgian Tripel', 9.5, 'bottle', null,
    ['Pilsner malt', 'Saaz hops', 'Belgian yeast', 'Candi sugar'],
    'Often called the beer that defined the tripel style. Brewed by Trappist monks near Antwerp.'],
  ['Schneider Aventinus', 'Schneider Weisse', 'DE', 'Kelheim', 'Weizenbock', 8.2, 'bottle', null,
    ['Wheat malt', 'Munich malt', 'Bavarian wheat yeast', 'Hallertau hops'],
    'A strong dark wheat beer first brewed in 1907: banana, clove, and dark fruit.'],
  ['Saison Dupont', 'Brasserie Dupont', 'BE', 'Tourpes', 'Saison', 6.5, 'bottle', null,
    ['Pilsner malt', 'Hallertau hops', 'Belgian yeast'],
    'The classic Belgian farmhouse saison: dry, peppery, and very bubbly.'],
];

const force = process.argv.includes('--force');
const config = loadSiteConfig({ ...process.env, SITE_AUTH_MODE: 'local', NODE_ENV: 'development' });
const pool = createPool(config.databaseUrl);
const client = await pool.connect();

try {
  const { rows } = await client.query('SELECT count(*)::int AS n FROM beers');
  if (rows[0].n > 0 && !force) {
    console.log(`The beers table already has ${rows[0].n} rows. Nothing loaded (use --force to add the demo beers anyway).`);
  } else {
    await client.query('BEGIN');
    const ids = { style: {}, ingredient: {}, brewery: {} };

    for (const [name, description] of STYLES) {
      const r = await client.query(
        `INSERT INTO styles (name, description) VALUES ($1, $2)
         ON CONFLICT (name) DO UPDATE SET name = EXCLUDED.name RETURNING id`,
        [name, description],
      );
      ids.style[name] = r.rows[0].id;
    }
    for (const [name, category] of INGREDIENTS) {
      const r = await client.query(
        `INSERT INTO ingredients (name, category) VALUES ($1, $2)
         ON CONFLICT (name) DO UPDATE SET name = EXCLUDED.name RETURNING id`,
        [name, category],
      );
      ids.ingredient[name] = r.rows[0].id;
    }

    let added = 0;
    for (const [name, brewery, country, city, style, abv, serving, tap, ingredients, history] of BEERS) {
      const br = await client.query(
        `INSERT INTO breweries (name, country_code, city) VALUES ($1, $2, $3)
         ON CONFLICT (name) DO UPDATE SET name = EXCLUDED.name RETURNING id`,
        [brewery, country, city],
      );
      const free = tap === null ? null : (await client.query('SELECT 1 FROM beers WHERE tap_number = $1', [tap])).rowCount ? null : tap;
      const beer = await client.query(
        `INSERT INTO beers (name, brewery_id, style_id, abv, history, serving_type, tap_number, details_complete)
         VALUES ($1, $2, $3, $4, $5, $6, $7, TRUE)
         ON CONFLICT ON CONSTRAINT beers_brewery_name_serving_key DO NOTHING RETURNING id`,
        [name, br.rows[0].id, ids.style[style], abv, history, serving, free],
      );
      if (!beer.rows[0]) continue;
      added += 1;
      await client.query(
        'INSERT INTO beer_ingredients (beer_id, ingredient_id) SELECT $1, unnest($2::bigint[])',
        [beer.rows[0].id, ingredients.map((i) => ids.ingredient[i])],
      );
    }
    await client.query('COMMIT');
    console.log(`Demo menu loaded: ${added} beers, ${STYLES.length} styles, ${INGREDIENTS.length} ingredients.`);
  }
} catch (err) {
  await client.query('ROLLBACK').catch(() => {});
  console.error(err.message);
  process.exitCode = 1;
} finally {
  client.release();
  await pool.end();
}
