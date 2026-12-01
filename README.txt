SD Dynamics — C + D surgical pack (latest git)
=============================================

C) Bulk CSV import/export
  - src/utils/bulkCsv.js  (no toCsvLine crash)
  - src/components/DataExportView.jsx  (template / line export / import)
  Existing Tally/Busy/simple CSV cards kept.
  Use: sidebar → Data export (or System → Data export)

D) Windows launcher / desktop icon (upstream-style behaviour)
  - _system/start-windows.ps1
      * Re-reads data\\port.txt while waiting (fixes port jump → blank/wrong URL)
      * Probes port..port+8 if preferred port stayed closed
  - SD Dynamics - WINDOWS.hta
      * APPLICATIONNAME = SDDynamicsLauncher (was FreeGSTBillLauncher)
  - Create-Desktop-Shortcut.cmd  (run once → Desktop icon "SD Dynamics")

Does NOT change: GL, WO, HRMS, PIN, restore (A), company filters (B), vector PDF.

Apply
-----
1. taskkill /F /IM node.exe
2. Copy files over matching paths (HTA at install root next to _system)
3. cd _system && npm run build
4. Double-click Create-Desktop-Shortcut.cmd once
5. Open App from HTA or Desktop icon → hard refresh browser

Verify C: Data export → Sales CSV template → Import sales CSV
Verify D: Stop all node → Open App → browser opens working port without 90s hang
