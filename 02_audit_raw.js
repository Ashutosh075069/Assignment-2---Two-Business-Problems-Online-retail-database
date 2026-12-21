// 02_audit_raw.js  |  the quality checklist, run on the RAW collections. Nothing is changed.
// Run:  mongosh --file scripts/02_audit_raw.js
// Rows marked [allowed] are valid missing values. A check that finds nothing is still shown, with 0.

load("scripts/dq_lib.js");
db = db.getSiblingDB("urbannest");

print("DATA QUALITY AUDIT OF RAW DATA");
var table = auditAll("_raw").map(function (r) {
  return { coll: r.coll, check: r.check + (r.ok ? "  [allowed]" : ""), n: r.n };
});
printTable(table, ["coll", "check", "n"], [10, 66, 5]);

print("\nDistinct city spellings in customers_raw:");
printjson(db.customers_raw.aggregate([{ $group: { _id: "$city", n: { $sum: 1 } } }, { $sort: { n: -1, _id: 1 } }]).toArray());
print("\nDistinct status spellings in orders_raw:");
printjson(db.orders_raw.aggregate([{ $group: { _id: "$status", n: { $sum: 1 } } }, { $sort: { n: -1, _id: 1 } }]).toArray());
print("\nDistinct reason spellings in returns_raw:");
printjson(db.returns_raw.aggregate([{ $group: { _id: "$reason", n: { $sum: 1 } } }, { $sort: { n: -1, _id: 1 } }]).toArray());
