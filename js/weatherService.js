/* ==========================================================================
   weatherService.js
   All network access lives here so the UI never talks to an API directly.

   APIs
   • Open-Meteo Geocoding API — city name → coordinates
   • Open-Meteo Forecast API   — current, hourly & daily weather
   • BigDataCloud reverse geocode — coordinates → approximate place name
     (only used for the browser's "use my location" button)

   No API keys are required for non-commercial use. Every request supports
   an AbortSignal so a newer search can cancel an older one cleanly.
   ========================================================================== */
(function (global) {
  "use strict";

  const GEOCODING_URL = "https://geocoding-api.open-meteo.com/v1/search";
  const FORECAST_URL = "https://api.open-meteo.com/v1/forecast";
  const REVERSE_GEOCODE_URL = "https://api.bigdatacloud.net/data/reverse-geocode-client";

  const CURRENT_FIELDS = [
    "temperature_2m",
    "relative_humidity_2m",
    "apparent_temperature",
    "is_day",
    "precipitation",
    "rain",
    "showers",
    "snowfall",
    "weather_code",
    "cloud_cover",
    "pressure_msl",
    "surface_pressure",
    "wind_speed_10m",
    "wind_direction_10m",
    "wind_gusts_10m",
    "uv_index",
    "visibility",
    "dew_point_2m"
  ].join(",");

  const HOURLY_FIELDS = [
    "temperature_2m",
    "apparent_temperature",
    "relative_humidity_2m",
    "precipitation_probability",
    "weather_code",
    "is_day",
    "visibility",
    "uv_index",
    "dew_point_2m",
    "wind_speed_10m",
    "wind_direction_10m",
    "wind_gusts_10m",
    "pressure_msl"
  ].join(",");

  const DAILY_FIELDS = [
    "weather_code",
    "temperature_2m_max",
    "temperature_2m_min",
    "sunrise",
    "sunset",
    "daylight_duration",
    "uv_index_max",
    "precipitation_probability_max",
    "precipitation_sum"
  ].join(",");

  class WeatherError extends Error {
    constructor(message, code, status, details) {
      super(message);
      this.name = "WeatherError";
      this.code = code || "UNKNOWN";
      this.status = status || null;
      this.details = details || null;
    }
  }

  /**
   * fetch + JSON parsing + timeout + cancellation.
   * A single controller is used internally so a timeout and an external
   * AbortSignal can both stop the request without leaking listeners.
   */
  async function fetchJson(url, options) {
    const opts = options || {};
    const externalSignal = opts.signal;
    const timeoutMs = opts.timeout || 12000;
    const controller = new AbortController();
    let timedOut = false;
    let abortListener = null;

    const timeoutId = setTimeout(function () {
      timedOut = true;
      controller.abort();
    }, timeoutMs);

    if (externalSignal) {
      if (externalSignal.aborted) {
        controller.abort();
      } else {
        abortListener = function () {
          controller.abort();
        };
        externalSignal.addEventListener("abort", abortListener, { once: true });
      }
    }

    try {
      const response = await fetch(url, {
        method: "GET",
        mode: "cors",
        cache: "no-store",
        headers: { Accept: "application/json" },
        signal: controller.signal
      });

      if (!response.ok) {
        let reason = "";
        try {
          const payload = await response.json();
          reason = payload?.reason || payload?.error || "";
        } catch (error) {
          // The response body was not JSON; the status code is enough.
        }
        throw new WeatherError(
          "The weather service returned an error.",
          "API",
          response.status,
          reason
        );
      }

      return await response.json();
    } catch (error) {
      if (error instanceof WeatherError) throw error;

      if (error && error.name === "AbortError") {
        if (externalSignal && externalSignal.aborted) {
          throw new WeatherError("The request was cancelled.", "CANCELLED");
        }
        if (timedOut) {
          throw new WeatherError("The weather service took too long to respond.", "TIMEOUT");
        }
        throw new WeatherError("The request was cancelled.", "CANCELLED");
      }

      throw new WeatherError(
        "Could not reach the weather service. Check your internet connection.",
        "NETWORK"
      );
    } finally {
      clearTimeout(timeoutId);
      if (externalSignal && abortListener) {
        externalSignal.removeEventListener("abort", abortListener);
      }
    }
  }

  function normalizeLocation(result) {
    if (!result) return null;
    const latitude = Number(result.latitude);
    const longitude = Number(result.longitude);
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;

    return {
      id: result.id || `${latitude.toFixed(4)},${longitude.toFixed(4)}`,
      name: result.name || "Unknown place",
      admin1: result.admin1 || "",
      admin2: result.admin2 || "",
      country: result.country || "",
      countryCode: String(result.country_code || "").toUpperCase(),
      latitude,
      longitude,
      timezone: result.timezone || "auto",
      population: Number(result.population) || 0
    };
  }

  /**
   * Search for cities by name. Returns up to 8 matches, ordered by relevance
   * (Open-Meteo returns population-weighted results first).
   */
  async function searchCities(query, options) {
    const opts = options || {};
    const trimmed = String(query || "").trim();

    if (!trimmed) {
      throw new WeatherError("Enter a city name to search.", "EMPTY_QUERY");
    }

    const params = new URLSearchParams({
      name: trimmed,
      count: "8",
      language: "en",
      format: "json"
    });

    const data = await fetchJson(`${GEOCODING_URL}?${params.toString()}`, {
      signal: opts.signal,
      timeout: 10000
    });

    const results = Array.isArray(data?.results) ? data.results : [];
    return results.map(normalizeLocation).filter(Boolean);
  }

  function chooseBestMatch(results, query) {
    if (!results.length) return null;
    const normalizedQuery = String(query || "").trim().toLowerCase();
    const exact = results.find(function (result) {
      return result.name.toLowerCase() === normalizedQuery;
    });
    return exact || results[0];
  }

  /**
   * City search → geocode → full forecast in one call.
   */
  async function getWeatherByCity(query, options) {
    const opts = options || {};
    const results = await searchCities(query, { signal: opts.signal });
    const location = chooseBestMatch(results, query);

    if (!location) {
      const error = new WeatherError(
        `We could not find “${String(query || "").trim()}”.`,
        "LOCATION_NOT_FOUND"
      );
      error.query = String(query || "").trim();
      throw error;
    }

    const weather = await getWeather(location, { signal: opts.signal });
    return { location, weather };
  }

  /**
   * Fetch current, hourly and daily weather for a location.
   */
  async function getWeather(location, options) {
    const opts = options || {};
    const latitude = Number(location?.latitude);
    const longitude = Number(location?.longitude);

    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
      throw new WeatherError("That location does not have valid coordinates.", "INVALID_LOCATION");
    }

    if (Math.abs(latitude) > 90 || Math.abs(longitude) > 180) {
      throw new WeatherError("That location is outside the supported map area.", "INVALID_LOCATION");
    }

    const params = new URLSearchParams({
      latitude: String(latitude),
      longitude: String(longitude),
      current: CURRENT_FIELDS,
      hourly: HOURLY_FIELDS,
      daily: DAILY_FIELDS,
      timezone: "auto",
      forecast_days: "7",
      temperature_unit: "celsius",
      wind_speed_unit: "kmh",
      precipitation_unit: "mm"
    });

    const data = await fetchJson(`${FORECAST_URL}?${params.toString()}`, {
      signal: opts.signal,
      timeout: 14000
    });

    const valid =
      data &&
      data.current &&
      data.hourly &&
      Array.isArray(data.hourly.time) &&
      data.daily &&
      Array.isArray(data.daily.time) &&
      data.daily.time.length > 0;

    if (!valid) {
      throw new WeatherError(
        "The weather service returned incomplete data.",
        "INVALID_RESPONSE"
      );
    }

    return data;
  }

  /**
   * Turn coordinates into a readable place name for the geolocation button.
   * A reverse-geocoding failure must never block the actual weather request,
   * so this resolves to null for non-cancellation errors.
   */
  async function reverseGeocode(latitude, longitude, options) {
    const opts = options || {};
    const lat = Number(latitude);
    const lon = Number(longitude);

    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;

    const params = new URLSearchParams({
      latitude: String(lat),
      longitude: String(lon),
      localityLanguage: "en"
    });

    try {
      const data = await fetchJson(`${REVERSE_GEOCODE_URL}?${params.toString()}`, {
        signal: opts.signal,
        timeout: 9000
      });

      if (!data) return null;

      const name =
        data.city ||
        data.locality ||
        data.principalSubdivision ||
        "Your location";

      return {
        id: `geo-${lat.toFixed(4)}-${lon.toFixed(4)}`,
        name,
        admin1:
          data.principalSubdivision && data.principalSubdivision !== name
            ? data.principalSubdivision
            : "",
        country: data.countryName || "",
        countryCode: String(data.countryCode || "").toUpperCase(),
        latitude: lat,
        longitude: lon,
        timezone: "auto",
        approximate: true
      };
    } catch (error) {
      if (error && error.code === "CANCELLED") throw error;
      return null;
    }
  }

  global.WeatherService = {
    WeatherError,
    searchCities,
    getWeather,
    getWeatherByCity,
    reverseGeocode
  };
})(window);
