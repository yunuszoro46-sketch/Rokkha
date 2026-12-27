<p align="center">
  <img src="docs/rokkha-banner.jpg" width="100%" alt="Rokkha (রক্ষা) — Climate Shield: Flood Safety & Rescue Coordination Platform for Bangladesh"/>
</p>

# 🌊 Rokkha (রক্ষা) — Citizen Flood Intelligence Platform

> **Climate Intelligence, Machine Learning Predictions & Tactical Flood Safety for a Resilient Bangladesh**  
> *পূর্বাভাস। প্রস্তুতি। সুরক্ষা।*

[![Next.js 14](https://img.shields.io/badge/Next.js-14.2-black?style=for-the-badge&logo=next.js)](https://nextjs.org/)
[![TypeScript 5.7](https://img.shields.io/badge/TypeScript-5.7-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![FastAPI](https://img.shields.io/badge/FastAPI-0.110-009688?style=for-the-badge&logo=fastapi&logoColor=white)](https://fastapi.tiangolo.com/)
[![Tailwind CSS](https://img.shields.io/badge/TailwindCSS-3.4-38B2AC?style=for-the-badge&logo=tailwind-css&logoColor=white)](https://tailwindcss.com/)
[![MapLibre GL](https://img.shields.io/badge/MapLibre_GL-4.7-blue?style=for-the-badge)](https://maplibre.org/)
[![Vercel Deployment](https://img.shields.io/badge/Vercel-Deployed-success?style=for-the-badge&logo=vercel)](https://rokkha-tawny.vercel.app)

---

## 🎬 Demo Video

[![Watch the Rokkha demo: forecast, alert, SOS and rescue team](docs/images/demo-preview.gif)](https://rokkha-tawny.vercel.app/rokkha-demo.mp4)

**[▶ Watch the full demo](https://rokkha-tawny.vercel.app/rokkha-demo.mp4)** (2 min 4 s, English voice and subtitles) · [Download](https://github.com/yunuszoro46-sketch/Rokkha/releases/tag/demo-2026-12)

The past floods shown are look-backs, and the rescue room uses simulated requests.

---

## 🌐 Live Platform & Access

- **Live Citizen Portal**: [https://rokkha-tawny.vercel.app](https://rokkha-tawny.vercel.app)
- **Check Your Safety Map**: [https://rokkha-tawny.vercel.app/map](https://rokkha-tawny.vercel.app/map)
- **District Warnings & Alerts**: [https://rokkha-tawny.vercel.app/alerts](https://rokkha-tawny.vercel.app/alerts)
- **AI Performance & Evaluation**: [https://rokkha-tawny.vercel.app/intelligence](https://rokkha-tawny.vercel.app/intelligence)
- **Pitch report & system architecture**: [docs/pitch](docs/pitch/README.md)
- **Business plan** (proposed, not yet tested with customers): [docs/business](docs/business/README.md)

[![Backend checks](https://github.com/yunuszoro46-sketch/Rokkha/actions/workflows/backend-checks.yml/badge.svg?branch=main)](https://github.com/yunuszoro46-sketch/Rokkha/actions/workflows/backend-checks.yml)
[![Frontend checks](https://github.com/yunuszoro46-sketch/Rokkha/actions/workflows/frontend-checks.yml/badge.svg?branch=main)](https://github.com/yunuszoro46-sketch/Rokkha/actions/workflows/frontend-checks.yml)
[![Uptime and forecast age](https://github.com/yunuszoro46-sketch/Rokkha/actions/workflows/uptime.yml/badge.svg?branch=main)](https://github.com/yunuszoro46-sketch/Rokkha/actions/workflows/uptime.yml)

> **Rokkha is not an official warning service.** In danger call **999**. For official flood information call **1090**.

- **Bilingual Interface**: Seamless instant toggle between **English** and **বাংলা** (Bengali) across all views and data reports.

---

## 📖 Table of Contents

- [Overview](#-overview)
- [Key Features & System Architecture](#-key-features--system-architecture)
- [Interactive Map & Flood Layer Visualizations](#-interactive-map--flood-layer-visualizations)
- [Historical Flood Events (2016–2024)](#-historical-flood-events-20162024)
- [Case Studies: August 2024 Flash Floods](#-case-studies-august-2024-flash-floods)
- [Machine Learning Architecture & Evaluation](#-machine-learning-architecture--evaluation)
- [Known Limits](#-known-limits)
- [Local Development Guide](#-local-development-guide)
- [Repository Structure](#-repository-structure)
- [Data Sources & Attributions](#-data-sources--attributions)

---

## 💡 Overview

**Rokkha (রক্ষা)** is an open-access climate intelligence platform designed to address recurrent monsoon flooding and flash floods across Bangladesh. Built with rigorous machine learning models and spatial intelligence, the platform bridges the gap between raw scientific hydro-meteorological data and grassroots citizen safety.

Traditional flood notices are often static, delayed, or high-level. **Rokkha** delivers:
- **Point checks for any spot**: the district forecast, plus past satellite-observed floods and modelled flood depth on a ~90 m grid at that point. The forecast itself is for the whole district, not the spot.
- **Daily AI forecast**: the chance that a satellite pass sees unusual flooding in a district that day, from 15 inputs: recent satellite passes, rain, modelled river flow, mapped flood hazard, distance to the river and the month. It covers 56 of 64 districts.
- **Satellite observations**: Integration with Copernicus Sentinel-1 radar earth observations and UNOSAT flood disaster activations.
- **Emergency help**: government shelter records, emergency contacts, an SOS form that needs no account, and a rescue room where a person confirms every team.

![Rokkha Platform Landing Page](docs/images/landing-page.png)

---

## 🚀 Key Features & System Architecture

[![Rokkha system architecture](docs/pitch/architecture.png)](docs/pitch/README.md)

Rain, river and satellite data feed a daily forecast for people and rescue teams. Only a person sends a team. Details: [docs/pitch](docs/pitch/README.md).

### 1. Check Your Safety (Interactive GIS Map)
An ultra-responsive MapLibre GL engine displaying official UN OCHA / HDX COD-AB v03 administrative boundaries (division, district, upazila) and terrain contours:
- **Pick-a-Place Mode**: Click anywhere in Bangladesh for an district outlook and the flood history of that spot.
- **Interactive Calendar & Event Stepper**: Pick any date or jump between historical monsoon seasons in one click.
- **Rivers**: modelled flow (GloFAS) at 9 river points, and official FFWC water levels shown with their dates.

### 2. District Flood Warnings
- Three clear levels: **Low risk**, **Get ready** (18% or more) and **Danger** (38% or more).
- Shown on the website, with browser notifications while it is open. There is no SMS yet.
- Every alert gives its source, its date and what it cannot tell you.
- One-click filter by district.

### 3. Tactical Rescue Coordination Board
- Citizen SOS request submission with GPS coordinates and contact phone numbers.
- Verified rescuer login and priority queue for dispatching boats and medical volunteers.

---

## 🗺️ Interactive Map & Flood Layer Visualizations

The platform visualizes diverse spatial perspectives to give authorities and citizens comprehensive situational awareness:

| Perspective | Visualization | Description |
| :--- | :--- | :--- |
| **Water System Map** | ![Water System Map](docs/images/water-system-map-view.png) | High-resolution river networks, major river discharge corridors (Jamuna, Padma, Meghna, Surma-Kushiyara), and monitoring gauges. |
| **Modelled Flood Zones** | ![Modelled Flood Zones](docs/images/modelled-river-flood-zone-map-view.png) | The river-flood zone from the JRC 1-in-100-year flood model. This is long-term hazard, not today's forecast. |
| **Satellite Radar Observations** | ![Satellite Observations](docs/images/satellite-observed-map-view.png) | Copernicus Sentinel-1 Synthetic Aperture Radar (SAR) observed flood extents, cutting through cloud cover during extreme weather. |
| **Historical Flood Analysis** | ![Past Flood Map](docs/images/past-flood-map-view-2016-2024.png) | Composite district vulnerability showing flood recurrence frequency across 10 major historical activations (2016–2024). |

---

## 📅 Historical Flood Events (2016–2024)

Rokkha's interactive date bar includes a dedicated event stepper allowing users to explore and analyze **10 major historical flood disaster activations**:

1. **30 Jun – 24 Jul 2016**: Monsoon flood, Central & Eastern Bangladesh (10,830 km² mapped extent)
2. **12 – 22 Aug 2017**: Extreme monsoon flood affecting Northern, Central & Southern districts (21,491 km² mapped extent)
3. **15 Jun 2018**: Flash flood, Sylhet Division (5,967 km² mapped extent)
4. **25 – 31 May 2020**: Super Cyclone Amphan, Khulna & coastal belt (1,367 km² mapped extent)
5. **9 Jul – 8 Aug 2020**: Severe prolonged nationwide monsoon inundation (30,623 km² mapped extent)
6. **27 Jul – 10 Aug 2021**: Monsoon flood, Chattogram Division (8,471 km² mapped extent)
7. **25 May – 21 Jun 2022**: Historic North-East & Sylhet inundation (15,424 km² mapped extent)
8. **1 Jun 2024**: Cyclone Remal coastal storm surge (1,030 km² mapped extent)
9. **19 Jun – 23 Jul 2024**: Early monsoon flood, Sylhet basin and Jamuna corridor (17,283 km² mapped extent)
10. **18 Aug – 4 Sep 2024**: Eastern Bangladesh flash flood (Feni, Cumilla, Noakhali, Habiganj) (13,466 km² mapped extent)

---

## 🔬 Case Studies: August 2024 Flash Floods

In August 2024 flash floods hit eastern Bangladesh. These pictures show what the model gives for 21 August 2024 when it is run on that day's data. **They are a look back**: the model was built in November 2026, so no real warning was sent in 2024. The day belongs to the test years, which the model never learned from.

| District | Picture | What it shows |
| :--- | :--- | :--- |
| **Habiganj** | ![Habiganj, 21 August 2024](docs/images/august-21-flood-habiganj.png) | The model gives 76% (Danger). The satellite pass that day saw 18% of the district under unusual water: a flood, correctly flagged. |
| **Patuakhali** | ![Patuakhali, 21 August 2024](docs/images/august-21-flood-patuakhali.png) | A coastal district the same day. The model gave 21% (Get ready), but the pass saw only 4% under water, below the 10% that counts as a flood: a false alarm. |
| **Whole country** | ![All districts, 21 August 2024](docs/images/august-21-flood-result-without-model.png) | 7 districts at Danger and 10 at Get ready, mostly in the north-east and south-east. 8 districts are not covered. |

---

## 🧠 Machine Learning Architecture & Evaluation

Rokkha’s predictive core is built with strict leak-free chronological validation to prevent future-data contamination:

### 1. Chronological Dataset Partitioning
The dataset is split across non-overlapping historical time windows rather than random sampling:
- **Training (2016–2021)**: 13,839 district-days, 411 floods.
- **Validation (2022)**: 2,543 district-days, 112 floods. Used to choose settings, calibration and alert levels.
- **Test (2023–2024)**: 4,783 district-days, 109 floods. Never used for any choice.
- **Second check (2025)**: 2,485 district-days, 83 floods. Same model, unchanged.

![Dataset Partitioning](docs/images/dataset-partitioning.png)

---

### 2. Performance Metrics & Chronological Stability
Results differ between years. 2022, the year used for choosing settings, looks best (PR-AUC 0.805); the unseen years are lower (0.460 and 0.569) and are the ones to trust:

![Evaluation Metrics Across Periods](docs/images/evaluation-metric-across-chronological-periods.png)

---

### 3. Reliability Calibration & Alert Tradeoffs
A forecast of 70% should come true about 7 times in 10. Rokkha is close, but a little too confident:

![Reliability Diagram & Threshold Tradeoff](docs/images/warning-threshold-tradeoff-and-reliability-diagram.png)

- **Calibration, 2023–2024:** when the model said 60–80% (74% on average), flooding followed 62% of the time. When it said over 80%, 81% of the time.
- **Alert levels:** *Danger* is the level with the best balance of caught floods and false alarms in 2022. *Get ready* is set lower, to catch more floods at the price of more false alarms.

---

### 4. Benchmark Performance Comparison

![Benchmark Comparison Table](docs/images/benchmark-table.png)

Test years 2023–2024, at the Danger level. PR-AUC is the fair score for rare events; a model with no skill scores about 0.023.

| Model / rule | PR-AUC | ROC-AUC | Brier (lower is better) | Danger alerts correct | Floods caught |
| :--- | :---: | :---: | :---: | :---: | :---: |
| **Rokkha (live model)** | **0.460** | **0.936** | **0.016** | **59.7%** | **42.2%** |
| Simple rule: same as the latest satellite pass | 0.420 | 0.823 | 0.019 | 46.8% | 46.8% |
| Simple rule: usual rate for the district and month | 0.170 | 0.844 | 0.022 | 21.0% | 23.9% |
| Rokkha without satellite inputs | 0.249 | 0.927 | 0.025 | – | – |

- At the lower *Get ready* level Rokkha catches 62.4% of floods, with 34.9% of those alerts correct.
- In 2025 it scored PR-AUC 0.569 against 0.499 for the best simple rule. 74.5% of Danger alerts were correct and 45.8% of floods were caught.
- **What a warning is worth:** on past years, acting on Rokkha beat both fixed habits and the simple satellite rule at every cost level tested. See the [cost-loss test](Backend/data/ml/DECISION_VALUE.md).

Every number comes from the [evaluation report](Backend/data/models/README.md) and [2025 check](Backend/data/models/CHECK_2025.md), and was [recomputed separately](Backend/data/ml/baseline_reproduction.json).

---

## ⚠️ Known Limits

- **New floods are hard.** When the last satellite pass saw no flooding, the model caught 2 of 58 new floods at Danger level in 2023–2024, and 18 of 58 at Get ready. It is strongest where flooding is already developing.
- **District level, one day.** Not a street-level map, and not an official warning.
- **56 of 64 districts, April to November.** Outside those months the model is untested and no alert is published.
- **River flow is modelled.** Official gauge levels are shown but not yet used by the model.
- **No SMS or voice alerts yet**, so people without the website are not reached.
- **Not yet used by a real rescue team** during a flood, and no partner organisation yet.

---

## 🛠️ Local Development Guide

### Prerequisites
- **Node.js**: v20 or v22 LTS
- **Python**: 3.10+ (for backend)
- **Package Manager**: `npm` or `pnpm`

### 1. Frontend Setup
```bash
# Clone the repository
git clone https://github.com/yunuszoro46-sketch/Rokkha.git
cd Rokkha/Frontend

# Install dependencies
npm install

# Start local Next.js development server
npm run dev
```
Open [http://localhost:3000](http://localhost:3000) to view the application.

Run unit tests and type checks:
```bash
# Type check
npx tsc --noEmit

# Run unit tests
npm run test:unit
```

### 2. Backend Setup
```bash
cd ../Backend

# Create and activate virtual environment
python3 -m venv venv
source venv/bin/activate

# Install dependencies
pip install -r requirements.txt

# Start FastAPI server
uvicorn app.main:app --reload --port 8000
```
API documentation is accessible at [http://localhost:8000/docs](http://localhost:8000/docs).

Run the backend tests (they use a throwaway local MongoDB, never the real database):
```bash
pip install -r requirements-dev.txt
docker run -d --name rokkha-test-mongo -p 127.0.0.1:27018:27017 mongo:8.2
python -m pytest
```

### Quality checks and monitoring
- **Every change** runs the backend tests, the type check, the production build and the frontend unit tests on GitHub.
- **Every hour** GitHub checks that the website, API and database answer and that the forecast is no more than two days old.
- **While running**, the API counts failures and response times for administrators (`/api/v1/admin/system-health`). Each unexpected error gets a reference. No addresses, messages or people are recorded.

---

## 📁 Repository Structure

```text
Rokkha/
├── .github/
│   └── workflows/
│       ├── deploy-frontend.yml     # Automated production deployment to Vercel
│       ├── backend-checks.yml      # All backend tests, on a throwaway database
│       ├── uptime.yml              # Hourly check of the site and the forecast's age
│       ├── frontend-checks.yml     # CI type checks, production build & Playwright tests
│       └── daily-update.yml        # Daily hydro-meteorological ingestion cron
├── Backend/
│   ├── app/
│   │   ├── modules/
│   │   │   ├── accounts/           # User authentication & role management
│   │   │   ├── admin/              # Administrative control center & audit logs
│   │   │   ├── assets/             # Critical infrastructure & shelter proximity search
│   │   │   ├── geospatial/         # GeoJSON boundary, station & observation endpoints
│   │   │   ├── ingestion/          # Hydrology & satellite pipeline connectors
│   │   │   └── rescue/             # SOS request board & dispatch queues
│   │   └── main.py                 # FastAPI application entrypoint
│   └── scripts/                    # Geography compilation & model evaluation scripts
├── Frontend/
│   ├── src/
│   │   ├── app/                    # Next.js App Router (pages: /, /map, /alerts, /intelligence, /admin)
│   │   ├── components/
│   │   │   ├── map/                # MapLibre GL exploration, hydrographs, layers & GIS engine
│   │   │   ├── intelligence/       # AI architecture, charts, and benchmark evaluation
│   │   │   ├── site/               # Navigation, landing page, and contact directories
│   │   │   └── ui/                 # Reusable design system, calendar date picker, modals
│   │   ├── data/                   # Boundary GeoJSONs, benchmark datasets & district metadata
│   │   ├── lib/                    # Translations (EN/BN), date math, past flood events
│   │   └── services/               # Resilient API client with cached fallback datasets
│   └── public/                     # Static media, icons & high-resolution map tiles
├── docs/
│   ├── business/                   # Business plan and customer interview guide
│   ├── pitch/                      # Pitch report and architecture diagrams
│   └── images/                     # System architecture & evaluation visual assets
└── README.md
```

---

## 🌍 Data Sources & Attributions

- **Sentinel-1 Satellite Inundation**: European Union Copernicus Sentinel-1 GFM (Global Flood Monitoring / Emergency Management Service).
- **River Discharge & Water Corridors**: Copernicus GloFAS (Global Flood Awareness System).
- **Meteorological Precipitation**: ECMWF ERA5 & NOAA GFS via Open-Meteo API.
- **Historical Flood Disaster Polygons**: UNOSAT (United Nations Satellite Centre, CC BY-SA 3.0).
- **Administrative Boundaries**: Humanitarian Data Exchange (HDX / UN OCHA COD-AB v03).
- **Disaster Response & Shelter Facilities**: Ministry of Disaster Management and Relief (MoDMR), Government of Bangladesh.

---

<div align="center">
  <sub>Built with ❤️ for the resilient people of Bangladesh.</sub><br>
  <sub><b>Rokkha (রক্ষা)</b> · 2026</sub>
</div>
