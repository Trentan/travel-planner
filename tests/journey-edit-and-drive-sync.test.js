const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');
const transportJs = fs.readFileSync(path.join(ROOT, 'js/transport.js'), 'utf8');
const dataJs = fs.readFileSync(path.join(ROOT, 'js/data.js'), 'utf8');
const cloudJs = fs.readFileSync(path.join(ROOT, 'js/cloud-storage.js'), 'utf8');

function createSelectMock() {
  const el = {
    tagName: 'SELECT',
    options: [],
    dataset: {},
    _value: '',
    _innerHTML: '',
    set innerHTML(html) {
      this._innerHTML = String(html || '');
      const opts = [];
      const re = /<option[^>]*value="([^"]*)"[^>]*>([\s\S]*?)<\/option>/gi;
      let m;
      while ((m = re.exec(this._innerHTML)) !== null) {
        opts.push({ value: m[1], textContent: m[2] });
      }
      this.options = opts;
      if (opts.length > 0 && !opts.some(o => o.value === this._value)) {
        this._value = '';
      }
    },
    get innerHTML() {
      return this._innerHTML;
    },
    set value(v) {
      const s = String(v ?? '');
      // Realistic HTMLSelectElement behavior: setting a value without a matching <option> clears it.
      if (this.options.some(o => o.value === s)) {
        this._value = s;
      } else {
        this._value = '';
      }
    },
    get value() {
      return this._value;
    },
    appendChild(opt) {
      this.options.push(opt);
    },
    insertBefore(opt, ref) {
      const idx = this.options.indexOf(ref);
      if (idx >= 0) this.options.splice(idx, 0, opt);
      else this.options.push(opt);
    },
    querySelector(sel) {
      const m = sel.match(/value="([^"]*)"/);
      if (m) return this.options.find(o => o.value === m[1]) || null;
      return null;
    }
  };
  return el;
}

function createElMock(tag = 'DIV') {
  return {
    tagName: tag,
    _value: '',
    set value(v) { this._value = v === null || v === undefined ? '' : String(v); },
    get value() { return this._value; },
    textContent: '',
    innerHTML: '',
    style: {},
    dataset: {},
    scrollTop: 0,
    classList: {
      _set: new Set(),
      add(c) { this._set.add(c); },
      remove(c) { this._set.delete(c); },
      toggle(c, force) {
        if (force === undefined) {
          if (this._set.has(c)) this._set.delete(c); else this._set.add(c);
        } else if (force) this._set.add(c);
        else this._set.delete(c);
      },
      contains(c) { return this._set.has(c); }
    },
    appendChild() {},
    querySelector() { return createElMock(); },
    querySelectorAll() { return []; }
  };
}

function testJourneyEditPreservesAirportLocationsAndMetadata() {
  const elements = {};
  const selects = {
    journeyFromCity: createSelectMock(),
    journeyToCity: createSelectMock(),
    journeyStatus: (() => {
      const s = createSelectMock();
      s.innerHTML = '<option value="planned">Planned</option><option value="booked">Booked</option><option value="confirmed">Confirmed</option><option value="cancelled">Cancelled</option>';
      return s;
    })()
  };

  const doc = {
    getElementById(id) {
      if (selects[id]) return selects[id];
      if (!elements[id]) elements[id] = createElMock();
      return elements[id];
    },
    querySelector() { return createElMock(); },
    querySelectorAll() { return []; },
    createElement(tag) {
      return { tagName: tag.toUpperCase(), value: '', textContent: '', dataset: {}, className: '' };
    },
    createTextNode(t) { return { textContent: t }; }
  };

  let rebuildOptions = null;
  const ctx = vm.createContext({
    console,
    Date,
    Math,
    JSON,
    Set,
    Array,
    Object,
    String,
    Number,
    RegExp,
    parseInt,
    parseFloat,
    isNaN,
    document: doc,
    localStorage: {
      _d: {},
      getItem(k) { return this._d[k] ?? null; },
      setItem(k, v) { this._d[k] = String(v); },
      removeItem(k) { delete this._d[k]; }
    },
    journeys: [{
      id: 'journey-11',
      journeyId: 'journey-can-bne',
      journeyName: 'Guangzhou to Brisbane',
      isMultiLeg: false,
      segmentOrder: 11,
      fromLocation: 'Guangzhou Baiyun Airport (CAN)',
      toLocation: 'Brisbane Airport (BNE)',
      fromCityId: 'city-guangzhou',
      toCityId: 'city-home',
      fromLat: 23.3924,
      fromLng: 113.2988,
      toLat: -27.3842,
      toLng: 153.1175,
      departureDate: '2027-06-10',
      departureTime: '10:00',
      arrivalDate: '2027-06-10',
      arrivalTime: '21:10',
      transportType: 'flight',
      provider: 'China Southern Airlines',
      routeCode: 'CZ635',
      cost: 660,
      status: 'confirmed',
      bookingReference: 'MD58PH',
      legId: 'leg-return'
    }],
    appData: [{ id: 'leg-return', label: 'Home (Trip Finish)', type: 'return', days: [{ date: '2027-06-11' }] }],
    citiesData: [
      { id: 'city-home', name: 'Brisbane', code: 'BNE' },
      { id: 'city-guangzhou', name: 'Guangzhou', code: 'CAN' }
    ],
    titleData: { title: 'Europe 2027', homeCity: 'Brisbane' },
    normalizeItemStatus: s => s || 'planned',
    escapeHtmlText: s => String(s || ''),
    getCityFlag: () => '🏳️',
    getCityAirportCodesDisplay: () => '',
    rebuildItineraryAndDataMappings(opts) { rebuildOptions = opts; },
    persistJourneys() {},
    buildTransportTab() {},
    alert(msg) { throw new Error('Unexpected alert: ' + msg); },
    confirm() { return true; }
  });
  ctx.window = ctx;
  vm.runInContext(transportJs, ctx, { filename: 'js/transport.js' });

  ctx.editJourney('journey-11');

  assert.strictEqual(selects.journeyFromCity.value, 'Guangzhou Baiyun Airport (CAN)', 'From select must retain airport string');
  assert.strictEqual(selects.journeyToCity.value, 'Brisbane Airport (BNE)', 'To select must retain airport string');

  doc.getElementById('journeyRouteCode').value = 'CZ381';
  doc.getElementById('journeyDateFrom').value = '2027-06-10';
  doc.getElementById('journeyTimeFrom').value = '21:05';
  doc.getElementById('journeyDateTo').value = '2027-06-11';
  doc.getElementById('journeyTimeTo').value = '08:25';

  ctx.saveJourneyFromModal();

  assert.strictEqual(ctx.journeys.length, 1, 'Should replace existing segment');
  const saved = ctx.journeys[0];
  assert.strictEqual(saved.routeCode, 'CZ381', 'Updated flight number must save');
  assert.strictEqual(saved.departureDate, '2027-06-10', 'Departure date must save');
  assert.strictEqual(saved.departureTime, '21:05', 'Departure time must save');
  assert.strictEqual(saved.arrivalDate, '2027-06-11', 'Arrival date must save');
  assert.strictEqual(saved.arrivalTime, '08:25', 'Arrival time must save');
  assert.strictEqual(saved.dayDate, '2027-06-10', 'dayDate must match departureDate');
  assert.strictEqual(saved.fromLocation, 'Guangzhou Baiyun Airport (CAN)', 'fromLocation must be preserved');
  assert.strictEqual(saved.toLocation, 'Brisbane Airport (BNE)', 'toLocation must be preserved');
  assert.strictEqual(saved.fromCityId, 'city-guangzhou', 'fromCityId must be preserved');
  assert.strictEqual(saved.toCityId, 'city-home', 'toCityId must be preserved');
  assert.strictEqual(saved.fromLat, 23.3924, 'fromLat must be preserved');
  assert.strictEqual(saved.toLat, -27.3842, 'toLat must be preserved');
  assert.strictEqual(saved.legId, 'leg-return', 'legId must be preserved');
  assert.strictEqual(saved.journeyName, 'Guangzhou to Brisbane', 'Clean journeyName must be preserved when route unchanged');
  assert.strictEqual(saved.segmentOrder, 11, 'segmentOrder must be preserved on single-segment edit');
  assert.ok(rebuildOptions && rebuildOptions.showToast === true, 'Saving journey must notify user with toast');
  console.log('✓ Journey edit preserves airport locations, metadata, and saves flight updates');
}

function testNormalizeJourneyFixesStaleDayDate() {
  const ctx = vm.createContext({
    console, Date, Math, JSON, Set, Array, Object, String, Number, RegExp, parseInt, parseFloat, isNaN,
    window: null,
    global: null,
    addEventListener() {},
    document: { getElementById: () => null, querySelector: () => null, querySelectorAll: () => [], addEventListener() {} },
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} }
  });
  ctx.window = ctx;
  ctx.global = ctx;
  vm.runInContext(dataJs, ctx, { filename: 'js/data.js' });

  const out = ctx.normalizeTripJourneysData([{
    id: 'j1',
    fromLocation: 'Brisbane Airport (BNE)',
    toLocation: 'Guangzhou Baiyun Airport (CAN)',
    departureDate: '2027-05-22',
    arrivalDate: '2027-05-22',
    dayDate: '2026-05-22'
  }]);
  assert.strictEqual(out[0].departureDate, '2027-05-22');
  assert.strictEqual(out[0].dayDate, '2027-05-22', 'Stale 2026 dayDate must sync to departureDate 2027-05-22');
  console.log('✓ normalizeTripJourneysData fixes stale dayDate');
}

async function testCloudDriveReloadAndBootSkip() {
  const store = new Map();
  store.set('trip_eu', {
    id: 'trip_eu',
    title: 'Europe 2027',
    updatedAt: '2026-12-29T00:00:00.000Z',
    data: { meta: { title: 'Europe 2027' }, itinerary: [{ id: 'old' }], journeys: [], stays: [] }
  });

  const ls = {
    _d: {
      travelApp_gdrive_approved: 'true',
      travelApp_gdrive_token: 'real_token_abc',
      travelApp_gdrive_token_expiry: String(Date.now() + 3600_000),
      travelApp_gdrive_folder_id: 'folder_123',
      travelApp_gdrive_file_map: JSON.stringify({ trip_eu: 'file_eu' })
    },
    getItem(k) { return this._d[k] ?? null; },
    setItem(k, v) { this._d[k] = String(v); },
    removeItem(k) { delete this._d[k]; }
  };

  const remotePayload = {
    meta: { title: 'Europe 2027' },
    itinerary: [{ id: 'new_from_drive' }],
    journeys: [{ id: 'journey-11', routeCode: 'CZ381', departureDate: '2027-06-10' }],
    stays: []
  };

  let loadedPayload = null;
  const toasts = [];
  const ctx = vm.createContext({
    console, Date, Math, JSON, Set, Map, Array, Object, String, Number, RegExp, Promise, Error, URLSearchParams, encodeURIComponent,
    setTimeout: () => 0,
    clearTimeout: () => {},
    setInterval: () => 0,
    clearInterval: () => {},
    localStorage: ls,
    navigator: { onLine: true },
    document: { readyState: 'loading', hidden: false, getElementById: () => null, querySelector: () => null, querySelectorAll: () => [] },
    location: { hash: '', origin: 'http://localhost:3000', pathname: '/', search: '' },
    history: { replaceState() {} },
    fetch: async (url) => {
      if (url.includes('/files?q=')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            files: [{ id: 'file_eu', name: '2027_05_Europe.json', modifiedTime: '2026-12-30T12:00:00.000Z', size: '1000' }]
          })
        };
      }
      if (url.includes('/files/file_eu?alt=media')) {
        return { ok: true, status: 200, json: async () => remotePayload };
      }
      return { ok: true, status: 200, json: async () => ({}) };
    },
    getActiveTripId: () => 'trip_eu',
    setActiveTripId: () => {},
    getAllTripsFromIndexedDB: async () => Array.from(store.values()),
    saveTripToIndexedDB: async (t) => { store.set(t.id, t); },
    saveActiveTripToStore: async () => {},
    loadImportedPayload: async (payload) => { loadedPayload = payload; },
    closeCloudSyncModal: () => {},
    closeTripLibraryModal: () => {},
    renderHeaderTripSwitcher: () => {},
    renderTripGalleryGrid: () => {},
    renderAll: () => {},
    showToast: (m) => { toasts.push(m); },
    addEventListener() {}
  });
  ctx.window = ctx;
  vm.runInContext(cloudJs, ctx, { filename: 'js/cloud-storage.js' });

  // 1. Boot sync (skipActiveLoad=true) must NOT bump local updatedAt for active trip without reloading
  await ctx.syncAllTripsFromGoogleDrive(false, true);
  assert.strictEqual(loadedPayload, null, 'Boot sync must not overwrite active trip UI');
  assert.strictEqual(
    store.get('trip_eu').updatedAt,
    '2026-12-29T00:00:00.000Z',
    'Boot sync must not silently advance local updatedAt when skipping active reload'
  );
  assert.ok(toasts.some(t => /newer|update/i.test(t)), 'Boot sync should notify user when Drive has a newer active trip');

  // 2. Explicit Load on the active trip file must reload from Drive instead of saying "Trip is already open"
  const ok = await ctx.loadTripFromGoogleDrive('file_eu');
  assert.strictEqual(ok, true);
  assert.ok(loadedPayload && loadedPayload.itinerary[0].id === 'new_from_drive', 'loadTripFromGoogleDrive must reload latest Drive data even when already active');
  console.log('✓ Cloud Drive reload works on active trip and boot sync preserves newer-remote signal');
}

(async () => {
  testJourneyEditPreservesAirportLocationsAndMetadata();
  testNormalizeJourneyFixesStaleDayDate();
  await testCloudDriveReloadAndBootSkip();
  console.log('\nALL journey-edit-and-drive-sync tests passed!');
})().catch(err => {
  console.error('TEST FAILED:', err);
  process.exit(1);
});
