// 01_load_raw.js  |  creates the urbannest database and loads the four RAW json files.
// Run from the project folder:  mongosh --file scripts/01_load_raw.js
// (Alternative without fs: mongoimport --db urbannest --collection customers_raw --file data/raw/customers_raw.json --jsonArray --drop)

db = db.getSiblingDB("urbannest");
const fs = require("fs");

const files = {
  customers_raw: "data/raw/customers_raw.json",
  products_raw:  "data/raw/products_raw.json",
  orders_raw:    "data/raw/orders_raw.json",
  returns_raw:   "data/raw/returns_raw.json"
};

for (const name of Object.keys(files)) {
  db.getCollection(name).drop();
  const docs = JSON.parse(fs.readFileSync(files[name], "utf8"));
  db.getCollection(name).insertMany(docs);
  print(name.padEnd(14) + " loaded " + db.getCollection(name).countDocuments({}) + " documents");
}
