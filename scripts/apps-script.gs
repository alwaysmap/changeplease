// PASTE THIS INTO YOUR SHEET'S APPS SCRIPT EDITOR.
// Extensions → Apps Script, replace the default Code.gs contents with this.
//
// Required script properties (Project Settings → Script Properties):
//   MAPTILER_API_KEY            → your MapTiler geocoding key (the SERVER key,
//                                  the one without origin restrictions)
//
// Required triggers (Triggers → Add Trigger, twice):
//   1. Function: handleEdit          | Event source: From spreadsheet | Event type: On edit
//   2. Function: handleFormSubmit    | Event source: From spreadsheet | Event type: On form submit
//
// Behavior:
//   - When a row's Status is Approved and Lat/Lng are missing, geocode via
//     MapTiler and write lat/lng + Geocoded Address back into the row.
//   - "Last Modified" is bumped on every handled change, for debugging.

const SHEET_NAME = "Locations";

const COLUMN_NAMES = {
  name: "Name",
  slug: "Slug",
  address: "Address",
  city: "City",
  state: "State",
  lat: "Lat",
  lng: "Lng",
  geocoded: "Geocoded Address",
  status: "Status",
  lastModified: "Last Modified",
};

function handleEdit(e) {
  try {
    const sheet = e.range.getSheet();
    if (!isTargetSheet(sheet)) return;
    handleRowChange(sheet, e.range.getRow(), e.range.getColumn());
  } catch (err) {
    console.error("handleEdit failed:", err);
  }
}

function handleFormSubmit(e) {
  try {
    const sheet = e.range.getSheet();
    if (!isTargetSheet(sheet)) return;
    // Form submits don't carry a specific "edited column" — they create a new
    // row. Lat/Lng are blank on new rows, so the geocode block runs anyway.
    handleRowChange(sheet, e.range.getRow(), null);
  } catch (err) {
    console.error("handleFormSubmit failed:", err);
  }
}

// True if this is the sheet tab we process. False means "ignore edits here" —
// but we log loudly in the common case of a default "Sheet1" name, since that
// almost always means the admin forgot to rename. Edits on other custom tabs
// (form response tabs, backups, etc.) stay silent on purpose.
function isTargetSheet(sheet) {
  const name = sheet.getName();
  if (name === SHEET_NAME) return true;
  if (/^Sheet\s?\d+$/.test(name)) {
    console.warn(
      "Sheet tab is named \"" + name + "\" — the automation only processes \"" +
      SHEET_NAME + "\". Rename the tab to \"" + SHEET_NAME + "\" (bottom of the " +
      "sheet, right-click the tab → Rename), or edit SHEET_NAME in this script " +
      "if you want a different name."
    );
  }
  return false;
}

function handleRowChange(sheet, row, editedCol) {
  if (row <= 1) return; // header row

  const cols = getColumnMap(sheet);
  const lastCol = sheet.getLastColumn();
  let rowValues = sheet.getRange(row, 1, 1, lastCol).getValues()[0];

  // If the admin edited an address-defining column AND this row was previously
  // auto-geocoded (Geocoded Address is populated), clear Lat/Lng/Geocoded so
  // the geocode block below re-runs with the new address. Manual lat/lng
  // (Geocoded Address blank) are left alone — those were set on purpose.
  const addressCols = [
    cols[COLUMN_NAMES.address],
    cols[COLUMN_NAMES.city],
    cols[COLUMN_NAMES.state],
  ];
  if (editedCol && addressCols.indexOf(editedCol) !== -1) {
    const prevGeocoded = String(rowValues[cols[COLUMN_NAMES.geocoded] - 1] || "").trim();
    if (prevGeocoded) {
      sheet.getRange(row, cols[COLUMN_NAMES.lat]).clearContent();
      sheet.getRange(row, cols[COLUMN_NAMES.lng]).clearContent();
      sheet.getRange(row, cols[COLUMN_NAMES.geocoded]).clearContent();
      // Refresh the cached row so the blank-check below sees empties.
      rowValues = sheet.getRange(row, 1, 1, lastCol).getValues()[0];
      console.log("Row " + row + ": address changed, cleared auto-geocoded Lat/Lng for re-geocode.");
    }
  }

  // Auto-fill Slug when Name is set but Slug is blank. Keeps slug derivation
  // in code (not a sheet formula) while making it visible to the admin for
  // duplicate-spotting. Manual values are never overwritten — admin can
  // customize for disambiguation (e.g. "joes-coffee-capitol-hill").
  const nameVal = String(rowValues[cols[COLUMN_NAMES.name] - 1] || "").trim();
  const existingSlug = String(rowValues[cols[COLUMN_NAMES.slug] - 1] || "").trim();
  if (nameVal && !existingSlug) {
    const slug = nameVal.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
    sheet.getRange(row, cols[COLUMN_NAMES.slug]).setValue(slug);
  }

  const status = String(rowValues[cols[COLUMN_NAMES.status] - 1] || "").trim();

  // Always bump Last Modified (useful for debugging even on non-Approved rows)
  if (cols[COLUMN_NAMES.lastModified]) {
    sheet.getRange(row, cols[COLUMN_NAMES.lastModified]).setValue(new Date());
  }

  // "Approved" and "Soon" are both live on the site — geocode if lat/lng are blank.
  if (status !== "Approved" && status !== "Soon") return;

  // Geocode if lat/lng are blank
  const currentLat = rowValues[cols[COLUMN_NAMES.lat] - 1];
  const currentLng = rowValues[cols[COLUMN_NAMES.lng] - 1];
  const hasLat = typeof currentLat === "number" && isFinite(currentLat);
  const hasLng = typeof currentLng === "number" && isFinite(currentLng);

  if (!hasLat || !hasLng) {
    const address = [
      rowValues[cols[COLUMN_NAMES.address] - 1],
      rowValues[cols[COLUMN_NAMES.city] - 1],
      rowValues[cols[COLUMN_NAMES.state] - 1],
    ]
      .filter(Boolean)
      .join(", ");
    if (!address) {
      console.warn(
        "Row " + row + " approved but has no address — skipping geocode.",
      );
      return;
    }
    const geo = geocode(address);
    if (!geo) {
      console.warn("Geocoding failed for row " + row + ": " + address);
      return;
    }
    sheet.getRange(row, cols[COLUMN_NAMES.lat]).setValue(geo.lat);
    sheet.getRange(row, cols[COLUMN_NAMES.lng]).setValue(geo.lng);
    sheet.getRange(row, cols[COLUMN_NAMES.geocoded]).setValue(geo.formatted);
    console.log("Row " + row + " geocoded: " + geo.formatted);
  }
}

function getColumnMap(sheet) {
  const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  const map = {};
  headers.forEach((h, i) => {
    map[String(h).trim()] = i + 1;
  });
  // Sanity check the headers we need
  for (const needed of Object.values(COLUMN_NAMES)) {
    if (!map[needed])
      throw new Error("Missing required column header: " + needed);
  }
  return map;
}

function geocode(address) {
  const key =
    PropertiesService.getScriptProperties().getProperty("MAPTILER_API_KEY");
  if (!key) {
    console.warn("MAPTILER_API_KEY not set in Script Properties.");
    return null;
  }
  const url =
    "https://api.maptiler.com/geocoding/" +
    encodeURIComponent(address) +
    ".json?key=" +
    key +
    "&limit=1";
  const res = UrlFetchApp.fetch(url, { muteHttpExceptions: true });
  if (res.getResponseCode() !== 200) {
    console.warn(
      "MapTiler " + res.getResponseCode() + ": " + res.getContentText(),
    );
    return null;
  }
  const json = JSON.parse(res.getContentText());
  const f = json.features && json.features[0];
  if (!f) return null;
  const center = f.center;
  const placeName = f.place_name || "";

  // Heuristic for coarse matches. MapTiler's place_type says "address" even
  // when the resolved name is a street centroid — trusting that field alone
  // hides real precision issues. Instead: if the input had a leading street
  // number and the resolved name doesn't start with a number, treat the match
  // as low-precision and prefix the formatted address with a ⚠️ so the admin
  // sees it in the sheet without having to compare every row by eye.
  const inputNumMatch = address.match(/^\s*(\d+)/);
  const resultStartsWithNumber = /^\s*\d/.test(placeName);
  const looksCoarse = !!inputNumMatch && !resultStartsWithNumber;
  const formatted = looksCoarse ? "\u26a0\ufe0f LOW PRECISION: " + placeName : placeName;

  if (looksCoarse) {
    console.warn(
      "Geocode is coarse — input \"" + address + "\" resolved to \"" +
      placeName + "\". Admin should paste correct lat/lng from Google Maps."
    );
  }

  return { lat: center[1], lng: center[0], formatted: formatted };
}

// Optional daily health check. Set up as a time-based trigger (Triggers →
// Add Trigger → function: dailyHealthCheck → time-driven → day timer →
// 9am-10am) and Apps Script will email you if anything's off. Failures stay
// silent unless you ENABLE email-on-failure on the trigger itself.
//
// Emails go to the Google account that owns the script (your account).
function dailyHealthCheck() {
  const problems = [];
  try {
    const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_NAME);
    if (!sheet) {
      problems.push("Sheet tab '" + SHEET_NAME + "' not found.");
    } else {
      // Verify all required headers exist
      try { getColumnMap(sheet); } catch (err) {
        problems.push("Sheet header missing: " + err.message);
      }
    }
  } catch (err) {
    problems.push("Could not access sheet: " + err.message);
  }

  // MapTiler
  const mapKey = PropertiesService.getScriptProperties().getProperty("MAPTILER_API_KEY");
  if (!mapKey) {
    problems.push("MAPTILER_API_KEY script property missing.");
  } else {
    try {
      const url = "https://api.maptiler.com/geocoding/Denver,CO.json?key=" + mapKey + "&limit=1";
      const res = UrlFetchApp.fetch(url, { muteHttpExceptions: true });
      if (res.getResponseCode() !== 200) {
        problems.push("MapTiler key failing: HTTP " + res.getResponseCode());
      }
    } catch (err) {
      problems.push("MapTiler check errored: " + err.message);
    }
  }

  if (problems.length === 0) {
    console.log("Health check PASSED. Pipeline looks healthy.");
    return;
  }

  const body = "Impact Cafes site automation health check failed:\n\n - " +
               problems.join("\n - ") +
               "\n\nSee MAINTENANCE.md → Troubleshooting for fix steps.";
  console.warn(body);
  try {
    MailApp.sendEmail({
      to: Session.getEffectiveUser().getEmail(),
      subject: "[Impact Cafes] Automation health check FAILED",
      body: body,
    });
  } catch (err) {
    console.error("Could not send alert email: " + err.message);
  }
}
