/* ==========================================================================
   script.js
   The controller for the weather dashboard. It connects the interface to
   WeatherService (network) and WeatherUtils (formatting + SVG icons), and
   keeps all UI state in one place.

   Everything is a classic script, so the app works from a local server and
   from a double-clicked file:// page.
   ========================================================================== */
(function () {
  "use strict";

  const U = window.WeatherUtils;
  const WS = window.WeatherService;

  const STORAGE_KEYS = {
    unit: "weather-app.unit",
    location: "weather-app.location"
  };

  const DEFAULT_CITY = "London";
  const SEARCH_DEBOUNCE_MS = 320;
  const CLOCK_TICK_MS = 30 * 1000;
  const AUTO_REFRESH_MS = 10 * 60 * 1000;
  const MAX_SUGGESTIONS = 8;
  const HOURS_TO_SHOW = 24;
  const DAYS_TO_SHOW = 5;

  const state = {
    unit: "celsius",
    location: null,
    weather: null,
    lastUpdated: null,
    lastError: null,
    lastRequest: null,
    bootVisible: true,
    isLoading: false,
    connectionMode: "busy",
    suggestions: [],
    activeSuggestion: -1,
    suggestionQuery: "",
    suggestTimer: null,
    suggestAbort: null,
    weatherAbort: null,
    geoAbort: null,
    revealObserver: null,
    tickTimer: null,
    hourlyReset: true
  };

  const el = {};

  /* ------------------------------------------------------------------------
     Small helpers
     ------------------------------------------------------------------------ */
  function $(id) {
    return document.getElementById(id);
  }

  function storageGet(key) {
    try {
      return window.localStorage.getItem(key);
    } catch (error) {
      return null;
    }
  }

  function storageSet(key, value) {
    try {
      window.localStorage.setItem(key, value);
    } catch (error) {
      // Private mode or a blocked storage API: the app still works in memory.
    }
  }

  function clamp(value, minimum, maximum) {
    return Math.min(maximum, Math.max(minimum, value));
  }

  function isFiniteNumber(value) {
    return value !== null && value !== undefined && value !== "" && Number.isFinite(Number(value));
  }

  function at(array, index) {
    return Array.isArray(array) ? array[index] : undefined;
  }

  function describeLocation(location) {
    if (!location) return "this place";
    const detail = U.locationDetail(location);
    return detail && detail !== "Local forecast"
      ? `${location.name}, ${detail}`
      : location.name || "this place";
  }

  function chooseBestMatch(results, query) {
    if (!Array.isArray(results) || !results.length) return null;
    const normalized = String(query || "").trim().toLowerCase();
    return (
      results.find(function (result) {
        return String(result.name || "").toLowerCase() === normalized;
      }) || results[0]
    );
  }

  /* ------------------------------------------------------------------------
     Boot
     ------------------------------------------------------------------------ */
  function cacheDom() {
    [
      "bootScreen",
      "bootTitle",
      "bootMessage",
      "bootLoader",
      "bootActions",
      "bootRetry",
      "bootDismiss",
      "loadingBar",
      "searchForm",
      "citySearch",
      "searchButton",
      "searchSpinner",
      "searchSuggestions",
      "searchError",
      "geoButton",
      "connectionStatus",
      "connectionText",
      "main",
      "errorBanner",
      "errorTitle",
      "errorText",
      "retryButton",
      "dismissError",
      "currentCard",
      "cityName",
      "locationMeta",
      "localTime",
      "localDate",
      "currentIcon",
      "conditionLabel",
      "feelsLike",
      "currentTemp",
      "currentUnit",
      "highTemp",
      "lowTemp",
      "heroIcon",
      "sunriseTime",
      "sunsetTime",
      "daylightDuration",
      "updateBadge",
      "updateLabel",
      "summaryBadge",
      "summaryText",
      "summaryTip",
      "summaryRain",
      "summaryWind",
      "summaryUV",
      "sunCardLength",
      "sunArcSvg",
      "sunArcProgress",
      "sunDot",
      "sunriseTimeSecondary",
      "sunsetTimeSecondary",
      "sunPhase",
      "detailsGrid",
      "hourlyStrip",
      "hourlyPrev",
      "hourlyNext",
      "dailyList",
      "trendChart",
      "trendCaption",
      "footerUpdated",
      "toastRegion",
      "srStatus"
    ].forEach(function (id) {
      el[id] = $(id);
    });

    el.unitButtons = Array.prototype.slice.call(document.querySelectorAll(".unit-toggle__button"));
    el.cityChips = Array.prototype.slice.call(document.querySelectorAll(".city-chip"));
    el.geoIcon = el.geoButton ? el.geoButton.querySelector(".icon-button__icon") : null;
    el.geoSpinner = el.geoButton ? el.geoButton.querySelector(".icon-button__spinner") : null;
    el.temperature = el.currentTemp ? el.currentTemp.closest(".temperature") : null;
  }

  function hydrateIcons() {
    const targets = document.querySelectorAll("[data-ui-icon]");
    Array.prototype.forEach.call(targets, function (target) {
      const name = target.getAttribute("data-ui-icon");
      const markup = U.uiIcon(name);
      if (markup) target.innerHTML = markup;
    });
  }

  function init() {
    cacheDom();

    if (!U || !WS) {
      showBootError({
        title: "Weather scripts did not load",
        message: "Check that the js folder is next to index.html, then reload the page."
      });
      return;
    }

    hydrateIcons();
    loadUnit();
    applyUnitButtons();
    initRevealObserver();
    bindEvents();
    setConnection(navigator.onLine === false ? "offline" : "busy");
    startTickTimer();
    bootstrap();
  }

  function initRevealObserver() {
    const targets = Array.prototype.slice.call(document.querySelectorAll(".reveal"));
    const reduceMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (!("IntersectionObserver" in window) || reduceMotion) {
      targets.forEach(function (target) {
        target.classList.add("is-visible");
      });
      return;
    }

    state.revealObserver = new IntersectionObserver(
      function (entries) {
        entries.forEach(function (entry) {
          if (!entry.isIntersecting) return;
          entry.target.classList.add("is-visible");
          state.revealObserver.unobserve(entry.target);
        });
      },
      { threshold: 0.12, rootMargin: "0px 0px -35px 0px" }
    );

    targets.forEach(function (target) {
      state.revealObserver.observe(target);
    });
  }

  function bindEvents() {
    el.searchForm.addEventListener("submit", handleSearchSubmit);
    el.citySearch.addEventListener("input", handleSearchInput);
    el.citySearch.addEventListener("keydown", handleSearchKeydown);
    el.searchSuggestions.addEventListener("click", handleSuggestionClick);
    document.addEventListener("pointerdown", handleOutsidePointer);

    el.geoButton.addEventListener("click", handleGeolocate);

    el.unitButtons.forEach(function (button) {
      button.addEventListener("click", function () {
        setUnit(button.getAttribute("data-unit"));
      });
    });

    el.cityChips.forEach(function (chip) {
      chip.addEventListener("click", function () {
        const city = chip.getAttribute("data-city");
        if (!city) return;
        el.citySearch.value = city;
        clearSearchError();
        closeSuggestions();
        requestWeather({ query: city, source: "chip", save: true });
      });
    });

    el.retryButton.addEventListener("click", retryLast);
    el.dismissError.addEventListener("click", hideErrorBanner);
    el.bootRetry.addEventListener("click", retryLast);
    el.bootDismiss.addEventListener("click", dismissBoot);

    el.hourlyPrev.addEventListener("click", function () {
      scrollHourly(-1);
    });
    el.hourlyNext.addEventListener("click", function () {
      scrollHourly(1);
    });

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    document.addEventListener("visibilitychange", function () {
      if (!document.hidden) handleTick();
    });
  }

  /* ------------------------------------------------------------------------
     Units
     ------------------------------------------------------------------------ */
  function loadUnit() {
    const saved = storageGet(STORAGE_KEYS.unit);
    if (saved === "fahrenheit" || saved === "celsius") state.unit = saved;
  }

  function applyUnitButtons() {
    el.unitButtons.forEach(function (button) {
      const isActive = button.getAttribute("data-unit") === state.unit;
      button.setAttribute("aria-pressed", String(isActive));
    });
  }

  function setUnit(unit) {
    if (unit !== "celsius" && unit !== "fahrenheit") return;
    if (state.unit === unit) return;

    state.unit = unit;
    storageSet(STORAGE_KEYS.unit, unit);
    applyUnitButtons();

    if (state.weather) {
      renderAll();
      announce(`Temperatures are now shown in ${unit === "fahrenheit" ? "Fahrenheit" : "Celsius"}.`);
    }
  }

  /* ------------------------------------------------------------------------
     Saved location
     ------------------------------------------------------------------------ */
  function saveLocation(location) {
    if (!location || location.approximate) return;

    const payload = {
      version: 1,
      savedAt: Date.now(),
      location: {
        id: location.id || "",
        name: location.name || "",
        admin1: location.admin1 || "",
        country: location.country || "",
        countryCode: location.countryCode || "",
        latitude: location.latitude,
        longitude: location.longitude,
        timezone: location.timezone || "auto"
      }
    };

    storageSet(STORAGE_KEYS.location, JSON.stringify(payload));
  }

  function readSavedLocation() {
    const raw = storageGet(STORAGE_KEYS.location);
    if (!raw) return null;

    try {
      const parsed = JSON.parse(raw);
      const location = parsed && parsed.location ? parsed.location : parsed;
      const latitude = Number(location.latitude);
      const longitude = Number(location.longitude);
      if (!location.name || !Number.isFinite(latitude) || !Number.isFinite(longitude)) {
        return null;
      }
      return {
        id: location.id || `${latitude.toFixed(4)},${longitude.toFixed(4)}`,
        name: String(location.name),
        admin1: location.admin1 || "",
        country: location.country || "",
        countryCode: location.countryCode || "",
        latitude: latitude,
        longitude: longitude,
        timezone: location.timezone || "auto"
      };
    } catch (error) {
      return null;
    }
  }

  /* ------------------------------------------------------------------------
     Search & city suggestions
     ------------------------------------------------------------------------ */
  function handleSearchInput() {
    clearSearchError();

    if (state.suggestTimer) {
      window.clearTimeout(state.suggestTimer);
      state.suggestTimer = null;
    }

    cancelSuggestionRequest();
    state.suggestions = [];
    state.activeSuggestion = -1;
    hideSuggestionsOnly();

    const query = el.citySearch.value.trim();
    if (query.length < 2) return;

    state.suggestTimer = window.setTimeout(function () {
      state.suggestTimer = null;
      requestSuggestions(query);
    }, SEARCH_DEBOUNCE_MS);
  }

  async function requestSuggestions(query) {
    if (!query) return;

    cancelSuggestionRequest();
    const controller = new AbortController();
    state.suggestAbort = controller;
    state.suggestionQuery = query;
    state.activeSuggestion = -1;

    renderSuggestionStatus("Searching for matching cities…", true);

    try {
      const results = await WS.searchCities(query, { signal: controller.signal });
      if (state.suggestAbort !== controller) return;
      if (el.citySearch.value.trim() !== query) return;

      state.suggestions = results.slice(0, MAX_SUGGESTIONS);
      renderSuggestions(state.suggestions, query);
    } catch (error) {
      if (!error || error.code === "CANCELLED") return;
      if (state.suggestAbort !== controller) return;

      state.suggestions = [];
      renderSuggestionStatus("City search is unavailable right now. Press Enter to try again.");
    } finally {
      if (state.suggestAbort === controller) state.suggestAbort = null;
    }
  }

  function cancelSuggestionRequest() {
    if (state.suggestAbort) {
      state.suggestAbort.abort();
      state.suggestAbort = null;
    }
  }

  function renderSuggestions(results, query) {
    if (!results.length) {
      renderSuggestionStatus(`No places found for “${query}”. Check the spelling or try a nearby larger city.`);
      return;
    }

    const rows = results
      .map(function (location, index) {
        const name = U.escapeHtml(location.name);
        const meta = U.escapeHtml(U.locationDetail(location));
        const code = U.escapeHtml(location.countryCode || U.formatCoordinate(location.latitude, location.longitude));
        return `
          <button class="suggestion" type="button" role="option" id="suggestion-${index}" data-index="${index}" aria-selected="false">
            <span class="suggestion__main">
              <span class="suggestion__name">
                <span class="suggestion__pin">${U.uiIcon("pin")}</span>
                <span>${name}</span>
              </span>
              <span class="suggestion__meta">${meta}</span>
            </span>
            <span class="suggestion__code">${code}</span>
          </button>`;
      })
      .join("");

    const countLabel = results.length === 1 ? "1 match" : `${results.length} matches`;
    el.searchSuggestions.innerHTML = `
      <div class="suggestions__status" role="presentation">${countLabel} · choose the right place</div>
      ${rows}`;
    openSuggestions();
  }

  function renderSuggestionStatus(message, busy) {
    const spinner = busy ? '<span class="spinner" aria-hidden="true"></span>' : "";
    el.searchSuggestions.innerHTML = `
      <div class="suggestions__status" role="status">
        ${spinner}
        <span>${U.escapeHtml(message)}</span>
      </div>`;
    openSuggestions();
  }

  function openSuggestions() {
    el.searchSuggestions.hidden = false;
    el.citySearch.setAttribute("aria-expanded", "true");
  }

  function hideSuggestionsOnly() {
    if (!el.searchSuggestions) return;
    el.searchSuggestions.hidden = true;
    el.searchSuggestions.innerHTML = "";
    el.citySearch.setAttribute("aria-expanded", "false");
    el.citySearch.removeAttribute("aria-activedescendant");
  }

  function closeSuggestions() {
    if (state.suggestTimer) {
      window.clearTimeout(state.suggestTimer);
      state.suggestTimer = null;
    }
    cancelSuggestionRequest();
    state.suggestions = [];
    state.activeSuggestion = -1;
    hideSuggestionsOnly();
  }

  function setActiveSuggestion(index) {
    const options = Array.prototype.slice.call(el.searchSuggestions.querySelectorAll(".suggestion"));
    if (!options.length) return;

    state.activeSuggestion = index;
    options.forEach(function (option, optionIndex) {
      const active = optionIndex === index;
      option.classList.toggle("is-active", active);
      option.setAttribute("aria-selected", String(active));
    });

    if (index >= 0 && options[index]) {
      el.citySearch.setAttribute("aria-activedescendant", options[index].id);
      options[index].scrollIntoView({ block: "nearest" });
    } else {
      el.citySearch.removeAttribute("aria-activedescendant");
    }
  }

  function handleSearchKeydown(event) {
    const count = state.suggestions.length;

    if (event.key === "ArrowDown") {
      if (!count) return;
      event.preventDefault();
      const next = state.activeSuggestion < 0 ? 0 : (state.activeSuggestion + 1) % count;
      setActiveSuggestion(next);
      return;
    }

    if (event.key === "ArrowUp") {
      if (!count) return;
      event.preventDefault();
      const previous =
        state.activeSuggestion <= 0 ? count - 1 : (state.activeSuggestion - 1) % count;
      setActiveSuggestion(previous);
      return;
    }

    if (event.key === "Escape" && !el.searchSuggestions.hidden) {
      event.preventDefault();
      closeSuggestions();
      return;
    }

    if (event.key === "Enter" && state.activeSuggestion >= 0) {
      event.preventDefault();
      chooseSuggestion(state.activeSuggestion);
      return;
    }

    if (event.key === "Tab") {
      closeSuggestions();
    }
  }

  function handleSearchSubmit(event) {
    event.preventDefault();

    if (state.activeSuggestion >= 0) {
      chooseSuggestion(state.activeSuggestion);
      return;
    }

    const query = el.citySearch.value.trim();
    if (!query) {
      setSearchError("Enter a city name to search.");
      el.citySearch.focus();
      return;
    }

    clearSearchError();

    const cachedResults =
      state.suggestions.length &&
      state.suggestionQuery.toLowerCase() === query.toLowerCase();

    if (cachedResults) {
      const location = chooseBestMatch(state.suggestions, query);
      const alternatives = state.suggestions.slice();
      closeSuggestions();
      requestWeather({
        location: location,
        alternatives: alternatives,
        source: "search",
        save: true,
        notifyMatches: alternatives.length > 1
      });
      return;
    }

    closeSuggestions();
    requestWeather({
      query: query,
      source: "search",
      save: true,
      notifyMatches: true
    });
  }

  function handleSuggestionClick(event) {
    const option = event.target.closest(".suggestion");
    if (!option) return;
    event.preventDefault();
    chooseSuggestion(Number(option.getAttribute("data-index")));
  }

  function chooseSuggestion(index) {
    const location = state.suggestions[index];
    if (!location) return;

    const alternatives = state.suggestions.slice();
    el.citySearch.value = location.name;
    closeSuggestions();
    requestWeather({
      location: location,
      alternatives: alternatives,
      source: "suggestion",
      save: true,
      notifyMatches: false
    });
  }

  function handleOutsidePointer(event) {
    if (!el.searchForm.contains(event.target)) closeSuggestions();
  }

  function setSearchBusy(busy) {
    const isBusy = Boolean(busy);
    el.searchSpinner.hidden = !isBusy;
    el.searchButton.disabled = isBusy;
    el.searchForm.setAttribute("aria-busy", String(isBusy));
  }

  function setSearchError(message) {
    el.searchError.textContent = message;
    el.searchError.hidden = false;
    el.searchForm.classList.add("search--error");
    el.citySearch.setAttribute("aria-invalid", "true");
  }

  function clearSearchError() {
    if (!el.searchError) return;
    el.searchError.textContent = "";
    el.searchError.hidden = true;
    el.searchForm.classList.remove("search--error");
    el.citySearch.removeAttribute("aria-invalid");
  }

  /* ------------------------------------------------------------------------
     Weather requests, boot recovery & connection state
     ------------------------------------------------------------------------ */
  function bootstrap() {
    const saved = readSavedLocation();
    if (saved) {
      requestWeather({ location: saved, source: "restore", save: true });
      return;
    }

    requestWeather({
      query: DEFAULT_CITY,
      source: "initial",
      save: true,
      notifyMatches: false
    });
  }

  async function requestWeather(options) {
    const opts = options || {};
    const silent = Boolean(opts.silent);

    abortWeatherRequest();
    abortGeoRequest();

    if (!silent) {
      cancelSuggestionRequest();
      if (state.suggestTimer) {
        window.clearTimeout(state.suggestTimer);
        state.suggestTimer = null;
      }
      closeSuggestions();
      clearSearchError();
    }

    const controller = new AbortController();
    state.weatherAbort = controller;

    if (!silent) {
      state.lastRequest = opts.query
        ? { type: "query", value: opts.query, save: opts.save !== false }
        : { type: "location", value: opts.location, save: opts.save !== false };
    }

    hideErrorBanner();
    setMainLoading(true);
    if (!silent) {
      setSearchBusy(true);
      if (state.bootVisible) setBootLoading();
    }

    let results = Array.isArray(opts.alternatives) ? opts.alternatives.slice() : [];

    try {
      let location = opts.location || null;

      if (!location) {
        if (!opts.query) {
          throw new WS.WeatherError("Enter a city name to search.", "EMPTY_QUERY");
        }

        results = await WS.searchCities(opts.query, { signal: controller.signal });
        if (state.weatherAbort !== controller) return;

        if (!results.length) {
          const error = new WS.WeatherError("Location not found.", "LOCATION_NOT_FOUND");
          error.query = opts.query;
          throw error;
        }

        location = chooseBestMatch(results, opts.query);
      }

      if (!location) {
        throw new WS.WeatherError("That location is not available.", "INVALID_LOCATION");
      }

      const weather = await WS.getWeather(location, { signal: controller.signal });
      if (state.weatherAbort !== controller) return;

      state.location = location;
      state.weather = weather;
      state.lastUpdated = Date.now();
      state.hourlyReset = true;

      if (opts.save !== false) saveLocation(location);

      renderAll();
      markActiveCity(location);

      if (!silent) el.citySearch.value = location.name;

      hideErrorBanner();
      finishBoot();
      setConnection("ready");
      updateDocumentTitle();

      if (!silent) {
        const temperature = U.formatTemperature(
          weather.current && weather.current.temperature_2m,
          state.unit,
          { withUnit: true }
        );
        const condition = U.describeWeather(weather.current && weather.current.weather_code).label;
        announce(`Weather updated for ${describeLocation(location)}. ${condition}, ${temperature}.`);

        if (opts.notifyMatches && results.length > 1) {
          const others = results.length - 1;
          showToast(
            `Showing the closest match, ${describeLocation(location)}. ${others} other ${
              others === 1 ? "match is" : "matches are"
            } available in the search menu.`,
            "success"
          );
        }
      }
    } catch (error) {
      if (!error || error.code === "CANCELLED") return;
      if (state.weatherAbort !== controller) return;
      handleLoadError(error, opts);
    } finally {
      if (state.weatherAbort === controller) {
        state.weatherAbort = null;
        setMainLoading(false);
        setSearchBusy(false);
      }
    }
  }

  function abortWeatherRequest() {
    if (!state.weatherAbort) return;
    state.weatherAbort.abort();
    state.weatherAbort = null;
    setMainLoading(false);
    setSearchBusy(false);
  }

  function abortGeoRequest() {
    if (!state.geoAbort) return;
    state.geoAbort.abort();
    state.geoAbort = null;
    setGeoBusy(false);
    setMainLoading(false);
  }

  function retryLast() {
    hideErrorBanner();

    if (!state.lastRequest) {
      bootstrap();
      return;
    }

    if (state.lastRequest.type === "query") {
      requestWeather({
        query: state.lastRequest.value,
        source: "retry",
        save: state.lastRequest.save !== false
      });
      return;
    }

    if (state.lastRequest.type === "geolocation") {
      handleGeolocate();
      return;
    }

    requestWeather({
      location: state.lastRequest.value,
      source: "retry",
      save: state.lastRequest.save !== false
    });
  }

  function handleLoadError(error, options) {
    const opts = options || {};
    const info = describeError(error);
    state.lastError = info;

    if (state.bootVisible) {
      showBootError(info);
      setConnection(navigator.onLine === false ? "offline" : "error");
      announce(`Weather unavailable. ${info.message}`);
      return;
    }

    const searchProblem = error.code === "LOCATION_NOT_FOUND" || error.code === "EMPTY_QUERY";
    const networkProblem =
      error.code === "NETWORK" ||
      error.code === "TIMEOUT" ||
      error.code === "API" ||
      error.code === "INVALID_RESPONSE";

    if (searchProblem) {
      setSearchError(info.message);
      el.citySearch.focus();
    } else if (opts.silent && state.weather) {
      showToast(info.message, "error");
    } else {
      showErrorBanner(info);
    }

    if (networkProblem) {
      setConnection(navigator.onLine === false ? "offline" : "error");
    }

    if (!opts.silent) announce(`${info.title}. ${info.message}`);
  }

  function describeError(error) {
    const code = error && error.code;
    const status = error && error.status;

    if (code === "LOCATION_NOT_FOUND") {
      const query = (error && error.query) || (state.lastRequest && state.lastRequest.value) || "that city";
      return {
        title: "City not found",
        message: `We could not find “${query}”. Check the spelling or try a nearby larger city.`
      };
    }

    if (code === "EMPTY_QUERY") {
      return {
        title: "Enter a city",
        message: "Type a city name, then press Enter or choose Search."
      };
    }

    if (code === "TIMEOUT") {
      return {
        title: "The weather service is slow",
        message: "The request took too long. Check your connection and try again."
      };
    }

    if (code === "NETWORK" || navigator.onLine === false) {
      return {
        title: "You appear to be offline",
        message: "Live weather needs an internet connection. Reconnect and try again."
      };
    }

    if (code === "INVALID_LOCATION") {
      return {
        title: "Location unavailable",
        message: "That place does not have usable coordinates. Try searching for a nearby city."
      };
    }

    if (code === "INVALID_RESPONSE") {
      return {
        title: "Incomplete weather data",
        message: "The service returned an incomplete forecast. Please try again in a moment."
      };
    }

    if (code === "API") {
      if (status === 429) {
        return {
          title: "Too many requests",
          message: "The free weather service is rate limiting requests. Wait a moment, then retry."
        };
      }
      return {
        title: "Weather service error",
        message: "Open-Meteo could not answer that request. Please try again."
      };
    }

    if (code === "GEO_PERMISSION") {
      return {
        title: "Location permission needed",
        message: "Your browser blocked location access. Allow it in site settings, or search for a city instead."
      };
    }

    if (code === "GEO_TIMEOUT") {
      return {
        title: "Location timed out",
        message: "Finding your position took too long. Try again or search for a city."
      };
    }

    if (code === "GEO_UNAVAILABLE") {
      return {
        title: "Location unavailable",
        message: "Your browser could not determine a position. You can still search for any city."
      };
    }

    return {
      title: "Something went wrong",
      message: "The latest weather could not be loaded. Please try again."
    };
  }

  /* ------------------------------------------------------------------------
     Geolocation (permission is only requested after a click)
     ------------------------------------------------------------------------ */
  function handleGeolocate() {
    state.lastRequest = { type: "geolocation", value: null, save: false };

    if (!navigator.geolocation) {
      handleGeoFailure(
        new WS.WeatherError("Geolocation is not supported by this browser.", "GEO_UNAVAILABLE")
      );
      return;
    }

    abortWeatherRequest();
    abortGeoRequest();
    closeSuggestions();
    clearSearchError();
    hideErrorBanner();

    const controller = new AbortController();
    state.geoAbort = controller;
    setGeoBusy(true);

    navigator.geolocation.getCurrentPosition(
      function (position) {
        if (state.geoAbort !== controller) return;
        resolveGeolocation(position, controller);
      },
      function (positionError) {
        if (state.geoAbort !== controller) return;
        state.geoAbort = null;
        setGeoBusy(false);

        let code = "GEO_UNAVAILABLE";
        if (positionError && positionError.code === 1) code = "GEO_PERMISSION";
        if (positionError && positionError.code === 3) code = "GEO_TIMEOUT";

        handleGeoFailure(new WS.WeatherError("Could not get the current position.", code));
      },
      { enableHighAccuracy: false, timeout: 12000, maximumAge: 5 * 60 * 1000 }
    );
  }

  async function resolveGeolocation(position, controller) {
    const latitude = Number(position.coords.latitude);
    const longitude = Number(position.coords.longitude);

    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
      state.geoAbort = null;
      setGeoBusy(false);
      handleGeoFailure(
        new WS.WeatherError("The browser returned an invalid position.", "GEO_UNAVAILABLE")
      );
      return;
    }

    setMainLoading(true);

    try {
      const placePromise = WS.reverseGeocode(latitude, longitude, {
        signal: controller.signal
      }).catch(function () {
        // Reverse geocoding is a nice-to-have. The forecast must still work.
        return null;
      });

      const weather = await WS.getWeather(
        { latitude: latitude, longitude: longitude },
        { signal: controller.signal }
      );
      const place = await placePromise;

      if (state.geoAbort !== controller) return;

      const location = place || {
        id: `geo-${latitude.toFixed(4)}-${longitude.toFixed(4)}`,
        name: "Your location",
        admin1: "",
        country: "",
        countryCode: "",
        latitude: latitude,
        longitude: longitude,
        timezone: weather.timezone || "auto",
        approximate: true
      };

      location.latitude = latitude;
      location.longitude = longitude;
      location.timezone = weather.timezone || location.timezone || "auto";
      location.approximate = true;

      state.location = location;
      state.weather = weather;
      state.lastUpdated = Date.now();
      state.hourlyReset = true;
      state.lastRequest = { type: "location", value: location, save: false };

      renderAll();
      markActiveCity(location);
      el.citySearch.value = location.name;
      hideErrorBanner();
      finishBoot();
      setConnection("ready");
      updateDocumentTitle();

      const temperature = U.formatTemperature(
        weather.current && weather.current.temperature_2m,
        state.unit,
        { withUnit: true }
      );
      announce(`Weather updated for ${location.name}. Currently ${temperature}.`);
      showToast(`Showing weather for ${location.name}.`, "success");
    } catch (error) {
      if (!error || error.code === "CANCELLED") return;
      if (state.geoAbort !== controller) return;
      handleGeoFailure(error);
    } finally {
      if (state.geoAbort === controller) {
        state.geoAbort = null;
        setGeoBusy(false);
        setMainLoading(false);
      }
    }
  }

  function handleGeoFailure(error) {
    const info = describeError(error);
    state.lastError = info;
    showErrorBanner(info);
    showToast(info.title, "error");
    announce(`${info.title}. ${info.message}`);
  }

  function setGeoBusy(busy) {
    if (!el.geoButton) return;
    const isBusy = Boolean(busy);
    el.geoButton.disabled = isBusy;
    el.geoButton.setAttribute("aria-busy", String(isBusy));
    el.geoButton.setAttribute("aria-label", isBusy ? "Finding your location…" : "Use my current location");
    if (el.geoSpinner) el.geoSpinner.hidden = !isBusy;
    if (el.geoIcon) el.geoIcon.style.visibility = isBusy ? "hidden" : "";
  }

  /* ------------------------------------------------------------------------
     Boot screen
     ------------------------------------------------------------------------ */
  function setBootLoading() {
    if (!state.bootVisible || !el.bootScreen) return;
    el.bootScreen.classList.remove("is-error", "is-hidden");
    el.bootActions.hidden = true;
    el.bootLoader.hidden = false;
    el.bootTitle.textContent = "Reading the skies";
    el.bootMessage.textContent = "Fetching the latest conditions…";
  }

  function showBootError(info) {
    if (!el.bootScreen) return;
    state.bootVisible = true;
    el.bootScreen.classList.remove("is-hidden");
    el.bootScreen.classList.add("is-error");
    el.bootActions.hidden = false;
    el.bootLoader.hidden = true;
    el.bootTitle.textContent = "We couldn’t load the sky";
    el.bootMessage.textContent = info.message;
  }

  function finishBoot() {
    if (!el.bootScreen) return;
    state.bootVisible = false;
    el.bootScreen.classList.remove("is-error");
    el.bootScreen.classList.add("is-hidden");
    el.bootActions.hidden = true;
    el.bootLoader.hidden = false;
  }

  function dismissBoot() {
    finishBoot();
    if (state.lastError) {
      showErrorBanner({
        title: state.lastError.title,
        message: `${state.lastError.message} You can still search for a city below.`
      });
    }
    announce("Boot screen dismissed. Search for a city to load live weather.");
  }

  /* ------------------------------------------------------------------------
     Loading, connection & errors
     ------------------------------------------------------------------------ */
  function setMainLoading(loading) {
    state.isLoading = Boolean(loading);
    if (el.loadingBar) el.loadingBar.classList.toggle("is-active", state.isLoading);

    [el.detailsGrid, el.hourlyStrip, el.dailyList].forEach(function (node) {
      if (node) node.setAttribute("aria-busy", String(state.isLoading));
    });

    if (state.isLoading) {
      setConnection(navigator.onLine === false ? "offline" : "busy");
    } else if (state.connectionMode === "busy") {
      setConnection(navigator.onLine === false ? "offline" : "ready");
    }
  }

  function setConnection(mode) {
    state.connectionMode = mode;
    if (!el.connectionStatus) return;

    el.connectionStatus.classList.toggle("is-busy", mode === "busy");
    el.connectionStatus.classList.toggle("is-error", mode === "error" || mode === "offline");

    const labels = {
      busy: "Updating weather…",
      ready: "Live · Open-Meteo",
      error: "Connection issue",
      offline: "You’re offline"
    };

    el.connectionText.textContent = labels[mode] || labels.ready;
  }

  function showErrorBanner(info) {
    if (!el.errorBanner) return;
    el.errorTitle.textContent = info.title || "Something went wrong";
    el.errorText.textContent = info.message || "Please try again.";
    el.errorBanner.hidden = false;
  }

  function hideErrorBanner() {
    if (el.errorBanner) el.errorBanner.hidden = true;
  }

  function handleOnline() {
    if (state.connectionMode === "offline" || state.connectionMode === "error") {
      setConnection("ready");
    }

    if (!state.weather && !state.isLoading) {
      retryLast();
      return;
    }

    if (state.weather) showToast("Back online. Live weather is available again.", "success");
  }

  function handleOffline() {
    setConnection("offline");
    if (state.weather) {
      showToast("You are offline. Showing the last weather update.", "error");
    }
  }

  /* ------------------------------------------------------------------------
     Timers & refresh
     ------------------------------------------------------------------------ */
  function startTickTimer() {
    if (state.tickTimer) window.clearInterval(state.tickTimer);
    state.tickTimer = window.setInterval(handleTick, CLOCK_TICK_MS);
  }

  function handleTick() {
    if (!state.weather) return;

    renderClock();
    renderSun();
    updateAgeLabels();

    if (state.isLoading || document.hidden || navigator.onLine === false) return;
    if (!state.lastUpdated) return;

    if (Date.now() - state.lastUpdated >= AUTO_REFRESH_MS) {
      requestWeather({
        location: state.location,
        source: "refresh",
        save: false,
        silent: true
      });
    }
  }

  /* ------------------------------------------------------------------------
     Toasts & live announcements
     ------------------------------------------------------------------------ */
  function showToast(message, type) {
    if (!el.toastRegion) return;

    while (el.toastRegion.children.length >= 3) {
      el.toastRegion.removeChild(el.toastRegion.firstElementChild);
    }

    const toast = document.createElement("div");
    toast.className = `toast toast--${type === "error" ? "error" : "success"}`;
    toast.innerHTML = `
      <span class="toast__icon">${U.uiIcon(type === "error" ? "alert" : "check")}</span>
      <div class="toast__content"></div>`;
    toast.querySelector(".toast__content").textContent = message;
    toast.addEventListener("click", function () {
      dismissToast(toast);
    });

    el.toastRegion.appendChild(toast);
    window.setTimeout(function () {
      dismissToast(toast);
    }, 5200);
  }

  function dismissToast(toast) {
    if (!toast || toast.classList.contains("is-leaving")) return;
    toast.classList.add("is-leaving");
    window.setTimeout(function () {
      if (toast.parentNode) toast.parentNode.removeChild(toast);
    }, 260);
  }

  function announce(message) {
    if (!el.srStatus) return;
    el.srStatus.textContent = "";
    window.setTimeout(function () {
      el.srStatus.textContent = message;
    }, 30);
  }

  /* ------------------------------------------------------------------------
     Rendering
     ------------------------------------------------------------------------ */
  function renderAll() {
    if (!state.weather || !state.location) return;

    const condition = U.describeWeather(state.weather.current && state.weather.current.weather_code);
    document.body.setAttribute("data-weather", condition.group || "cloudy");

    renderCurrent();
    renderSummary();
    renderSun();
    renderDetails();
    renderHourly();
    renderDaily();
    renderChart();
    renderClock();
    updateAgeLabels();
    updateDocumentTitle();

    [el.detailsGrid, el.hourlyStrip, el.dailyList].forEach(function (node) {
      if (node) node.setAttribute("aria-busy", "false");
    });
  }

  function renderCurrent() {
    const current = state.weather.current || {};
    const daily = state.weather.daily || {};
    const condition = U.describeWeather(current.weather_code);
    const isDay = Number(current.is_day) !== 0;
    const high = at(daily.temperature_2m_max, 0);
    const low = at(daily.temperature_2m_min, 0);
    const sunrise = at(daily.sunrise, 0);
    const sunset = at(daily.sunset, 0);

    el.cityName.textContent = state.location.name || "Unknown place";

    const meta = [U.locationDetail(state.location)];
    if (state.location.approximate) meta.push("Approximate location");
    el.locationMeta.textContent = meta.filter(Boolean).join(" · ");

    el.currentIcon.innerHTML = U.weatherIcon(current.weather_code, { isDay: isDay });
    el.heroIcon.innerHTML = U.weatherIcon(current.weather_code, { isDay: isDay });
    el.conditionLabel.textContent = condition.label;

    const feelsLike = U.formatTemperature(current.apparent_temperature, state.unit, {
      withUnit: true
    });
    el.feelsLike.textContent = `Feels like ${feelsLike}`;

    const temperature = U.temperatureNumber(current.temperature_2m, state.unit);
    el.currentTemp.textContent = temperature === null ? "—" : String(temperature);
    el.currentUnit.textContent = U.unitSymbol(state.unit);
    el.currentUnit.setAttribute(
      "aria-label",
      state.unit === "fahrenheit" ? "degrees Fahrenheit" : "degrees Celsius"
    );
    if (el.temperature) {
      el.temperature.setAttribute(
        "aria-label",
        temperature === null
          ? "Current temperature unavailable"
          : `Current temperature ${temperature} ${state.unit === "fahrenheit" ? "degrees Fahrenheit" : "degrees Celsius"}`
      );
    }

    el.highTemp.textContent = U.formatTemperature(high, state.unit, { withUnit: true });
    el.lowTemp.textContent = U.formatTemperature(low, state.unit, { withUnit: true });

    el.sunriseTime.textContent = U.formatLocalTime(sunrise);
    el.sunsetTime.textContent = U.formatLocalTime(sunset);
    el.daylightDuration.textContent = U.getDayLength(sunrise, sunset).label;

    if (el.temperature) {
      el.temperature.classList.remove("is-updating");
      // Force the browser to restart the small temperature animation.
      void el.temperature.offsetWidth;
      el.temperature.classList.add("is-updating");
    }
  }

  function renderClock() {
    if (!state.weather) return;

    const current = state.weather.current || {};
    const daily = state.weather.daily || {};
    const timeZone = state.weather.timezone || (state.location && state.location.timezone) || "";
    const now = new Date();

    let timeText = "";
    let dateText = "";

    try {
      const timeOptions = { hour: "numeric", minute: "2-digit", hour12: true };
      const dateOptions = { weekday: "long", month: "long", day: "numeric" };
      if (timeZone && timeZone !== "auto") {
        timeOptions.timeZone = timeZone;
        dateOptions.timeZone = timeZone;
      }
      timeText = new Intl.DateTimeFormat("en-US", timeOptions).format(now);
      dateText = new Intl.DateTimeFormat("en-US", dateOptions).format(now);
    } catch (error) {
      timeText = U.formatLocalTime(current.time);
      const firstDate = at(daily.time, 0);
      dateText = firstDate ? `${U.getDayName(firstDate)}, ${U.getDateShort(firstDate)}` : "—";
    }

    el.localTime.textContent = timeText || "—";
    el.localDate.textContent = dateText || "—";
  }

  function updateAgeLabels() {
    const age = U.timeAgo(state.lastUpdated);
    el.updateLabel.textContent = state.lastUpdated ? `Updated ${age}` : "Live data";
    el.footerUpdated.textContent = state.lastUpdated ? `Updated ${age}` : "Waiting for data";

    const stale =
      Boolean(state.lastUpdated) && Date.now() - state.lastUpdated > 30 * 60 * 1000;
    el.updateBadge.classList.toggle("is-stale", stale);
    el.updateBadge.title = state.lastUpdated
      ? `Last successful update: ${new Date(state.lastUpdated).toLocaleString()}`
      : "Waiting for the first weather update";
  }

  function renderSummary() {
    const summary = U.buildSummary(state.weather, state.unit, state.location.name);
    const uvCategory = U.getUvCategory(summary.uvPeak);

    el.summaryText.textContent = summary.text;
    el.summaryTip.textContent = summary.tip || "";
    el.summaryBadge.textContent = summary.badge.text;
    el.summaryBadge.setAttribute("data-tone", summary.badge.tone || "");

    el.summaryRain.textContent =
      summary.rainChance === null ? "—" : `${summary.rainChance}%`;
    el.summaryWind.textContent =
      summary.wind === null ? "—" : U.formatWind(summary.wind);
    el.summaryUV.textContent =
      summary.uvPeak === null ? "—" : `${U.formatUv(summary.uvPeak)} · ${uvCategory.label}`;
  }

  function sunArcPoint(progress) {
    const t = clamp(progress, 0, 1);
    const inverse = 1 - t;
    const x =
      inverse * inverse * 20 + 2 * inverse * t * 150 + t * t * 280;
    const y =
      inverse * inverse * 108 + 2 * inverse * t * -14 + t * t * 108;
    return { x: x, y: y };
  }

  function renderSun() {
    if (!state.weather) return;

    const daily = state.weather.daily || {};
    const sunrise = at(daily.sunrise, 0);
    const sunset = at(daily.sunset, 0);
    const timeZone = state.weather.timezone || (state.location && state.location.timezone) || "";
    const cycle = U.getSunCycle(sunrise, sunset, timeZone);
    const dayLength = U.getDayLength(sunrise, sunset);

    el.sunCardLength.textContent = dayLength.label;
    el.sunriseTimeSecondary.textContent = U.formatLocalTime(sunrise);
    el.sunsetTimeSecondary.textContent = U.formatLocalTime(sunset);
    el.sunPhase.textContent = cycle.phase;

    el.sunArcProgress.style.strokeDasharray = `${clamp(cycle.progress, 0, 1)} 1`;

    const point = sunArcPoint(cycle.progress);
    el.sunDot.setAttribute("cx", point.x.toFixed(2));
    el.sunDot.setAttribute("cy", point.y.toFixed(2));

    el.sunArcSvg.setAttribute(
      "aria-label",
      `Sun position: ${cycle.phase}. Sunrise ${U.formatLocalTime(sunrise)}, sunset ${U.formatLocalTime(sunset)}.`
    );
  }

  function renderDetails() {
    const current = state.weather.current || {};
    const humidity = current.relative_humidity_2m;
    const wind = current.wind_speed_10m;
    const windDirection = U.getWindDirection(current.wind_direction_10m);
    const pressure = current.pressure_msl;
    const visibility = current.visibility;
    const uv = current.uv_index;
    const visibilityInfo = U.getVisibilityInfo(visibility);
    const visibilityValue = visibilityParts(visibility);
    const uvCategory = U.getUvCategory(uv);
    const dewPoint = U.formatTemperature(current.dew_point_2m, state.unit, { withUnit: true });

    const windMeta = [
      windDirection.degrees === null
        ? "Direction unavailable"
        : `${windDirection.short} · ${U.windDescription(wind)}`,
      isFiniteNumber(current.wind_gusts_10m)
        ? `gusts ${U.formatWind(current.wind_gusts_10m)}`
        : ""
    ]
      .filter(Boolean)
      .join(" · ");

    const cards = [
      detailCard({
        icon: "humidity",
        label: "Humidity",
        value: isFiniteNumber(humidity) ? Math.round(Number(humidity)) : "—",
        unit: "%",
        meta: `${U.getHumidityDescription(humidity)} · dew point ${dewPoint}`,
        meter: isFiniteNumber(humidity) ? Number(humidity) : 0
      }),
      detailCard({
        icon: "wind",
        label: "Wind speed",
        value: isFiniteNumber(wind) ? Math.round(Number(wind)) : "—",
        unit: "km/h",
        meta: windMeta,
        meter: isFiniteNumber(wind) ? clamp((Number(wind) / 80) * 100, 0, 100) : 0
      }),
      detailCard({
        icon: "compass",
        iconClass: "detail-card__compass",
        iconStyle: `--wind-angle: ${windDirection.degrees === null ? 0 : windDirection.degrees}deg;`,
        label: "Wind direction",
        value: windDirection.short,
        unit: windDirection.degrees === null ? "" : `${windDirection.degrees}°`,
        meta:
          windDirection.degrees === null
            ? "Direction unavailable"
            : `Blowing from the ${windDirection.long}`,
        meter: windDirection.degrees === null ? 0 : (windDirection.degrees / 360) * 100
      }),
      detailCard({
        icon: "gauge",
        label: "Pressure",
        value: isFiniteNumber(pressure) ? Math.round(Number(pressure)) : "—",
        unit: "hPa",
        meta: `${U.getPressureDescription(pressure)} · sea level`,
        meter: isFiniteNumber(pressure)
          ? clamp(((Number(pressure) - 970) / (1050 - 970)) * 100, 0, 100)
          : 0
      }),
      detailCard({
        icon: "eye",
        label: "Visibility",
        value: visibilityValue.value,
        unit: visibilityValue.unit,
        meta: `${visibilityInfo.label} · ${visibilityInfo.description}`,
        tone: visibilityInfo.tone,
        meter: isFiniteNumber(visibility) ? clamp((Number(visibility) / 20000) * 100, 0, 100) : 0
      }),
      detailCard({
        icon: "sun",
        label: "UV index",
        value: U.formatUv(uv),
        unit: "",
        meta: `${uvCategory.label} · ${uvCategory.description}`,
        tone: uvCategory.tone,
        meter: isFiniteNumber(uv) ? clamp((Number(uv) / 11) * 100, 0, 100) : 0
      })
    ];

    el.detailsGrid.innerHTML = cards.join("");
  }

  function detailCard(options) {
    const tone = options.tone || "";
    const iconClass = options.iconClass ? ` ${options.iconClass}` : "";
    const iconStyle = options.iconStyle ? ` style="${options.iconStyle}"` : "";
    const unit = options.unit
      ? `<span>${U.escapeHtml(String(options.unit))}</span>`
      : "";
    const meter = clamp(Number(options.meter) || 0, 0, 100);

    return `
      <article class="detail-card" data-tone="${U.escapeHtml(tone)}">
        <div class="detail-card__top">
          <span class="detail-card__icon${iconClass}"${iconStyle} aria-hidden="true">${U.uiIcon(options.icon)}</span>
          <span class="detail-card__label">${U.escapeHtml(options.label)}</span>
        </div>
        <div class="detail-card__value">
          <strong>${U.escapeHtml(String(options.value))}</strong>
          ${unit}
        </div>
        <p class="detail-card__meta">${U.escapeHtml(options.meta)}</p>
        <div class="detail-card__meter" aria-hidden="true">
          <span style="width:${meter.toFixed(1)}%"></span>
        </div>
      </article>`;
  }

  function visibilityParts(meters) {
    if (!isFiniteNumber(meters)) return { value: "—", unit: "" };
    const numeric = Number(meters);
    const km = numeric / 1000;
    if (km >= 10) return { value: String(Math.round(km)), unit: "km" };
    if (km >= 1) return { value: km.toFixed(1).replace(/\.0$/, ""), unit: "km" };
    return { value: String(Math.round(numeric)), unit: "m" };
  }

  function findHourlyStart(times) {
    if (!Array.isArray(times) || !times.length) return 0;
    const currentTime = state.weather && state.weather.current && state.weather.current.time;
    if (!currentTime) return 0;
    const currentHour = String(currentTime).slice(0, 13);
    const index = times.findIndex(function (time) {
      return String(time).slice(0, 13) >= currentHour;
    });
    return index < 0 ? 0 : index;
  }

  function renderHourly() {
    const hourly = state.weather.hourly || {};
    const times = Array.isArray(hourly.time) ? hourly.time : [];

    if (!times.length) {
      el.hourlyStrip.innerHTML =
        '<p class="chart-empty" role="listitem">Hourly forecast unavailable.</p>';
      el.hourlyStrip.setAttribute("aria-busy", "false");
      return;
    }

    const start = findHourlyStart(times);
    const count = Math.min(HOURS_TO_SHOW, times.length - start);
    const previousScroll = state.hourlyReset ? 0 : el.hourlyStrip.scrollLeft;
    const cards = [];

    for (let offset = 0; offset < count; offset += 1) {
      const index = start + offset;
      const time = times[index];
      const code = at(hourly.weather_code, index);
      const isDay = Number(at(hourly.is_day, index)) !== 0;
      const temperature = U.formatTemperature(at(hourly.temperature_2m, index), state.unit);
      const rain = at(hourly.precipitation_probability, index);
      const rainLabel = isFiniteNumber(rain) ? `${Math.round(Number(rain))}%` : "—";
      const condition = U.describeWeather(code);
      const label = offset === 0 ? "Now" : U.formatHourLabel(time);
      const wet = isFiniteNumber(rain) && Number(rain) >= 30 ? " is-wet" : "";
      const cardLabel = `${label === "Now" ? "Now" : label}, ${condition.label}, ${temperature}, ${rainLabel} chance of precipitation`;

      cards.push(`
        <article class="hourly-card${offset === 0 ? " is-now" : ""}" role="listitem" aria-label="${U.escapeHtml(cardLabel)}">
          <span class="hourly-card__time">${U.escapeHtml(label)}</span>
          <span class="weather-icon" aria-hidden="true">${U.weatherIcon(code, { isDay: isDay })}</span>
          <span class="hourly-card__temp">${U.escapeHtml(temperature)}</span>
          <span class="hourly-card__rain${wet}">
            ${U.uiIcon("droplet")}
            <span>${U.escapeHtml(rainLabel)}</span>
          </span>
        </article>`);
    }

    el.hourlyStrip.innerHTML = cards.join("");
    el.hourlyStrip.setAttribute("aria-busy", "false");
    el.hourlyStrip.scrollLeft = previousScroll;
    state.hourlyReset = false;
  }

  function renderDaily() {
    const daily = state.weather.daily || {};
    const times = Array.isArray(daily.time) ? daily.time : [];
    const count = Math.min(DAYS_TO_SHOW, times.length);

    if (!count) {
      el.dailyList.innerHTML =
        '<p class="chart-empty" role="listitem">Daily forecast unavailable.</p>';
      el.dailyList.setAttribute("aria-busy", "false");
      return;
    }

    const highs = [];
    const lows = [];
    for (let index = 0; index < count; index += 1) {
      highs.push(U.temperatureNumber(at(daily.temperature_2m_max, index), state.unit));
      lows.push(U.temperatureNumber(at(daily.temperature_2m_min, index), state.unit));
    }

    const valid = highs.concat(lows).filter(function (value) {
      return value !== null && Number.isFinite(value);
    });
    const overallMin = valid.length ? Math.min.apply(null, valid) : 0;
    const overallMax = valid.length ? Math.max.apply(null, valid) : 1;
    const span = Math.max(1, overallMax - overallMin);

    const rows = [];

    for (let index = 0; index < count; index += 1) {
      const date = times[index];
      const high = highs[index];
      const low = lows[index];
      const code = at(daily.weather_code, index);
      const condition = U.describeWeather(code);
      const dayName = index === 0 ? "Today" : U.getDayName(date, true);
      const dateLabel = U.getDateShort(date);
      const highText = U.formatTemperature(at(daily.temperature_2m_max, index), state.unit);
      const lowText = U.formatTemperature(at(daily.temperature_2m_min, index), state.unit);

      let left = 0;
      let width = 100;
      if (high !== null && low !== null) {
        left = clamp(((low - overallMin) / span) * 100, 0, 100);
        const end = clamp(((high - overallMin) / span) * 100, 0, 100);
        width = Math.max(4, end - left);
        if (left + width > 100) left = 100 - width;
      }

      const rowLabel = `${dayName}, ${dateLabel}, ${condition.label}, low ${lowText}, high ${highText}`;

      rows.push(`
        <div class="daily-row${index === 0 ? " is-today" : ""}" role="listitem" aria-label="${U.escapeHtml(rowLabel)}">
          <div class="daily-row__day">
            <strong>${U.escapeHtml(dayName)}</strong>
            <span>${U.escapeHtml(dateLabel)}</span>
          </div>
          <div class="daily-row__condition">
            <span class="weather-icon" aria-hidden="true">${U.weatherIcon(code, { isDay: true })}</span>
            <span>${U.escapeHtml(condition.label)}</span>
          </div>
          <div class="daily-row__temps">
            <span class="daily-row__low">${U.escapeHtml(lowText)}</span>
            <span class="daily-row__track" aria-hidden="true">
              <span class="daily-row__fill" style="left:${left.toFixed(1)}%; width:${width.toFixed(1)}%"></span>
            </span>
            <span class="daily-row__high">${U.escapeHtml(highText)}</span>
          </div>
        </div>`);
    }

    el.dailyList.innerHTML = rows.join("");
    el.dailyList.setAttribute("aria-busy", "false");
  }

  function renderChart() {
    const daily = state.weather.daily || {};
    const times = Array.isArray(daily.time) ? daily.time : [];
    const count = Math.min(DAYS_TO_SHOW, times.length);

    if (count < 2) {
      el.trendChart.innerHTML = '<p class="chart-empty">Temperature trend unavailable.</p>';
      el.trendChart.setAttribute("aria-label", "Temperature trend unavailable");
      el.trendCaption.textContent = "A simple look at how the week is shaping up.";
      return;
    }

    const highs = [];
    const lows = [];
    for (let index = 0; index < count; index += 1) {
      highs.push(U.temperatureNumber(at(daily.temperature_2m_max, index), state.unit));
      lows.push(U.temperatureNumber(at(daily.temperature_2m_min, index), state.unit));
    }

    if (highs.some(function (value) { return value === null; }) || lows.some(function (value) { return value === null; })) {
      el.trendChart.innerHTML = '<p class="chart-empty">Temperature trend unavailable.</p>';
      el.trendChart.setAttribute("aria-label", "Temperature trend unavailable");
      el.trendCaption.textContent = "A simple look at how the week is shaping up.";
      return;
    }

    const width = 560;
    const height = 230;
    const plotLeft = 36;
    const plotRight = 18;
    const plotTop = 26;
    const plotBottom = 194;
    const plotWidth = width - plotLeft - plotRight;
    const plotHeight = plotBottom - plotTop;

    const minimum = Math.floor(Math.min.apply(null, lows) - 2);
    const maximum = Math.ceil(Math.max.apply(null, highs) + 2);
    const range = Math.max(1, maximum - minimum);

    function xFor(index) {
      return plotLeft + (index / (count - 1)) * plotWidth;
    }

    function yFor(value) {
      return plotTop + (1 - (value - minimum) / range) * plotHeight;
    }

    function pathFor(values) {
      return values
        .map(function (value, index) {
          return `${index === 0 ? "M" : "L"}${xFor(index).toFixed(1)} ${yFor(value).toFixed(1)}`;
        })
        .join(" ");
    }

    const highPoints = highs.map(function (value, index) {
      return { x: xFor(index), y: yFor(value), value: value };
    });
    const lowPoints = lows.map(function (value, index) {
      return { x: xFor(index), y: yFor(value), value: value };
    });

    const gridLines = [];
    for (let step = 0; step <= 3; step += 1) {
      const value = minimum + (range * step) / 3;
      const y = yFor(value);
      gridLines.push(
        `<line class="chart-grid-line" x1="${plotLeft}" y1="${y.toFixed(1)}" x2="${width - plotRight}" y2="${y.toFixed(1)}"></line>
         <text class="chart-axis-label" x="${plotLeft - 9}" y="${(y + 3).toFixed(1)}" text-anchor="end">${Math.round(value)}°</text>`
      );
    }

    const highPath = pathFor(highs);
    const lowPath = pathFor(lows);
    const areaPath = `${highPath} L${xFor(count - 1).toFixed(1)} ${plotBottom} L${xFor(0).toFixed(1)} ${plotBottom} Z`;

    const highDots = highPoints
      .map(function (point) {
        return `<circle class="chart-dot chart-dot--high" cx="${point.x.toFixed(1)}" cy="${point.y.toFixed(1)}" r="3.4"></circle>`;
      })
      .join("");

    const lowDots = lowPoints
      .map(function (point) {
        return `<circle class="chart-dot chart-dot--low" cx="${point.x.toFixed(1)}" cy="${point.y.toFixed(1)}" r="3.1"></circle>`;
      })
      .join("");

    const highLabels = highPoints
      .map(function (point) {
        return `<text class="chart-value-label" x="${point.x.toFixed(1)}" y="${(point.y - 10).toFixed(1)}" text-anchor="middle">${point.value}°</text>`;
      })
      .join("");

    const lowLabels = lowPoints
      .map(function (point) {
        return `<text class="chart-value-label is-low" x="${point.x.toFixed(1)}" y="${(point.y + 16).toFixed(1)}" text-anchor="middle">${point.value}°</text>`;
      })
      .join("");

    const dayLabels = times
      .slice(0, count)
      .map(function (date, index) {
        const label = index === 0 ? "Today" : U.getDayName(date, true);
        return `<text class="chart-day-label${index === 0 ? " is-today" : ""}" x="${xFor(index).toFixed(1)}" y="${height - 10}" text-anchor="middle">${U.escapeHtml(label)}</text>`;
      })
      .join("");

    el.trendChart.innerHTML = `
      <svg viewBox="0 0 ${width} ${height}" role="presentation" focusable="false" aria-hidden="true">
        <defs>
          <linearGradient id="chartAreaGradient" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stop-color="#7fe7ff" stop-opacity=".22"></stop>
            <stop offset="1" stop-color="#7fe7ff" stop-opacity="0"></stop>
          </linearGradient>
        </defs>
        ${gridLines.join("")}
        <path class="chart-area" d="${areaPath}"></path>
        <path class="chart-line chart-line--high" d="${highPath}"></path>
        <path class="chart-line chart-line--low" d="${lowPath}"></path>
        ${highDots}
        ${lowDots}
        ${highLabels}
        ${lowLabels}
        ${dayLabels}
      </svg>`;

    const firstHigh = highs[0];
    const lastHigh = highs[highs.length - 1];
    const difference = lastHigh - firstHigh;
    let trendSentence;

    if (Math.abs(difference) <= 1) {
      trendSentence = `Highs stay close to ${lastHigh}° across the next ${count} days.`;
    } else if (difference > 0) {
      trendSentence = `Highs climb ${Math.abs(difference)}° from ${firstHigh}° to ${lastHigh}° over the next ${count} days.`;
    } else {
      trendSentence = `Highs ease ${Math.abs(difference)}° from ${firstHigh}° to ${lastHigh}° over the next ${count} days.`;
    }

    const rainChances = Array.isArray(daily.precipitation_probability_max)
      ? daily.precipitation_probability_max
      : [];
    let wetDays = 0;
    for (let index = 0; index < count; index += 1) {
      if (isFiniteNumber(rainChances[index]) && Number(rainChances[index]) >= 50) {
        wetDays += 1;
      }
    }

    const rainSentence = wetDays
      ? `Rain is likely on ${wetDays} of the next ${count} days.`
      : `No days above a 50% rain chance are signalled.`;

    el.trendCaption.textContent = `${trendSentence} ${rainSentence}`;
    el.trendChart.setAttribute("aria-label", `${trendSentence} ${rainSentence}`);
  }

  function updateDocumentTitle() {
    if (!state.location) return;
    const temperature = U.formatTemperature(
      state.weather && state.weather.current && state.weather.current.temperature_2m,
      state.unit,
      { withUnit: true }
    );
    document.title = `${state.location.name} ${temperature} — Weather App`;
  }

  function markActiveCity(location) {
    const name = location && location.name ? String(location.name).toLowerCase() : "";

    el.cityChips.forEach(function (chip) {
      const active = name && chip.getAttribute("data-city").toLowerCase() === name;
      chip.classList.toggle("is-active", active);
      if (active) {
        chip.setAttribute("aria-current", "true");
      } else {
        chip.removeAttribute("aria-current");
      }
    });
  }

  function scrollHourly(direction) {
    const amount = Math.max(el.hourlyStrip.clientWidth * 0.8, 220);
    const reduceMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.hourlyStrip.scrollBy({
      left: amount * direction,
      behavior: reduceMotion ? "auto" : "smooth"
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
