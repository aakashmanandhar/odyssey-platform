{{ config(severity='warn') }}
-- Flags country-years whose raw price level ratio is outside 0.1 to 3: a unit mix-up, or an official exchange rate
-- that no longer reflects prices. These values are withheld from price_level_ratio, so they warn instead of failing.
select country_key, year, price_level_ratio_raw, exchange_rate, ppp_factor
from {{ ref('fact_tourism_country_year') }}
where price_level_ratio_raw is not null and price_level_ratio_raw not between 0.1 and 3
