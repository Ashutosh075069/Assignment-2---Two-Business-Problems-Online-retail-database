// 03_clean_and_load.js  |  cleans the raw collections and builds the validated clean collections.
// Run:  mongosh --file scripts/03_clean_and_load.js
// The *_raw collections are never changed, so this script can be run again at any time.
//
// Rules I followed:  fix it when the right value is clear  ->  recompute it when it can be worked out
//                    ->  set it to null when it is unknown (never guess)  ->  reject the row when it cannot be trusted.
// Rejected orders go to orders_rejected and rejected returns to returns_rejected, with the reasons.

load("scripts/dq_lib.js");
db = db.getSiblingDB("urbannest");

var LOG = [];
function log(collection, issue, found, action, result) {
  LOG.push({ step: LOG.length + 1, collection: collection, issue: issue, found: found, action: action, result: result });
}
function insertAll(name, docs) {
  for (var i = 0; i < docs.length; i += 1000) db.getCollection(name).insertMany(docs.slice(i, i + 1000));
}
function makeClean(name, schema) {
  db.getCollection(name).drop();
  db.createCollection(name, { validator: { $jsonSchema: schema }, validationLevel: "strict", validationAction: "error" });
}
function count(arr, fn) { return arr.filter(fn).length; }

// ===========================================================================================
// 1. PRODUCTS
// ===========================================================================================
var praw = db.products_raw.find({}, { _id: 0 }).toArray();
var fixCat = 0, fixMrp = 0, nullCost = 0;
praw.forEach(function (d) {
  var cat = cleanCategory(d.category); if (cat !== d.category) fixCat++; d.category = cat;
  if (typeof d.mrp === "string") { d.mrp = toNum(d.mrp); fixMrp++; }
  if (d.cost_price != null && d.cost_price > d.mrp) { d.cost_price = null; nullCost++; }
});
var seenP = {}, products = [];
praw.forEach(function (d) { if (!seenP[d.product_id]) { seenP[d.product_id] = 1; products.push(d); } });
log("products", "category spelling variants", fixCat, "mapped to the 6 standard names", "fixed " + fixCat);
log("products", "mrp stored as text", fixMrp, "converted to number", "fixed " + fixMrp);
log("products", "cost_price above mrp", nullCost, "set to null (true cost unknown)", "nulled " + nullCost);
log("products", "duplicate product_id", praw.length - products.length, "kept the first row", "removed " + (praw.length - products.length));
var prodIds = {}; products.forEach(function (d) { prodIds[d.product_id] = 1; });

// ===========================================================================================
// 2. CUSTOMERS
// ===========================================================================================
var craw = db.customers_raw.find({}, { _id: 0 }).toArray();
var n = { emptyMail: 0, mailCase: 0, city: 0, cityEmpty: 0, channel: 0, type: 0, signupBad: 0, name: 0 };
craw.forEach(function (d) {
  if (d.email === "") { d.email = null; n.emptyMail++; }
  else if (typeof d.email === "string" && d.email !== d.email.trim().toLowerCase()) { d.email = d.email.trim().toLowerCase(); n.mailCase++; }
  if (d.city === "") { d.city = null; n.cityEmpty++; }
  else if (d.city != null) {
    var c = CITY_MAP[key(d.city)]; if (!c) throw new Error("Unknown city: " + d.city);
    if (c !== d.city) n.city++; d.city = c;
  }
  var ch = CHANNEL_MAP[key(d.channel)]; if (!ch) throw new Error("Unknown channel: " + d.channel);
  if (ch !== d.channel) n.channel++; d.channel = ch;
  var ty = key(d.customer_type); if (CANON_TYPES.indexOf(ty) < 0) throw new Error("Unknown type: " + d.customer_type);
  if (ty !== d.customer_type) n.type++; d.customer_type = ty;
  var sd = parseDT(d.signup_date); if (sd === null) n.signupBad++; d.signup_date = sd;
  var nm = titleCase(d.name); if (nm !== d.name) n.name++; d.name = nm;
});
// duplicate people: same email after cleaning. Keep the first row, remember the id of the rows removed.
var idmap = {}, byEmail = {}, customers = [];
craw.forEach(function (d) {
  if (d.email && byEmail[d.email]) { idmap[d.customer_id] = byEmail[d.email]; return; }
  if (d.email) byEmail[d.email] = d.customer_id;
  idmap[d.customer_id] = d.customer_id;
  customers.push(d);
});
log("customers", "email empty string", n.emptyMail, "set to null (no email on file)", "nulled " + n.emptyMail);
log("customers", "email capitals or spaces", n.mailCase, "trimmed and lower cased", "fixed " + n.mailCase);
log("customers", "city spelling variants", n.city, "mapped to the 8 standard names", "fixed " + n.city);
log("customers", "city empty string", n.cityEmpty, "set to null (not given)", "nulled " + n.cityEmpty);
log("customers", "channel spelling variants", n.channel, "mapped to the 5 standard values", "fixed " + n.channel);
log("customers", "customer_type spelling variants", n.type, "lower cased and trimmed", "fixed " + n.type);
log("customers", "signup_date is not a real date", n.signupBad, "set to null (true date unknown)", "nulled " + n.signupBad);
log("customers", "name spacing and capitals", n.name, "trimmed, single spaces, title case", "fixed " + n.name);
log("customers", "duplicate people (same email)", craw.length - customers.length, "kept the first row, orders moved to its id", "removed " + (craw.length - customers.length));
var custIds = {}; customers.forEach(function (d) { custIds[d.customer_id] = 1; });

// ===========================================================================================
// 3. ORDERS
// ===========================================================================================
var oraw = db.orders_raw.find({}, { _id: 0 }).toArray();
var m = { oid: 0, cid: 0, status: 0, pay: 0, qty: 0, price: 0 };
oraw.forEach(function (d) {
  var oid = normId(d.order_id); if (oid !== d.order_id) m.oid++; d.order_id = oid;
  var cid = normId(d.customer_id); if (cid !== d.customer_id) m.cid++; d.customer_id = cid;
  var st = lookup(STATUS_MAP, d.status); if (!st) throw new Error("Unknown status: " + d.status);
  if (st !== d.status) m.status++; d.status = st;
  var py = lookup(PAY_MAP, d.payment_method); if (!py) throw new Error("Unknown payment: " + d.payment_method);
  if (py !== d.payment_method) m.pay++; d.payment_method = py;
  var q = false, p = false;
  d.lines.forEach(function (l) {
    if (typeof l.qty === "string") { l.qty = toNum(l.qty); q = true; }
    if (typeof l.unit_price === "string") { l.unit_price = toNum(l.unit_price); p = true; }
  });
  if (q) m.qty++; if (p) m.price++;
});
var seenO = {}, orders1 = [];
oraw.forEach(function (d) { if (!seenO[d.order_id]) { seenO[d.order_id] = 1; orders1.push(d); } });
var dupO = oraw.length - orders1.length;

var orders = [], rejected = [], remapped = 0, totalFixed = 0;
orders1.forEach(function (d) {
  var cid = idmap[d.customer_id] || d.customer_id;
  if (cid !== d.customer_id) remapped++;
  var od = parseDT(d.order_date), dd = d.delivered_date == null ? null : parseDT(d.delivered_date);
  var reasons = [];
  if (od === null) reasons.push("invalid_order_date");
  else if (od >= EXTRACT_END) reasons.push("order_date_after_extract");
  if (!custIds[cid]) reasons.push("unknown_customer");
  if (d.lines.some(function (l) { return !prodIds[l.product_id]; })) reasons.push("unknown_product");
  if (d.lines.some(function (l) { return !(l.qty > 0); })) reasons.push("qty_not_positive");
  if (d.lines.some(function (l) { return l.unit_price > l.list_price; })) reasons.push("unit_price_above_list");
  if (d.status === "Delivered" && dd === null) reasons.push("delivered_without_date");
  if (d.status === "Delivered" && dd && od && dd < dayOf(od)) reasons.push("delivered_before_order");
  if (d.status === "Cancelled" && dd) reasons.push("cancelled_with_delivered_date");
  if (reasons.length) { rejected.push({ order_id: d.order_id, reasons: reasons, raw: d }); return; }
  var total = sumLines(d.lines) + d.shipping_fee;
  if (Math.abs(d.order_total - total) > 0.5) { d.order_total = total; totalFixed++; }
  orders.push({ order_id: d.order_id, customer_id: cid, order_date: od, status: d.status, delivered_date: dd,
                coupon_code: d.coupon_code, lines: d.lines, shipping_fee: d.shipping_fee, order_total: d.order_total,
                payment_method: d.payment_method, currency: d.currency });
});
log("orders", "order_id spaces or lower case", m.oid, "trimmed and upper cased", "fixed " + m.oid);
log("orders", "customer_id spaces or lower case", m.cid, "trimmed and upper cased", "fixed " + m.cid);
log("orders", "status spelling variants", m.status, "mapped to Delivered or Cancelled", "fixed " + m.status);
log("orders", "payment_method spelling variants", m.pay, "mapped to the 5 standard values", "fixed " + m.pay);
log("orders", "line qty stored as text", m.qty, "converted to number", "fixed " + m.qty);
log("orders", "line unit_price stored as text", m.price, "converted to number", "fixed " + m.price);
log("orders", "order_date stored as text (3 formats)", oraw.length, "parsed day first to a date", "converted " + oraw.length);
log("orders", "duplicate rows (same order_id)", dupO, "kept the first row", "removed " + dupO);
log("orders", "orders under a duplicate customer id", remapped, "moved to the surviving customer id", "remapped " + remapped);
log("orders", "order_total differs from lines plus shipping", totalFixed, "recomputed from the lines", "recomputed " + totalFixed);
var rcount = {}; rejected.forEach(function (r) { r.reasons.forEach(function (x) { rcount[x] = (rcount[x] || 0) + 1; }); });
Object.keys(rcount).sort().forEach(function (k) { log("orders", "rejected: " + k, rcount[k], "moved to orders_rejected", "rejected " + rcount[k]); });
var okOrder = {}; orders.forEach(function (d) { okOrder[d.order_id] = d; });
var rawOrderIds = {}; orders1.forEach(function (d) { rawOrderIds[d.order_id] = 1; });

// ===========================================================================================
// 4. RETURNS
// ===========================================================================================
var rraw = db.returns_raw.find({}, { _id: 0 }).toArray();
var rr = { oid: 0, reason: 0, refund: 0 };
rraw.forEach(function (d) {
  var oid = normId(d.order_id); if (oid !== d.order_id) rr.oid++; d.order_id = oid;
  var rs = lookup(REASON_MAP, d.reason); if (!rs) throw new Error("Unknown reason: " + d.reason);
  if (rs !== d.reason) rr.reason++; d.reason = rs;
  if (typeof d.refund_amount === "string") { d.refund_amount = toNum(d.refund_amount); rr.refund++; }
  d.return_date = parseDT(d.return_date);
});
var seenR = {}, returns1 = [];
rraw.forEach(function (d) { if (!seenR[d.return_id]) { seenR[d.return_id] = 1; returns1.push(d); } });
var dupR = rraw.length - returns1.length;
var returns = [], rrejected = [], refundFixed = 0;
returns1.forEach(function (d) {
  var reasons = [], o = okOrder[d.order_id], line = null;
  if (!rawOrderIds[d.order_id]) reasons.push("unknown_order");
  else if (!o) reasons.push("order_rejected");
  else {
    if (o.status !== "Delivered") reasons.push("order_not_delivered");
    line = o.lines.filter(function (l) { return l.product_id === d.product_id; })[0];
    if (!line) reasons.push("product_not_in_order");
    else if (d.return_qty > line.qty) reasons.push("qty_above_ordered");
    if (!(d.return_qty > 0)) reasons.push("qty_not_positive");
    if (o.delivered_date && d.return_date < o.delivered_date) reasons.push("return_before_delivery");
  }
  if (reasons.length) { rrejected.push({ return_id: d.return_id, reasons: reasons, raw: d }); return; }
  var refund = line.unit_price * d.return_qty;
  if (d.refund_amount > refund + 0.5) { d.refund_amount = refund; refundFixed++; }
  returns.push({ _id: d.return_id, order_id: d.order_id, product_id: d.product_id, return_qty: d.return_qty, reason: d.reason,
                 return_date: d.return_date, refund_amount: d.refund_amount, currency: d.currency });
});
log("returns", "order_id spaces", rr.oid, "trimmed", "fixed " + rr.oid);
log("returns", "reason spelling variants", rr.reason, "mapped to the 4 standard reasons", "fixed " + rr.reason);
log("returns", "refund_amount stored as text", rr.refund, "converted to number", "fixed " + rr.refund);
log("returns", "return_date stored as text", rraw.length, "parsed to a date", "converted " + rraw.length);
log("returns", "duplicate rows (same return_id)", dupR, "kept the first row", "removed " + dupR);
log("returns", "refund above unit_price x return_qty", refundFixed, "recomputed from the order line", "recomputed " + refundFixed);
var rc2 = {}; rrejected.forEach(function (r) { r.reasons.forEach(function (x) { rc2[x] = (rc2[x] || 0) + 1; }); });
Object.keys(rc2).sort().forEach(function (k) { log("returns", "rejected: " + k, rc2[k], "moved to returns_rejected", "rejected " + rc2[k]); });

// ===========================================================================================
// 5. WRITE THE CLEAN COLLECTIONS (with validators and indexes)
// ===========================================================================================
var num = { bsonType: "number" }, int1 = { bsonType: "number", multipleOf: 1, minimum: 1 };
var strOrNull = { bsonType: ["string", "null"] }, dateOrNull = { bsonType: ["date", "null"] };

makeClean("customers", { bsonType: "object", required: ["_id", "name", "email", "city", "channel", "customer_type", "signup_date"], additionalProperties: false,
  properties: { _id: { bsonType: "string", pattern: "^C[0-9]{4}$" }, name: { bsonType: "string", minLength: 3 },
    email: { bsonType: ["string", "null"], pattern: "^[^A-Z\\s]+@[^A-Z\\s]+$" },
    city: { enum: CANON_CITIES.concat([null]) }, channel: { enum: CANON_CHANNELS }, customer_type: { enum: CANON_TYPES },
    signup_date: dateOrNull } });
makeClean("products", { bsonType: "object", required: ["_id", "name", "category", "sub_category", "brand", "mrp", "cost_price", "is_active"], additionalProperties: false,
  properties: { _id: { bsonType: "string", pattern: "^P[0-9]{3}$" }, name: { bsonType: "string" }, category: { enum: CANON_CATS },
    sub_category: { bsonType: "string" }, brand: { bsonType: "string" }, mrp: { bsonType: "number", minimum: 1 },
    cost_price: { bsonType: ["number", "null"], minimum: 0 }, is_active: { bsonType: "bool" } } });
makeClean("orders", { bsonType: "object",
  required: ["order_id", "customer_id", "order_date", "status", "delivered_date", "coupon_code", "lines", "shipping_fee", "order_total", "payment_method", "currency"],
  additionalProperties: false,
  properties: { _id: { bsonType: "objectId" }, order_id: { bsonType: "string", pattern: "^UN[0-9]{6}$" },
    customer_id: { bsonType: "string", pattern: "^C[0-9]{4}$" }, order_date: { bsonType: "date" }, status: { enum: CANON_STATUS },
    delivered_date: dateOrNull, coupon_code: { enum: KNOWN_COUPONS.concat([null]) },
    lines: { bsonType: "array", minItems: 1, items: { bsonType: "object", required: ["product_id", "qty", "list_price", "unit_price"], additionalProperties: false,
      properties: { product_id: { bsonType: "string", pattern: "^P[0-9]{3}$" }, qty: int1, list_price: { bsonType: "number", minimum: 1 }, unit_price: { bsonType: "number", minimum: 1 } } } },
    shipping_fee: { bsonType: "number", minimum: 0 }, order_total: { bsonType: "number", minimum: 0 },
    payment_method: { enum: CANON_PAY }, currency: { enum: ["INR"] } },
  anyOf: [ { properties: { status: { enum: ["Cancelled"] }, delivered_date: { bsonType: "null" } } },
           { properties: { status: { enum: ["Delivered"] }, delivered_date: { bsonType: "date" } } } ] });
makeClean("returns", { bsonType: "object", required: ["_id", "order_id", "product_id", "return_qty", "reason", "return_date", "refund_amount", "currency"], additionalProperties: false,
  properties: { _id: { bsonType: "string", pattern: "^R[0-9]{6}$" }, order_id: { bsonType: "string", pattern: "^UN[0-9]{6}$" },
    product_id: { bsonType: "string", pattern: "^P[0-9]{3}$" }, return_qty: int1, reason: { enum: CANON_REASONS },
    return_date: { bsonType: "date" }, refund_amount: { bsonType: "number", minimum: 0 }, currency: { enum: ["INR"] } } });

insertAll("customers", customers.map(function (d) { var x = { _id: d.customer_id }; delete d.customer_id; for (var k in d) x[k] = d[k]; return x; }));
insertAll("products", products.map(function (d) { var x = { _id: d.product_id }; delete d.product_id; for (var k in d) x[k] = d[k]; return x; }));
insertAll("orders", orders);
insertAll("returns", returns);

db.orders_rejected.drop(); db.returns_rejected.drop();
insertAll("orders_rejected", rejected); insertAll("returns_rejected", rrejected);
db.dq_log.drop(); insertAll("dq_log", LOG);

db.customers.createIndex({ email: 1 }, { unique: true, partialFilterExpression: { email: { $type: "string" } } });
db.orders.createIndex({ order_id: 1 }, { unique: true });
db.orders.createIndex({ customer_id: 1 });
db.orders.createIndex({ order_date: 1 });
db.orders.createIndex({ status: 1 });
db.orders.createIndex({ "lines.product_id": 1 });
db.returns.createIndex({ order_id: 1, product_id: 1 });
db.returns.createIndex({ product_id: 1 });

// ===========================================================================================
// 6. WHAT CAME OUT
// ===========================================================================================
print("COUNTS");
printTable([
  { collection: "customers", raw: craw.length, removed_duplicates: craw.length - customers.length, rejected: 0, clean: db.customers.countDocuments({}) },
  { collection: "products", raw: praw.length, removed_duplicates: praw.length - products.length, rejected: 0, clean: db.products.countDocuments({}) },
  { collection: "orders", raw: oraw.length, removed_duplicates: dupO, rejected: rejected.length, clean: db.orders.countDocuments({}) },
  { collection: "returns", raw: rraw.length, removed_duplicates: dupR, rejected: rrejected.length, clean: db.returns.countDocuments({}) }
], ["collection", "raw", "removed_duplicates", "rejected", "clean"], [11, 5, 18, 8, 5]);
print("\nCLEANING LOG");
printTable(LOG, ["step", "collection", "issue", "found", "result"], [4, 10, 52, 5, 14]);
