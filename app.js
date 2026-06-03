// RWTH Tennis Court Booking Monitor Controller

const API_URL = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1' 
  ? '/api/courts' 
  : '/.netlify/functions/courts';

// Register Service Worker for PWA
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js')
      .then(reg => console.log('Service Worker registered successfully'))
      .catch(err => console.warn('Service Worker registration failed:', err));
  });
}

// Court SVG drawing for a premium look
const TENNIS_COURT_SVG = `
<svg class="court-svg" viewBox="0 0 40 60" fill="none">
  <rect x="0" y="0" width="40" height="60" fill="#dcdcdc" />
  <rect x="4" y="4" width="32" height="52" fill="#b53d1e" stroke="#ffffff" stroke-width="1.5" />
  <line x1="8" y1="4" x2="8" y2="56" stroke="#ffffff" stroke-width="1.5" />
  <line x1="32" y1="4" x2="32" y2="56" stroke="#ffffff" stroke-width="1.5" />
  <line x1="8" y1="17" x2="32" y2="17" stroke="#ffffff" stroke-width="1.5" />
  <line x1="8" y1="43" x2="32" y2="43" stroke="#ffffff" stroke-width="1.5" />
  <line x1="20" y1="17" x2="20" y2="43" stroke="#ffffff" stroke-width="1.5" />
  <line x1="4" y1="30" x2="36" y2="30" stroke="#ffffff" stroke-width="1.5" />
</svg>
`;

function getTennisBallSvg(courtNum) {
  return `
  <svg class="court-badge-ball" viewBox="0 0 100 100">
    <circle cx="50" cy="50" r="46" fill="#b5e61d" />
    <path d="M 22 32 Q 50 48 78 32" fill="none" stroke="white" stroke-width="5" stroke-linecap="round" />
    <path d="M 22 68 Q 50 52 78 68" fill="none" stroke="white" stroke-width="5" stroke-linecap="round" />
    <text x="50" y="62" font-family="'Outfit', -apple-system, sans-serif" font-weight="800" font-size="36" fill="#1c2d03" text-anchor="middle">${courtNum}</text>
  </svg>
  `;
}


document.addEventListener('DOMContentLoaded', () => {
  initApp();
});

function initApp() {
  const refreshBtn = document.getElementById('refresh-btn');
  
  // Render current date
  updateDateDisplay();
  
  // Load data immediately
  fetchCourtStatuses();
  
  // Setup refresh button
  refreshBtn.addEventListener('click', () => {
    fetchCourtStatuses();
  });
  
  // Setup focus auto-refresh (resuming app from background)
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      console.log('App focused, triggering auto-refresh...');
      fetchCourtStatuses();
    }
  });

  // Setup periodic refresh (every 5 minutes)
  setInterval(() => {
    console.log('Periodic interval refresh...');
    fetchCourtStatuses();
  }, 5 * 60 * 1000);
}

function updateDateDisplay() {
  const dateDisplay = document.getElementById('date-display');
  const options = { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' };
  const todayStr = new Date().toLocaleDateString('de-DE', options);
  dateDisplay.textContent = todayStr;
}

async function fetchCourtStatuses() {
  const container = document.getElementById('courts-container');
  const refreshBtn = document.getElementById('refresh-btn');
  const syncDisplay = document.getElementById('sync-display');
  
  // Set loading state
  refreshBtn.classList.add('loading');
  syncDisplay.textContent = 'Aktualisiere Belegungspläne...';
  
  try {
    const response = await fetch(API_URL);
    if (!response.ok) {
      throw new Error(`Server antwortete mit Fehler: ${response.status}`);
    }
    
    const data = await response.json();
    renderCourts(data);
    
    // Update sync status
    const timeStr = new Date().toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    syncDisplay.textContent = `Zuletzt aktualisiert: ${timeStr} Uhr`;
  } catch (error) {
    console.error('Error fetching court data:', error);
    syncDisplay.textContent = 'Fehler beim Laden der Daten.';
    showErrorState(error.message);
  } finally {
    refreshBtn.classList.remove('loading');
  }
}

function renderCourts(courtsData) {
  const container = document.getElementById('courts-container');
  container.innerHTML = ''; // Clear loading skeletons

  // Target local date boundaries (00:00:00 of today)
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const targetTimestampStart = Math.floor(today.getTime() / 1000);
  
  const startHour = 8;
  const endHour = 21; // Operational range: 08:00 - 21:00

  courtsData.forEach(court => {
    const card = document.createElement('div');
    card.className = 'court-card';
    
    if (!court.success) {
      // Handle court fetch failure
      card.classList.add('fully-booked');
      card.innerHTML = `
        <div class="court-icon-col">${TENNIS_COURT_SVG}</div>
        <div class="court-number-col">
          ${getTennisBallSvg(court.court)}
        </div>
        <div class="court-status-col">
          <div class="status-text booked">Verbindungsfehler zur Buchungsseite</div>
        </div>
      `;
      container.appendChild(card);
      return;
    }

    const belData = court.data;
    const slots = [];
    
    // Classify hourly slots
    for (let h = startHour; h < endHour; h++) {
      const slotStart = targetTimestampStart + h * 3600;
      const slotEnd = slotStart + 3600;
      
      let status = "Free";
      let reason = "";
      
      if (belData && belData.termine) {
        for (const t of belData.termine) {
          const tStart = t[0];
          const tDurationSec = t[1] * 60;
          const tEnd = tStart + tDurationSec;
          const offerIdx = t[3];
          const customLabel = t[4] || "";
          
          if (tStart < slotEnd && tEnd > slotStart) {
            const offer = belData.angebote && belData.angebote[offerIdx] ? belData.angebote[offerIdx] : null;
            const title = (customLabel || (offer ? offer[3] : "") || "").trim();
            const isWeather = /wetterb/i.test(title);
            
            if (isWeather) {
              status = "Weather";
            } else {
              if (status !== "Weather") {
                status = "OtherEvent";
              }
            }
            reason = title;
          }
        }
      }
      
      slots.push({
        hour: h,
        hourStr: `${String(h).padStart(2, '0')}-${String(h+1).padStart(2, '0')}`,
        status,
        reason
      });
    }

    // Evaluate the 5 situations
    const hasFree = slots.some(s => s.status === "Free");
    const hasWeather = slots.some(s => s.status === "Weather");
    const hasOther = slots.some(s => s.status === "OtherEvent");
    
    let situation = 1;
    let cardClass = '';
    let statusHtml = '';

    if (!hasWeather && !hasOther) {
      // 1. Ganztägig frei
      situation = 1;
      statusHtml = `<div class="status-text free">ganztägig frei</div>`;
    } else if (hasFree && !hasWeather) {
      // 2. Einige freie Stunden
      situation = 2;
      const pillsHtml = slots
        .filter(s => s.status === "Free")
        .map(s => `<a class="hour-pill" href="${court.url}" target="_blank" title="Buchen">${s.hourStr}</a>`)
        .join('');
      statusHtml = `<div class="time-pills">${pillsHtml}</div>`;
    } else if (hasFree && hasWeather) {
      // 3. Teilweise wetterbedingt gesperrt + freie Stunden
      situation = 3;
      cardClass = 'weather-closed';
      const pillsHtml = slots
        .filter(s => s.status === "Free")
        .map(s => `<a class="hour-pill" href="${court.url}" target="_blank" title="Buchen">${s.hourStr}</a>`)
        .join('');
      statusHtml = `
        <div class="status-text warning">teilweise wetterbedingt gesperrt</div>
        <div class="time-pills">${pillsHtml}</div>
      `;
    } else if (!hasFree && hasWeather) {
      // 4. Ganztägig wetterbedingt gesperrt
      situation = 4;
      cardClass = 'weather-closed';
      statusHtml = `<div class="status-text warning">ganztägig wetterbedingt gesperrt</div>`;
    } else {
      // 5. Ganztägig durch andere Events belegt
      situation = 5;
      cardClass = 'fully-booked';
      statusHtml = `<div class="status-text booked">ganztägig durch andere Events belegt</div>`;
    }

    if (cardClass) {
      card.classList.add(cardClass);
    }

    card.innerHTML = `
      <div class="court-icon-col">${TENNIS_COURT_SVG}</div>
      <div class="court-number-col">
        ${getTennisBallSvg(court.court)}
      </div>
      <div class="court-status-col">
        ${statusHtml}
      </div>
    `;

    container.appendChild(card);
  });
}

function showErrorState(message) {
  const container = document.getElementById('courts-container');
  container.innerHTML = `
    <div class="error-card" style="background: rgba(239, 68, 68, 0.05); border: 1px solid var(--color-warning); border-radius: var(--radius-md); padding: 20px; text-align: center;">
      <p style="color: var(--color-warning); font-weight: 600; margin-bottom: 12px;">Fehler beim Laden der Platzbelegung</p>
      <p style="color: var(--text-secondary); font-size: 0.9rem; margin-bottom: 16px;">${message}</p>
      <button onclick="fetchCourtStatuses()" style="background: var(--color-warning-bg); border: 1px solid var(--color-warning); color: var(--color-warning); padding: 8px 16px; border-radius: var(--radius-sm); font-weight: 600; cursor: pointer; transition: var(--transition);">Erneut versuchen</button>
    </div>
  `;
}
