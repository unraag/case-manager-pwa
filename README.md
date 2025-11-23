CaseManager PWA v4 — Mobile-first installable package (max-width 480px)

Files included:
- index.html
- app.css
- app.js
- manifest.json
- sw.js
- icon.svg
- sample_data.json (for import)
- sample_pdf.pdf, sample_image.png, sample_photo.jpg (small test files)

Important: Mobile browsers often block local CSS/JS when opening index.html via file://.
Recommended ways to open on your phone so styles load correctly:
1) Upload to GitHub Pages / Netlify (free) — then open URL on phone and install as PWA.
2) Run a tiny local server on your laptop (no installs on many systems):
   - Python3: open terminal in project folder and run: python3 -m http.server 8000
   - On Windows PowerShell: python -m http.server 8000
   - Then on your phone (same WiFi) open: http://<laptop-ip>:8000
3) Use an Android file manager that opens HTML with proper MIME handling (some don't).

How to test attachments:
- Use the 'New Case' or 'New Client' forms and attach sample files from this package.
- Imported files are stored in browser IndexedDB and can be previewed (images) or downloaded.

How to import sample data:
- Use the top-right Import button and choose sample_data.json to populate the DB with realistic cases.

Limitations & notes:
- Notifications fire only while the app is open (browser foreground). Background push requires a server push setup.
- Attachments are stored as data URLs; large files increase storage usage.
- To reset data, clear site data for the origin in browser settings or import a fresh sample file.

Enjoy!
