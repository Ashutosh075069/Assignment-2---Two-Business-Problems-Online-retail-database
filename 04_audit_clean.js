// 04_audit_clean.js  |  runs the same checks on the CLEAN collections, prints before / after side by side,
// reconciles the counts, and tests that the validators block bad inserts.
// Run:  mongosh --file scripts/04_audit_clean.js

load("scripts/dq_lib.js");
db = db.getSiblingDB("urbannest");

var before = auditAll("_raw"), after = auditAll("");
var table = before.map(function (b, i) {
  return { collection: b.coll, check: b.check + (b.ok ? "  [allowed]" : ""), before: b.n, after: after[i].n };
});
print("BEFORE / AFTER (same checks on raw and clean collections)");
printTable(table, ["collection", "check", "before", "after"], [10, 68, 6, 6]);

var left = before.map(function (b, i) { return { b: b, a: after[i] }; }).filter(function (p) {
  return !p.b.ok && p.b.k.indexOf(".total") < 0 && p.a.n > 0; });
print("\nProblems left in clean data (rows marked [allowed] are valid missing values and are not problems):");
print(left.length === 0 ? "none" : left.map(function (p) { return p.b.check + " = " + p.a.n; }).join("\n"));

print("\nRECONCILIATION: raw documents - duplicates removed - rejected = clean documents");
function rec(name, rawN, dupN, rejN, cleanN) {
  return { collection: name, raw: rawN, duplicates: dupN, rejected: rejN, expected: rawN - dupN - rejN, clean: cleanN,
           result: (rawN - dupN - rejN === cleanN) ? "OK" : "MISMATCH" };
}
var dupOf = function (k) { return before.filter(function (b) { return b.k === k; })[0].n; };
printTable([
  rec("customers", db.customers_raw.countDocuments({}), dupOf("c.dup"), 0, db.customers.countDocuments({})),
  rec("products", db.products_raw.countDocuments({}), dupOf("p.dup"), 0, db.products.countDocuments({})),
  rec("orders", db.orders_raw.countDocuments({}), dupOf("o.dup"), db.orders_rejected.countDocuments({}), db.orders.countDocuments({})),
  rec("returns", db.returns_raw.countDocuments({}), dupOf("r.dup"), db.returns_rejected.countDocuments({}), db.returns.countDocuments({}))
], ["collection", "raw", "duplicates", "rejected", "expected", "clean", "result"], [10, 5, 10, 8, 8, 5, 8]);

print("\nWhy orders were rejected (orders_rejected, one order can have more than one reason):");
printjson(db.orders_rejected.aggregate([{ $unwind: "$reasons" }, { $group: { _id: "$reasons", n: { $sum: 1 } } }, { $sort: { _id: 1 } }]).toArray());
print("\nWhy returns were rejected (returns_rejected):");
printjson(db.returns_rejected.aggregate([{ $unwind: "$reasons" }, { $group: { _id: "$reasons", n: { $sum: 1 } } }, { $sort: { _id: 1 } }]).toArray());

print("\nThe schema validator blocks bad inserts. Trying an order with qty 0:");
try {
  db.orders.insertOne({ order_id: "UN999999", customer_id: "C0001", order_date: new Date("2026-01-05T10:00:00Z"), status: "Delivered",
    delivered_date: new Date("2026-01-08T00:00:00Z"), coupon_code: null, lines: [{ product_id: "P001", qty: 0, list_price: 1000, unit_price: 900 }],
    shipping_fee: 0, order_total: 0, payment_method: "UPI", currency: "INR" });
  print("inserted (this should not happen)");
} catch (e) { print("blocked: " + e.message.slice(0, 26)); }
print("Trying a Delivered order with no delivered_date:");
try {
  db.orders.insertOne({ order_id: "UN999998", customer_id: "C0001", order_date: new Date("2026-01-05T10:00:00Z"), status: "Delivered",
    delivered_date: null, coupon_code: null, lines: [{ product_id: "P001", qty: 1, list_price: 1000, unit_price: 900 }],
    shipping_fee: 0, order_total: 900, payment_method: "UPI", currency: "INR" });
  print("inserted (this should not happen)");
} catch (e) { print("blocked: " + e.message.slice(0, 26)); }
print("Trying a second order with an order_id that already exists:");
var any = db.orders.findOne({}, { _id: 0 });
try { db.orders.insertOne(any); print("inserted (this should not happen)"); } catch (e) { print("blocked: " + e.message.slice(0, 40)); }
print("orders count is still " + db.orders.countDocuments({}));

print("\nIndexes on orders:");
printjson(db.orders.getIndexes().map(function (i) { return { name: i.name, key: i.key, unique: !!i.unique || i.name === "_id_" }; }));
