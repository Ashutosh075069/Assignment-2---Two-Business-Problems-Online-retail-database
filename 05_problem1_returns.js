// 05_problem1_returns.js  |  PROBLEM 1: which product categories have the highest return rate?
// Run:  mongosh --file scripts/05_problem1_returns.js         (needs MongoDB 5.0 or newer)
//
// Stakeholder : Head of Category and Quality
// Decision    : which 2 categories get the Q3 return reduction work (size guides, fit photos, quality checks)
// Population  : every delivered order line, delivered 1 Oct 2025 to 30 Jun 2026 (every line has its full 15 day return window)
// Metric      : return rate = returned units / delivered units, by category  (unit = one item bought, so qty counts)
// Threshold   : a category is flagged when its rate is at least 1.25 x the overall rate AND it sold at least 500 units

load("scripts/dq_lib.js");
db = db.getSiblingDB("urbannest");

function show(title, rows, cols, widths) { print("\n=== " + title); printTable(rows, cols, widths); }

var WINDOW = { status: "Delivered", delivered_date: { $gte: ISODate("2025-10-01T00:00:00Z"), $lte: ISODate("2026-06-30T00:00:00Z") } };

// Stages shared by every query below: one document per delivered line, with the units returned for that line and its category.
var LINE_WITH_RETURNS = [
  { $match: WINDOW },
  { $unwind: "$lines" },
  { $lookup: { from: "returns", localField: "order_id", foreignField: "order_id", let: { p: "$lines.product_id" },
      pipeline: [ { $match: { $expr: { $eq: ["$product_id", "$$p"] } } },
                  { $group: { _id: null, qty: { $sum: "$return_qty" }, refund: { $sum: "$refund_amount" } } } ],
      as: "ret" } },
  { $lookup: { from: "products", localField: "lines.product_id", foreignField: "_id", as: "prod" } },
  { $unwind: "$prod" },
  { $set: { ret_qty: { $ifNull: [{ $arrayElemAt: ["$ret.qty", 0] }, 0] }, ret_refund: { $ifNull: [{ $arrayElemAt: ["$ret.refund", 0] }, 0] },
            line_value: { $multiply: ["$lines.qty", "$lines.unit_price"] } } }
];

// ---------------------------------------------------------------------------------------------
// 1.1  Return rate by category, with the flag
// ---------------------------------------------------------------------------------------------
var byCategory = db.orders.aggregate(LINE_WITH_RETURNS.concat([
  { $group: { _id: "$prod.category", delivered_units: { $sum: "$lines.qty" }, returned_units: { $sum: "$ret_qty" },
              sales_value: { $sum: "$line_value" }, refund_value: { $sum: "$ret_refund" } } },
  { $setWindowFields: { output: {
      all_units: { $sum: "$delivered_units", window: { documents: ["unbounded", "unbounded"] } },
      all_returned: { $sum: "$returned_units", window: { documents: ["unbounded", "unbounded"] } } } } },
  { $set: { return_rate_pct: { $round: [{ $multiply: [100, { $divide: ["$returned_units", "$delivered_units"] }] }, 1] },
            overall_rate_pct: { $round: [{ $multiply: [100, { $divide: ["$all_returned", "$all_units"] }] }, 1] },
            refund_pct_of_sales: { $round: [{ $multiply: [100, { $divide: ["$refund_value", "$sales_value"] }] }, 1] } } },
  { $set: { vs_overall: { $round: [{ $divide: [{ $divide: ["$returned_units", "$delivered_units"] }, { $divide: ["$all_returned", "$all_units"] }] }, 2] } } },
  { $set: { flag: { $and: [{ $gte: ["$vs_overall", 1.25] }, { $gte: ["$delivered_units", 500] }] } } },
  { $sort: { return_rate_pct: -1 } }
])).toArray();
show("P1.1 return rate by category (flag = rate >= 1.25 x overall and >= 500 units)", byCategory.map(function (r) {
  return { category: r._id, delivered_units: r.delivered_units, returned_units: r.returned_units, return_rate_pct: r.return_rate_pct,
           vs_overall: r.vs_overall, refund_pct_of_sales: r.refund_pct_of_sales, flag: r.flag ? "FLAG" : "" }; }),
  ["category", "delivered_units", "returned_units", "return_rate_pct", "vs_overall", "refund_pct_of_sales", "flag"], [24, 15, 14, 15, 10, 19, 4]);
print("overall return rate = " + byCategory[0].overall_rate_pct.toFixed(1) + " percent  (" + byCategory[0].all_returned + " returned of " + byCategory[0].all_units + " delivered units)");
var flagged = byCategory.filter(function (r) { return r.flag; }).map(function (r) { return r._id; });
print("flagged categories: " + flagged.join(", "));

// ---------------------------------------------------------------------------------------------
// 1.2  Drill down: sub categories inside the flagged categories
// ---------------------------------------------------------------------------------------------
var bySub = db.orders.aggregate(LINE_WITH_RETURNS.concat([
  { $match: { "prod.category": { $in: flagged } } },
  { $group: { _id: { category: "$prod.category", sub_category: "$prod.sub_category" }, delivered_units: { $sum: "$lines.qty" }, returned_units: { $sum: "$ret_qty" } } },
  { $set: { return_rate_pct: { $round: [{ $multiply: [100, { $divide: ["$returned_units", "$delivered_units"] }] }, 1] } } },
  { $sort: { return_rate_pct: -1 } }
])).toArray();
show("P1.2 sub categories inside the flagged categories", bySub.map(function (r) {
  return { category: r._id.category, sub_category: r._id.sub_category, delivered_units: r.delivered_units, returned_units: r.returned_units, return_rate_pct: r.return_rate_pct }; }),
  ["category", "sub_category", "delivered_units", "returned_units", "return_rate_pct"], [24, 20, 15, 14, 15]);

// ---------------------------------------------------------------------------------------------
// 1.3  Why are items sent back? Share of returned units by reason, per category
// ---------------------------------------------------------------------------------------------
function reasonSum(r) { return { $sum: { $cond: [{ $eq: ["$reason", r] }, "$return_qty", 0] } }; }
var reasons = db.returns.aggregate([
  { $lookup: { from: "products", localField: "product_id", foreignField: "_id", as: "prod" } },
  { $unwind: "$prod" },
  { $group: { _id: "$prod.category", total: { $sum: "$return_qty" }, size_fit: reasonSum("size_fit"), defective: reasonSum("defective"),
              not_as_described: reasonSum("not_as_described"), changed_mind: reasonSum("changed_mind") } },
  { $project: { total: 1,
      size_fit_pct: { $round: [{ $multiply: [100, { $divide: ["$size_fit", "$total"] }] }, 0] },
      defective_pct: { $round: [{ $multiply: [100, { $divide: ["$defective", "$total"] }] }, 0] },
      not_as_described_pct: { $round: [{ $multiply: [100, { $divide: ["$not_as_described", "$total"] }] }, 0] },
      changed_mind_pct: { $round: [{ $multiply: [100, { $divide: ["$changed_mind", "$total"] }] }, 0] } } },
  { $sort: { size_fit_pct: -1 } }
]).toArray();
show("P1.3 reasons for return, percent of returned units", reasons.map(function (r) {
  return { category: r._id, returned_units: r.total, size_fit: r.size_fit_pct, defective: r.defective_pct, not_as_described: r.not_as_described_pct, changed_mind: r.changed_mind_pct }; }),
  ["category", "returned_units", "size_fit", "defective", "not_as_described", "changed_mind"], [24, 14, 8, 9, 16, 12]);

// ---------------------------------------------------------------------------------------------
// 1.4  Outliers: do the bulk lines from business customers (qty 15 or more) change the answer?
// ---------------------------------------------------------------------------------------------
var bulkInfo = db.orders.aggregate([
  { $match: WINDOW }, { $unwind: "$lines" }, { $match: { "lines.qty": { $gte: 15 } } },
  { $lookup: { from: "customers", localField: "customer_id", foreignField: "_id", as: "c" } }, { $unwind: "$c" },
  { $group: { _id: "$c.customer_type", lines: { $sum: 1 }, units: { $sum: "$lines.qty" }, customers: { $addToSet: "$customer_id" } } },
  { $project: { lines: 1, units: 1, customers: { $size: "$customers" } } }
]).toArray();
print("\n=== P1.4a who buys 15 or more of one item in one line?");
printjson(bulkInfo);
var sens = db.orders.aggregate(LINE_WITH_RETURNS.concat([
  { $set: { bulk: { $gte: ["$lines.qty", 15] } } },
  { $group: { _id: "$prod.category",
      units_all: { $sum: "$lines.qty" }, ret_all: { $sum: "$ret_qty" },
      units_core: { $sum: { $cond: ["$bulk", 0, "$lines.qty"] } }, ret_core: { $sum: { $cond: ["$bulk", 0, "$ret_qty"] } } } },
  { $setWindowFields: { output: {
      u_all: { $sum: "$units_all", window: { documents: ["unbounded", "unbounded"] } }, r_all: { $sum: "$ret_all", window: { documents: ["unbounded", "unbounded"] } },
      u_core: { $sum: "$units_core", window: { documents: ["unbounded", "unbounded"] } }, r_core: { $sum: "$ret_core", window: { documents: ["unbounded", "unbounded"] } } } } },
  { $project: {
      rate_all_pct: { $round: [{ $multiply: [100, { $divide: ["$ret_all", "$units_all"] }] }, 1] },
      rate_without_bulk_pct: { $round: [{ $multiply: [100, { $divide: ["$ret_core", "$units_core"] }] }, 1] },
      vs_overall_all: { $round: [{ $divide: [{ $divide: ["$ret_all", "$units_all"] }, { $divide: ["$r_all", "$u_all"] }] }, 2] },
      vs_overall_without_bulk: { $round: [{ $divide: [{ $divide: ["$ret_core", "$units_core"] }, { $divide: ["$r_core", "$u_core"] }] }, 2] },
      overall_all_pct: { $round: [{ $multiply: [100, { $divide: ["$r_all", "$u_all"] }] }, 1] },
      overall_without_bulk_pct: { $round: [{ $multiply: [100, { $divide: ["$r_core", "$u_core"] }] }, 1] } } },
  { $sort: { rate_all_pct: -1 } }
])).toArray();
show("P1.4b category rates with and without bulk lines", sens.map(function (r) {
  return { category: r._id, rate_all_pct: r.rate_all_pct, rate_without_bulk_pct: r.rate_without_bulk_pct, vs_overall_all: r.vs_overall_all, vs_overall_without_bulk: r.vs_overall_without_bulk }; }),
  ["category", "rate_all_pct", "rate_without_bulk_pct", "vs_overall_all", "vs_overall_without_bulk"], [24, 12, 21, 14, 23]);
print("overall rate: " + sens[0].overall_all_pct.toFixed(1) + " percent with bulk lines, " + sens[0].overall_without_bulk_pct.toFixed(1) + " percent without");

// ---------------------------------------------------------------------------------------------
// 1.5  Is it one bad month? Lowest and highest monthly return rate per category
// ---------------------------------------------------------------------------------------------
var monthly = db.orders.aggregate(LINE_WITH_RETURNS.concat([
  { $group: { _id: { category: "$prod.category", month: { $dateToString: { format: "%Y-%m", date: "$delivered_date" } } },
              units: { $sum: "$lines.qty" }, returned: { $sum: "$ret_qty" } } },
  { $set: { rate: { $multiply: [100, { $divide: ["$returned", "$units"] }] } } },
  { $group: { _id: "$_id.category", months: { $sum: 1 }, lowest_month_pct: { $min: "$rate" }, highest_month_pct: { $max: "$rate" } } },
  { $project: { months: 1, lowest_month_pct: { $round: ["$lowest_month_pct", 1] }, highest_month_pct: { $round: ["$highest_month_pct", 1] } } },
  { $sort: { highest_month_pct: -1 } }
])).toArray();
show("P1.5 monthly return rate, lowest and highest month", monthly.map(function (r) {
  return { category: r._id, months: r.months, lowest_month_pct: r.lowest_month_pct, highest_month_pct: r.highest_month_pct }; }),
  ["category", "months", "lowest_month_pct", "highest_month_pct"], [24, 6, 16, 17]);

// ---------------------------------------------------------------------------------------------
// CHECKS: reconcile the category table with the cleaned source, using routes that do not use the pipeline above
// ---------------------------------------------------------------------------------------------
var sumF = function (f) { return byCategory.reduce(function (a, r) { return a + r[f]; }, 0); };
var loopUnits = 0, loopSales = 0, loopOrders = 0;
db.orders.find(WINDOW).forEach(function (o) { loopOrders++; o.lines.forEach(function (l) { loopUnits += l.qty; loopSales += l.qty * l.unit_price; }); });
var allOrders = db.orders.countDocuments({ status: "Delivered" });
var retTotals = db.returns.aggregate([{ $group: { _id: null, q: { $sum: "$return_qty" }, refund: { $sum: "$refund_amount" }, n: { $sum: 1 } } }]).toArray()[0];
var netSales = db.orders.aggregate([{ $match: WINDOW }, { $group: { _id: null, v: { $sum: { $subtract: ["$order_total", "$shipping_fee"] } } } }]).toArray()[0].v;
var linesIn = db.orders.aggregate([{ $match: WINDOW }, { $unwind: "$lines" }, { $count: "n" }]).toArray()[0].n;
var linesJoined = db.orders.aggregate(LINE_WITH_RETURNS.concat([{ $count: "n" }])).toArray()[0].n;
function chk(name, a, b) { return { check: name, from_pipeline: a, independent: b, result: a === b ? "OK" : "MISMATCH" }; }
print("\n=== CHECKS (pipeline totals against the cleaned collections)");
printTable([
  chk("delivered orders in window = all delivered orders", loopOrders, allOrders),
  chk("delivered lines kept by the joins = lines before the joins", linesJoined, linesIn),
  chk("sum of category delivered units = loop over orders", sumF("delivered_units"), loopUnits),
  chk("sum of category sales value = order_total - shipping", sumF("sales_value"), netSales),
  chk("sum of category sales value = loop over lines", sumF("sales_value"), loopSales),
  chk("sum of category returned units = sum of returns.return_qty", sumF("returned_units"), retTotals.q),
  chk("sum of category refund value = sum of returns.refund_amount", sumF("refund_value"), retTotals.refund)
], ["check", "from_pipeline", "independent", "result"], [62, 13, 11, 8]);
