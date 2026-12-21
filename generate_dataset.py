#!/usr/bin/env python3
"""
UrbanNest: a SYNTHETIC online retail dataset (fictional company, made-up customers).
Nothing here is a real observation. The generator builds a clean "ground truth" first, then
writes raw files with known problems planted on purpose, and a manifest of how many of each.

Run:  python3 generate_dataset.py data/raw      (seed 2027, always gives the same files)

Dates:  orders placed 1 Oct 2025 to 23 Jun 2026. Extract date 15 Jul 2026.
        Delivery takes 2 to 7 days and a return must be made within 15 days of delivery,
        so every delivered order has a complete return window by the extract date.
"""
import copy
import datetime as dt
import json
import os
import random
import sys
from collections import Counter

SEED = 2027
random.seed(SEED)
OUT = sys.argv[1] if len(sys.argv) > 1 else "data/raw"

WINDOW_START = dt.date(2025, 10, 1)
LAST_ORDER = dt.date(2026, 6, 23)
EXTRACT = dt.date(2026, 7, 15)

MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]


def rand_date(a, b):
    return a + dt.timedelta(days=random.randint(0, (b - a).days))


def wchoice(pairs):
    return random.choices([p[0] for p in pairs], [p[1] for p in pairs])[0]


# ----------------------------------------------------------------------------------------------
# Catalogue: category -> sub_category -> (min mrp, max mrp, probability that a unit is returned)
# ----------------------------------------------------------------------------------------------
CATALOG = {
    "Women's Apparel": {"Dresses": (1299, 2999, 0.30), "Tops": (599, 1499, 0.20)},
    "Men's Apparel": {"Shirts": (899, 1999, 0.13), "Trousers": (1199, 2499, 0.15)},
    "Footwear": {"Sneakers": (1999, 4499, 0.22), "Formal Shoes": (1799, 3999, 0.17)},
    "Home Decor": {"Wall Art": (799, 2999, 0.08), "Cushions and Throws": (499, 1599, 0.05)},
    "Kitchen and Dining": {"Cookware": (999, 3499, 0.06), "Dinnerware": (699, 2499, 0.07)},
    "Electronics Accessories": {"Chargers and Cables": (299, 1299, 0.10), "Audio": (899, 3499, 0.11)},
}
CAT_WEIGHT = {"Women's Apparel": 22, "Men's Apparel": 14, "Footwear": 14, "Home Decor": 18,
              "Kitchen and Dining": 18, "Electronics Accessories": 14}
NAMES = {
    "Dresses": (["Floral", "Linen", "Pleated", "Wrap", "Printed", "Tiered", "Striped", "Ruffle", "Belted", "Smocked"], "Dress"),
    "Tops": (["Cotton", "Boxy", "Ribbed", "Peplum", "Printed", "Knit", "Crop", "Satin", "Puff Sleeve", "Linen"], "Top"),
    "Shirts": (["Oxford", "Checked", "Linen", "Slim Fit", "Denim", "Striped", "Casual", "Mandarin", "Printed", "Cuban"], "Shirt"),
    "Trousers": (["Chino", "Pleated", "Tapered", "Cargo", "Straight", "Jogger", "Stretch", "Formal", "Relaxed", "Linen"], "Trousers"),
    "Sneakers": (["Court", "Retro", "Mesh", "Canvas", "Chunky", "Slip On", "Low Top", "Runner", "Platform", "Everyday"], "Sneakers"),
    "Formal Shoes": (["Derby", "Oxford", "Loafer", "Monk Strap", "Brogue", "Leather", "Suede", "Slip On", "Tassel", "Classic"], "Shoes"),
    "Wall Art": (["Abstract", "Botanical", "Skyline", "Mandala", "Minimal", "Vintage Map", "Line Art", "Sunset", "Geometric", "Tropical"], "Wall Print"),
    "Cushions and Throws": (["Woven", "Velvet", "Boho", "Tufted", "Block Print", "Fleece", "Knitted", "Embroidered", "Linen", "Quilted"], "Cushion Set"),
    "Cookware": (["Non Stick", "Cast Iron", "Steel", "Hard Anodised", "Induction", "Ceramic", "Copper Base", "Pressure", "Granite", "Tri Ply"], "Cookware Set"),
    "Dinnerware": (["Stoneware", "Bone China", "Glass", "Melamine", "Matte", "Handpainted", "Ceramic", "Rimmed", "Speckled", "Porcelain"], "Dinner Set"),
    "Chargers and Cables": (["Fast Charge", "Braided", "Dual Port", "Compact", "Magnetic", "Travel", "Type C", "Wall", "Car", "Wireless"], "Charger"),
    "Audio": (["Wireless", "Neckband", "Over Ear", "Mini", "Bass", "Studio", "Sport", "True Wireless", "Wired", "Gaming"], "Headphones"),
}
BRANDS = {"Women's Apparel": "Loomcraft", "Men's Apparel": "Plainweave", "Footwear": "Stridewell",
          "Home Decor": "Nestora", "Kitchen and Dining": "Hearthly", "Electronics Accessories": "Voltio"}
REASONS = {
    "Women's Apparel": [("size_fit", 62), ("not_as_described", 15), ("defective", 8), ("changed_mind", 15)],
    "Men's Apparel": [("size_fit", 50), ("not_as_described", 18), ("defective", 10), ("changed_mind", 22)],
    "Footwear": [("size_fit", 60), ("not_as_described", 12), ("defective", 10), ("changed_mind", 18)],
    "Home Decor": [("size_fit", 5), ("not_as_described", 35), ("defective", 30), ("changed_mind", 30)],
    "Kitchen and Dining": [("size_fit", 5), ("not_as_described", 25), ("defective", 35), ("changed_mind", 35)],
    "Electronics Accessories": [("size_fit", 3), ("not_as_described", 20), ("defective", 55), ("changed_mind", 22)],
}

products = []
pid = 0
for cat, subs in CATALOG.items():
    for sub, (lo, hi, rp) in subs.items():
        styles, noun = NAMES[sub]
        for style in styles:
            pid += 1
            mrp = int(round(random.uniform(lo, hi) / 10.0) * 10 - 1)  # prices end in 9, like 1299
            products.append({
                "product_id": f"P{pid:03d}", "name": f"{style} {noun}", "category": cat, "sub_category": sub,
                "brand": BRANDS[cat], "mrp": mrp, "cost_price": int(mrp * random.uniform(0.35, 0.55)),
                "is_active": random.random() < 0.95, "_ret": rp, "_pop": random.lognormvariate(0, 0.6)})
PROD = {p["product_id"]: p for p in products}
BY_CAT = {c: [p for p in products if p["category"] == c] for c in CATALOG}


def pick_product(cats=None):
    cat = wchoice([(c, CAT_WEIGHT[c]) for c in (cats or CATALOG)])
    ps = BY_CAT[cat]
    return random.choices(ps, [p["_pop"] for p in ps])[0]


# ----------------------------------------------------------------------------------------------
# Customers
# ----------------------------------------------------------------------------------------------
FIRST = ["Aarav", "Vivaan", "Aditya", "Arjun", "Kabir", "Rohan", "Ishaan", "Rahul", "Karan", "Siddharth", "Ananya", "Diya",
         "Isha", "Meera", "Neha", "Priya", "Riya", "Saanvi", "Sneha", "Tanvi", "Pooja", "Kavya", "Nikhil", "Varun", "Manish",
         "Deepak", "Anjali", "Shreya", "Aman", "Harsh"]
LAST = ["Sharma", "Verma", "Gupta", "Iyer", "Nair", "Reddy", "Rao", "Patel", "Shah", "Mehta", "Singh", "Kapoor", "Bose", "Das",
        "Joshi", "Kulkarni", "Desai", "Khan", "Malhotra", "Bansal", "Chopra", "Menon", "Pillai", "Banerjee"]
CITIES = [("Mumbai", 20), ("Delhi", 20), ("Bengaluru", 18), ("Hyderabad", 11), ("Pune", 9), ("Chennai", 9), ("Kolkata", 7),
          ("Ahmedabad", 6)]
CHANNELS = [("organic_search", 30), ("paid_social", 25), ("referral", 13), ("email", 10), ("marketplace_partner", 22)]
N_CUST = 4500
customers = []
for i in range(1, N_CUST + 1):
    existing = random.random() < 0.30
    signup = rand_date(dt.date(2024, 1, 1), dt.date(2025, 9, 30)) if existing else rand_date(WINDOW_START, dt.date(2026, 6, 10))
    f, l = random.choice(FIRST), random.choice(LAST)
    ch = wchoice(CHANNELS)
    email = None if (ch == "marketplace_partner" and random.random() < 0.6) else f"{f}.{l}{i}@example.com".lower()
    customers.append({"customer_id": f"C{i:04d}", "name": f"{f} {l}", "email": email, "city": wchoice(CITIES), "channel": ch,
                      "customer_type": "individual", "signup_date": signup, "_existing": existing})
CUST = {c["customer_id"]: c for c in customers}
# 12 business buyers (bulk orders). They are real customers, so their large orders are kept.
for c in random.sample([c for c in customers if c["_existing"]], 12):
    c["customer_type"] = "business"
    c["channel"] = "email"

# ----------------------------------------------------------------------------------------------
# Orders
# ----------------------------------------------------------------------------------------------
COUPONS = {"WELCOME30": 0.30, "WELCOME15": 0.15, "APP10": 0.10, "SAVE20": 0.20}
FIRST_COUPON = {
    "paid_social": [("WELCOME30", 50), ("WELCOME15", 20), (None, 30)],
    "organic_search": [("WELCOME30", 18), ("WELCOME15", 32), (None, 50)],
    "referral": [("WELCOME30", 20), ("WELCOME15", 30), (None, 50)],
    "email": [("WELCOME30", 15), ("WELCOME15", 35), (None, 50)],
    "marketplace_partner": [("WELCOME30", 10), ("WELCOME15", 20), (None, 70)],
}
CH_EFFECT = {"referral": 0.08, "email": 0.06, "organic_search": 0.02, "paid_social": -0.06, "marketplace_partner": -0.04}
PAY = [("UPI", 45), ("Card", 25), ("COD", 20), ("NetBanking", 6), ("Wallet", 4)]
orders = []


def band_of(disc):
    return 0 if disc < 0.10 else 1 if disc < 0.20 else 2 if disc < 0.30 else 3


BAND_EFFECT = [0.06, 0.02, -0.02, -0.09]


def make_order(cust, day, status, coupon, business=False):
    pay = "NetBanking" if business else wchoice(PAY)
    pct = COUPONS.get(coupon, 0.0)
    lines, seen = [], set()
    n = random.randint(1, 2) if business else wchoice([(1, 55), (2, 28), (3, 12), (4, 5)])
    for _ in range(n):
        p = pick_product(["Kitchen and Dining", "Electronics Accessories", "Home Decor"]) if business else pick_product()
        if p["product_id"] in seen:
            continue
        seen.add(p["product_id"])
        md = random.choices([0, 0.10, 0.15, 0.20], [55, 20, 15, 10])[0]
        qty = random.randint(15, 60) if business else wchoice([(1, 85), (2, 12), (3, 3)])
        lines.append({"product_id": p["product_id"], "qty": qty, "list_price": p["mrp"],
                      "unit_price": int(round(p["mrp"] * (1 - md) * (1 - pct)))})
    value = sum(l["qty"] * l["unit_price"] for l in lines)
    list_value = sum(l["qty"] * l["list_price"] for l in lines)
    ship = 0 if value >= 999 else 49
    t = dt.time(random.randint(7, 23), random.randint(0, 59))
    o = {"customer_id": cust["customer_id"], "order_dt": dt.datetime.combine(day, t), "status": status,
         "delivered_date": (day + dt.timedelta(days=random.randint(2, 7))) if status == "Delivered" else None,
         "coupon_code": coupon, "lines": lines, "shipping_fee": ship, "order_total": value + ship,
         "payment_method": pay, "currency": "INR", "_rets": [], "_disc": 1 - value / list_value}
    if status == "Delivered":
        for idx, l in enumerate(lines):
            p = PROD[l["product_id"]]
            prob = 0.02 if business else min(0.9, p["_ret"] + (0.04 if pay == "COD" else 0.0))
            if random.random() < prob:
                rq = random.randint(1, l["qty"]) if l["qty"] <= 3 else random.randint(1, 3)
                o["_rets"].append({"line": idx, "qty": rq, "reason": wchoice(REASONS[p["category"]]),
                                   "days": random.randint(2, 14)})
    orders.append(o)
    return o


def later_coupon():
    return wchoice([(None, 55), ("APP10", 25), ("SAVE20", 20)])


def extra_cancel(cust, day):
    d = day + dt.timedelta(days=random.randint(-10, 10))
    if WINDOW_START <= d <= LAST_ORDER and random.random() < 0.064:
        make_order(cust, d, "Cancelled", later_coupon())


for c in customers:
    if c["customer_type"] == "business":
        for _ in range(random.randint(2, 5)):
            make_order(c, rand_date(WINDOW_START, LAST_ORDER), "Delivered", None, business=True)
        continue
    if c["_existing"]:
        if random.random() < 0.6:
            k = wchoice([(1, 40), (2, 28), (3, 17), (4, 10), (5, 5)])
            for d in sorted(rand_date(WINDOW_START, LAST_ORDER) for _ in range(k)):
                make_order(c, d, "Delivered", later_coupon())
                extra_cancel(c, d)
        continue
    # new customer: first delivered order a few days after sign up
    if random.random() > 0.85:
        continue
    d1 = c["signup_date"] + dt.timedelta(days=random.randint(0, 12))
    if d1 > LAST_ORDER:
        continue
    first = make_order(c, d1, "Delivered", wchoice(FIRST_COUPON[c["channel"]]))
    extra_cancel(c, d1)
    p_rep = 0.32 + CH_EFFECT[c["channel"]] + BAND_EFFECT[band_of(first["_disc"])] - (0.07 if first["_rets"] else 0)
    p_rep = min(0.85, max(0.05, p_rep))
    last = d1
    if random.random() < p_rep:
        d2 = d1 + dt.timedelta(days=random.randint(8, 88))
        if d2 <= LAST_ORDER:
            make_order(c, d2, "Delivered", later_coupon()); extra_cancel(c, d2); last = d2
    elif random.random() < 0.12:
        d2 = d1 + dt.timedelta(days=random.randint(91, 170))
        if d2 <= LAST_ORDER:
            make_order(c, d2, "Delivered", later_coupon()); last = d2
    if last != d1:
        for _ in range(4):
            if random.random() < 0.45:
                d3 = last + dt.timedelta(days=random.randint(14, 70))
                if d3 > LAST_ORDER:
                    break
                make_order(c, d3, "Delivered", later_coupon()); last = d3

orders.sort(key=lambda o: o["order_dt"])
for n, o in enumerate(orders, start=100001):
    o["order_id"] = f"UN{n}"

returns = []
for o in orders:
    for r in o["_rets"]:
        l = o["lines"][r["line"]]
        returns.append({"order_id": o["order_id"], "product_id": l["product_id"], "return_qty": r["qty"], "reason": r["reason"],
                        "return_date": o["delivered_date"] + dt.timedelta(days=r["days"]),
                        "refund_amount": l["unit_price"] * r["qty"], "currency": "INR"})
returns.sort(key=lambda r: (r["return_date"], r["order_id"]))
for n, r in enumerate(returns, start=1):
    r["return_id"] = f"R{n:06d}"

TRUTH = {"customers": N_CUST, "products": len(products), "orders": len(orders), "returns": len(returns),
         "delivered_orders": sum(1 for o in orders if o["status"] == "Delivered"),
         "delivered_units": sum(l["qty"] for o in orders if o["status"] == "Delivered" for l in o["lines"]),
         "returned_units": sum(r["return_qty"] for r in returns)}

# ----------------------------------------------------------------------------------------------
# Turn the clean rows into raw rows (text dates, text numbers where we want them) and plant problems
# ----------------------------------------------------------------------------------------------


def fmt_dt(d, with_time, mode=None):
    mode = mode or random.choices(["iso", "slash", "text"], [70, 20, 10])[0]
    if mode == "iso":
        return d.strftime("%Y-%m-%d %H:%M") if with_time else d.strftime("%Y-%m-%d")
    if mode == "slash":
        return d.strftime("%d/%m/%Y %H:%M") if with_time else d.strftime("%d/%m/%Y")
    return f"{d.day} {MONTHS[d.month - 1]} {d.year}"  # date only


def raw_customers():
    return [{"customer_id": c["customer_id"], "name": c["name"], "email": c["email"], "city": c["city"], "channel": c["channel"],
             "customer_type": c["customer_type"], "signup_date": fmt_dt(c["signup_date"], False)} for c in customers]


def raw_products():
    return [{k: p[k] for k in ("product_id", "name", "category", "sub_category", "brand", "mrp", "cost_price", "is_active")}
            for p in products]


def raw_orders():
    rows = []
    for o in orders:
        rows.append({"order_id": o["order_id"], "customer_id": o["customer_id"],
                     "order_date": fmt_dt(o["order_dt"], True), "status": o["status"],
                     "delivered_date": o["delivered_date"].strftime("%Y-%m-%d") if o["delivered_date"] else None,
                     "coupon_code": o["coupon_code"], "lines": copy.deepcopy(o["lines"]), "shipping_fee": o["shipping_fee"],
                     "order_total": o["order_total"], "payment_method": o["payment_method"], "currency": "INR"})
    return rows


def raw_returns():
    return [{"return_id": r["return_id"], "order_id": r["order_id"], "product_id": r["product_id"], "return_qty": r["return_qty"],
             "reason": r["reason"], "return_date": r["return_date"].strftime("%Y-%m-%d"), "refund_amount": r["refund_amount"],
             "currency": "INR"} for r in returns]


def pool(rows):
    idx = list(range(len(rows)))
    random.shuffle(idx)
    return idx


def take(idx, n, rows, cond=lambda r: True):
    got = []
    for i in list(idx):
        if len(got) == n:
            break
        if cond(rows[i]):
            got.append(i)
    assert len(got) == n, "not enough rows for this problem"
    for i in got:
        idx.remove(i)
    return got


def with_duplicates(rows, ids, key):
    """Insert an exact copy right after each chosen original (copy taken before any later change)."""
    out = []
    for r in rows:
        out.append(r)
        if r[key] in ids:
            out.append(copy.deepcopy(r))
    return out


M = {"customers": {}, "products": {}, "orders": {}, "returns": {}}
cust_rows, prod_rows, ord_rows, ret_rows = raw_customers(), raw_products(), raw_orders(), raw_returns()

# ---- customers ----
cp = pool(cust_rows)
dup_src = take(cp, 20, cust_rows, lambda r: r["email"] is not None)
dups = []
for n, i in enumerate(dup_src):
    d = copy.deepcopy(cust_rows[i])
    d["customer_id"] = f"C{7001 + n}"
    if n % 3 == 0:
        d["email"] = d["email"].upper()
    dups.append((i, d))
M["customers"]["duplicate_people"] = len(dups)
# some orders were placed under the duplicate id
ord_by_cust = {}
for o in ord_rows:
    ord_by_cust.setdefault(o["customer_id"], []).append(o)
reassigned = set()
for i, d in dups:
    src_id = cust_rows[i]["customer_id"]
    for o in random.sample(ord_by_cust.get(src_id, []), min(len(ord_by_cust.get(src_id, [])), random.randint(0, 2))):
        o["customer_id"] = d["customer_id"]
        reassigned.add(o["order_id"])
M["customers"]["orders_under_duplicate_id"] = len(reassigned)
for i in take(cp, 3, cust_rows):
    cust_rows[i]["signup_date"] = random.choice(["31/04/2026", "30/02/2026", "31/11/2025"])
M["customers"]["signup_impossible"] = 3
for i in take(cp, 5, cust_rows):
    cust_rows[i]["city"] = random.choice([None, ""])
M["customers"]["city_missing"] = 5
for i in take(cp, 30, cust_rows, lambda r: r["email"] is not None):
    cust_rows[i]["email"] = ""
M["customers"]["email_empty_string"] = 30
for i in take(cp, 40, cust_rows, lambda r: r["email"] is not None):
    cust_rows[i]["email"] = cust_rows[i]["email"].title().replace("@Example.Com", "@example.com")
for i in take(cp, 15, cust_rows):
    cust_rows[i]["name"] = random.choice(["  {}  ", "{}  ", " {}"]).format(cust_rows[i]["name"].lower().replace(" ", "  "))
M["customers"]["name_odd_spacing_or_case"] = 15
CITY_VAR = {"Bengaluru": ["Bangalore", "bengaluru", "BENGALURU", "Bengaluru "], "Delhi": ["New Delhi", "delhi", "Delhi NCR"],
            "Mumbai": ["Bombay", "mumbai", "Mumbai "], "Hyderabad": ["hyderabad", "Hyd"], "Pune": ["pune", "Pune "],
            "Chennai": ["Madras", "chennai"], "Kolkata": ["Calcutta", "kolkata"], "Ahmedabad": ["ahmedabad", "Ahemdabad"]}
n = 0
for i in take(cp, 130, cust_rows, lambda r: r["city"] in CITY_VAR):
    cust_rows[i]["city"] = random.choice(CITY_VAR[cust_rows[i]["city"]]); n += 1
M["customers"]["city_variants"] = n
CH_VAR = {"paid_social": ["Paid Social", "paid-social", "PAID_SOCIAL"], "organic_search": ["Organic Search", "organic", "ORGANIC_SEARCH"],
          "referral": ["Referral ", "REFERRAL"], "email": ["E-mail", "Email ", "EMAIL"],
          "marketplace_partner": ["Marketplace Partner", "marketplace"]}
for i in take(cp, 100, cust_rows):
    cust_rows[i]["channel"] = random.choice(CH_VAR[cust_rows[i]["channel"]])
M["customers"]["channel_variants"] = 100
for i in take(cp, 5, cust_rows, lambda r: r["customer_type"] == "business"):
    cust_rows[i]["customer_type"] = random.choice(["Business", "BUSINESS ", "business "])
M["customers"]["type_variants"] = 5
M["customers"]["email_capitals"] = sum(1 for r in cust_rows + [d for _, d in dups] if r["email"] and r["email"] != r["email"].lower())
cust_final = []
dmap = {id(cust_rows[i]): d for i, d in dups}
for r in cust_rows:
    cust_final.append(r)
    if id(r) in dmap:
        cust_final.append(dmap[id(r)])

# ---- products ----
pp = pool(prod_rows)
pdup = take(pp, 3, prod_rows)
M["products"]["duplicates"] = 3
CAT_VAR = {"Women's Apparel": ["womens apparel", "Women’s Apparel", "WOMEN'S APPAREL"], "Men's Apparel": ["mens apparel", "Men’s Apparel"],
           "Footwear": ["footwear", "FOOTWEAR"], "Home Decor": ["home decor", "Home Décor"],
           "Kitchen and Dining": ["Kitchen & Dining", "KITCHEN AND DINING", "kitchen and dining"],
           "Electronics Accessories": ["Electronics accessories", "ELECTRONICS ACCESSORIES"]}
for i in take(pp, 14, prod_rows):
    prod_rows[i]["category"] = random.choice(CAT_VAR[prod_rows[i]["category"]])
M["products"]["category_variants"] = 14
for i in take(pp, 6, prod_rows):
    prod_rows[i]["mrp"] = str(prod_rows[i]["mrp"])
M["products"]["mrp_as_text"] = 6
for i in take(pp, 4, prod_rows):
    prod_rows[i]["cost_price"] = int(int(prod_rows[i]["mrp"]) * 1.25)
M["products"]["cost_above_mrp"] = 4
dset = {prod_rows[i]["product_id"] for i in pdup}
prod_final = with_duplicates(prod_rows, dset, "product_id")

# ---- returns that point at cancelled orders (made first so the order problems can steer clear of them) ----
ids_delivered = {o["order_id"]: o for o in orders if o["status"] == "Delivered"}
cancelled = [o for o in orders if o["status"] == "Cancelled"]
extra = []
for o in random.sample(cancelled, 4):
    l = o["lines"][0]
    extra.append({"return_id": f"R9{len(extra) + 1:05d}", "order_id": o["order_id"], "product_id": l["product_id"], "return_qty": 1,
                  "reason": "changed_mind", "return_date": (o["order_dt"].date() + dt.timedelta(days=5)).strftime("%Y-%m-%d"),
                  "refund_amount": l["unit_price"], "currency": "INR"})
M["returns"]["return_for_cancelled_order"] = 4
ret_rows.extend(extra)
has_ret = {r["order_id"] for r in ret_rows}  # orders that have a return are not given order problems, so counts stay exact


def no_ret(r):
    return r["order_id"] not in has_ret


def retotal(r):
    r["order_total"] = sum(l["qty"] * l["unit_price"] for l in r["lines"]) + r["shipping_fee"]


# ---- orders ----
op = pool(ord_rows)
op = [i for i in op if ord_rows[i]["order_id"] not in reassigned]
for i in take(op, 10, ord_rows, no_ret):
    ord_rows[i]["customer_id"] = f"C{random.randint(5000, 5999)}"
M["orders"]["orphan_customer"] = 10
for n_, i in enumerate(take(op, 6, ord_rows, no_ret)):
    ord_rows[i]["lines"][0]["qty"] = [0, -1, 0, -2, 0, -1][n_]
    retotal(ord_rows[i])
M["orders"]["qty_zero_or_negative"] = 6
for i in take(op, 6, ord_rows, no_ret):
    day = dt.datetime(2026, 7, 20) + dt.timedelta(days=random.randint(0, 40), hours=random.randint(8, 20))
    ord_rows[i]["order_date"] = fmt_dt(day, True, "iso")
    if ord_rows[i]["delivered_date"]:
        ord_rows[i]["delivered_date"] = (day + dt.timedelta(days=4)).strftime("%Y-%m-%d")
M["orders"]["order_date_after_extract"] = 6
n = 0
for i in take(op, 7, ord_rows, lambda r: r["status"] == "Delivered" and "-" in r["order_date"] and no_ret(r)):
    od = dt.datetime.strptime(ord_rows[i]["order_date"], "%Y-%m-%d %H:%M")
    ord_rows[i]["delivered_date"] = (od - dt.timedelta(days=random.randint(1, 5))).strftime("%Y-%m-%d"); n += 1
M["orders"]["delivered_before_order"] = n
for i in take(op, 5, ord_rows, no_ret):
    l = ord_rows[i]["lines"][0]
    l["unit_price"] = l["list_price"] + random.randint(100, 400)
    retotal(ord_rows[i])
M["orders"]["unit_price_above_list"] = 5
for i in take(op, 8, ord_rows, no_ret):
    ord_rows[i]["lines"][0]["product_id"] = f"P9{random.randint(10, 99)}"
M["orders"]["unknown_product"] = 8
for i in take(op, 5, ord_rows, lambda r: r["status"] == "Cancelled" and no_ret(r)):
    od = dt.datetime.strptime(ord_rows[i]["order_date"][:10], "%Y-%m-%d") if "-" in ord_rows[i]["order_date"] else None
    ord_rows[i]["delivered_date"] = ((od or dt.datetime(2026, 1, 10)) + dt.timedelta(days=3)).strftime("%Y-%m-%d")
M["orders"]["cancelled_with_delivered_date"] = 5
for i in take(op, 5, ord_rows, no_ret):
    ord_rows[i]["order_date"] = random.choice(["30/02/2026 11:15", "31/04/2026 16:40", "31/11/2025 09:05", "29/02/2026 19:30", "32/01/2026 10:00"])
M["orders"]["order_date_impossible"] = 5
for i in take(op, 25, ord_rows):
    ord_rows[i]["order_total"] += random.choice([-1, 1]) * random.randint(50, 900)
M["orders"]["order_total_mismatch"] = 25
for i in take(op, 15, ord_rows):
    ord_rows[i]["lines"][0]["qty"] = str(ord_rows[i]["lines"][0]["qty"])
M["orders"]["qty_as_text"] = 15
for i in take(op, 20, ord_rows):
    ord_rows[i]["lines"][0]["unit_price"] = str(ord_rows[i]["lines"][0]["unit_price"]) + random.choice(["", ".0", ".00"])
M["orders"]["unit_price_as_text"] = 20
for i in take(op, 12, ord_rows):
    r = ord_rows[i]
    r["order_id"] = random.choice([" " + r["order_id"], r["order_id"] + " ", r["order_id"].lower()])
M["orders"]["order_id_spacing_or_case"] = 12
for i in take(op, 15, ord_rows):
    r = ord_rows[i]
    r["customer_id"] = random.choice([" " + r["customer_id"], r["customer_id"].lower(), r["customer_id"] + " "])
M["orders"]["customer_id_spacing_or_case"] = 15
odup_src = take(op, 40, ord_rows)  # untouched rows, copied exactly
odup = {ord_rows[i]["order_id"] for i in odup_src}
M["orders"]["duplicate_rows"] = 40
ord_final = with_duplicates(ord_rows, odup, "order_id")
STATUS_VAR = {"Delivered": ["delivered", "DELIVERED", "Delivered "], "Cancelled": ["cancelled", "Canceled", "CANCELLED", "Cancelled "]}
for i in random.sample(range(len(ord_final)), 90):
    ord_final[i]["status"] = random.choice(STATUS_VAR[ord_final[i]["status"]])
M["orders"]["status_variants"] = 90
PAY_VAR = {"UPI": ["upi", "Upi"], "Card": ["Credit Card", "card", "Debit Card"], "COD": ["cod", "Cash on Delivery"],
           "NetBanking": ["Net Banking", "netbanking"], "Wallet": ["wallet"]}
for i in random.sample(range(len(ord_final)), 110):
    ord_final[i]["payment_method"] = random.choice(PAY_VAR[ord_final[i]["payment_method"]])
M["orders"]["payment_variants"] = 110

# ---- returns ----
rp = [i for i in pool(ret_rows) if not ret_rows[i]["return_id"].startswith("R9")]  # the 4 extra rows stay as they are
for i in take(rp, 9, ret_rows):
    ret_rows[i]["order_id"] = f"UN9{random.randint(10000, 99999)}"
M["returns"]["unknown_order"] = 9
other_products = [p["product_id"] for p in products]
for i in take(rp, 6, ret_rows):
    r = ret_rows[i]
    used = {l["product_id"] for l in ids_delivered[r["order_id"]]["lines"]} if r["order_id"] in ids_delivered else set()
    r["product_id"] = random.choice([p for p in other_products if p not in used])
M["returns"]["product_not_in_order"] = 6
for i in take(rp, 8, ret_rows, lambda r: r["order_id"] in ids_delivered):
    r = ret_rows[i]
    ordered = [l["qty"] for l in ids_delivered[r["order_id"]]["lines"] if l["product_id"] == r["product_id"]][0]
    r["return_qty"] = ordered + random.randint(1, 3)
M["returns"]["return_qty_above_ordered"] = 8
for i in take(rp, 6, ret_rows, lambda r: r["order_id"] in ids_delivered):
    r = ret_rows[i]
    dd = ids_delivered[r["order_id"]]["delivered_date"]
    r["return_date"] = (dd - dt.timedelta(days=random.randint(1, 5))).strftime("%Y-%m-%d")
M["returns"]["return_before_delivery"] = 6
for i in take(rp, 7, ret_rows, lambda r: r["order_id"] in ids_delivered):
    r = ret_rows[i]
    r["refund_amount"] = int(r["refund_amount"] * random.uniform(1.4, 2.5))
M["returns"]["refund_above_line_value"] = 7
for i in take(rp, 10, ret_rows):
    ret_rows[i]["refund_amount"] = str(ret_rows[i]["refund_amount"])
M["returns"]["refund_as_text"] = 10
for i in take(rp, 8, ret_rows):
    ret_rows[i]["order_id"] = ret_rows[i]["order_id"] + " "
M["returns"]["order_id_spacing"] = 8
rdup_src = take(rp, 10, ret_rows)
rdup = {ret_rows[i]["return_id"] for i in rdup_src}
M["returns"]["duplicate_rows"] = 10
ret_final = with_duplicates(ret_rows, rdup, "return_id")
REASON_VAR = {"size_fit": ["Size/Fit", "wrong size", "size fit"], "defective": ["Defective", "damaged", "Faulty"],
              "not_as_described": ["Not as described", "not as per description"], "changed_mind": ["Changed mind", "no longer needed"]}
for i in random.sample(range(len(ret_final)), 70):
    if ret_final[i]["reason"] in REASON_VAR:
        ret_final[i]["reason"] = random.choice(REASON_VAR[ret_final[i]["reason"]])
M["returns"]["reason_variants"] = 70

# ----------------------------------------------------------------------------------------------
# Facts about the clean generation, used by the audit to prove things (not shipped as "truth")
# ----------------------------------------------------------------------------------------------
M["orders"]["slash_dates_day_above_12"] = sum(
    1 for r in ord_final if "/" in r["order_date"] and int(r["order_date"][:2]) > 12 and int(r["order_date"][:2]) <= 31)
M["generation"] = {"seed": SEED, "extract_date": EXTRACT.isoformat(), "last_order_date": LAST_ORDER.isoformat(),
                   "business_customers": 12, "ground_truth": TRUTH,
                   "bulk_lines_qty_15_plus": sum(1 for o in orders for l in o["lines"] if l["qty"] >= 15)}

os.makedirs(OUT, exist_ok=True)
for name, rows in [("customers", cust_final), ("products", prod_final), ("orders", ord_final), ("returns", ret_final)]:
    with open(f"{OUT}/{name}_raw.json", "w", encoding="utf8") as f:
        json.dump(rows, f, ensure_ascii=False, indent=1)
mdir = os.path.dirname(OUT.rstrip("/")) or "."
with open(f"{mdir}/generator_manifest.json", "w", encoding="utf8") as f:
    json.dump({"planted": M}, f, indent=1)
print({k: len(v) for k, v in [("customers", cust_final), ("products", prod_final), ("orders", ord_final), ("returns", ret_final)]})
print("truth:", TRUTH)
print("bulk lines:", M["generation"]["bulk_lines_qty_15_plus"])
# ground truth for the maker's own checks only (not part of the package)
if os.environ.get("TRUTH_OUT"):
    def jd(o):
        return {**{k: v for k, v in o.items() if k not in ("order_dt", "delivered_date", "_rets", "_disc")},
                "order_date": o["order_dt"].isoformat(), "delivered_date": o["delivered_date"].isoformat() if o["delivered_date"] else None}
    json.dump({"orders": [jd(o) for o in orders],
               "returns": [{**r, "return_date": r["return_date"].isoformat()} for r in returns],
               "customers": [{**c, "signup_date": c["signup_date"].isoformat()} for c in customers],
               "products": [{k: v for k, v in p.items()} for p in products]}, open(os.environ["TRUTH_OUT"], "w"))
