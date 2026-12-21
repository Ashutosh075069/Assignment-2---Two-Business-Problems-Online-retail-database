@echo off
REM Runs the seven scripts in order and saves what each one prints into output\
REM Run it from this folder:  run_all.bat      (needs mongosh and MongoDB 5.0 or newer)
REM For Atlas, edit the line below and put your connection string in it. Do not commit that change.
set CONN=

if not exist output mkdir output
for %%f in (01_load_raw 02_audit_raw 03_clean_and_load 04_audit_clean 05_problem1_returns 06_problem2_repeat 07_show_database) do (
  echo Running %%f ...
  mongosh %CONN% --quiet --file scripts\%%f.js > output\%%f.txt
)
echo Done. Outputs are in the output folder.
pause
