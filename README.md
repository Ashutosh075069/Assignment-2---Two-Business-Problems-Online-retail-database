# UrbanNest: Two Business Problems, Analysed With MongoDB Queries

MBA assignment 2, PGDM BDA Batch 07, FORE School of Management.
Ashutosh Kumar Chaudhary, Roll No. 075069.

## What this is

I made a dataset for a made up Indian online retailer called UrbanNest, loaded it into MongoDB, checked it with the dataset quality checklist, cleaned it, and then used aggregation pipelines to look at two business problems.

All the data is synthetic. I made it with a Python script (`generate_dataset.py`, seed 2027). The script puts mistakes into the raw data on purpose, such as duplicates, spelling variants, wrong types, bad dates and broken references. This is a different domain from assignment 1 (food delivery).

| Collection | Raw | Clean | What one document is |
| --- | --- | --- | --- |
| `customers` | 4,520 | 4,500 | One customer |
| `products` | 123 | 120 | One product |
| `orders` | 6,616 | 6,524 | One order, with its lines inside it |
| `returns` | 1,513 | 1,470 | One product sent back from one order |

Orders that I could not trust (52) and returns that I could not trust (33) are kept in `orders_rejected` and `returns_rejected` with the reason. The full explanation is in the report.

## The two problems

1. **Returns.** Which product categories are returned most often, and what should the category team work on first? The unit return rate is returned units divided by delivered units.
2. **Repeat buying.** Do new customers whose first order had a deep discount come back less often within 90 days? Is it the discount, or the channel they came from?

Both are explained in the report, with the stakeholder, the decision, the population, the metric and the thresholds I used.

## Folder

```
generate_dataset.py               makes the raw json files and plants the problems
data/raw/                         raw collections as json
data/generator_manifest.json      how many problems the generator planted
scripts/01_load_raw.js            creates the database and loads the raw data
scripts/02_audit_raw.js           counts the problems in the raw data
scripts/03_clean_and_load.js      cleans, sets validators and indexes, builds the clean collections
scripts/04_audit_clean.js         before and after table, reconciliation, validator tests
scripts/05_problem1_returns.js    Problem 1 pipelines and checks
scripts/06_problem2_repeat.js     Problem 2 pipelines and checks
scripts/07_show_database.js       collections, sample documents, indexes
scripts/dq_lib.js                 helper functions used by the scripts
verify/verify_results.py          recomputes the main results in Python
run_all.sh / run_all.bat          runs all seven scripts and saves the output
output/                           text output of each script (from a run on MongoDB 9.0.9)
screenshots/                      screenshots of the script output
```

## How to run

You need `mongosh` and MongoDB 5.0 or newer. Problem 1 uses a correlated `$lookup` and Problem 2 uses `$dateDiff`, and both need 5.0. Run the commands from the main folder of the repo, so the file paths work.

```
mongosh --file scripts/01_load_raw.js
mongosh --file scripts/02_audit_raw.js
mongosh --file scripts/03_clean_and_load.js
mongosh --file scripts/04_audit_clean.js
mongosh --file scripts/05_problem1_returns.js
mongosh --file scripts/06_problem2_repeat.js
mongosh --file scripts/07_show_database.js
```

Or run all seven together and save the output into `output/`:

```
bash run_all.sh        # Mac or Linux
run_all.bat            # Windows
```

For MongoDB Atlas, put your connection string in the `CONN` variable, for example `CONN="mongodb+srv://USER:PASSWORD@CLUSTER/" bash run_all.sh`. Do not save a real password in any file in this repo.

If `require("fs")` does not work in your mongosh, load the raw files with `mongoimport` into `customers_raw`, `products_raw`, `orders_raw` and `returns_raw` (use `--jsonArray --drop`) and then run script 02 onwards.

The raw collections are never changed, so scripts 02 to 07 can be run again at any time. To make the raw files again: `python3 generate_dataset.py data/raw`

## Check the results in Python

This recomputes the category return rates and the discount band and channel repeat rates from exported data, without MongoDB.

```
mkdir -p verify/export
for c in customers products orders returns; do
  mongoexport --db urbannest --collection $c --out verify/export/$c.json
done
python3 verify/verify_results.py verify/export
```

The numbers should match `output/05_problem1_returns.txt` and `output/06_problem2_repeat.txt`. My run is saved in `output/08_python_check.txt`.

## Results

The after column is zero for every problem check, and every reconciliation says OK. The checks and the numbers are in the report.

The screenshots are images of the terminal output from running the scripts with mongosh against MongoDB 9.0.9. They are not live screen grabs. The plain text of every run is in `output/`.

| Step | Screenshot |
| --- | --- |
| Raw data loaded | ![load](screenshots/01_load_raw.png) |
| Problems found in raw data | ![audit](screenshots/02_audit_raw.png) |
| Spellings found | ![spellings](screenshots/02_audit_raw_spellings.png) |
| Cleaning and final counts | ![clean](screenshots/03_clean_and_load.png) |
| Before and after counts | ![before after](screenshots/04_before_after.png) |
| Reconciliation and rejected rows | ![reconciliation](screenshots/04_reconciliation_rejected.png) |
| Validator blocks bad orders | ![validator](screenshots/04_validator_test.png) |
| Problem 1: return rate by category | ![p1a](screenshots/05a_category_return_rate.png) |
| Problem 1: reasons, with and without bulk lines | ![p1b](screenshots/05b_reasons_and_bulk.png) |
| Problem 1: monthly range and checks | ![p1c](screenshots/05c_monthly_and_checks.png) |
| Problem 2: population, discount band, channel | ![p2a](screenshots/06a_population_band_channel.png) |
| Problem 2: channel and band, standardised, returns | ![p2b](screenshots/06b_cross_standardised_return.png) |
| Problem 2: checks | ![p2c](screenshots/06c_checks.png) |
| Collections and one order | ![collections](screenshots/07a_collections_and_order.png) |
| One return and the indexes | ![indexes](screenshots/07b_return_and_indexes.png) |

## Notes

- The data is made up, and I built the return and repeat patterns into the generator. So the findings show that the queries work. They are not findings about real customers.
- Neither problem can show cause and effect. Discount depth and channel were not assigned at random.
- Some cleaning choices were judgement calls. They are listed in the report.
- The dataset is small, so I did not test speed on large data.
