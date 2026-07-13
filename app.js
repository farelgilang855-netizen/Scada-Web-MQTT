// Konfigurasi MQTT Broker (EMQX Public Broker via WebSockets)
const brokerUrl = 'wss://broker.emqx.io:8084/mqtt';
const topic_lampu = 'scada_teknolab/lampu';
const topic_analog = 'scada_teknolab/analog';
const topic_tombol_prefix = 'scada_teknolab/tombol/';

// Membuat Client ID acak untuk browser
const clientId = 'web_client_' + Math.random().toString(16).substr(2, 8);

// Elemen Status
const connectionDot = document.getElementById('connection-dot');
const connectionStatus = document.getElementById('connection-status');
const tsElement = document.getElementById('ts');

// ==========================================
// 1. GENERATE DOM (10 Lampu, 5 Tombol)
// ==========================================
const indicatorContainer = document.getElementById('indicator-container');
for (let i = 1; i <= 10; i++) {
  const div = document.createElement('div');
  div.className = 'io-item';
  div.innerHTML = `
    <span class="io-label">Lampu ${i}</span>
    <div class="led" id="led${i}"></div>
  `;
  indicatorContainer.appendChild(div);
}

const controlContainer = document.getElementById('control-container');
for (let i = 1; i <= 5; i++) {
  const div = document.createElement('div');
  div.className = 'io-item';
  div.innerHTML = `
    <span class="io-label">Tombol ${i}</span>
    <button class="pushbutton" id="btn${i}">TEKAN</button>
  `;
  controlContainer.appendChild(div);
}

// ==========================================
// 2. SETUP CHART.JS UNTUK ANALOG
// ==========================================
const ctx = document.getElementById('trendChart').getContext('2d');
const trendChart = new Chart(ctx, {
  type: 'line',
  data: {
    labels: [],
    datasets: [
      {
        label: 'A1 (Modbus 15)',
        borderColor: '#3b82f6',
        backgroundColor: 'rgba(59, 130, 246, 0.1)',
        borderWidth: 2,
        tension: 0.4,
        fill: true,
        data: []
      },
      {
        label: 'A2 (Modbus 16)',
        borderColor: '#10b981',
        backgroundColor: 'rgba(16, 185, 129, 0.1)',
        borderWidth: 2,
        tension: 0.4,
        fill: true,
        data: []
      }
    ]
  },
  options: {
    responsive: true,
    maintainAspectRatio: false,
    animation: false,
    scales: {
      x: { display: false },
      y: { 
        beginAtZero: true,
        grid: { color: 'rgba(255, 255, 255, 0.05)' },
        ticks: { color: '#94a3b8' }
      }
    },
    plugins: {
      legend: { labels: { color: '#f8fafc' } }
    }
  }
});

function addData(chart, label, data1, data2) {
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

// ==========================================
// 3. KONEKSI KE MQTT BROKER
// ==========================================
const client = mqtt.connect(brokerUrl, {
  clientId: clientId,
  keepalive: 60,
  clean: true,
});

client.on('connect', () => {
  connectionDot.className = 'dot connected';
  connectionStatus.textContent = 'Connected to MQTT Broker (EMQX)';
  console.log('Terhubung ke Broker MQTT!');
  
  // Berlangganan (Subscribe) ke data dari ESP32
  client.subscribe(topic_lampu);
  client.subscribe(topic_analog);
});

client.on('offline', () => {
  connectionDot.className = 'dot disconnected';
  connectionStatus.textContent = 'Disconnected dari Broker...';
});

// ==========================================
// 4. TERIMA DATA DARI ESP32
// ==========================================
client.on('message', (topic, message) => {
  const payload = message.toString();
  
  if (topic === topic_lampu) {
    // Payload dari ESP32 V2 hanyalah satu angka (misal "3" untuk menyalakan L3)
    const activeLamp = parseInt(payload);
    for (let i = 1; i <= 10; i++) {
      const led = document.getElementById(`led${i}`);
      if (activeLamp === i) {
        led.classList.add('on');
      } else {
        led.classList.remove('on');
      }
    }
  } 
  else if (topic === topic_analog) {
    // Payload format: "A1,A2" (contoh: "125,450")
    const values = payload.split(',');
    if (values.length === 2) {
      const a1 = parseInt(values[0]);
      const a2 = parseInt(values[1]);
      
      // Update Ubin Besar Analog
      document.getElementById('a1Val').innerText = a1;
      document.getElementById('a2Val').innerText = a2;
      
      // Update Grafik
      const now = new Date();
      const timeStr = now.getHours().toString().padStart(2, '0') + ':' + 
                      now.getMinutes().toString().padStart(2, '0') + ':' + 
                      now.getSeconds().toString().padStart(2, '0');
      
      addData(trendChart, timeStr, a1, a2);
      tsElement.innerText = timeStr;
    }
  }
});

// ==========================================
// 5. KIRIM PERINTAH PUSHBUTTON KE ESP32
// ==========================================
for (let i = 1; i <= 5; i++) {
  const btn = document.getElementById(`btn${i}`);
  const topic = `${topic_tombol_prefix}${i}`;
  
  // Saat ditahan (Kirim 1)
  const pressBtn = (e) => {
    if(e) e.preventDefault(); // Mencegah klik ganda di mobile
    btn.classList.add('active');
    client.publish(topic, "1");
  };

  btn.addEventListener('mousedown', pressBtn);
  btn.addEventListener('touchstart', pressBtn);

  // Saat dilepas (Kirim 0)
  const releaseBtn = () => {
    btn.classList.remove('active');
    client.publish(topic, "0");
  };

  btn.addEventListener('mouseup', releaseBtn);
  btn.addEventListener('mouseleave', releaseBtn); // Mencegah nyangkut saat mouse keluar
  btn.addEventListener('touchend', releaseBtn);
}
