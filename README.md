<p align="center">
  <img src="docs/rokkha-banner.png" width="100%" alt="Rokkha (রক্ষা), Climate Shield: AI-powered flood safety and rescue coordination for Bangladesh"/>
</p>

# Rokkha (রক্ষা)

**A daily flood forecast for Bangladesh, and a way to send help when the water comes.**
*পূর্বাভাস। প্রস্তুতি। সুরক্ষা।*

**[Open the live site](https://rokkha-tawny.vercel.app)** · [Flood map](https://rokkha-tawny.vercel.app/map) · [Alerts](https://rokkha-tawny.vercel.app/alerts) · [AI performance](https://rokkha-tawny.vercel.app/intelligence) · [Data for experts](https://rokkha-tawny.vercel.app/hydro) · English and বাংলা

[![Backend checks](https://github.com/yunuszoro46-sketch/Rokkha/actions/workflows/backend-checks.yml/badge.svg?branch=main)](https://github.com/yunuszoro46-sketch/Rokkha/actions/workflows/backend-checks.yml)
[![Frontend checks](https://github.com/yunuszoro46-sketch/Rokkha/actions/workflows/frontend-checks.yml/badge.svg?branch=main)](https://github.com/yunuszoro46-sketch/Rokkha/actions/workflows/frontend-checks.yml)
[![Uptime and forecast age](https://github.com/yunuszoro46-sketch/Rokkha/actions/workflows/uptime.yml/badge.svg?branch=main)](https://github.com/yunuszoro46-sketch/Rokkha/actions/workflows/uptime.yml)

> **Rokkha is not an official warning service.** In danger call **999**. For official flood information call **1090**.

## 🎬 Demo Video

[![Watch the Rokkha demo: forecast, alert, SOS and rescue team](docs/images/demo-preview.gif)](https://rokkha-tawny.vercel.app/rokkha-demo.mp4)

**[▶ Watch the full demo](https://rokkha-tawny.vercel.app/rokkha-demo.mp4)** (2 min 4 s, English voice and subtitles) · [Download](https://github.com/yunuszoro46-sketch/Rokkha/releases/tag/demo-2026-12)

The past floods shown are look-backs, and the rescue room uses simulated requests.

---

## 📖 Contents

- [What it does](#-what-it-does)
- [System design](#-system-design)
- [System architecture](#-system-architecture)
- [The platform today](#-the-platform-today)
- [Data for experts](#-data-for-experts)
- [Benchmarks](#-benchmarks)
- [Case study: August 2024](#-case-study-august-2024)
- [Known limits](#-known-limits)
- [Business plan](#-business-plan)
- [Run it yourself](#-local-development-guide)
- [Repository](#-repository-structure)
- [Data sources](#-data-sources)

---

## 💡 What it does

![Rokkha home page](docs/images/home.jpg)

| | |
| :--- | :--- |
| **Forecast** | Every morning, the chance of unusual flooding in each of 56 districts, as Low risk, Get ready (18% or more) or Danger (38% or more). |
| **Warn** | Alerts from three separate signals: the flood model, measured river levels and heavy rain coming. Each shows its source and time. |
| **Explain** | One map with five simple views, any past day since 2016, and Rokkha Bot, which answers from the platform's own data. |
| **Ask for help** | An SOS form that needs no account. Tap, type or speak, in Bangla or English. |
| **Send help** | A rescue room that puts the most urgent people first and ranks the teams. A person confirms every team. |
| **Find shelter** | The nearest shelters from government records only. |
| **Show the working** | A [page for experts](https://rokkha-tawny.vercel.app/hydro) with the model, the maths and all the data, in moving charts. |

---

## 🧭 System design

How satellite data becomes an alert, how often each part runs, and what happens when a part fails. You can explore each step [on the site](https://rokkha-tawny.vercel.app/intelligence), under "System design".

![System design: six steps from satellite to alert, the flood model, update times and what happens on failure](docs/images/system-design.png)

---

## 🧱 System architecture

[![Rokkha system architecture](docs/pitch/architecture.png)](docs/pitch/README.md)

The website runs on Vercel, the API on Render and the data on MongoDB Atlas. More: [docs/pitch](docs/pitch/README.md).

---

## 📍 The platform today

Pictures taken on the live site on 27 December 2026. It is the dry season, so today's map is calm.

| | |
| :---: | :---: |
| ![Flood risk today](docs/images/map-today.jpg)<br>**Flood risk.** Today's level for every covered district. | ![Rivers](docs/images/rivers.jpg)<br>**Rivers.** Modelled flow at 9 river points, and official FFWC levels with their date. |
| ![Flood water](docs/images/flood-water.jpg)<br>**Flood water.** What satellites saw in 10 past floods, 2016–2024. | ![Watch a flood](docs/images/watch-flood.jpg)<br>**Watch a flood.** A past flood, day by day: risk, rain and rivers together. |
| ![SOS form](docs/images/sos.jpg)<br>**Ask for help.** No account needed. 999 comes first. | ![Rescue room](docs/images/rescue.jpg)<br>**Rescue room.** Requests, ranked teams and the road there. Practice account with simulated requests. |
| ![Alerts](docs/images/alerts.jpg)<br>**Alerts.** Shown here for 22 August 2024, as a record of a past day. | ![Shelters](docs/images/shelters.jpg)<br>**Shelters.** Numbered by distance, from government records. |

---

## 🔎 Data for experts

**[Open the page](https://rokkha-tawny.vercel.app/hydro)** (on the site: More → Data for experts). It shows how Rokkha works, with charts you can move and the formulas behind them, in English and Bangla.

[![A real flood season in Sunamganj, 2024, day by day: rain, river flow, flood chance and what the satellite saw](docs/images/expert-season.gif)](https://rokkha-tawny.vercel.app/hydro?part=season)

*Sunamganj, 2024, a year the model never learned from. The satellite saw 10 floods; 9 had a warning. There were also 8 warnings with no flood. This is a look back, not warnings that were sent.*

| | |
| :---: | :---: |
| ![The whole system, from rain and radar to a rescue team](docs/images/expert-system.jpg)<br>**Whole system.** From rain and radar to a rescue team. | ![How radar sees water](docs/images/expert-physics.jpg)<br>**Physics.** How radar sees water through cloud. |
| ![The real model running in the browser](docs/images/expert-model.jpg)<br>**Run the model.** Move an input and watch the 49 trees vote. | ![Floods caught and missed at each warning line](docs/images/expert-results.jpg)<br>**Test results.** Move the warning line: floods caught, missed and false alarms. |

| Part | What it shows |
| :--- | :--- |
| [Whole system](https://rokkha-tawny.vercel.app/hydro?part=system) | The path of the data, and 23,650 satellite passes from 2016 to 2025 by year and month |
| [Live data](https://rokkha-tawny.vercel.app/hydro?part=live) | Rain, rivers, satellite passes and sources |
| [Inputs](https://rokkha-tawny.vercel.app/hydro?part=inputs) | The 15 numbers the model reads, how much each matters and how they relate |
| [Run the model](https://rokkha-tawny.vercel.app/hydro?part=model) | The delivered model running in your browser, one tree at a time, from today's data or a past day |
| [Test results](https://rokkha-tawny.vercel.app/hydro?part=results) | Precision and recall, calibration, the value of a warning, and results by division and district |
| [Play a season](https://rokkha-tawny.vercel.app/hydro?part=season) | Seven districts in 2020, 2022 and 2024, day by day |
| [Physics](https://rokkha-tawny.vercel.app/hydro?part=physics) | Radar and water storage. The storm is a made-up teaching example: Rokkha runs no hydraulic simulation |
| [Rescue maths](https://rokkha-tawny.vercel.app/hydro?part=rescue) | How teams are scored, with two example teams you can change |
| [Experiments](https://rokkha-tawny.vercel.app/hydro?part=experiments) | The approaches we tested, what failed, and the model's limits |

The model in the browser gave the same chance as the server for all 56 districts when checked on 28 December 2026. The page's numbers are built from the project's own files by [`build_expert_data.py`](Backend/scripts/build_expert_data.py), which stops if they do not match the published results.

---

## 📊 Benchmarks

The question the model answers: **will a satellite pass see unusual flooding on at least 10% of a district's visible land that day?** Years are kept apart, so the model is always tested on years it never learned from.

![Data split: 2016–2021 training, 2022 tuning, 2023–2024 test, 2025 later check](docs/images/data-split.png)

![Full benchmark table for 2022, 2023–2024 and 2025](docs/images/benchmark.png)

PR-AUC is the fair score for rare events: a model with no skill scores about 0.02. "Persistence" means "the same as the latest satellite pass".

![Results by period against the simple rules](docs/images/results.png)

![Alert levels and calibration](docs/images/thresholds.png)

**What this means**

- **Better than the simple rules, but not by much.** 0.460 against 0.420 on the test years, and 0.569 against 0.499 in 2025.
- **Danger alerts are right about 60% of the time** (74% in 2025). They catch 42% of floods (46% in 2025).
- **Get ready catches 62% of floods,** but only 35% of those alerts are right.
- **Acting on it pays off on past years.** It beat both fixed habits and the simple rule at every cost level tested. See the [cost-loss test](Backend/data/ml/DECISION_VALUE.md).

Every number comes from the [evaluation report](Backend/data/models/README.md) and the [2025 check](Backend/data/models/CHECK_2025.md), and the 2023–2024 results were [recomputed separately](Backend/data/ml/baseline_reproduction.json).

---

## 🔬 Case study: August 2024

A sudden flood hit eastern Bangladesh in August 2024. This is what the model gives when it sees only the data up to the day before. **It is a look back, not a warning that was sent:** the model was built in November 2026.

| 21 August: mostly missed | 22 August: caught |
| :---: | :---: |
| ![Flood map, 21 August 2024](docs/images/map-aug21.jpg) | ![Flood map, 22 August 2024](docs/images/map-aug22.jpg) |
| 1 district at Danger, 10 at Get ready | 7 districts at Danger, 10 at Get ready |

| District | 21 August | 22 August | What the satellite saw on 21 August |
| :--- | :---: | :---: | :--- |
| Habiganj | 3.6% (Low risk) | 75.6% (Danger) | 18% of the district under unusual water |
| Feni | 33.3% (Get ready) | 60.0% (Danger) | 15% |

The model turned red **one day after** the satellite had already seen the water. This is its main weakness: it is good at following a flood and poor at seeing a new one start. Official river levels are the planned fix.

---

## 🚧 Known Limits

- **New floods are hard.** When the last satellite pass saw no flooding, the model caught 2 of 58 new floods at Danger level in 2023–2024, and 18 of 58 at Get ready. It is strongest where flooding is already developing.
- **District level, one day.** Not a street-level map, and not an official warning.
- **56 of 64 districts, April to November.** Outside those months the model is untested and no alert is published.
- **River flow is modelled.** Official gauge levels are shown but not yet used by the model.
- **No SMS or voice alerts yet**, so people without the website are not reached.
- **Not yet used by a real rescue team** during a flood, and no partner organisation yet.

---

## 💼 Business plan

Free for the public. Relief organisations would pay from ৳5,000 a month. **These are proposed prices: there are no customers yet.** See [docs/business](docs/business/README.md) for the market, costs, risks and the pilot plan.

---

## 🔧 Local Development Guide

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

## 📁 Repository structure

```text
Rokkha/
├── .github/workflows/        # Tests, daily forecast, rain and river refresh, hourly uptime check, deployment
├── Backend/
│   ├── app/core/             # Settings, database, request monitoring
│   ├── app/modules/          # One folder per area:
│   │   ├── prediction/  alerts/  outlook/  scenario/       # forecast, alerts, rain and river outlook, past days
│   │   ├── weather/  hydro/  geospatial/  evidence/        # rain, rivers, maps, satellite evidence
│   │   ├── rescue/  operations/  assets/                   # SOS, teams and dispatch, shelters
│   │   └── assistant/  accounts/  admin/  ingestion/       # Rokkha Bot, sign-in, audit log, data collection
│   ├── data/                 # Model, evaluation results and past-day replays
│   ├── scripts/              # Daily job, model training and checks
│   └── tests/
├── Frontend/
│   ├── src/app/              # Pages: /, /safety, /map, /alerts, /shelters, /hydro, /satellite, /intelligence, /rescue
│   ├── src/components/       # Map, alerts, rescue room, AI performance, data for experts
│   ├── public/data/          # Official river levels, and expert.json for the experts page
│   └── tests/
└── docs/                     # Pitch report, architecture, business plan, images
```

**Built with** Next.js 14, TypeScript, Tailwind CSS and MapLibre GL · FastAPI, MongoDB and XGBoost.

---

## 🌍 Data sources

| Data | Source |
| :--- | :--- |
| Satellite flood maps | Copernicus Global Flood Monitoring (Sentinel-1) |
| River flow | Copernicus GloFAS, via Open-Meteo |
| Measured river levels | Flood Forecasting and Warning Centre (FFWC), Bangladesh |
| Rain | ECMWF ERA5 and NOAA GFS, via Open-Meteo |
| Past flood maps | UNOSAT (CC BY-SA) |
| Flood hazard | European Commission Joint Research Centre (JRC) |
| Shelters | Department of Disaster Management, Bangladesh |
| Borders | BBS and UN OCHA (COD-AB v03) |
| Base map | OpenStreetMap contributors |

---

<div align="center">
  <sub><b>Rokkha (রক্ষা)</b> · 2026 · Built for the people of Bangladesh</sub>
</div>
