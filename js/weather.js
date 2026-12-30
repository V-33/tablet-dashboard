// Open-Meteo needs no key. Only a rounded position leaves the tablet (about 11 km).
export const roundPlace = (n) => Math.round(n * 10) / 10;

const CODES = [
  [[0], 'clear', 'Clear'], [[1], 'clear', 'Mostly clear'], [[2], 'cloud', 'Partly cloudy'], [[3], 'cloud', 'Cloudy'],
  [[45, 48], 'fog', 'Fog'], [[51, 53, 55, 56, 57], 'rain', 'Drizzle'], [[61, 66, 80], 'rain', 'Light rain'],
  [[63, 81], 'rain', 'Rain'], [[65, 67, 82], 'heavy', 'Heavy rain'],
  [[71, 73, 75, 77, 85, 86], 'snow', 'Snow'], [[95, 96, 99], 'storm', 'Thunderstorm'],
];
export function describe(code) {
  const hit = CODES.find(([list]) => list.includes(code));
  return hit ? { scene: hit[1], label: hit[2] } : { scene: 'cloud', label: 'Unknown' };
}
export const isWet = (code) => ['rain', 'heavy', 'storm'].includes(describe(code).scene);

export function forecastUrl({ lat, lon }) {
  const q = new URLSearchParams({
    latitude: roundPlace(lat), longitude: roundPlace(lon),
    current: 'temperature_2m,weather_code,is_day', hourly: 'weather_code,precipitation_probability',
    daily: 'temperature_2m_max,temperature_2m_min,sunrise,sunset',
    timezone: 'auto', timeformat: 'unixtime', forecast_days: '2',
  });
  return `https://api.open-meteo.com/v1/forecast?${q}`;
}

export function readForecast(raw, now) {
  const t = now / 1000;
  const wetNow = isWet(raw.current.weather_code);
  const ahead = raw.hourly.time.map((time, i) => ({ time, wet: isWet(raw.hourly.weather_code[i]) }))
    .filter((h) => h.time > t && h.time <= t + 12 * 3600);
  const hours = raw.hourly.time.map((time, i) => ({ time: time * 1000, chance: raw.hourly.precipitation_probability?.[i] ?? (isWet(raw.hourly.weather_code[i]) ? 100 : 0) }))
    .filter((h) => h.time > now - 3600000).slice(0, 8);
  const change = ahead.find((h) => h.wet !== wetNow);
  return {
    ...describe(raw.current.weather_code),
    temp: Math.round(raw.current.temperature_2m), isDay: raw.current.is_day === 1,
    high: Math.round(raw.daily.temperature_2m_max[0]), low: Math.round(raw.daily.temperature_2m_min[0]),
    sunrise: raw.daily.sunrise[0] * 1000, sunset: raw.daily.sunset[0] * 1000,
    wetNow, changesAt: change ? change.time * 1000 : null, fetchedAt: +now, hours,
  };
}

export async function getWeather(place, fetcher = fetch) {
  const r = await fetcher(forecastUrl(place), { referrerPolicy: 'no-referrer', credentials: 'omit' });
  if (!r.ok) throw new Error(`Weather service answered ${r.status}`);
  return readForecast(await r.json(), new Date());
}

export async function findPlace(name, fetcher = fetch) {
  const q = new URLSearchParams({ name, count: '6', language: 'en', format: 'json' });
  const r = await fetcher(`https://geocoding-api.open-meteo.com/v1/search?${q}`, { referrerPolicy: 'no-referrer', credentials: 'omit' });
  if (!r.ok) throw new Error(`Place search answered ${r.status}`);
  return ((await r.json()).results || []).map((p) => ({
    label: [p.name, p.admin1, p.country].filter(Boolean).join(', '),
    lat: roundPlace(p.latitude), lon: roundPlace(p.longitude),
  }));
}
