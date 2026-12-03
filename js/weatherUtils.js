/* ==========================================================================
   weatherUtils.js
   Pure helper functions: weather-code mapping, icons, formatting, summaries.
   Exposed as window.WeatherUtils because the app intentionally uses classic
   scripts, so index.html also works when opened directly in a browser.
   ========================================================================== */
(function (global) {
  "use strict";

  /* ------------------------------------------------------------------------
     Weather code mapping (WMO codes used by Open-Meteo)
     ------------------------------------------------------------------------ */
  const WEATHER_CODE_INFO = {
    0: { label: "Clear sky", group: "clear" },
    1: { label: "Mainly clear", group: "partly" },
    2: { label: "Partly cloudy", group: "partly" },
    3: { label: "Overcast", group: "cloudy" },
    45: { label: "Fog", group: "fog" },
    48: { label: "Rime fog", group: "fog" },
    51: { label: "Light drizzle", group: "drizzle" },
    53: { label: "Moderate drizzle", group: "drizzle" },
    55: { label: "Dense drizzle", group: "drizzle" },
    56: { label: "Freezing drizzle", group: "drizzle" },
    57: { label: "Dense freezing drizzle", group: "drizzle" },
    61: { label: "Light rain", group: "rain" },
    63: { label: "Moderate rain", group: "rain" },
    65: { label: "Heavy rain", group: "rain" },
    66: { label: "Freezing rain", group: "rain" },
    67: { label: "Heavy freezing rain", group: "rain" },
    71: { label: "Light snow", group: "snow" },
    73: { label: "Moderate snow", group: "snow" },
    75: { label: "Heavy snow", group: "snow" },
    77: { label: "Snow grains", group: "snow" },
    80: { label: "Light showers", group: "rain" },
    81: { label: "Moderate showers", group: "rain" },
    82: { label: "Violent showers", group: "rain" },
    85: { label: "Light snow showers", group: "snow" },
    86: { label: "Heavy snow showers", group: "snow" },
    95: { label: "Thunderstorm", group: "thunder" },
    96: { label: "Thunderstorm with hail", group: "thunder" },
    99: { label: "Severe thunderstorm", group: "thunder" }
  };

  const FALLBACK_CONDITION = { label: "Weather unavailable", group: "cloudy" };

  function describeWeather(code) {
    const numberCode = Number(code);
    return WEATHER_CODE_INFO[numberCode] || FALLBACK_CONDITION;
  }

  /* ------------------------------------------------------------------------
     Reusable UI icons (stroke based, 24 × 24)
     ------------------------------------------------------------------------ */
  const UI_ICON_PATHS = {
    search: '<circle cx="11" cy="11" r="6.5"></circle><path d="m16 16 4.5 4.5"></path>',
    arrowRight: '<path d="M5 12h14"></path><path d="m13 6 6 6-6 6"></path>',
    locate: '<circle cx="12" cy="12" r="6.5"></circle><circle cx="12" cy="12" r="2.2"></circle><path d="M12 2v3.3M12 18.7V22M2 12h3.3M18.7 12H22"></path>',
    pin: '<path d="M20 10c0 5.2-8 12-8 12S4 15.2 4 10a8 8 0 1 1 16 0Z"></path><circle cx="12" cy="10" r="2.6"></circle>',
    humidity: '<path d="M12 3s6 6.2 6 10a6 6 0 0 1-12 0c0-3.8 6-10 6-10Z"></path>',
    droplet: '<path d="M12 3s5.5 5.8 5.5 9.4a5.5 5.5 0 0 1-11 0C6.5 8.8 12 3 12 3Z"></path>',
    wind: '<path d="M3 8h10a3 3 0 1 0-3-3"></path><path d="M3 12h15a3 3 0 1 1-3 3"></path><path d="M3 16h8"></path>',
    compass: '<circle cx="12" cy="12" r="9"></circle><path d="m15.7 8.3-2.2 5.2-5.2 2.2 2.2-5.2 5.2-2.2Z"></path>',
    gauge: '<path d="M4 15a8 8 0 1 1 16 0"></path><path d="m12 15 4.2-4.2"></path><circle cx="12" cy="15" r="1.2"></circle><path d="M4 19h16"></path>',
    eye: '<path d="M2.5 12S6 6 12 6s9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6Z"></path><circle cx="12" cy="12" r="2.6"></circle>',
    sun: '<circle cx="12" cy="12" r="4"></circle><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M19.1 4.9l-1.4 1.4M6.3 17.7l-1.4 1.4"></path>',
    sunrise: '<path d="M12 3v4M5.6 6.4l2.6 2.6M18.4 6.4l-2.6 2.6"></path><path d="M8 17a4 4 0 0 1 8 0"></path><path d="M2 17h20M4 21h16"></path>',
    sunset: '<path d="M12 10V4M9 7l3 3 3-3"></path><path d="M8 17a4 4 0 0 1 8 0"></path><path d="M2 17h20M4 21h16"></path>',
    thermometer: '<path d="M10 14.5V5a2 2 0 1 1 4 0v9.5a4 4 0 1 1-4 0Z"></path><path d="M12 9v7"></path>',
    calendar: '<rect x="3" y="5" width="18" height="16" rx="3"></rect><path d="M8 3v4M16 3v4M3 10h18"></path>',
    clock: '<circle cx="12" cy="12" r="9"></circle><path d="M12 7v5l3.2 2"></path>',
    chevronLeft: '<path d="m15 6-6 6 6 6"></path>',
    chevronRight: '<path d="m9 6 6 6-6 6"></path>',
    alert: '<path d="M12 4 3.5 20h17L12 4Z"></path><path d="M12 9v4M12 16.5v.1"></path>',
    refresh: '<path d="M20 11a8 8 0 1 0-1.8 6.1"></path><path d="M20 4v7h-7"></path>',
    close: '<path d="M6 6l12 12M18 6 6 18"></path>',
    arrowUp: '<path d="M12 19V5M6 11l6-6 6 6"></path>',
    arrowDown: '<path d="M12 5v14M6 13l6 6 6-6"></path>',
    sparkles: '<path d="m12 3 1.4 4.6L18 9l-4.6 1.4L12 15l-1.4-4.6L6 9l4.6-1.4L12 3Z"></path><path d="m19 15 .6 2.4L22 18l-2.4.6L19 21l-.6-2.4L16 18l2.4-.6L19 15Z"></path>',
    external: '<path d="M14 4h6v6M20 4l-9 9"></path><path d="M19 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h5"></path>',
    check: '<path d="m5 12 4.5 4.5L19 7"></path>',
    moon: '<path d="M20 15.4A8.5 8.5 0 0 1 8.6 4 8.5 8.5 0 1 0 20 15.4Z"></path>',
    layers: '<path d="m12 3 9 5-9 5-9-5 9-5Z"></path><path d="m3 12 9 5 9-5M3 16l9 5 9-5"></path>',
    cloud: '<path d="M17.5 19H7a5 5 0 0 1-.8-9.9A7 7 0 0 1 19.3 11a4 4 0 0 1-1.8 8Z"></path>',
    wifiOff: '<path d="M2 2l20 20"></path><path d="M8.5 8.5A10 10 0 0 1 22 9M2 9a15 15 0 0 1 3.4-2.1M5.5 13.5a10 10 0 0 1 4-1.8M8.5 17.5a5 5 0 0 1 7 0"></path><circle cx="12" cy="21" r=".7" fill="currentColor" stroke="none"></circle>'
  };

  function uiIcon(name, className) {
    const paths = UI_ICON_PATHS[name];
    if (!paths) return "";
    const extraClass = className ? ` ${className}` : "";
    return `<svg class="ui-icon${extraClass}" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${paths}</svg>`;
  }

  /* ------------------------------------------------------------------------
     Weather icon system
     ------------------------------------------------------------------------ */
  const CLOUD = '<path class="wi-cloud" d="M18 43.5h27.5a8.2 8.2 0 0 0 .4-16.4 12.4 12.4 0 0 0-23.5-2.2A9.1 9.1 0 0 0 18 43.5Z" fill="currentColor" fill-opacity=".1" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round"></path>';
  const CLOUD_BACK = '<path class="wi-cloud-back" d="M31 30.5h16.5a5.6 5.6 0 0 0 .2-11.2 8.6 8.6 0 0 0-16-1.4" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"></path>';

  const SUN_RAYS = '<path d="M32 11.5v4.2M32 48.3v4.2M11.5 32h4.2M48.3 32h4.2M17.5 17.5l3 3M43.5 43.5l3 3M46.5 17.5l-3 3M20.5 43.5l-3 3" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"></path>';
  const SUN = `<circle class="wi-sun" cx="32" cy="32" r="9" fill="currentColor"></circle><g class="wi-sun">${SUN_RAYS}</g>`;

  const MOON = '<path class="wi-moon" d="M40.8 12.8A17 17 0 1 0 51.2 38 14.2 14.2 0 0 1 40.8 12.8Z" fill="currentColor" fill-opacity=".88"></path>';
  const STARS = '<path class="wi-star" d="m15 16 1.1 3.2 3.2 1.1-3.2 1.1L15 24.6l-1.1-3.2-3.2-1.1 3.2-1.1L15 16Z" fill="currentColor"></path><circle class="wi-star" cx="46" cy="49" r="1.5" fill="currentColor"></circle><circle class="wi-star" cx="19" cy="43" r="1.1" fill="currentColor"></circle>';

  const SMALL_SUN = '<circle class="wi-sun" cx="24" cy="22" r="7" fill="currentColor"></circle><g class="wi-sun" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><path d="M24 10.5v3M24 30.5v3M12.5 22h3M32.5 22h3M15.9 13.9l2.1 2.1M30 30l2.1 2.1M32.1 13.9 30 16M18 30l-2.1 2.1"></path></g>';

  const DRIZZLE = '<g class="wi-drizzle" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M23 48.5 21.5 52M32 48.5 30.5 52M41 48.5 39.5 52"></path></g>';
  const RAIN = '<g class="wi-rain" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round"><path d="M22.5 47.5 19 55M32 47.5 28.5 55M41.5 47.5 38 55"></path></g>';
  const SNOW = '<g class="wi-snow" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M23 49v6M20.4 50.5l5.2 3M25.6 50.5l-5.2 3"></path><path d="M33 51v6M30.4 52.5l5.2 3M35.6 52.5l-5.2 3"></path><path d="M42 49v6M39.4 50.5l5.2 3M44.6 50.5l-5.2 3"></path></g>';
  const FOG = '<g class="wi-fog" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"><path d="M17 48.5h30M22 53h22M27 57.5h12"></path></g>';
  const BOLT = '<path class="wi-bolt" d="m33 43-6.5 11h5.3l-3.3 8 10-13h-5.2l3.2-6Z" fill="currentColor"></path>';

  const WEATHER_ICON_PARTS = {
    clear: SUN,
    "clear-night": `${STARS}${MOON}`,
    partly: `${SMALL_SUN}${CLOUD}`,
    "partly-night": `${STARS}${MOON}${CLOUD}`,
    cloudy: `${CLOUD_BACK}${CLOUD}`,
    fog: `${CLOUD}${FOG}`,
    drizzle: `${CLOUD}${DRIZZLE}`,
    rain: `${CLOUD}${RAIN}`,
    snow: `${CLOUD}${SNOW}`,
    thunder: `${CLOUD}${BOLT}`
  };

  /**
   * Returns an accessible decorative SVG for a WMO weather code.
   * The surrounding card always has a text label, so the icon is hidden
   * from assistive technologies to avoid duplicate announcements.
   */
  function weatherIcon(code, options) {
    const opts = options || {};
    const condition = describeWeather(code);
    const isDay = opts.isDay !== false;
    const night = !isDay && (condition.group === "clear" || condition.group === "partly");
    const key = night ? `${condition.group}-night` : condition.group;
    const parts = WEATHER_ICON_PARTS[key] || WEATHER_ICON_PARTS.cloudy;
    const extraClass = opts.className ? ` ${opts.className}` : "";
    return `<svg class="weather-svg${extraClass}" viewBox="0 0 64 64" aria-hidden="true" focusable="false">${parts}</svg>`;
  }

  /* ------------------------------------------------------------------------
     Temperature helpers
     ------------------------------------------------------------------------ */
  function toFahrenheit(celsius) {
    return (celsius * 9) / 5 + 32;
  }

  function convertTemperature(celsius, unit) {
    if (celsius === null || celsius === undefined || !Number.isFinite(Number(celsius))) {
      return null;
    }
    return unit === "fahrenheit" ? toFahrenheit(Number(celsius)) : Number(celsius);
  }

  function formatTemperature(celsius, unit, options) {
    const opts = options || {};
    const converted = convertTemperature(celsius, unit);
    if (converted === null) return "—";
    const rounded = Math.round(converted);
    if (opts.withUnit) {
      return `${rounded}°${unit === "fahrenheit" ? "F" : "C"}`;
    }
    return `${rounded}°`;
  }

  function temperatureNumber(celsius, unit) {
    const converted = convertTemperature(celsius, unit);
    return converted === null ? null : Math.round(converted);
  }

  function unitSymbol(unit) {
    return unit === "fahrenheit" ? "°F" : "°C";
  }

  function unitLetter(unit) {
    return unit === "fahrenheit" ? "F" : "C";
  }

  /* ------------------------------------------------------------------------
     Number, wind, UV, visibility & pressure helpers
     ------------------------------------------------------------------------ */
  function round(value, digits) {
    if (!Number.isFinite(Number(value))) return null;
    const factor = Math.pow(10, digits || 0);
    return Math.round(Number(value) * factor) / factor;
  }

  const COMPASS_POINTS = [
    { short: "N", long: "north" },
    { short: "NNE", long: "north-northeast" },
    { short: "NE", long: "northeast" },
    { short: "ENE", long: "east-northeast" },
    { short: "E", long: "east" },
    { short: "ESE", long: "east-southeast" },
    { short: "SE", long: "southeast" },
    { short: "SSE", long: "south-southeast" },
    { short: "S", long: "south" },
    { short: "SSW", long: "south-southwest" },
    { short: "SW", long: "southwest" },
    { short: "WSW", long: "west-southwest" },
    { short: "W", long: "west" },
    { short: "WNW", long: "west-northwest" },
    { short: "NW", long: "northwest" },
    { short: "NNW", long: "north-northwest" }
  ];

  function getWindDirection(degrees) {
    const numeric = Number(degrees);
    if (!Number.isFinite(numeric)) {
      return { short: "—", long: "unknown", degrees: null };
    }
    const index = Math.round(numeric / 22.5) % 16;
    return {
      short: COMPASS_POINTS[index].short,
      long: COMPASS_POINTS[index].long,
      degrees: Math.round(numeric)
    };
  }

  function getHumidityDescription(value) {
    const numeric = Number(value);
    if (!Number.isFinite(numeric)) return "Humidity unavailable";
    if (numeric < 30) return "Dry air";
    if (numeric <= 60) return "Comfortable";
    if (numeric <= 80) return "Humid";
    return "Very humid";
  }

  function getPressureDescription(value) {
    const numeric = Number(value);
    if (!Number.isFinite(numeric)) return "Pressure unavailable";
    if (numeric >= 1023) return "High pressure";
    if (numeric <= 1009) return "Low pressure";
    return "Steady pressure";
  }

  function getUvCategory(value) {
    const numeric = Number(value);
    if (!Number.isFinite(numeric)) {
      return { label: "Unavailable", tone: "", description: "UV data unavailable" };
    }
    if (numeric < 3) {
      return { label: "Low", tone: "calm", description: "No protection needed" };
    }
    if (numeric < 6) {
      return { label: "Moderate", tone: "warm", description: "Use sun protection" };
    }
    if (numeric < 8) {
      return { label: "High", tone: "warm", description: "Protection recommended" };
    }
    if (numeric < 11) {
      return { label: "Very high", tone: "alert", description: "Limit midday sun" };
    }
    return { label: "Extreme", tone: "alert", description: "Avoid direct sun" };
  }

  function formatUv(value) {
    const numeric = Number(value);
    if (!Number.isFinite(numeric)) return "—";
    return numeric < 10 ? numeric.toFixed(1).replace(/\.0$/, "") : String(Math.round(numeric));
  }

  function getVisibilityInfo(meters) {
    const numeric = Number(meters);
    if (!Number.isFinite(numeric)) {
      return { label: "Unavailable", tone: "", description: "Visibility data unavailable", value: null };
    }
    const km = numeric / 1000;
    if (numeric >= 10000) {
      return { label: "Excellent", tone: "calm", description: "Clear, long-range view", value: km };
    }
    if (numeric >= 5000) {
      return { label: "Good", tone: "calm", description: "Good visibility", value: km };
    }
    if (numeric >= 2000) {
      return { label: "Moderate", tone: "warm", description: "Some haze or mist", value: km };
    }
    if (numeric >= 1000) {
      return { label: "Poor", tone: "alert", description: "Reduced visibility", value: km };
    }
    return { label: "Very poor", tone: "alert", description: "Very limited visibility", value: km };
  }

  function formatVisibility(meters) {
    const numeric = Number(meters);
    if (!Number.isFinite(numeric)) return "—";
    const km = numeric / 1000;
    if (km >= 10) return `${Math.round(km)} km`;
    if (km >= 1) return `${km.toFixed(1).replace(/\.0$/, "")} km`;
    return `${Math.round(numeric)} m`;
  }

  function formatWind(kmh) {
    const numeric = Number(kmh);
    return Number.isFinite(numeric) ? `${Math.round(numeric)} km/h` : "—";
  }

  function windDescription(kmh) {
    const numeric = Number(kmh);
    if (!Number.isFinite(numeric)) return "Light";
    if (numeric < 1) return "Calm";
    if (numeric < 12) return "Light";
    if (numeric < 25) return "Moderate";
    if (numeric < 40) return "Fresh";
    if (numeric < 60) return "Strong";
    return "Very strong";
  }

  /* ------------------------------------------------------------------------
     Date & local-time helpers
     Open-Meteo returns local ISO strings when timezone=auto, e.g.
     "2026-12-03T07:46". We therefore read the clock parts directly rather
     than parsing them as the visitor's local timezone.
     ------------------------------------------------------------------------ */
  function timeParts(isoString) {
    const match = typeof isoString === "string" ? isoString.match(/T(\d{2}):(\d{2})/) : null;
    if (!match) return null;
    return { hour: Number(match[1]), minute: Number(match[2]) };
  }

  function formatClock(hour, minute, use24Hour) {
    if (!Number.isFinite(hour) || !Number.isFinite(minute)) return "—";
    if (use24Hour) {
      return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
    }
    const suffix = hour >= 12 ? "PM" : "AM";
    const displayHour = hour % 12 === 0 ? 12 : hour % 12;
    return `${displayHour}:${String(minute).padStart(2, "0")} ${suffix}`;
  }

  function formatLocalTime(isoString) {
    const parts = timeParts(isoString);
    return parts ? formatClock(parts.hour, parts.minute, false) : "—";
  }

  function formatHourLabel(isoString) {
    const parts = timeParts(isoString);
    if (!parts) return "—";
    return formatClock(parts.hour, 0, false);
  }

  function dateParts(dateString) {
    const match = typeof dateString === "string" ? dateString.match(/^(\d{4})-(\d{2})-(\d{2})/) : null;
    if (!match) return null;
    return { year: Number(match[1]), month: Number(match[2]), day: Number(match[3]) };
  }

  function dateAsUtc(dateString) {
    const parts = dateParts(dateString);
    if (!parts) return null;
    return new Date(Date.UTC(parts.year, parts.month - 1, parts.day, 12, 0, 0));
  }

  function getDayName(dateString, short) {
    const date = dateAsUtc(dateString);
    if (!date) return "—";
    return new Intl.DateTimeFormat("en-US", {
      weekday: short ? "short" : "long",
      timeZone: "UTC"
    }).format(date);
  }

  function getDateShort(dateString) {
    const date = dateAsUtc(dateString);
    if (!date) return "—";
    return new Intl.DateTimeFormat("en-US", {
      month: "short",
      day: "numeric",
      timeZone: "UTC"
    }).format(date);
  }

  function getTimeInZone(date, timeZone) {
    try {
      const parts = new Intl.DateTimeFormat("en-US", {
        timeZone: timeZone,
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23"
      }).formatToParts(date);
      const hour = Number(parts.find((part) => part.type === "hour")?.value);
      const minute = Number(parts.find((part) => part.type === "minute")?.value);
      if (Number.isFinite(hour) && Number.isFinite(minute)) {
        return { hour: hour === 24 ? 0 : hour, minute, minutes: (hour === 24 ? 0 : hour) * 60 + minute };
      }
    } catch (error) {
      // Invalid timezones fall through to the device clock.
    }
    return {
      hour: date.getHours(),
      minute: date.getMinutes(),
      minutes: date.getHours() * 60 + date.getMinutes()
    };
  }

  function getDayLength(sunrise, sunset) {
    const start = timeParts(sunrise);
    const end = timeParts(sunset);
    if (!start || !end) return { minutes: null, label: "—" };
    let minutes = end.hour * 60 + end.minute - (start.hour * 60 + start.minute);
    if (minutes < 0) minutes += 24 * 60;
    const hours = Math.floor(minutes / 60);
    const remainder = minutes % 60;
    return { minutes, label: `${hours}h ${String(remainder).padStart(2, "0")}m` };
  }

  function getSunCycle(sunrise, sunset, timeZone) {
    const start = timeParts(sunrise);
    const end = timeParts(sunset);
    if (!start || !end) {
      return { progress: 0, phase: "—", status: "unknown", minutes: null };
    }
    const startMinutes = start.hour * 60 + start.minute;
    const endMinutes = end.hour * 60 + end.minute;
    const now = getTimeInZone(new Date(), timeZone);
    const duration = endMinutes - startMinutes;
    if (duration <= 0) {
      return { progress: 0, phase: "—", status: "unknown", minutes: now.minutes };
    }
    const progress = Math.min(1, Math.max(0, (now.minutes - startMinutes) / duration));
    let phase = "Daylight";
    let status = "day";
    if (now.minutes < startMinutes) {
      phase = "Before sunrise";
      status = "before";
    } else if (now.minutes > endMinutes) {
      phase = "After sunset";
      status = "after";
    } else if (progress < 0.33) {
      phase = "Morning light";
    } else if (progress < 0.68) {
      phase = "Afternoon";
    } else {
      phase = "Golden hour";
    }
    return { progress, phase, status, minutes: now.minutes };
  }

  function timeAgo(timestamp, now) {
    if (!timestamp) return "just now";
    const seconds = Math.max(0, Math.floor(((now || Date.now()) - timestamp) / 1000));
    if (seconds < 50) return "just now";
    const minutes = Math.round(seconds / 60);
    if (minutes < 60) return `${minutes} min ago`;
    const hours = Math.round(minutes / 60);
    if (hours < 24) return `${hours} hr${hours === 1 ? "" : "s"} ago`;
    return "over a day ago";
  }

  /* ------------------------------------------------------------------------
     Location & text helpers
     ------------------------------------------------------------------------ */
  function escapeHtml(value) {
    return String(value === null || value === undefined ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#039;");
  }

  function formatCoordinate(latitude, longitude) {
    const lat = Number(latitude);
    const lon = Number(longitude);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return "Approximate location";
    const latDirection = lat >= 0 ? "N" : "S";
    const lonDirection = lon >= 0 ? "E" : "W";
    return `${Math.abs(lat).toFixed(2)}° ${latDirection}, ${Math.abs(lon).toFixed(2)}° ${lonDirection}`;
  }

  let regionNames = null;
  function countryNameFromCode(code, fallback) {
    if (!code) return fallback || "";
    try {
      if (!regionNames) {
        regionNames = new Intl.DisplayNames(["en"], { type: "region" });
      }
      return regionNames.of(String(code).toUpperCase()) || fallback || code;
    } catch (error) {
      return fallback || code;
    }
  }

  function locationDetail(location) {
    if (!location) return "—";
    const parts = [];
    if (location.admin1 && location.admin1 !== location.name) parts.push(location.admin1);
    if (location.country && location.country !== location.name) parts.push(location.country);
    return parts.length ? parts.join(", ") : "Local forecast";
  }

  /* ------------------------------------------------------------------------
     A deterministic, data-driven weather summary
     No API prose, no fake facts — every sentence comes from real values.
     ------------------------------------------------------------------------ */
  function buildSummary(weather, unit, locationName) {
    const current = weather?.current || {};
    const daily = weather?.daily || {};
    const code = current.weather_code;
    const condition = describeWeather(code);
    const max = daily.temperature_2m_max?.[0];
    const min = daily.temperature_2m_min?.[0];
    const currentTemp = current.temperature_2m;
    const rainChance = Number(daily.precipitation_probability_max?.[0] ?? 0);
    const uvPeak = Number(daily.uv_index_max?.[0] ?? current.uv_index ?? 0);
    const wind = Number(current.wind_speed_10m ?? 0);
    const city = locationName || "your area";

    const openers = {
      clear: `Clear skies are in place over ${city}.`,
      partly: "A mix of sun and cloud is shaping the day.",
      cloudy: "Cloud cover will dominate the sky today.",
      fog: "Fog is reducing visibility around the area.",
      drizzle: "Light drizzle is drifting through the area.",
      rain: "Rain is the main story today.",
      snow: "Snow is falling in the area.",
      thunder: "Thunderstorms are possible nearby."
    };

    let temperatureSentence;
    if (Number.isFinite(Number(max)) && Number.isFinite(Number(min))) {
      temperatureSentence = `Temperatures reach ${formatTemperature(max, unit)} this afternoon and ease to ${formatTemperature(min, unit)} overnight.`;
    } else if (Number.isFinite(Number(currentTemp))) {
      temperatureSentence = `The temperature is currently ${formatTemperature(currentTemp, unit)}.`;
    } else {
      temperatureSentence = "Temperatures are unavailable for now.";
    }

    let windSentence;
    if (!Number.isFinite(wind)) {
      windSentence = "Wind data is currently unavailable.";
    } else if (wind < 8) {
      windSentence = "Winds stay calm, so conditions should feel settled.";
    } else if (wind < 25) {
      windSentence = `A light breeze is blowing at ${formatWind(wind)}.`;
    } else if (wind < 40) {
      windSentence = `It will feel breezy, with winds at ${formatWind(wind)}.`;
    } else {
      windSentence = `Strong winds of ${formatWind(wind)} are expected.`;
    }

    let tip;
    if (condition.group === "thunder") {
      tip = "Storm tip: stay indoors when thunder is nearby and avoid open ground.";
    } else if (condition.group === "snow") {
      tip = "Snow tip: allow extra travel time and dress in warm, waterproof layers.";
    } else if (rainChance >= 60) {
      tip = "Keep an umbrella close — the chance of rain is high today.";
    } else if (rainChance >= 35) {
      tip = "A compact umbrella is a sensible backup if you are heading out.";
    } else if (uvPeak >= 8) {
      tip = "UV levels peak very high — use sunscreen and seek shade at midday.";
    } else if (uvPeak >= 6) {
      tip = "UV levels are high; sunscreen and sunglasses will help.";
    } else if (wind >= 40) {
      tip = "Secure loose outdoor items and take care on exposed roads.";
    } else if (Number.isFinite(Number(max)) && Number(max) >= 30) {
      tip = "It is a hot one — hydrate often and avoid prolonged midday sun.";
    } else if (Number.isFinite(Number(min)) && Number(min) <= 3) {
      tip = "Temperatures dip low overnight, so a warm coat and gloves will help.";
    } else if (condition.group === "fog") {
      tip = "Allow extra distance when driving and use low-beam headlights.";
    } else if (condition.group === "clear" || condition.group === "partly") {
      tip = "A good day to get outside — light layers should be enough.";
    } else {
      tip = "A calm day overall — light layers should keep you comfortable.";
    }

    let badge = { text: "Cloudy", tone: "" };
    if (condition.group === "thunder") badge = { text: "Storm watch", tone: "alert" };
    else if (condition.group === "snow") badge = { text: "Snowfall", tone: "alert" };
    else if (condition.group === "fog") badge = { text: "Low visibility", tone: "alert" };
    else if (rainChance >= 60) badge = { text: "Umbrella ready", tone: "rain" };
    else if (condition.group === "clear") badge = { text: "Clear skies", tone: "calm" };
    else if (condition.group === "partly") badge = { text: "Mostly calm", tone: "calm" };
    else if (uvPeak >= 6) badge = { text: "Sun aware", tone: "warm" };

    return {
      text: `${openers[condition.group] || "Here is the latest sky report."} ${temperatureSentence} ${windSentence}`,
      tip,
      badge,
      rainChance: Number.isFinite(rainChance) ? Math.round(rainChance) : null,
      uvPeak: Number.isFinite(uvPeak) ? uvPeak : null,
      wind: Number.isFinite(wind) ? wind : null,
      condition
    };
  }

  /* ------------------------------------------------------------------------
     Public API
     ------------------------------------------------------------------------ */
  global.WeatherUtils = {
    describeWeather,
    weatherIcon,
    uiIcon,
    toFahrenheit,
    convertTemperature,
    formatTemperature,
    temperatureNumber,
    unitSymbol,
    unitLetter,
    round,
    getWindDirection,
    getHumidityDescription,
    getPressureDescription,
    getUvCategory,
    formatUv,
    getVisibilityInfo,
    formatVisibility,
    formatWind,
    windDescription,
    formatLocalTime,
    formatHourLabel,
    getDayName,
    getDateShort,
    getTimeInZone,
    getDayLength,
    getSunCycle,
    timeAgo,
    escapeHtml,
    formatCoordinate,
    countryNameFromCode,
    locationDetail,
    buildSummary
  };
})(window);
