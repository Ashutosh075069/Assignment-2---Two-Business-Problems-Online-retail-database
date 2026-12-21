// 07_show_database.js  |  shows what the urbannest database looks like now: collections with counts,
// one order document (lines embedded, ids referencing other collections), one return, and the indexes.
// Run:  mongosh --file scripts/07_show_database.js
// This is the mongosh version of what you would see in Compass or Atlas.

db = db.getSiblingDB("urbannest");

print("MongoDB server version: " + db.version());
print("\nCOLLECTIONS IN urbannest");
db.getCollectionNames().sort().forEach(function (name) {
  print(name.padEnd(18) + String(db.getCollection(name).countDocuments({})).padStart(6) + " documents");
});

print("\nONE ORDER (lines are embedded, customer_id and lines.product_id are references)");
printjson(db.orders.findOne({ status: "Delivered", "lines.1": { $exists: true }, coupon_code: "WELCOME30" }, { _id: 0 }));

print("\nONE RETURN (order_id and product_id point back to the order line)");
printjson(db.returns.findOne({}, {}));

print("\nINDEXES");
["customers", "orders", "returns"].forEach(function (c) {
  print(c + ":");
  printjson(db.getCollection(c).getIndexes().map(function (i) { return { name: i.name, key: i.key, unique: !!i.unique || i.name === "_id_" }; }));
});
