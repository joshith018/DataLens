# DataLens

DataLens is a full-stack dataset profiling, visual analytics, and version-comparison application built with **FastAPI** and **React (Vite)**. It enables users to upload CSV versions under named dataset groups, inspect column health and missingness, explore interactive category/metric bar charts, and compare dataset releases side by side.

---

## Key Features

- **Dataset Group Versioning:** Upload multiple CSV releases under a shared dataset group name (such as `sales_data`) with optional notes and automatic linking to the previous version.
- **Automated Dataset Profiling:** Tracks row counts, column counts, missing cell totals/percentages, duplicate rows, outliers, column data types, and record previews.
- **Interactive Chart Studio:** Switch category/product columns and numeric/record metrics, choose aggregations (`Sum`, `Average`, `Count`), sort ascending or descending, limit `Top N` bars, toggle vertical or horizontal bar layouts, and hover or pin individual bars for inspection.
- **Version Comparison:** Compare a dataset version against a baseline release with improvement deltas (such as reductions in missing cells, duplicate rows, and outliers) alongside a side-by-side metric table.
- **Responsive Full-Width Workspace:** Built with a wide-screen layout, quick search and library syncing, and dedicated tabs for **Overview & Showtime**, **Charts & Analytics**, **Compare Versions**, **Column Health**, and **Data Preview**.

---

## Working Screenshots

### 1. Overview
![DataLens Overview](docs/screenshots/overview.png)

### 2. Interactive Chart Studio
![DataLens Chart Analysis](docs/screenshots/chart%20analysis.png)

### 3. Version Comparison
![DataLens Version Comparison](docs/screenshots/version%20comparison.png)

---

## Project Structure

```text
DataLens/
├── backend/          # FastAPI backend, profiling logic, and dataset endpoints
├── frontend/         # React + Vite frontend UI, chart studio, and styling
│   └── src/
│       ├── App.jsx
│       ├── App.css
│       ├── index.css
│       └── api.js
├── docs/
│   └── screenshots/
│       ├── overview.png
│       ├── chart analysis.png
│       └── version comparison.png
└── README.md
