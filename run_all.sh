#!/usr/bin/env bash
# Runs the seven scripts in order and saves what each one prints into output/.
# Run it from this folder:  bash run_all.sh      (needs mongosh and MongoDB 5.0 or newer)
# For Atlas, put the connection string in the CONN variable (do not commit it):
#   CONN="mongodb+srv://USER:PASSWORD@CLUSTER/" bash run_all.sh
set -e
mkdir -p output
for f in 01_load_raw 02_audit_raw 03_clean_and_load 04_audit_clean 05_problem1_returns 06_problem2_repeat 07_show_database; do
  echo "Running $f ..."
  mongosh ${CONN:-} --quiet --file "scripts/$f.js" > "output/$f.txt"
done
echo "Done. Outputs are in the output folder."
