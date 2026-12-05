
const locations = [
  { name: 'Chakwal City', lat: 32.93286, lon: 72.85394 },
  { name: 'Kallar Kahar', lat: 32.78333, lon: 72.70000 },
  { name: 'Choa Saidan Shah', lat: 32.72073, lon: 72.98562 }
];

// Open-Meteo API URL
const apiURL = 'https://api.open-meteo.com/v1/forecast' +
  '?latitude=' + locations.map(p => p.lat).join(',') +
  '&longitude=' + locations.map(p => p.lon).join(',') +
  '&current=temperature_2m,relative_humidity_2m,wind_speed_10m' +
  '&temperature_unit=celsius&wind_speed_unit=kmh&timezone=Asia%2FKarachi';

// Temperature-based marker colours
function temperatureColor(t) {
  if (!Number.isFinite(t)) return '#64748b';
  if (t < 10) return '#2563eb';
  if (t < 20) return '#16a34a';
  if (t < 30) return '#eab308';
  if (t < 40) return '#f97316';
  return '#dc2626';
}

const statusBox = document.getElementById('status');
const refresh = document.getElementById('refresh');
const list = document.getElementById('locations');
const popup = document.getElementById('popup');
const popupContent = document.getElementById('popup-content');

let selected = -1;

// Create point features
const features = locations.map((p, index) => new ol.Feature({
  geometry: new ol.geom.Point(
    ol.proj.fromLonLat([p.lon, p.lat])
  ),
  index: index
}));

const source = new ol.source.Vector({ features });

// Weather marker layer
const weatherLayer = new ol.layer.Vector({
  source,
  style: feature => {
    const p = locations[feature.get('index')];
    const t = p.weather?.temperature_2m;

    return new ol.style.Style({
      image: new ol.style.Circle({
        radius: 18,
        fill: new ol.style.Fill({
          color: temperatureColor(t)
        }),
        stroke: new ol.style.Stroke({
          color: '#ffffff',
          width: 3
        })
      }),

      text: new ol.style.Text({
        text: Number.isFinite(t) ? `${Math.round(t)}°` : '–',
        font: 'bold 12px Arial',
        fill: new ol.style.Fill({
          color: '#fff'
        }),
        stroke: new ol.style.Stroke({
          color: '#243b40',
          width: 2
        })
      })
    });
  }
});

// Initialize map view
const view = new ol.View({
  center: ol.proj.fromLonLat([72.85, 32.83]),
  zoom: 10
});

// Initialize OpenLayers map
const map = new ol.Map({
  target: 'map',
  layers: [
    new ol.layer.Tile({
      source: new ol.source.OSM()
    }),
    weatherLayer
  ],
  view
});

// Add scale bar
map.addControl(new ol.control.ScaleLine());

// Fit map to selected locations
view.fit(source.getExtent(), {
  padding: [65, 75, 65, 75],
  maxZoom: 11
});

// Create popup overlay
const overlay = new ol.Overlay({
  element: popup,
  positioning: 'bottom-center',
  offset: [0, -23],
  autoPan: {
    animation: {
      duration: 250
    }
  }
});

map.addOverlay(overlay);

// Format weather values
const value = (n, unit, digits = 1) =>
  Number.isFinite(n)
    ? `${n.toFixed(digits)} ${unit}`
    : 'Unavailable';

function timeLabel(time) {
  return typeof time === 'string'
    ? time.replace('T', ' ') + ' PKT'
    : 'Unavailable';
}

// Display weather cards in sidebar
function renderCards() {
  list.innerHTML = '';

  locations.forEach((p, i) => {
    const w = p.weather || {};
    const button = document.createElement('button');

    button.type = 'button';
    button.className =
      'location' + (selected === i ? ' active' : '');

    button.innerHTML = `
      <div class="location-head">
        <span class="dot"
          style="background:${temperatureColor(w.temperature_2m)}">
        </span>
        ${p.name}
      </div>

      <div class="temperature">
        ${value(w.temperature_2m, '°C')}
      </div>

      <div class="metrics">
        <span>
          Humidity
          <b>${value(w.relative_humidity_2m, '%', 0)}</b>
        </span>

        <span>
          Wind speed
          <b>${value(w.wind_speed_10m, 'km/h')}</b>
        </span>
      </div>
    `;

    button.addEventListener('click', () => openPopup(i, true));
    list.appendChild(button);
  });
}

// Display interactive weather popup
function openPopup(i, fromCard = false) {
  selected = i;

  const p = locations[i];
  const w = p.weather || {};

  popupContent.innerHTML = `
    <h3>${p.name}</h3>

    <p>
      <b>Temperature:</b>
      ${value(w.temperature_2m, '°C')}
    </p>

    <p>
      <b>Relative humidity:</b>
      ${value(w.relative_humidity_2m, '%', 0)}
    </p>

    <p>
      <b>Wind speed:</b>
      ${value(w.wind_speed_10m, 'km/h')}
    </p>

    <small>Model data time: ${timeLabel(w.time)}</small>
  `;

  popup.hidden = false;

  const coordinate =
    features[i].getGeometry().getCoordinates();

  if (fromCard) {
    view.setCenter(coordinate);
  }

  overlay.setPosition(coordinate);
  renderCards();
}

// Close popup
function closePopup() {
  selected = -1;
  popup.hidden = true;
  overlay.setPosition(undefined);
  renderCards();
}

document
  .getElementById('popup-close')
  .addEventListener('click', closePopup);

// Marker click interaction
map.on('singleclick', event => {
  const feature = map.forEachFeatureAtPixel(
    event.pixel,
    f => f,
    {
      layerFilter: layer => layer === weatherLayer,
      hitTolerance: 5
    }
  );

  if (feature) {
    openPopup(feature.get('index'));
  } else {
    closePopup();
  }
});

// Change cursor when hovering over markers
map.on('pointermove', event => {
  map.getTargetElement().style.cursor =
    map.hasFeatureAtPixel(event.pixel, {
      layerFilter: layer => layer === weatherLayer
    })
      ? 'pointer'
      : '';
});

// Retrieve current weather information
async function loadWeather() {
  refresh.disabled = true;
  statusBox.className = '';
  statusBox.textContent = 'Loading current weather…';

  try {
    const response = await fetch(apiURL, {
      cache: 'no-store'
    });

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }

    const data = await response.json();

    if (
      !Array.isArray(data) ||
      data.length !== locations.length ||
      data.some(d => !d.current)
    ) {
      throw new Error('Unexpected API response');
    }

    locations.forEach((p, i) => {
      p.weather = data[i].current;
    });

    // Update marker colours
    weatherLayer.changed();

    const valid = locations.filter(p =>
      [
        'temperature_2m',
        'relative_humidity_2m',
        'wind_speed_10m'
      ].every(k => Number.isFinite(p.weather[k]))
    ).length;

    statusBox.textContent =
      `${valid}/3 locations with complete data · ` +
      timeLabel(data[0].current.time);

    if (valid < 3) {
      statusBox.className = 'error';
    }

    if (selected >= 0) {
      openPopup(selected);
    } else {
      renderCards();
    }

  } catch (error) {
    statusBox.className = 'error';

    statusBox.textContent =
      locations.some(p => p.weather)
        ? 'Refresh failed. Showing previously retrieved weather.'
        : 'Weather unavailable. Check your internet connection and try Refresh weather.';

    console.error('Weather request failed:', error);
    renderCards();

  } finally {
    refresh.disabled = false;
  }
}

// Refresh button
refresh.addEventListener('click', loadWeather);

// Load application
renderCards();
loadWeather();
