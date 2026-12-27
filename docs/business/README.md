# Rokkha: business plan

**Status on 27 December 2026: a plan, not results.** Rokkha has no customers, no signed letters and no revenue yet. Every price and forecast below is a proposal to be tested with buyers. Emergency information for the public stays free.

## Who has the problem, and who pays

| | Who | What they need | Pays? |
|---|---|---|---|
| Users | Families in flood-prone districts | A clear warning in Bangla, and a way to ask for help | Never |
| First buyers | NGOs and humanitarian agencies with flood programmes | One picture of risk, requests and teams, ready before the season | Yes |
| Later buyers | Insurers, banks, microfinance, agribusiness, universities | District flood history and exposure | Yes, where data licences allow |

Acting before a flood is already funded in Bangladesh. In July 2020 WFP sent BDT 4,500 to over 23,000 households on a river-flow forecast, and the [Oxford evaluation](https://www.economics.ox.ac.uk/node/2132841) found households were better off three months later. That shows the need is real. It does not show anyone will buy Rokkha.

## Market

| Level | Organisations | Basis |
|---|---|---|
| Total | ~2,800 | NGOs registered with the NGO Affairs Bureau ([UNDP, 2026](https://www.undp.org/bangladesh/projects/institutional-strengthening-promoting-accelerated-transformation-ispat)) |
| Can be served | ~450 | Our estimate of those working on floods, disasters or climate. To be checked name by name |
| First targets | ~150 over five years | Our estimate |

## Proposed prices

| Plan | Price | For | Works today | Still to build |
|---|---|---|---|---|
| Public | Free | Everyone | Map, alerts on the website, shelters, SOS, English and Bangla | SMS alerts |
| Starter | ৳5,000 / month (৳60,000 / year) | Small NGOs, up to 10 districts | District risk, stored alerts, district reports | Alerts sent by SMS or email, separate customer accounts |
| Professional | ৳12,500 / month (৳1.5 lakh / year) | Established NGOs, up to 30 districts | The above, plus command centre, team ranking, assignments | The above, plus scheduled reports |
| Enterprise | ৳25,000 / month (৳3 lakh / year) | Large NGOs and consortia, nationwide | The above, plus roles, permissions and audit log | Export, integration, service agreement |

Paid once per job: a district risk study at ৳1–2 lakh, or a larger custom exposure study at up to ৳5 lakh. Data licence: ৳3 lakh / year. API access: ৳25,000 / month. One flood season (June–October) costs five months of the plan.

Nationwide means all 64 districts for rain, satellite and shelter information, and **56 of 64 for the daily forecast**. The forecast is for whole districts, not upazilas.

## First-year target: ৳8 lakh from 2–3 organisations

| Source | Count | Each | Total |
|---|---|---|---|
| Institutional pilots | 2 | ৳2 lakh | ৳4 lakh |
| District risk studies | 2 | ৳1 lakh | ৳2 lakh |
| Data or API licence | 1 | ৳2 lakh | ৳2 lakh |

A paid pilot covers one season with set-up and training. The licence is eight months of API access at ৳25,000. One organisation may buy more than one of these. If pilots convert slowly, ৳2–4 lakh is the cautious case.

| Year | 1 | 2 | 3 | 4 | 5 |
|---|---|---|---|---|---|
| Revenue target | ৳8 lakh | ৳18 lakh | ৳40 lakh | ৳80 lakh | ৳1.5 crore |

Year 5 equals an average of ৳1 lakh a year from each of the 150 target organisations, or 50 Enterprise customers.

## What it costs to run

Assumes ৳122 per US dollar. List prices found in December 2026; check them before budgeting.

| Item | Today | Paid service, per month |
|---|---|---|
| Backend ([Render](https://render.com/pricing) Standard) | Free plan | $25 |
| Website ([Vercel](https://vercel.com/docs/plans/pro-plan) Pro, one seat) | Free plan | $20 |
| Database ([MongoDB Atlas](https://www.mongodb.com/pricing) M10) | Free plan | about $57 |
| Daily forecast (GitHub Actions, public repository) | Free | Free |
| **Total** | **$0** | **about $102 (৳12,400), or ৳1.5 lakh / year** |

- **One Professional customer, or three Starter customers, covers the servers.** People are the real cost.
- **Break-even is year 5 at the earliest** on our current cost budget, which includes salaries, outreach and administration. Until then the plan needs outside funding.
- **SMS is extra.** At a listed ৳0.33–0.64 per part ([one Bangladeshi provider](https://sms.net.bd/Pricing)) and two parts for a Bangla message, one alert to 10,000 phones costs about ৳6,600–12,800. It should be billed at cost.
- **Not included:** support time, language-model use above the free limit, tax and payment fees.

## Could it reach USD 100 million a year?

Not on this plan. Year 5 is about $123,000, roughly 800 times smaller. At the Enterprise price it would take about 40,000 customers, far more than all registered NGOs in Bangladesh. It would need other countries, and larger buyers such as governments, insurers and development banks, at prices we have not tested. We state this so nobody plans on it.

## Path to the first customer

1. **Ask first.** Interview 10 organisations with the [interview guide](customer-interviews.md) before building more.
2. **Pilot.** One partner, two districts, one monsoon (June–October 2027). Record every forecast against what happened.
3. **Convert.** Offer the annual plan only if the pilot passes the tests below.
4. **Expand.** Use the pilot's published results to approach the next organisations.

**A pilot succeeds if** the partner uses Rokkha in at least 8 of 10 weekly meetings, at least one decision is changed by it and written down, half of Danger alerts or more prove right, and the partner agrees to a paid price in writing. These limits are set now, before any pilot, and should not be moved afterwards.

## Risks

| Risk | What we do |
|---|---|
| Few brand-new floods are caught: 2 of 58 at Danger level in 2023–24 | Say so to every buyer. Add official river levels, the most direct improvement |
| Official data access | Requests to FFWC, BWDB and India's CWC are drafted, not sent |
| Data licences | Sell only what we own or may redistribute. Each source needs a written check first; UNOSAT flood maps, for example, carry share-alike terms |
| Mistaken for an official warning | Every screen says it is not one and gives 999 and 1090 |
| Money arrives only in flood season | Annual plans, and studies done in the dry season |
| A public service depends on paid plans | The public side costs little to run and stays free |

## What a warning is worth

On past years, following Rokkha beat both fixed habits and the simple satellite rule. See the [cost-loss test](../../Backend/data/ml/DECISION_VALUE.md) with its limits.
