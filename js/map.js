// Journey Map Module - Visualizes trip route using Leaflet.js
let mainMap = null;
let mapMarkers = [];
let mapPolylines = [];
let mapResizeObserver = null;
let desktopSplitMapResizeObserver = null;

function getCityCoords(cityName) {
  if (!cityName) return null;
  const clean = cityName
    .replace(/^[📍🗺️✈️🏨🏠🇯🇵🇫🇷🇮🇹🇬🇧🇺🇸🇦🇺]+\s*/, '')
    .replace(/\s*\(trip (start|finish|end)\)/i, '')
    .trim();
  if (!clean) return null;

  const hasCoords = (c) => c && c.lat !== undefined && c.lng !== undefined && c.lat !== null && c.lng !== null && c.lat !== '' && c.lng !== '' && Number.isFinite(Number(c.lat)) && Number.isFinite(Number(c.lng)) && !(Number(c.lat) === 0 && Number(c.lng) === 0);

  // Special handling for 'Home' - resolve to the user's home city instead of matching Rome
  if (clean.toLowerCase() === 'home') {
    if (typeof getHomeLocation === 'function') {
      const home = getHomeLocation();
      const realHomeCity = home.departure || home.return;
      if (realHomeCity && realHomeCity.toLowerCase() !== 'home') {
        const coords = getCityCoords(realHomeCity);
        if (coords) return coords;
      }
    }
    return null;
  }

  // Extract airport code or stripped city if format "City (DPS)" or "City (BNE / YBBN)"
  const parenMatch = clean.match(/^(.*?)\s*\((.*?)\)$/);
  const strippedName = parenMatch ? parenMatch[1].trim() : clean;
  let airportCode = null;
  let icaoCode = null;
  if (parenMatch) {
    const inside = parenMatch[2].trim().toUpperCase();
    if (inside.includes('/')) {
      const parts = inside.split('/').map(s => s.trim());
      airportCode = parts[0] || null;
      icaoCode = parts[1] || null;
    } else if (inside.length === 3) {
      airportCode = inside;
    } else if (inside.length === 4) {
      icaoCode = inside;
    }
  } else if (clean.length === 3) {
    airportCode = clean.toUpperCase();
  } else if (clean.length === 4) {
    icaoCode = clean.toUpperCase();
  }

  // 0. Try dynamic runtime coordinates cache
  if (typeof window !== 'undefined' && window.__dynamicCityCoordsCache) {
    const cached = window.__dynamicCityCoordsCache.get(clean.toLowerCase()) ||
                   window.__dynamicCityCoordsCache.get(strippedName.toLowerCase());
    if (cached && hasCoords(cached)) {
      return { lat: Number(cached.lat), lng: Number(cached.lng) };
    }
  }

  // 1. Try to find the city in citiesData (the source of truth)
  if (typeof citiesData !== 'undefined' && Array.isArray(citiesData)) {
    let city = citiesData.find(c => c.name && c.name.toLowerCase() === clean.toLowerCase());
    if (!city && strippedName !== clean) {
      city = citiesData.find(c => c.name && c.name.toLowerCase() === strippedName.toLowerCase());
    }
    if (!city && typeof getCityByName === 'function') {
      city = getCityByName(clean) || getCityByName(strippedName);
    }
    if (city && hasCoords(city)) {
      return { lat: Number(city.lat), lng: Number(city.lng) };
    }
  }

  // 1.5. Try userCities
  if (typeof userCities !== 'undefined' && Array.isArray(userCities)) {
    const uMatch = userCities.find(c => c.name && (c.name.toLowerCase() === clean.toLowerCase() || c.name.toLowerCase() === strippedName.toLowerCase()));
    if (uMatch && hasCoords(uMatch)) {
      return { lat: Number(uMatch.lat), lng: Number(uMatch.lng) };
    }
  }

  // 2. Try ALL_CITIES by city name
  if (typeof ALL_CITIES !== 'undefined' && Array.isArray(ALL_CITIES)) {
    let match = ALL_CITIES.find(c => c.name && c.name.toLowerCase() === clean.toLowerCase());
    if (!match && strippedName !== clean) {
      match = ALL_CITIES.find(c => c.name && c.name.toLowerCase() === strippedName.toLowerCase());
    }
    if (match && hasCoords(match)) {
      return { lat: Number(match.lat), lng: Number(match.lng) };
    }
  }

  // 3. Try item-level coordinates stored on journeys, stays, or itinerary activities
  const cleanLower = clean.toLowerCase();
  const strippedLower = strippedName.toLowerCase();
  const matchesTarget = (val) => {
    if (!val) return false;
    const vLower = String(val).trim().toLowerCase();
    return vLower === cleanLower || vLower === strippedLower;
  };

  const activeJourneys = (typeof window !== 'undefined' && Array.isArray(window.journeys))
    ? window.journeys
    : ((typeof journeys !== 'undefined' && Array.isArray(journeys)) ? journeys : []);
  for (const j of activeJourneys) {
    if (!j) continue;
    if (matchesTarget(j.fromLocation || j.from)) {
      const fCoords = { lat: j.fromLat !== undefined ? j.fromLat : j.lat, lng: j.fromLng !== undefined ? j.fromLng : j.lng };
      if (hasCoords(fCoords)) return { lat: Number(fCoords.lat), lng: Number(fCoords.lng) };
    }
    if (matchesTarget(j.toLocation || j.to)) {
      const tCoords = { lat: j.toLat, lng: j.toLng };
      if (hasCoords(tCoords)) return { lat: Number(tCoords.lat), lng: Number(tCoords.lng) };
    }
  }

  const activeStays = (typeof window !== 'undefined' && Array.isArray(window.stays))
    ? window.stays
    : ((typeof stays !== 'undefined' && Array.isArray(stays)) ? stays : []);
  for (const s of activeStays) {
    if (!s || !hasCoords(s)) continue;
    if (matchesTarget(s.location) || matchesTarget(s.city) || matchesTarget(s.propertyName) || matchesTarget(s.name)) {
      return { lat: Number(s.lat), lng: Number(s.lng) };
    }
  }

  if (typeof appData !== 'undefined' && Array.isArray(appData)) {
    for (const leg of appData) {
      if (!leg) continue;
      for (const act of (leg.suggestedActivities || [])) {
        if (act && hasCoords(act) && (matchesTarget(act.location) || matchesTarget(act.title))) {
          return { lat: Number(act.lat), lng: Number(act.lng) };
        }
      }
      for (const food of (leg.cityFood || [])) {
        if (food && hasCoords(food) && (matchesTarget(food.location) || matchesTarget(food.text))) {
          return { lat: Number(food.lat), lng: Number(food.lng) };
        }
      }
      for (const day of (leg.days || [])) {
        for (const item of (day.activityItems || [])) {
          if (item && hasCoords(item) && (matchesTarget(item.location) || matchesTarget(item.text) || matchesTarget(item.title))) {
            return { lat: Number(item.lat), lng: Number(item.lng) };
          }
        }
        for (const ai of (day.accomItems || [])) {
          if (ai && hasCoords(ai) && (matchesTarget(ai.location) || matchesTarget(ai.text))) {
            return { lat: Number(ai.lat), lng: Number(ai.lng) };
          }
        }
      }
    }
  }

  // 4. Try ALL_CITIES by airport / ICAO code
  if (typeof ALL_CITIES !== 'undefined' && Array.isArray(ALL_CITIES)) {
    let match = null;
    if (airportCode) {
      match = ALL_CITIES.find(c => c.code && c.code.toUpperCase() === airportCode);
    }
    if (!match && icaoCode) {
      match = ALL_CITIES.find(c => (c.icaoCode || c.icao) && (c.icaoCode || c.icao).toUpperCase() === icaoCode);
    }
    if (match && hasCoords(match)) {
      return { lat: Number(match.lat), lng: Number(match.lng) };
    }
  }

  // 5. Try local database resolution and aliases (resolveCityLocationLocal)
  if (typeof resolveCityLocationLocal === 'function') {
    const loc = resolveCityLocationLocal(parenMatch ? { name: strippedName, code: airportCode } : { name: clean });
    if (loc && hasCoords(loc)) {
      return { lat: Number(loc.lat), lng: Number(loc.lng) };
    }
    if (strippedName !== clean) {
      const loc2 = resolveCityLocationLocal({ name: strippedName });
      if (loc2 && hasCoords(loc2)) {
        return { lat: Number(loc2.lat), lng: Number(loc2.lng) };
      }
    }
  }

  return null;
}

function getMapCityKey(cityName) {
  return String(cityName || '').trim().toLowerCase();
}

function getMapCityId(cityName) {
  if (typeof getCityByName === 'function') {
    const city = getCityByName(cityName);
    if (city && city.id) return city.id;
  }
  return 'city-' + String(cityName || '').toLowerCase().replace(/[^a-z0-9]/g, '-');
}

/**
 * Builds O(1) lookup maps for journeys by location names and city IDs.
 */
function buildJourneyLookupMap(journeyList) {
  if (!Array.isArray(journeyList) || journeyList.length === 0) {
    return { nameMap: null, idMap: null };
  }

  const nameMap = new Map();
  const idMap = new Map();

  for (let i = 0; i < journeyList.length; i++) {
    const j = journeyList[i];
    if (!j) continue;
    const jFrom = getMapCityKey(j.fromLocation || j.from);
    const jTo = getMapCityKey(j.toLocation || j.to);
    if (jFrom && jTo) {
      const nameKey = jFrom + '|' + jTo;
      if (!nameMap.has(nameKey)) {
        nameMap.set(nameKey, { journey: j, index: i });
      }
    }
    if (j.fromCityId && j.toCityId) {
      const idKey = j.fromCityId + '|' + j.toCityId;
      if (!idMap.has(idKey)) {
        idMap.set(idKey, { journey: j, index: i });
      }
    }
  }

  return { nameMap, idMap };
}

/**
 * Finds a matching journey for from/to stops using pre-indexed lookup maps.
 */
function findMatchedJourneyInMap(fromStop, toStop, nameMap, idMap) {
  if (!nameMap && !idMap) return null;
  const sFrom = getMapCityKey(fromStop ? fromStop.name : '');
  const sTo = getMapCityKey(toStop ? toStop.name : '');
  const nameKey = (sFrom && sTo) ? (sFrom + '|' + sTo) : null;
  const idKey = (fromStop && toStop && fromStop.id && toStop.id) ? (fromStop.id + '|' + toStop.id) : null;

  const matchByName = (nameKey && nameMap) ? nameMap.get(nameKey) : null;
  const matchById = (idKey && idMap) ? idMap.get(idKey) : null;

  if (matchByName && matchById) {
    return matchByName.index <= matchById.index ? matchByName.journey : matchById.journey;
  }
  if (matchByName) return matchByName.journey;
  if (matchById) return matchById.journey;
  return null;
}

/**
 * Collects all path stops from trip legs (appData) and journeys.
 */
function collectPathStops() {
  const pathStops = [];

  if (typeof appData !== 'undefined' && Array.isArray(appData)) {
    appData.forEach((leg, legIndex) => {
      const legBaseScore = typeof getLegDateScore === 'function' ? getLegDateScore(leg, legIndex) : legIndex * 10000;

      let legCity = '';
      if (leg.cityId && typeof getCityNameById === 'function') {
        legCity = getCityNameById(leg.cityId);
      }
      if (!legCity && typeof citiesData !== 'undefined' && Array.isArray(citiesData)) {
        const found = citiesData.find(c =>
          (leg.cityId && c.id === leg.cityId) ||
          (leg.id && (c.id === leg.id || c.id === 'city-' + leg.id.replace(/^leg-/, '')))
        );
        if (found) legCity = found.name;
      }
      if (!legCity) {
        legCity = typeof cleanCityNavLabel === 'function' ? cleanCityNavLabel(leg.label) : (leg.label ? leg.label.replace(/^[📍🗺️✈️🏨🏠🇯🇵🇫🇷🇮🇹🇬🇧🇺🇸🇦🇺]+\s*/, '').trim() : '');
      }

      const labelAlreadyInDayRoute = legCity && (leg.days || []).some(day =>
          (day.from && day.from.toLowerCase() === legCity.toLowerCase()) ||
          (day.to && day.to.toLowerCase() === legCity.toLowerCase())
      );

      (leg.days || []).forEach((day, dayIndex) => {
        const dayScore = typeof getTimelineScore === 'function' ? getTimelineScore(day.date, '', legBaseScore + dayIndex * 10) : legBaseScore + dayIndex * 10;

        if (day.from && (typeof shouldSkipCityNavName !== 'function' || !shouldSkipCityNavName(day.from))) {
          pathStops.push({ id: getMapCityId(day.from), name: day.from, score: dayScore, isTransit: false, color: leg.colour || '#3498DB' });
        }

        if (legCity && !labelAlreadyInDayRoute && dayIndex === 0) {
           pathStops.push({ id: getMapCityId(legCity), name: legCity, score: dayScore + 0.5, isTransit: false, color: leg.colour || '#3498DB' });
        }

        if (day.to && (typeof shouldSkipCityNavName !== 'function' || !shouldSkipCityNavName(day.to))) {
          pathStops.push({ id: getMapCityId(day.to), name: day.to, score: dayScore + 1, isTransit: false, color: leg.colour || '#3498DB' });
        }

        if (typeof day.dayTrip === 'string' && day.dayTrip.trim() && (typeof shouldSkipCityNavName !== 'function' || !shouldSkipCityNavName(day.dayTrip))) {
          const dtName = day.dayTrip.trim();
          pathStops.push({ id: getMapCityId(dtName), name: dtName, score: dayScore + 0.75, isTransit: true, color: leg.colour || '#3498DB' });
        }
      });
    });
  }

  if (typeof journeys !== 'undefined' && Array.isArray(journeys)) {
    journeys.forEach((journey, journeyIndex) => {
      const depScore = typeof getTimelineScore === 'function' ? getTimelineScore(journey.departureDate || journey.dayDate, journey.departureTime, Number.MAX_SAFE_INTEGER - 20000 + journeyIndex) : Number.MAX_SAFE_INTEGER - 20000 + journeyIndex;
      const arrScore = typeof getTimelineScore === 'function' ? getTimelineScore(journey.arrivalDate || journey.dayDate || journey.departureDate, journey.arrivalTime, depScore + 1) : depScore + 1;
      const fromCity = typeof getCityByName === 'function' ? getCityByName(journey.fromLocation) : null;
      const toCity = typeof getCityByName === 'function' ? getCityByName(journey.toLocation) : null;

      if (fromCity?.isTransit === true && journey.fromLocation && (typeof shouldSkipCityNavName !== 'function' || !shouldSkipCityNavName(journey.fromLocation))) {
        pathStops.push({ id: getMapCityId(journey.fromLocation), name: journey.fromLocation, score: depScore, isTransit: true, color: '#95a5a6' });
      }
      if (toCity?.isTransit === true && journey.toLocation && (typeof shouldSkipCityNavName !== 'function' || !shouldSkipCityNavName(journey.toLocation))) {
        pathStops.push({ id: getMapCityId(journey.toLocation), name: journey.toLocation, score: arrScore, isTransit: true, color: '#95a5a6' });
      }
    });
  }

  pathStops.sort((a, b) => a.score - b.score);
  return pathStops;
}

/**
 * Deduplicates adjacent path stops into a sequential travel route.
 */
function buildTravelSequence(pathStops) {
  const travelSequence = [];
  pathStops.forEach(stop => {
    if (travelSequence.length === 0) {
      travelSequence.push(stop);
    } else {
      const lastStop = travelSequence[travelSequence.length - 1];
      if (lastStop.name.toLowerCase() !== stop.name.toLowerCase()) {
        travelSequence.push(stop);
      } else {
        if (!stop.isTransit && lastStop.isTransit) {
          lastStop.isTransit = false;
          lastStop.color = stop.color;
        }
      }
    }
  });
  return travelSequence;
}

/**
 * Builds mapped destinations and identifies unmatched cities based on travel sequence and city data.
 */
function buildMapDestinations(travelSequence) {
  const unmatchedCities = [];
  const destinations = [];
  const stopDataMap = new Map();

  travelSequence.forEach((stop, index) => {
    const key = getMapCityKey(stop.name);
    if (!key) return;

    if (!stopDataMap.has(key)) {
      stopDataMap.set(key, {
        id: stop.id,
        name: stop.name,
        color: stop.color,
        isTransit: stop.isTransit,
        visitIndexes: [index + 1]
      });
    } else {
      const existing = stopDataMap.get(key);
      existing.visitIndexes.push(index + 1);
      if (!stop.isTransit && existing.isTransit) {
        existing.isTransit = false;
        existing.color = stop.color;
      }
    }
  });

  const citiesInOrder = typeof getCitiesInTravelOrder === 'function' ? getCitiesInTravelOrder() : [];
  const orderedCities = citiesInOrder.length > 0
      ? citiesInOrder
      : (typeof citiesData !== 'undefined' && Array.isArray(citiesData) && citiesData.length > 0
          ? citiesData
          : Array.from(stopDataMap.values()).map(stop => ({ id: stop.id, name: stop.name, colour: stop.color, isTransit: stop.isTransit })));

  orderedCities.forEach(city => {
    if (!city || !city.name) return;
    if (String(city.name).trim().toLowerCase() === 'home') return;
    const key = getMapCityKey(city.name);
    let stopInfo = stopDataMap.get(key);

    // If no direct key match, match by stop id, getCityByName, or substring/alias
    if (!stopInfo) {
      for (const [k, stop] of stopDataMap.entries()) {
        if (stop.id === city.id ||
            (typeof getCityByName === 'function' && getCityByName(stop.name)?.id === city.id) ||
            k.includes(key) || key.includes(k)) {
          stopInfo = stop;
          break;
        }
      }
    }

    // If still no stopInfo, but city belongs to citiesData or active trip, create a synthetic stopInfo so it renders
    if (!stopInfo) {
      const isTripCity = typeof citiesData !== 'undefined' && Array.isArray(citiesData) &&
        citiesData.some(c => c.id === city.id || (c.name && c.name.toLowerCase() === key));
      if (isTripCity) {
        stopInfo = {
          id: city.id,
          name: city.name,
          color: city.colour || '#3498DB',
          isTransit: city.isTransit === true,
          visitIndexes: [destinations.length + 1]
        };
      }
    }

    if (!stopInfo) return;

    const coords = getCityCoords(city.name);
    if (!coords) {
      if (!unmatchedCities.includes(city.name)) unmatchedCities.push(city.name);
      return;
    }

    destinations.push({
      id: city.id || stopInfo.id,
      name: city.name,
      lat: coords.lat,
      lng: coords.lng,
      color: city.colour || stopInfo.color,
      isTransit: city.isTransit === true || stopInfo.isTransit,
      isHome: typeof isHomeCity === 'function' ? isHomeCity(city.name) : false,
      index: destinations.length + 1,
      visitIndexes: stopInfo.visitIndexes
    });
  });

  // Fallback: If destinations is empty but travelSequence has stops with coordinates, map them
  if (destinations.length === 0 && travelSequence.length > 0) {
    const seenKeys = new Set();
    travelSequence.forEach((stop, idx) => {
      const sName = (stop.name || '').trim();
      const sKey = getMapCityKey(sName);
      if (!sKey || seenKeys.has(sKey)) return;
      const coords = getCityCoords(sName);
      if (coords) {
        seenKeys.add(sKey);
        destinations.push({
          id: stop.id || `dest-${idx}`,
          name: sName,
          lat: coords.lat,
          lng: coords.lng,
          color: stop.color || '#3498DB',
          isTransit: stop.isTransit === true,
          index: destinations.length + 1,
          visitIndexes: [idx + 1]
        });
      }
    });
  }

  return { destinations, unmatchedCities };
}

/**
 * Draws transport-aware polyline segments on the Leaflet map between sequential stops.
 */
function drawMapPolylines(travelSequence) {
  const polylinePoints = [];
  const activeJourneys = (typeof journeys !== 'undefined' && Array.isArray(journeys)) ? journeys : null;
  const { nameMap, idMap } = buildJourneyLookupMap(activeJourneys);

  for (let i = 0; i < travelSequence.length - 1; i++) {
    const fromStop = travelSequence[i];
    const toStop = travelSequence[i + 1];

    // Find transport linking these two using O(1) map lookup
    let matchedJourney = findMatchedJourneyInMap(fromStop, toStop, nameMap, idMap);

    let fromCoords = getCityCoords(fromStop.name);
    let toCoords = getCityCoords(toStop.name);
    if (!fromCoords && matchedJourney && matchedJourney.fromLat !== undefined && matchedJourney.fromLng !== undefined && Number.isFinite(Number(matchedJourney.fromLat)) && Number.isFinite(Number(matchedJourney.fromLng))) {
      fromCoords = { lat: Number(matchedJourney.fromLat), lng: Number(matchedJourney.fromLng) };
    }
    if (!toCoords && matchedJourney && matchedJourney.toLat !== undefined && matchedJourney.toLng !== undefined && Number.isFinite(Number(matchedJourney.toLat)) && Number.isFinite(Number(matchedJourney.toLng))) {
      toCoords = { lat: Number(matchedJourney.toLat), lng: Number(matchedJourney.toLng) };
    }

    if (fromCoords && toCoords) {
      if (i === 0) polylinePoints.push([fromCoords.lat, fromCoords.lng]);
      polylinePoints.push([toCoords.lat, toCoords.lng]);

      let lineColor = '#FF6B6B'; // default
      let dashArray = '10, 10';
      let weight = 3;

      if (matchedJourney) {
         const method = String(matchedJourney.transportType || '').toLowerCase();
         if (method === 'flight') {
            lineColor = '#3b82f6'; // blue
            dashArray = '8, 8';
         } else if (method === 'train') {
            lineColor = '#22c55e'; // green
            dashArray = null;
         } else if (method === 'bus' || method === 'coach') {
            lineColor = '#f97316'; // orange
            dashArray = null;
         } else if (method === 'car' || method === 'drive') {
            lineColor = '#64748b'; // slate
            dashArray = null;
         } else {
            lineColor = '#8b5cf6'; // purple fallback
            dashArray = '5, 5';
         }
      }

      const polyline = L.polyline([
        [fromCoords.lat, fromCoords.lng],
        [toCoords.lat, toCoords.lng]
      ], {
        color: lineColor,
        weight: weight,
        dashArray: dashArray,
        opacity: 0.8
      }).addTo(mainMap);

      let popupHtml = '<div style="font-family: inherit; padding: 2px;">';
      if (matchedJourney) {
         const method = matchedJourney.transportType || 'Transport';
         const mCap = method.charAt(0).toUpperCase() + method.slice(1);
         popupHtml += '<strong>' + mCap + '</strong> from ' + fromStop.name + ' to ' + toStop.name;
         if (matchedJourney.provider) popupHtml += '<br><span style="color:#666;">' + matchedJourney.provider + '</span>';
         if (matchedJourney.departureTime || matchedJourney.arrivalTime) {
           popupHtml += '<br><span style="color:#666; font-size:0.9em;">';
           if (matchedJourney.departureTime) popupHtml += 'Dep: ' + matchedJourney.departureTime + ' ';
           if (matchedJourney.arrivalTime) popupHtml += 'Arr: ' + matchedJourney.arrivalTime;
           popupHtml += '</span>';
         }
      } else {
         popupHtml += '<strong>' + fromStop.name + ' &rarr; ' + toStop.name + '</strong><br><span style="color:#666;">No linked transport</span>';
      }
      popupHtml += '</div>';

      polyline.bindPopup(popupHtml);

      polyline.on('mouseover', function(e) {
        this.setStyle({ weight: 5, opacity: 1 });
      });
      polyline.on('mouseout', function(e) {
        this.setStyle({ weight: weight, opacity: 0.8 });
      });

      mapPolylines.push(polyline);
    }
  }

  return polylinePoints;
}

/**
 * Renders destination markers on the Leaflet map.
 */
function drawMapMarkers(destinations) {
  destinations.forEach(d => {
    const isTransit = d.isTransit;
    const isHome = d.isHome;
    const firstIndex = d.index;
    const markerContent = isHome ? '🏠' : `<span>${firstIndex}</span>`;

    const icon = L.divIcon({
      className: `numbered-map-marker ${isTransit ? 'is-transit-marker' : ''} ${isHome ? 'is-home-marker' : ''}`,
      html: `<div class="marker-dot" style="background-color: ${isTransit ? '#95a5a6' : d.color}; border-style: ${isTransit ? 'dashed' : 'solid'}; font-size: ${isHome ? '13px' : 'inherit'};">${markerContent}</div>`,
      iconSize: [30, 30],
      iconAnchor: [15, 15]
    });

    const marker = L.marker([d.lat, d.lng], { icon: icon }).addTo(mainMap);

    let popupText = `<b>${firstIndex}. ${d.name}</b>`;
    if (isHome) popupText += ' <span style="font-size:0.8rem; color:#27AE60; font-weight:600;">(🏠 Home)</span>';
    if (isTransit) popupText += ' <span style="font-size:0.8rem; color:#666;">(Transit)</span>';
    if (Array.isArray(d.visitIndexes) && d.visitIndexes.length > 1) {
      popupText += `<br><span style="font-size:0.8rem; color:#666;">Route visits: ${d.visitIndexes.join(', ')}</span>`;
    }
    marker.bindPopup(popupText);

    mapMarkers.push({ id: d.id, name: d.name, marker: marker });
  });
}

/**
 * Adjusts the map view or bounds based on active filter or polyline bounds.
 */
/**
 * Adjusts the map view or bounds based on active filter or polyline bounds.
 */
function adjustMapView(polylinePoints, destinations = []) {
  if (!mainMap) return;

  if (window.currentCityFilter && window.currentCityFilter !== 'all') {
    focusCityOnMap(window.currentCityFilter);
  } else if (polylinePoints.length > 1 && mapPolylines.length > 0) {
    mainMap.fitBounds(L.polyline(polylinePoints).getBounds(), { padding: [50, 50], animate: false });
  } else if (polylinePoints.length === 1) {
    mainMap.setView(polylinePoints[0], 10, { animate: false });
  } else if (destinations && destinations.length === 1) {
    mainMap.setView([destinations[0].lat, destinations[0].lng], 10, { animate: false });
  } else if (destinations && destinations.length > 1) {
    mainMap.fitBounds(L.latLngBounds(destinations.map(d => [d.lat, d.lng])), { padding: [50, 50], animate: false });
  } else if (mapMarkers.length === 1) {
    mainMap.setView(mapMarkers[0].marker.getLatLng(), 10, { animate: false });
  } else if (mapMarkers.length > 1) {
    mainMap.fitBounds(L.latLngBounds(mapMarkers.map(m => m.marker.getLatLng())), { padding: [50, 50], animate: false });
  } else {
    mainMap.setView([20, 0], 2, { animate: false });
  }
}

function buildJourneyMap() {
  const container = document.getElementById('journey-map-view');
  if (!container) return;

  if (window.mapBuildTimeout) clearTimeout(window.mapBuildTimeout);

  window.mapBuildTimeout = setTimeout(() => {
    // Abort if the user clicked away before the map could build
    if (!document.getElementById('tab-map').classList.contains('active')) return;

    if (mapResizeObserver) {
      mapResizeObserver.disconnect();
      mapResizeObserver = null;
    }

    if (mainMap) {
      mainMap.remove();
      mainMap = null;
    }

    if (typeof window === 'undefined' || typeof L === 'undefined') {
      container.innerHTML = '<div class="flex items-center justify-center h-full text-slate-500 text-sm p-4 text-center">🗺️ Map tiles are unavailable while offline. Route and itinerary details remain available in other tabs.</div>';
      return;
    }

    // Clear placeholder and recreate fresh map
    container.innerHTML = '';
    container.classList.remove('map-placeholder');

    const isMobileMap = typeof isMobileViewport === 'function' ? isMobileViewport() : (typeof window !== 'undefined' && window.innerWidth <= 768);
    const containerHeight = Math.max(container.clientHeight || (isMobileMap ? 560 : 420), 256);
    const minFillZoom = isMobileMap
      ? Math.max(1, Math.ceil(Math.log2(containerHeight / 256) * 4) / 4)
      : 1;
    mainMap = L.map(container, {
      trackResize: true,
      zoomSnap: isMobileMap ? 0.25 : 1,
      minZoom: minFillZoom,
      maxBounds: [[-85, -360], [85, 360]],
      maxBoundsViscosity: 1.0
    }).setView([20, 0], Math.max(2, minFillZoom));

    const isDarkMode = document.documentElement.getAttribute('data-theme') === 'dark';
    const tileUrl = isDarkMode
      ? 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}'
      : 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}';

    const tileAttribution = isDarkMode
      ? 'Tiles &copy; Esri &mdash; Esri, DeLorme, NAVTEQ'
      : 'Tiles &copy; Esri &mdash; Source: Esri, DeLorme, NAVTEQ, USGS, Intermap, iPC, NRCAN, Esri Japan, METI, Esri China (Hong Kong), Esri (Thailand), TomTom';

    L.tileLayer(tileUrl, {
      attribution: tileAttribution,
      maxZoom: 19
    }).addTo(mainMap);

    if (window.ResizeObserver) {
      mapResizeObserver = new ResizeObserver(() => {
        if (mainMap) mainMap.invalidateSize({ pan: false });
      });
      mapResizeObserver.observe(container);
    }

    mapMarkers = [];
    mapPolylines = [];

    const pathStops = collectPathStops();
    const travelSequence = buildTravelSequence(pathStops);
    const { destinations, unmatchedCities } = buildMapDestinations(travelSequence);

    if (unmatchedCities && unmatchedCities.length > 0 && typeof autoResolveMissingTripCities === 'function') {
      setTimeout(() => { autoResolveMissingTripCities(); }, 50);
    }

    if (destinations.length === 0) {
      if (unmatchedCities && unmatchedCities.length > 0) {
        container.innerHTML = '<div style="padding:2rem; text-align:center;">Locating trip cities on map... Please wait a moment.</div>';
      } else {
        container.innerHTML = '<div style="padding:2rem; text-align:center;">No recognized cities found in your trip. Try adding major city names to trip legs.</div>';
      }
      return;
    }

    const polylinePoints = drawMapPolylines(travelSequence);
    drawMapMarkers(destinations);

    updateMapLegend(destinations);
    updateMapStats(destinations, unmatchedCities);
    renderMobileMapOverlayControls(container.parentElement || container, mainMap, destinations);

    if (mainMap) {
      setTimeout(() => {
        if (!mainMap) return;
        mainMap.invalidateSize({ pan: false });
        adjustMapView(polylinePoints, destinations);
      }, 50);
    }
  }, 400);
}

function renderMobileMapOverlayControls(hostContainer, mapInstance, destinations = []) {
  if (typeof document === 'undefined' || !hostContainer) return;
  const existingRail = hostContainer.querySelector('.mobile-map-filter-rail');
  if (existingRail) existingRail.remove();
  const existingStrip = hostContainer.querySelector('.mobile-map-card-strip');
  if (existingStrip) existingStrip.remove();

  const isMobile = typeof isMobileViewport === 'function' ? isMobileViewport() : (typeof window !== 'undefined' && window.innerWidth <= 768);
  if (!isMobile) return;

  const safeText = val => (typeof escapeHtmlText === 'function' ? escapeHtmlText(String(val ?? '')) : String(val ?? '').replace(/[&<>"']/g, ''));

  const strip = document.createElement('div');
  strip.className = 'mobile-map-card-strip hide-scrollbar';
  if (!Array.isArray(destinations) || destinations.length === 0) {
    strip.innerHTML = `
      <div class="mobile-map-stop-card mobile-map-stop-card-empty">
        <span class="mobile-map-stop-title">No pinned stops in this trip yet</span>
      </div>
    `;
  } else {
    strip.innerHTML = destinations.map((dest, idx) => {
      const label = safeText(dest.name || `Stop ${idx + 1}`);
      const id = safeText(dest.id || dest.name || idx);
      const country = safeText(dest.country || '');
      const colour = safeText(dest.colour || dest.color || '#14b8a6');
      return `
        <button type="button" class="mobile-map-stop-card${idx === 0 ? ' active' : ''}" data-map-stop-idx="${idx}" data-map-city="${id}">
          <span class="mobile-map-stop-badge" style="background:${colour};">${idx + 1}</span>
          <span class="mobile-map-stop-body">
            <span class="mobile-map-stop-title">${label}</span>
            <span class="mobile-map-stop-meta">${country || 'Trip destination'}</span>
          </span>
        </button>
      `;
    }).join('');
  }

  const mapViewEl = hostContainer.querySelector('#journey-map-view') || hostContainer;
  if (mapViewEl && mapViewEl.parentElement) {
    mapViewEl.insertAdjacentElement('afterend', strip);
  } else {
    hostContainer.appendChild(strip);
  }

  const activateStopIndex = (idx, fly = true) => {
    const cards = Array.from(strip.querySelectorAll('.mobile-map-stop-card[data-map-stop-idx]'));
    cards.forEach((c, i) => c.classList.toggle('active', i === idx));
    const dest = destinations[idx];
    if (dest && typeof highlightCityNavByCityId === 'function') {
      highlightCityNavByCityId(dest.id || dest.name);
    }
    if (fly && dest && mapInstance && Number.isFinite(dest.lat) && Number.isFinite(dest.lng)) {
      if (typeof mapInstance.flyTo === 'function') {
        mapInstance.flyTo([dest.lat, dest.lng], 11, { duration: 0.45 });
      } else if (typeof mapInstance.setView === 'function') {
        mapInstance.setView([dest.lat, dest.lng], 11);
      }
      focusCityOnMap(dest.id || dest.name, { skipFly: true });
    }
  };

  strip.querySelectorAll('.mobile-map-stop-card[data-map-stop-idx]').forEach(card => {
    card.addEventListener('click', () => {
      const idx = Number(card.dataset.mapStopIdx || 0);
      activateStopIndex(idx, true);
    });
  });

  if (Array.isArray(mapMarkers)) {
    mapMarkers.forEach((entry, idx) => {
      if (entry && entry.marker && typeof entry.marker.on === 'function') {
        entry.marker.on('click', () => {
          activateStopIndex(idx, false);
          const targetCard = strip.querySelector(`.mobile-map-stop-card[data-map-stop-idx="${idx}"]`);
          if (targetCard && typeof targetCard.scrollIntoView === 'function') {
            targetCard.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
          }
        });
      }
    });
  }
}
if (typeof window !== 'undefined') {
  window.renderMobileMapOverlayControls = renderMobileMapOverlayControls;
}

function resetMapViewToAll() {
  if (!mainMap || !Array.isArray(mapMarkers) || !mapMarkers.length) return;
  if (typeof L !== 'undefined' && mapMarkers.length > 1) {
    const latLngs = mapMarkers.map(m => m.marker?.getLatLng?.()).filter(Boolean);
    if (latLngs.length > 1) {
      mainMap.fitBounds(L.latLngBounds(latLngs), { padding: [40, 40] });
    }
  }
}

function focusCityOnMap(cityId, opts = {}) {
  if (!mainMap || !mapMarkers.length) return;
  const cityName = typeof getCityNameById === 'function' ? String(getCityNameById(cityId) || '').trim() : '';
  const needle = cityName.toLowerCase();

  const entryIdx = mapMarkers.findIndex(m => {
    if (m.id === cityId || m.name === cityId) return true;
    const mName = String(m.name || '').toLowerCase();
    return needle && (mName === needle || mName.includes(needle) || needle.includes(mName));
  });
  const entry = entryIdx >= 0 ? mapMarkers[entryIdx] : null;
  if (entry && entry.marker) {
    if (!opts.skipFly) {
      if (typeof mainMap.flyTo === 'function') {
        mainMap.flyTo(entry.marker.getLatLng(), 11, { duration: 0.45 });
      } else {
        mainMap.setView(entry.marker.getLatLng(), 12);
      }
    }
    entry.marker.openPopup();
    if (typeof document !== 'undefined') {
      const strip = document.querySelector('#tab-map .mobile-map-card-strip');
      if (strip) {
        const cards = Array.from(strip.querySelectorAll('.mobile-map-stop-card[data-map-stop-idx]'));
        cards.forEach((c, i) => c.classList.toggle('active', i === entryIdx));
        const targetCard = cards[entryIdx];
        if (targetCard && typeof targetCard.scrollIntoView === 'function') {
          targetCard.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
        }
      }
    }
  }
}
if (typeof window !== 'undefined') {
  window.resetMapViewToAll = resetMapViewToAll;
  window.focusCityOnMap = focusCityOnMap;
}

function highlightCityOnMap(cityId) {
  if (!mapMarkers.length) return;
  const entry = mapMarkers.find(m => m.id === cityId || m.name === cityId);
  if (entry && entry.marker) {
    const el = entry.marker.getElement();
    if (el) el.classList.add('marker-flared');
  }
}

function unhighlightCityOnMap(cityId) {
  if (!mapMarkers.length) return;
  const entry = mapMarkers.find(m => m.id === cityId || m.name === cityId);
  if (entry && entry.marker) {
    const el = entry.marker.getElement();
    if (el) el.classList.remove('marker-flared');
  }
}

function updateMapLegend(destinations) {
  const legend = document.getElementById('map-legend-container');
  if (!legend) return;
  
  if (!Array.isArray(destinations) || destinations.length === 0) {
    legend.innerHTML = '<div class="text-slate-400 text-xs">No cities mapped yet.</div>';
    return;
  }

  const safeText = val => (typeof escapeHtmlText === 'function' ? escapeHtmlText(String(val ?? '')) : String(val ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;'));

  legend.innerHTML = destinations.map(d => {
    const homeTag = d.isHome ? ' <span style="font-size:0.75rem; color:#27AE60; font-weight:600;">🏠</span>' : '';
    const safeId = safeText(d.id || d.name || '');
    const safeName = safeText(d.name || '');
    const safeColor = safeText(d.color || d.colour || '#3498DB');
    return `
      <div class="legend-item" data-legend-city-id="${safeId}">
        <span class="legend-item-index" style="background:${safeColor};">${d.isHome ? '🏠' : d.index}</span>
        <span class="legend-item-name">${safeName}${homeTag}</span>
      </div>
    `;
  }).join('');

  legend.querySelectorAll('.legend-item[data-legend-city-id]').forEach(item => {
    const cityId = item.dataset.legendCityId;
    item.addEventListener('click', () => {
      if (typeof focusCityOnMap === 'function') focusCityOnMap(cityId);
    });
    item.addEventListener('mouseenter', () => {
      if (typeof highlightCityOnMap === 'function') highlightCityOnMap(cityId);
    });
    item.addEventListener('mouseleave', () => {
      if (typeof unhighlightCityOnMap === 'function') unhighlightCityOnMap(cityId);
    });
  });
}

function updateMapStats(destinations, unmatchedCities) {
  const stats = document.getElementById('journey-stats');
  if (!stats) return;

  const safeText = val => (typeof escapeHtmlText === 'function' ? escapeHtmlText(String(val ?? '')) : String(val ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;'));
  
  const destCount = Array.isArray(destinations) ? destinations.length : 0;
  const legCount = (typeof appData !== 'undefined' && Array.isArray(appData)) ? appData.length : 0;

  let html = `
    <div class="map-stats-grid">
      <div class="map-stat-card">
        <div class="map-stat-value">${destCount}</div>
        <div class="map-stat-label">Mapped Cities</div>
      </div>
      <div class="map-stat-card">
        <div class="map-stat-value">${legCount}</div>
        <div class="map-stat-label">Trip Legs</div>
      </div>
    </div>
  `;

  if (Array.isArray(unmatchedCities) && unmatchedCities.length > 0) {
    const safeUnmatched = unmatchedCities.map(c => safeText(c)).join(', ');
    html += `
      <div class="map-unmatched">
        <strong>Unmapped:</strong> ${safeUnmatched}
      </div>
    `;
  }
  
  stats.innerHTML = html;
}

function openAllInGoogleMaps() {
  const cities = [];
  appData.forEach(leg => {
    const fromCity = leg.days[0]?.from;
    const toCity = leg.days[leg.days.length - 1]?.to;
    if (fromCity && !cities.includes(fromCity)) cities.push(fromCity);
    if (toCity && !cities.includes(toCity)) cities.push(toCity);
  });

  if (cities.length === 0) return;

  let url = "https://www.google.com/maps/dir/";
  cities.forEach(c => url += encodeURIComponent(c) + "/");
  window.open(url, '_blank');
}

function updateMapTiles() {
  const isDarkMode = document.documentElement.getAttribute('data-theme') === 'dark';
  const tileUrl = isDarkMode
    ? 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}'
    : 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}';

  const tileAttribution = isDarkMode
    ? 'Tiles &copy; Esri &mdash; Esri, DeLorme, NAVTEQ'
    : 'Tiles &copy; Esri &mdash; Source: Esri, DeLorme, NAVTEQ, USGS, Intermap, iPC, NRCAN, Esri Japan, METI, Esri China (Hong Kong), Esri (Thailand), TomTom';

  if (mainMap) {
    mainMap.eachLayer(layer => {
      if (layer._url) mainMap.removeLayer(layer);
    });
    L.tileLayer(tileUrl, { attribution: tileAttribution, maxZoom: 19 }).addTo(mainMap);
  }

  if (desktopSplitMap) {
    desktopSplitMap.eachLayer(layer => {
      if (layer._url) desktopSplitMap.removeLayer(layer);
    });
    L.tileLayer(tileUrl, { attribution: tileAttribution, maxZoom: 19 }).addTo(desktopSplitMap);
  }
}

// Desktop Split-Pane Map (Milestone 6 / Issues #286, #299)
let desktopSplitMap = null;
let splitMapMarkers = [];
let splitMapPolylines = [];

function buildDesktopSplitMap() {
  if (typeof window === 'undefined' || typeof L === 'undefined') return;
  const container = document.getElementById('desktop-split-map-view');
  if (!container) return;

  const shell = document.getElementById('desktopSplitShell');
  if (shell && shell.classList.contains('is-full-itinerary')) return;
  if (window.innerWidth < 1024) return;

  if (desktopSplitMapResizeObserver) {
    desktopSplitMapResizeObserver.disconnect();
    desktopSplitMapResizeObserver = null;
  }

  if (desktopSplitMap) {
    try {
      desktopSplitMap.remove();
    } catch (e) {}
    desktopSplitMap = null;
  }

  container.innerHTML = '';
  splitMapMarkers = [];
  splitMapPolylines = [];

  try {
    desktopSplitMap = L.map(container, { trackResize: true, zoomControl: true }).setView([20, 0], 2);
  } catch (err) {
    console.warn('Failed to initialize desktop split map:', err);
    return;
  }

  const isDarkMode = document.documentElement.getAttribute('data-theme') === 'dark';
  const tileUrl = isDarkMode
    ? 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}'
    : 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}';

  const tileAttribution = isDarkMode
    ? 'Tiles &copy; Esri &mdash; Esri, DeLorme, NAVTEQ'
    : 'Tiles &copy; Esri &mdash; Source: Esri, DeLorme, NAVTEQ, USGS, Intermap, iPC, NRCAN, Esri Japan, METI, Esri China (Hong Kong), Esri (Thailand), TomTom';

  L.tileLayer(tileUrl, {
    attribution: tileAttribution,
    maxZoom: 19
  }).addTo(desktopSplitMap);

  if (window.ResizeObserver) {
    desktopSplitMapResizeObserver = new ResizeObserver(() => {
      if (desktopSplitMap) desktopSplitMap.invalidateSize({ pan: false });
    });
    desktopSplitMapResizeObserver.observe(container);
  }

  const pathStops = collectPathStops();
  const travelSequence = buildTravelSequence(pathStops);
  const { destinations } = buildMapDestinations(travelSequence);

  if (destinations.length === 0) {
    container.innerHTML = '<div class="p-4 text-xs text-center text-slate-500">No destinations mapped yet.</div>';
    return;
  }

  // Draw Polylines on split map
  const polylinePoints = [];
  const activeJourneys = (typeof journeys !== 'undefined' && Array.isArray(journeys)) ? journeys : null;
  const { nameMap, idMap } = buildJourneyLookupMap(activeJourneys);

  for (let i = 0; i < travelSequence.length - 1; i++) {
    const fromStop = travelSequence[i];
    const toStop = travelSequence[i + 1];

    let matchedJourney = findMatchedJourneyInMap(fromStop, toStop, nameMap, idMap);

    let fromCoords = getCityCoords(fromStop.name);
    let toCoords = getCityCoords(toStop.name);
    if (!fromCoords && matchedJourney && matchedJourney.fromLat !== undefined && matchedJourney.fromLng !== undefined && Number.isFinite(Number(matchedJourney.fromLat)) && Number.isFinite(Number(matchedJourney.fromLng))) {
      fromCoords = { lat: Number(matchedJourney.fromLat), lng: Number(matchedJourney.fromLng) };
    }
    if (!toCoords && matchedJourney && matchedJourney.toLat !== undefined && matchedJourney.toLng !== undefined && Number.isFinite(Number(matchedJourney.toLat)) && Number.isFinite(Number(matchedJourney.toLng))) {
      toCoords = { lat: Number(matchedJourney.toLat), lng: Number(matchedJourney.toLng) };
    }

    if (fromCoords && toCoords) {
      if (i === 0) polylinePoints.push([fromCoords.lat, fromCoords.lng]);
      polylinePoints.push([toCoords.lat, toCoords.lng]);

      let lineColor = '#0f766e';
      let dashArray = '8, 8';
      let weight = 3;

      if (matchedJourney) {
        const method = String(matchedJourney.transportType || '').toLowerCase();
        if (method === 'flight') {
          lineColor = '#3b82f6';
          dashArray = '6, 6';
        } else if (method === 'train') {
          lineColor = '#16a34a';
          dashArray = null;
        } else if (method === 'bus') {
          lineColor = '#ea580c';
          dashArray = null;
        } else {
          lineColor = '#64748b';
          dashArray = null;
        }
      }

      const polyline = L.polyline([
        [fromCoords.lat, fromCoords.lng],
        [toCoords.lat, toCoords.lng]
      ], {
        color: lineColor,
        weight: weight,
        dashArray: dashArray,
        opacity: 0.8
      }).addTo(desktopSplitMap);

      splitMapPolylines.push(polyline);
    }
  }

  // Draw Markers on split map
  destinations.forEach(d => {
    const isTransit = d.isTransit;
    const firstIndex = d.index;

    const icon = L.divIcon({
      className: `numbered-map-marker ${isTransit ? 'is-transit-marker' : ''}`,
      html: `<div class="marker-dot" style="background-color: ${isTransit ? '#95a5a6' : d.color}; border-style: ${isTransit ? 'dashed' : 'solid'};"><span>${firstIndex}</span></div>`,
      iconSize: [28, 28],
      iconAnchor: [14, 14]
    });

    const marker = L.marker([d.lat, d.lng], { icon: icon }).addTo(desktopSplitMap);
    let popupText = `<b>${firstIndex}. ${d.name}</b>`;
    if (marker && typeof marker.bindPopup === 'function') {
      marker.bindPopup(popupText);
    }

    if (marker && typeof marker.on === 'function') {
      marker.on('click', () => {
        focusCityInItineraryList(d.name);
        if (typeof renderSplitDrawerContent === 'function') {
          renderSplitDrawerContent({
            type: 'city',
            title: d.name,
            location: d.name,
            color: d.color,
            index: d.index,
            isTransit: d.isTransit
          });
        }
      });
    }

    splitMapMarkers.push({ id: d.id, name: d.name, marker: marker, lat: d.lat, lng: d.lng });
  });

  setTimeout(() => {
    if (!desktopSplitMap) return;
    desktopSplitMap.invalidateSize(false);
    if (polylinePoints.length > 1) {
      desktopSplitMap.fitBounds(L.polyline(polylinePoints).getBounds(), { padding: [30, 30], animate: false });
    } else if (polylinePoints.length === 1) {
      desktopSplitMap.setView(polylinePoints[0], 10, { animate: false });
    } else if (destinations.length === 1) {
      desktopSplitMap.setView([destinations[0].lat, destinations[0].lng], 10, { animate: false });
    } else if (destinations.length > 1) {
      desktopSplitMap.fitBounds(L.latLngBounds(destinations.map(d => [d.lat, d.lng])), { padding: [30, 30], animate: false });
    } else {
      desktopSplitMap.setView([20, 0], 2, { animate: false });
    }
  }, 100);
}

function focusStopOnSplitMap(targetLocation, itemData = null) {
  if (!desktopSplitMap || splitMapMarkers.length === 0) return;
  if (!targetLocation && itemData && itemData.location) targetLocation = itemData.location;

  const title = String((itemData && (itemData.title || itemData.name || itemData.text)) || '').toLowerCase().trim();
  const cleanTarget = String(targetLocation || '')
    .replace(/^[📍🗺️✈️🏨🏠🇯🇵🇫🇷🇮🇹🇬🇧🇺🇸🇦🇺]+\s*/, '')
    .toLowerCase()
    .trim();

  // 1. Try finding marker in splitMapMarkers
  let entry = splitMapMarkers.find(m => {
    if (itemData && itemData.activityId && m.id === `act-${itemData.activityId}`) return true;
    if (itemData && itemData.id && m.id === itemData.id) return true;
    const cleanName = String(m.name || '').toLowerCase().trim();
    if (title && (cleanName.includes(title) || title.includes(cleanName))) return true;
    if (cleanTarget && (cleanName.includes(cleanTarget) || cleanTarget.includes(cleanName))) return true;
    return false;
  });

  let coords = null;
  if (entry) {
    coords = typeof entry.marker.getLatLng === 'function' ? entry.marker.getLatLng() : { lat: entry.lat, lng: entry.lng };
  } else if (itemData && itemData.lat !== undefined && itemData.lng !== undefined && itemData.lat !== null && itemData.lat !== '' && Number.isFinite(Number(itemData.lat)) && Number.isFinite(Number(itemData.lng))) {
    coords = { lat: Number(itemData.lat), lng: Number(itemData.lng) };
  } else if (cleanTarget) {
    coords = getCityCoords(cleanTarget);
  }

  if (coords) {
    const zoomLevel = entry && entry.id && (entry.id.startsWith('day-') || entry.id === 'city-center') ? 13 : 15;
    if (typeof desktopSplitMap.flyTo === 'function') {
      desktopSplitMap.flyTo([coords.lat, coords.lng], zoomLevel, { duration: 0.5 });
    } else if (typeof desktopSplitMap.setView === 'function') {
      desktopSplitMap.setView([coords.lat, coords.lng], zoomLevel);
    }

    if (entry && entry.marker) {
      if (typeof entry.marker.openPopup === 'function') entry.marker.openPopup();
      if (typeof entry.marker.getElement === 'function') {
        const el = entry.marker.getElement();
        if (el) {
          el.classList.add('marker-flared');
          setTimeout(() => el.classList.remove('marker-flared'), 2200);
        }
      }
    }
  }
}

function clearSplitMapLayers() {
  if (!desktopSplitMap) return;
  if (Array.isArray(splitMapMarkers)) {
    splitMapMarkers.forEach(m => {
      try {
        if (m && m.marker && typeof desktopSplitMap.removeLayer === 'function') {
          desktopSplitMap.removeLayer(m.marker);
        }
      } catch (e) {}
    });
  }
  splitMapMarkers = [];

  if (Array.isArray(splitMapPolylines)) {
    splitMapPolylines.forEach(p => {
      try {
        if (p && typeof desktopSplitMap.removeLayer === 'function') {
          desktopSplitMap.removeLayer(p);
        }
      } catch (e) {}
    });
  }
  splitMapPolylines = [];
}

function getDeterministicActivityCoords(baseCoords, act, index, total) {
  if (act && act.lat !== undefined && act.lng !== undefined && act.lat !== null && act.lng !== null && act.lat !== '' && act.lng !== '' && Number.isFinite(Number(act.lat)) && Number.isFinite(Number(act.lng)) && !(Number(act.lat) === 0 && Number(act.lng) === 0)) {
    return { lat: Number(act.lat), lng: Number(act.lng) };
  }
  let actLoc = String((act && act.location) || '').trim();
  if (!actLoc && act) {
    const titleText = String(act.title || act.text || '').trim();
    const venueMatch = titleText.match(/\b(?:at|near)\s+([A-Z0-9][A-Za-z0-9\s'&.-]+)$/i);
    if (venueMatch && venueMatch[1]) {
      const candidate = venueMatch[1].trim();
      if (!/^(the\s+local|a\s+local|the\s+area|local\s+area)\b/i.test(candidate)) {
        actLoc = candidate;
      }
    }
  }
  if (actLoc) {
    const direct = getCityCoords(actLoc);
    if (direct) {
      if (!baseCoords) return direct;
      const dLat = Math.abs(direct.lat - baseCoords.lat);
      const dLng = Math.abs(direct.lng - baseCoords.lng);
      if (dLat < 1.2 && dLng < 1.5) return direct;
    }
  }
  if (!baseCoords) return null;
  if (actLoc && typeof ALL_CITIES !== 'undefined') {
    const words = actLoc.split(/[\s,/·-]+/).filter(w => w.length > 2);
    for (const w of words) {
      const match = getCityCoords(w);
      if (match) {
        const dLat = Math.abs(match.lat - baseCoords.lat);
        const dLng = Math.abs(match.lng - baseCoords.lng);
        if (dLat < 1.2 && dLng < 1.5) return match;
      }
    }
  }

  // Deterministically distribute around the base city coordinates in an urban radius (800m - 2.4km)
  const count = Math.max(1, total || 1);
  const angle = (index / count) * 2 * Math.PI + 0.35;
  const str = String((act && (act.title || act.text || act.name)) || index);
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = (hash + str.charCodeAt(i) * (i + 1)) % 100;
  }
  const jitter = 0.007 + (hash / 100) * 0.015;
  const latCos = Math.max(0.2, Math.cos(baseCoords.lat * Math.PI / 180));
  return {
    lat: baseCoords.lat + jitter * Math.sin(angle),
    lng: baseCoords.lng + (jitter * Math.cos(angle)) / latCos
  };
}

function renderDesktopSplitDayMap(dayData, options = {}) {
  if (typeof window === 'undefined' || window.innerWidth < 1024) return;
  if (!dayData) return;

  const container = document.getElementById('desktop-split-map-view');
  if (!container) return;

  if (!desktopSplitMap) {
    buildDesktopSplitMap();
  }
  if (!desktopSplitMap) return;

  // Invalidate size so Leaflet takes full vertical height
  if (typeof desktopSplitMap.invalidateSize === 'function') {
    desktopSplitMap.invalidateSize();
    setTimeout(() => {
      if (desktopSplitMap && typeof desktopSplitMap.invalidateSize === 'function') {
        desktopSplitMap.invalidateSize();
      }
    }, 60);
  }

  clearSplitMapLayers();

  const fromCity = String(dayData.from || '').trim();
  const toCity = String(dayData.to || dayData.from || '').trim();
  const cleanFrom = fromCity.replace(/^[\u{1F1E6}-\u{1F1FF}]{2}|^[📍🗺️✈️🏨🏠\s]+/u, '').replace(/\s*\(\d+\)$/, '').trim();
  const cleanTo = toCity.replace(/^[\u{1F1E6}-\u{1F1FF}]{2}|^[📍🗺️✈️🏨🏠\s]+/u, '').replace(/\s*\(\d+\)$/, '').trim();
  const isTravelDay = cleanFrom.toLowerCase() !== cleanTo.toLowerCase() && cleanFrom.length > 0 && cleanTo.length > 0;
  const legColour = (dayData.leg && dayData.leg.colour) || '#0f766e';
  const dayNumLabel = dayData.dayNumber ? `Day ${dayData.dayNumber}` : '';

  const activities = Array.isArray(dayData.activities) ? dayData.activities : [];
  const stays = Array.isArray(dayData.stays) ? dayData.stays : [];
  const totalStops = (isTravelDay ? 2 : 1) + stays.length + activities.length;

  // Update Split Map Header Title
  const headingEl = document.getElementById('splitMapHeading');
  if (headingEl) {
    const stopsSuffix = totalStops > 1 ? ` · ${totalStops} stops` : '';
    if (isTravelDay) {
      headingEl.textContent = `✈️ ${cleanFrom} → ${cleanTo}${dayNumLabel ? ' · ' + dayNumLabel : ''}${stopsSuffix}`;
    } else {
      headingEl.textContent = `📍 ${cleanTo || cleanFrom}${dayNumLabel ? ' · ' + dayNumLabel : ''}${stopsSuffix}`;
    }
  }

  // Update Split Map Header Google Maps multi-stop link
  const gBtn = document.getElementById('splitMapGoogleMapsBtn');
  if (gBtn) {
    if (dayData.mapRoute && dayData.mapRoute.url) {
      gBtn.href = dayData.mapRoute.url;
      gBtn.style.display = 'inline-flex';
    } else {
      gBtn.style.display = 'none';
    }
  }

  const points = [];

  const targetCity = cleanTo || cleanFrom || (dayData.leg && dayData.leg.label);
  const cityCoords = getCityCoords(targetCity);
  const dayJourneys = Array.isArray(dayData.journeys) ? dayData.journeys : [];
  const primaryJourney = dayJourneys[0] || null;
  const journeyFromCoords = primaryJourney && primaryJourney.fromLat !== undefined && primaryJourney.fromLng !== undefined && Number.isFinite(Number(primaryJourney.fromLat)) && Number.isFinite(Number(primaryJourney.fromLng))
    ? { lat: Number(primaryJourney.fromLat), lng: Number(primaryJourney.fromLng) }
    : null;
  const journeyToCoords = primaryJourney && primaryJourney.toLat !== undefined && primaryJourney.toLng !== undefined && Number.isFinite(Number(primaryJourney.toLat)) && Number.isFinite(Number(primaryJourney.toLng))
    ? { lat: Number(primaryJourney.toLat), lng: Number(primaryJourney.toLng) }
    : null;

  const fromCoords = isTravelDay ? (journeyFromCoords || getCityCoords(cleanFrom)) : null;
  const toCoords = isTravelDay ? (journeyToCoords || getCityCoords(cleanTo)) : (cityCoords || journeyToCoords);

  if (isTravelDay) {
    if (fromCoords && toCoords) {
      const fromIcon = L.divIcon({
        className: 'numbered-map-marker is-departure-marker',
        html: `<div class="marker-dot" style="background-color: ${legColour}; border: 2px solid white; box-shadow: 0 2px 8px rgba(0,0,0,0.3);"><span>🛫</span></div>`,
        iconSize: [32, 32],
        iconAnchor: [16, 16]
      });
      const fromMarker = L.marker([fromCoords.lat, fromCoords.lng], { icon: fromIcon }).addTo(desktopSplitMap);
      if (fromMarker && typeof fromMarker.bindPopup === 'function') {
        fromMarker.bindPopup(`<b>🛫 Departure: ${cleanFrom}</b><br><span style="font-size:0.75rem; color:#64748b;">${dayData.date || ''}</span>`);
      }
      splitMapMarkers.push({ id: 'day-from', name: cleanFrom, marker: fromMarker, lat: fromCoords.lat, lng: fromCoords.lng });
      points.push([fromCoords.lat, fromCoords.lng]);

      const toIcon = L.divIcon({
        className: 'numbered-map-marker is-arrival-marker',
        html: `<div class="marker-dot" style="background-color: #0f766e; border: 2px solid white; box-shadow: 0 2px 8px rgba(0,0,0,0.3);"><span>🛬</span></div>`,
        iconSize: [32, 32],
        iconAnchor: [16, 16]
      });
      const toMarker = L.marker([toCoords.lat, toCoords.lng], { icon: toIcon }).addTo(desktopSplitMap);
      if (toMarker && typeof toMarker.bindPopup === 'function') {
        toMarker.bindPopup(`<b>🛬 Destination: ${cleanTo}</b><br><span style="font-size:0.75rem; color:#64748b;">${dayData.date || ''}</span>`);
      }
      splitMapMarkers.push({ id: 'day-to', name: cleanTo, marker: toMarker, lat: toCoords.lat, lng: toCoords.lng });
      points.push([toCoords.lat, toCoords.lng]);

      const polyline = L.polyline([[fromCoords.lat, fromCoords.lng], [toCoords.lat, toCoords.lng]], {
        color: '#3b82f6',
        weight: 4,
        dashArray: '8, 8',
        opacity: 0.85
      }).addTo(desktopSplitMap);
      splitMapPolylines.push(polyline);
    } else if (toCoords || fromCoords) {
      const single = toCoords || fromCoords;
      const name = toCoords ? cleanTo : cleanFrom;
      const marker = L.marker([single.lat, single.lng]).addTo(desktopSplitMap);
      splitMapMarkers.push({ id: 'day-city', name: name, marker: marker, lat: single.lat, lng: single.lng });
      points.push([single.lat, single.lng]);
    }
  } else if (cityCoords) {
    const cityIcon = L.divIcon({
      className: 'numbered-map-marker is-city-center-marker',
      html: `<div class="marker-dot" style="background-color: ${legColour}; border: 2px solid white; box-shadow: 0 2px 8px rgba(0,0,0,0.3);"><span>📍</span></div>`,
      iconSize: [32, 32],
      iconAnchor: [16, 16]
    });
    const cityMarker = L.marker([cityCoords.lat, cityCoords.lng], { icon: cityIcon }).addTo(desktopSplitMap);
    if (cityMarker && typeof cityMarker.bindPopup === 'function') {
      cityMarker.bindPopup(`<b>📍 ${targetCity}</b><br><span style="font-size:0.75rem; color:#64748b;">${dayData.dayName || ''} ${dayData.date || ''}</span>`);
    }
    splitMapMarkers.push({ id: 'day-city', name: targetCity, marker: cityMarker, lat: cityCoords.lat, lng: cityCoords.lng });
    points.push([cityCoords.lat, cityCoords.lng]);
  }

  let baseCoords = toCoords || cityCoords || fromCoords;
  if (!baseCoords) {
    const stayWithCoords = stays.find(s => s && s.lat !== undefined && s.lng !== undefined && s.lat !== null && s.lat !== '' && Number.isFinite(Number(s.lat)) && Number.isFinite(Number(s.lng)));
    if (stayWithCoords) {
      baseCoords = { lat: Number(stayWithCoords.lat), lng: Number(stayWithCoords.lng) };
    } else {
      const actWithCoords = activities.find(a => a && a.lat !== undefined && a.lng !== undefined && a.lat !== null && a.lat !== '' && Number.isFinite(Number(a.lat)) && Number.isFinite(Number(a.lng)));
      if (actWithCoords) {
        baseCoords = { lat: Number(actWithCoords.lat), lng: Number(actWithCoords.lng) };
      }
    }
  }
  const stayCoordsList = [];
  const activityCoordsList = [];

  // Stays
  stays.forEach((stay, sIdx) => {
    const stayName = stay.name || stay.propertyName || 'Accommodation';
    const stayLoc = stay.location || stay.city || targetCity;
    let directStayCoords = null;
    if (stay && stay.lat !== undefined && stay.lng !== undefined && stay.lat !== null && stay.lat !== '' && stay.lng !== '' && Number.isFinite(Number(stay.lat)) && Number.isFinite(Number(stay.lng))) {
      directStayCoords = { lat: Number(stay.lat), lng: Number(stay.lng) };
    } else {
      directStayCoords = getCityCoords(stayLoc);
      if (directStayCoords && baseCoords) {
        const dLat = Math.abs(directStayCoords.lat - baseCoords.lat);
        const dLng = Math.abs(directStayCoords.lng - baseCoords.lng);
        if (dLat >= 1.2 || dLng >= 1.5) directStayCoords = null;
      }
    }
    const stayCoords = directStayCoords || (baseCoords ? {
      lat: baseCoords.lat + (sIdx === 0 ? 0.007 : -0.007),
      lng: baseCoords.lng + (sIdx === 0 ? 0.007 : -0.007)
    } : null);

    if (stayCoords) {
      stayCoordsList.push({ ...stayCoords, name: stayName, stay });
      const stayIcon = L.divIcon({
        className: 'numbered-map-marker is-stay-marker',
        html: `<div class="marker-dot" style="background-color: #be185d; border: 2px solid white; box-shadow: 0 2px 8px rgba(0,0,0,0.3);"><span>🏨</span></div>`,
        iconSize: [28, 28],
        iconAnchor: [14, 14]
      });
      const stayMarker = L.marker([stayCoords.lat, stayCoords.lng], { icon: stayIcon }).addTo(desktopSplitMap);
      if (stayMarker && typeof stayMarker.bindPopup === 'function') {
        stayMarker.bindPopup(`<b>🏨 ${stayName}</b><br><span style="font-size:0.75rem; color:#0f766e; font-weight:600;">🚩 Accommodation · Day Start & Return</span><br><span style="font-size:0.75rem;">${stay.bookingRef ? '#' + stay.bookingRef : (stay.location || '')}</span>`);
      }
      if (stayMarker && typeof stayMarker.on === 'function') {
        stayMarker.on('click', () => {
          if (typeof selectSplitPaneItem === 'function') {
            selectSplitPaneItem({
              title: stayName,
              type: 'stay',
              location: stay.location || stay.city || targetCity,
              bookingRef: stay.bookingRef || '',
              cost: stay.cost || '',
              notes: stay.notes || ''
            });
          }
        });
      }
      splitMapMarkers.push({ id: `stay-${sIdx}`, name: stayName, marker: stayMarker, lat: stayCoords.lat, lng: stayCoords.lng });
      points.push([stayCoords.lat, stayCoords.lng]);
    }
  });

  // Activities (reflect ALL activities!)
  activities.forEach((act, aIdx) => {
    const actTitle = act.title || act.text || 'Activity';
    const actLoc = act.location || '';
    const actCoords = getDeterministicActivityCoords(baseCoords, act, aIdx, activities.length);

    if (actCoords) {
      activityCoordsList.push({ ...actCoords, title: actTitle });
      const numLabel = aIdx + 1;
      const actIcon = L.divIcon({
        className: 'numbered-map-marker is-activity-marker',
        html: `<div class="marker-dot" style="background-color: #7c3aed; border: 2px solid white; box-shadow: 0 2px 8px rgba(0,0,0,0.3);"><span style="font-size: 11px; font-weight: 800; color: white;">${numLabel}</span></div>`,
        iconSize: [26, 26],
        iconAnchor: [13, 13]
      });
      const actMarker = L.marker([actCoords.lat, actCoords.lng], { icon: actIcon }).addTo(desktopSplitMap);
      if (actMarker && typeof actMarker.bindPopup === 'function') {
        const metaLine = [act.time || act.estTime, act.cost ? '$' + act.cost : ''].filter(Boolean).join(' · ');
        actMarker.bindPopup(`<b>🎯 ${numLabel}. ${actTitle}</b><br><span style="font-size:0.75rem; color:#64748b;">${actLoc || targetCity}</span>${metaLine ? `<br><span style="font-size:0.75rem;">${metaLine}</span>` : ''}`);
      }
      if (actMarker && typeof actMarker.on === 'function') {
        actMarker.on('click', () => {
          if (typeof selectSplitPaneItem === 'function') {
            selectSplitPaneItem({
              title: actTitle,
              type: 'activity',
              location: actLoc || targetCity,
              time: act.time || act.estTime || '',
              cost: act.cost || act.estCost || '',
              notes: act.notes || ''
            });
          }
        });
      }
      splitMapMarkers.push({ id: `act-${act.activityId || aIdx}`, name: actTitle, marker: actMarker, lat: actCoords.lat, lng: actCoords.lng });
      points.push([actCoords.lat, actCoords.lng]);
    }
  });

  // Construct connecting itinerary route (starts and finishes at accommodation where staying the night)
  const routePoints = [];

  if (isTravelDay) {
    if (fromCoords && toCoords) {
      routePoints.push([fromCoords.lat, fromCoords.lng]);
      if (stayCoordsList.length > 0) {
        routePoints.push([stayCoordsList[0].lat, stayCoordsList[0].lng]);
      }
      activityCoordsList.forEach(act => routePoints.push([act.lat, act.lng]));
      if (stayCoordsList.length > 0 && activityCoordsList.length > 0) {
        routePoints.push([stayCoordsList[0].lat, stayCoordsList[0].lng]);
      } else {
        routePoints.push([toCoords.lat, toCoords.lng]);
      }
    } else if (toCoords || fromCoords) {
      const single = toCoords || fromCoords;
      routePoints.push([single.lat, single.lng]);
      activityCoordsList.forEach(act => routePoints.push([act.lat, act.lng]));
    }
  } else {
    // In-town city day:
    const primaryStay = stayCoordsList[0] || null;
    const overnightStay = stayCoordsList.find(s => !s.stay || !s.stay.checkOut || (dayData.date && dayData.date < s.stay.checkOut)) || primaryStay;

    const hasOutbound = Array.isArray(dayData.journeys) && dayData.journeys.some(j => {
      const fromLoc = String(j.fromLocation || '').toLowerCase();
      const toLoc = String(j.toLocation || '').toLowerCase();
      const target = String(targetCity).toLowerCase();
      return fromLoc && toLoc && (fromLoc.includes(target) || target.includes(fromLoc)) && !toLoc.includes(target);
    });

    if (primaryStay) {
      // 1. Start at accommodation!
      routePoints.push([primaryStay.lat, primaryStay.lng]);

      // 2. Visit each scheduled activity in order
      activityCoordsList.forEach(act => routePoints.push([act.lat, act.lng]));

      // 3. Return to accommodation for the night (unless departing to another city tonight)!
      if (!hasOutbound && overnightStay && activityCoordsList.length > 0) {
        routePoints.push([overnightStay.lat, overnightStay.lng]);
      }
    } else if (cityCoords) {
      // Fallback if no specific hotel is entered yet
      routePoints.push([cityCoords.lat, cityCoords.lng]);
      activityCoordsList.forEach(act => routePoints.push([act.lat, act.lng]));
      if (!hasOutbound && activityCoordsList.length > 0) {
        routePoints.push([cityCoords.lat, cityCoords.lng]);
      }
    } else {
      activityCoordsList.forEach(act => routePoints.push([act.lat, act.lng]));
    }
  }

  // If there are multiple stops on this day route, draw the connecting route polyline
  if (!isTravelDay && routePoints.length > 1) {
    const dayPolyline = L.polyline(routePoints, {
      color: '#0d9488',
      weight: 3.5,
      dashArray: '6, 8',
      opacity: 0.85
    }).addTo(desktopSplitMap);
    splitMapPolylines.push(dayPolyline);
  }

  // Camera: zoom in tightly to the locations needed
  if (points.length === 0 && baseCoords) {
    points.push([baseCoords.lat, baseCoords.lng]);
  }

  if (isTravelDay && points.length > 1) {
    if (typeof desktopSplitMap.flyToBounds === 'function') {
      desktopSplitMap.flyToBounds(points, { padding: [50, 50], maxZoom: 13, duration: 0.5 });
    } else if (typeof desktopSplitMap.fitBounds === 'function') {
      desktopSplitMap.fitBounds(points, { padding: [50, 50], maxZoom: 13 });
    }
  } else if (points.length > 1) {
    if (typeof desktopSplitMap.flyToBounds === 'function') {
      desktopSplitMap.flyToBounds(points, { padding: [40, 40], maxZoom: 15, duration: 0.5 });
    } else if (typeof desktopSplitMap.fitBounds === 'function') {
      desktopSplitMap.fitBounds(points, { padding: [40, 40], maxZoom: 15 });
    }
  } else if (points.length === 1) {
    if (typeof desktopSplitMap.flyTo === 'function') {
      desktopSplitMap.flyTo(points[0], 14, { duration: 0.5 });
    } else if (typeof desktopSplitMap.setView === 'function') {
      desktopSplitMap.setView(points[0], 14);
    }
  }
}

function resetSplitMapView() {
  if (typeof window !== 'undefined') {
    window.__lastSplitDayKey = null;
  }
  buildDesktopSplitMap();
  const headingEl = document.getElementById('splitMapHeading');
  if (headingEl) {
    headingEl.textContent = 'Interactive Map · Full Route';
  }
  if (typeof clearSplitDrawer === 'function') {
    clearSplitDrawer();
  }
}

function focusCityInItineraryList(cityName) {
  if (!cityName) return;
  const cleanTarget = String(cityName).toLowerCase().trim();
  const legs = document.querySelectorAll('#itinerary .leg, #itinerary .compact-desktop-leg');
  for (const legEl of legs) {
    const text = (legEl.textContent || '').toLowerCase();
    if (text.includes(cleanTarget)) {
      legEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
      legEl.classList.add('split-active-item');
      setTimeout(() => legEl.classList.remove('split-active-item'), 2000);
      break;
    }
  }
}

// Watch for tab switch and theme changes
document.addEventListener('DOMContentLoaded', () => {
  const observer = new MutationObserver((mutations) => {
    mutations.forEach(mutation => {
      // Watch for theme changes
      if (mutation.type === 'attributes' && mutation.attributeName === 'data-theme') {
        updateMapTiles();
      }
    });
  });

  const mapTab = document.getElementById('tab-map');
  if (mapTab) {
    observer.observe(mapTab, { attributes: true, attributeFilter: ['class'] });
  }

  const itinTab = document.getElementById('tab-itinerary');
  if (itinTab) {
    observer.observe(itinTab, { attributes: true, attributeFilter: ['class'] });
  }

  // Watch for theme changes on html element
  const htmlEl = document.documentElement;
  if (htmlEl) {
    observer.observe(htmlEl, { attributes: true, attributeFilter: ['data-theme'] });
  }
});

window.buildJourneyMap = buildJourneyMap;
window.openAllInGoogleMaps = openAllInGoogleMaps;
window.buildDesktopSplitMap = buildDesktopSplitMap;
window.renderDesktopSplitDayMap = renderDesktopSplitDayMap;
window.clearSplitMapLayers = clearSplitMapLayers;
window.focusStopOnSplitMap = focusStopOnSplitMap;
window.resetSplitMapView = resetSplitMapView;
window.getDeterministicActivityCoords = getDeterministicActivityCoords;


