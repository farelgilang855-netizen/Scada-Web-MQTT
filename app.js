// ==========================================
// 0. DETEKSI MODE (LOKAL ATAU CLOUD)
// ==========================================
// Jika dibuka dari IP ESP32 (192.168.4.1) maka gunakan Mode Lokal (tanpa internet)
const isLocal = (window.location.hostname === '192.168.4.1');

// Konfigurasi MQTT Broker (Mode Cloud)
const brokerUrl = 'wss://broker.emqx.io:8084/mqtt';
const topic_lampu = 'scada_teknolab/lampu';
const topic_analog = 'scada_teknolab/analog';
const topic_tombol_prefix = 'scada_teknolab/tombol/';
const clientId = 'web_client_' + Math.random().toString(16).substr(2, 8);

// Elemen Status
const connectionDot = document.getElementById('connection-dot');
const connectionStatus = document.getElementById('connection-status');
const tsElement = document.getElementById('ts');

if (isLocal) {
    connectionStatus.textContent = "Mode AP Lokal (Menghubungkan...)";
    document.querySelector('h1').innerHTML = `<span class="highlight">SCADA</span> LOKAL`;
}

// ==========================================
// 1. GENERATE DOM (10 Lampu, 5 Tombol)
// ==========================================
const indicatorContainer = document.getElementById('indicator-container');
for (let i = 1; i <= 10; i++) {
  const div = document.createElement('div');
  div.className = 'io-item';
  div.innerHTML = `<span class="io-label">Lampu ${i}</span><div class="led" id="led${i}"></div>`;
  indicatorContainer.appendChild(div);
}

const controlContainer = document.getElementById('control-container');
for (let i = 1; i <= 5; i++) {
  const div = document.createElement('div');
  div.className = 'io-item';
  div.innerHTML = `<span class="io-label">Tombol ${i}</span><button class="pushbutton" id="btn${i}">TEKAN</button>`;
  controlContainer.appendChild(div);
}

// ==========================================
// 2. SETUP CHART.JS UNTUK ANALOG
// ==========================================
let trendChart = null;

// Pastikan library Chart berhasil di-load dari internet sebelum menjalankannya
if (typeof Chart !== 'undefined') {
    const ctx = document.getElementById('trendChart').getContext('2d');
    trendChart = new Chart(ctx, {
      type: 'line',
      data: {
        labels: [], datasets: [
          { label: 'A1 (Modbus 15)', borderColor: '#3b82f6', backgroundColor: 'rgba(59, 130, 246, 0.1)', borderWidth: 2, tension: 0.4, fill: true, data: [] },
          { label: 'A2 (Modbus 16)', borderColor: '#10b981', backgroundColor: 'rgba(16, 185, 129, 0.1)', borderWidth: 2, tension: 0.4, fill: true, data: [] }
        ]
      },
      options: {
        responsive: true, maintainAspectRatio: false, animation: false,
        scales: { x: { display: false }, y: { beginAtZero: true, grid: { color: 'rgba(255, 255, 255, 0.05)' }, ticks: { color: '#94a3b8' } } },
        plugins: { legend: { labels: { color: '#f8fafc' } } }
      }
    });
} else if (isLocal) {
    // Sembunyikan wadah grafik jika dibuka tanpa internet (Mode Lokal)
    document.querySelector('.chart-container').style.display = 'none';
}

function addData(chart, label, data1, data2) {
  if (!chart) return; // Aman jika chart tidak ada
  chart.data.labels.push(label);
  chart.data.datasets[0].data.push(data1);
  chart.data.datasets[1].data.push(data2);
  if (chart.data.labels.length > 20) {
    chart.data.labels.shift();
    chart.data.datasets[0].data.shift();
    chart.data.datasets[1].data.shift();
  }
  chart.update();
}

function updateUI(activeLamp, a1, a2) {
    // Update Lampu
    for (let i = 1; i <= 10; i++) {
        const led = document.getElementById(`led${i}`);
        if (activeLamp === i) led.classList.add('on');
        else led.classList.remove('on');
    }
    // Update Analog
    if(a1 !== undefined && a2 !== undefined) {
        document.getElementById('a1Val').innerText = a1;
        document.getElementById('a2Val').innerText = a2;
        const now = new Date();
        const timeStr = now.getHours().toString().padStart(2, '0') + ':' + now.getMinutes().toString().padStart(2, '0') + ':' + now.getSeconds().toString().padStart(2, '0');
        
        if (trendChart) addData(trendChart, timeStr, a1, a2);
        
        tsElement.innerText = timeStr;
    }
}

// ==========================================
// 3. LOGIKA KONEKSI & TERIMA DATA
// ==========================================
let mqttClient = null;

if (isLocal) {
    // --- MODE LOKAL (AJAX Polling via REST API ESP32) ---
    setInterval(() => {
        fetch('/api/data')
            .then(res => res.json())
            .then(data => {
                connectionDot.className = 'dot connected';
                connectionStatus.textContent = 'Connected (Local AP)';
                updateUI(data.lamp, data.a1, data.a2);
            })
            .catch(err => {
                connectionDot.className = 'dot disconnected';
                connectionStatus.textContent = 'ESP32 Local Terputus...';
            });
    }, 200); // Polling sangat cepat (200ms) karena via jaringan lokal langsung
} else {
    // --- MODE CLOUD (MQTT via WebSockets) ---
    if (typeof mqtt !== 'undefined') {
        mqttClient = mqtt.connect(brokerUrl, { clientId: clientId, keepalive: 60, clean: true });
        
        mqttClient.on('connect', () => {
            connectionDot.className = 'dot connected';
            connectionStatus.textContent = 'Connected to MQTT Broker (EMQX)';
            mqttClient.subscribe(topic_lampu);
            mqttClient.subscribe(topic_analog);
        });

        mqttClient.on('offline', () => {
            connectionDot.className = 'dot disconnected';
            connectionStatus.textContent = 'Disconnected dari Broker...';
        });

        let currentA1 = 0, currentA2 = 0, currentLamp = 0;
        mqttClient.on('message', (topic, message) => {
            const payload = message.toString();
            if (topic === topic_lampu) {
                currentLamp = parseInt(payload);
                updateUI(currentLamp, undefined, undefined); // Update lampu saja
            } else if (topic === topic_analog) {
                const values = payload.split(',');
                if (values.length === 2) {
                    currentA1 = parseInt(values[0]);
                    currentA2 = parseInt(values[1]);
                    updateUI(currentLamp, currentA1, currentA2);
                }
            }
        });
    }
}

// ==========================================
// 4. KIRIM PERINTAH PUSHBUTTON KE ESP32
// ==========================================
for (let i = 1; i <= 5; i++) {
  const btn = document.getElementById(`btn${i}`);
  
  const sendCommand = (val) => {
      if (isLocal) {
          fetch(`/api/btn?id=${i}&val=${val}`, { method: 'POST' }).catch(e => console.error(e));
      } else {
          if (mqttClient && mqttClient.connected) {
              mqttClient.publish(`${topic_tombol_prefix}${i}`, val.toString());
          }
      }
  };

  const pressBtn = (e) => {
    if(e) e.preventDefault();
    btn.classList.add('active');
    sendCommand(1);
  };
  
  const releaseBtn = () => {
    btn.classList.remove('active');
    sendCommand(0);
  };

  btn.addEventListener('mousedown', pressBtn);
  btn.addEventListener('touchstart', pressBtn);
  btn.addEventListener('mouseup', releaseBtn);
  btn.addEventListener('mouseleave', releaseBtn);
  btn.addEventListener('touchend', releaseBtn);
}
