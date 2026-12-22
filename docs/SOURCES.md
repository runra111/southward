# Sources

Accessed 22 December 2026. The MIT licence covers the code only; data keep their own terms.

## Live data (read by the browser)
| What | Address | Terms |
|---|---|---|
| Solar wind, 1-minute, 7 days | `services.swpc.noaa.gov/products/geospace/propagated-solar-wind.json` | US Government work, public domain; credit NOAA SWPC |
| Planetary K index and NOAA's Kp forecast | `.../products/noaa-planetary-k-index.json`, `...-forecast.json` | same |
| Dst, hourly | `.../products/kyoto-dst.json` | WDC for Geomagnetism, Kyoto, distributed by NOAA; non-commercial use with credit |

All four answered with `Access-Control-Allow-Origin: *`. No key is needed.

## Training and testing
| What | Source | Terms |
|---|---|---|
| OMNI high-resolution 5-minute solar wind, 1998 to 2026; hourly Dst from OMNI2 | NASA SPDF, `spdf.gsfc.nasa.gov/pub/data/omni/`. Papitashvili and King, OMNI data | NASA open data, credit NASA/GSFC SPDF |
| ACE real-time 1-minute lists as broadcast by NOAA | SOHO/NASA mirror, `sohoftp.nascom.nasa.gov/sdb/goes/ace/daily/` | US Government work |
| Hp30 and Kp | GFZ Helmholtz Centre for Geosciences, `kp.gfz.de`. Yamazaki et al.; Matzka et al. 2021, 2024, doi:10.5880/Hpo.0003 | CC BY 4.0 |
| NOAA 3-day geomagnetic forecasts, archived | NCEI, `ngdc.noaa.gov/stp/space-weather/swpc-products/daily_reports/geomag_forecast/` | US Government work |

`site/data/storm-*.json` hold short extracts of the ACE lists, Kp, Dst and Hp30. `site/data/sample.json` is a stored copy of the live feeds.

## Published formulas
* Magnetopause: Shue, J.-H. et al. (1998), Magnetopause location under extreme solar wind conditions, J. Geophys. Res. 103, 17691.
* Coupling function: Newell, P. T. et al. (2007), J. Geophys. Res. 112, A01206.
* Kp formula used as a competitor: Newell, P. T. et al. (2008), Pairs of solar wind-magnetosphere coupling functions, J. Geophys. Res. 113, A04218. Coefficients were taken from papers quoting it.
* Lowest latitude of the auroral oval by Kp: NOAA SWPC, Tips on viewing the aurora.

## Effects and losses
* NOAA Space Weather Scales: https://www.spaceweather.gov/noaa-scales-explanation
* Griffin et al. (2025), Kansas State University working paper on the May 2024 storm and corn: https://agmanager.info/sites/default/files/pdf/Gannon_Corn_03-05-25.pdf

## Assets and libraries
* Instrument Sans by Rodrigo Fuenzalida and Jordan Egstad, SIL Open Font License 1.1 (`site/fonts/OFL.txt`).
* Coastlines: Natural Earth 1:110m, public domain.
* The web app has no runtime libraries. Training uses NumPy and scikit-learn. Tests use Node and Playwright.
