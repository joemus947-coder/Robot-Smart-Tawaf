
// ==========================================
// NEXUS ROBOTICS - MAIN JAVASCRIPT
// ESP32 + L298N + ESP32-CAM + DFPLAYER MINI
// ==========================================

const $ = (id) => document.getElementById(id);

const state = {
  socket: null,
  connected: false,
  cameraConnected: false,
  audioEnabled: false,
  isPlaying: false,
  currentTrack: 1,
  volume: 20,
  speed: 50,
  joystickX: 0,
  joystickY: 0,
  joystickActive: false,
  emergencyStopped: false
};

let toastTimer;
let movementTimer;
let activeFilter = "all";

// ==========================================
// ACTIVITY LOG & COMPONENT MONITOR
// ==========================================

const LOG_STORAGE = "nexus_activity_logs";
const THEME_STORAGE = "nexus_theme";
const MAX_LOGS = 500;

let activityLogs = [];

const componentHealth = {
  "ESP32": {
    status: "unknown",
    message: "Waiting for connection"
  },
  "Motor Driver": {
    status: "unknown",
    message: "Waiting for diagnostic data"
  },
  "IR Sensors": {
    status: "unknown",
    message: "Waiting for diagnostic data"
  },
  "DFPlayer Mini": {
    status: "unknown",
    message: "Waiting for diagnostic data"
  },
  "Speaker": {
    status: "unknown",
    message: "No diagnostic feedback"
  },
  "ESP32-CAM": {
    status: "unknown",
    message: "Waiting for camera connection"
  }
};

function loadActivityLogs() {
  try {
    const saved = localStorage.getItem(LOG_STORAGE);
    activityLogs = saved ? JSON.parse(saved) : [];

    if (!Array.isArray(activityLogs)) {
      activityLogs = [];
    }
  } catch (error) {
    activityLogs = [];
  }

  renderActivityLogs();
}

function saveActivityLogs() {
  try {
    localStorage.setItem(
      LOG_STORAGE,
      JSON.stringify(activityLogs.slice(0, MAX_LOGS))
    );
  } catch (error) {
    console.warn("Unable to save activity logs:", error);
  }
}

function logActivity(component, message, type = "info") {
  const log = {
    id: Date.now() + Math.random(),
    time: new Date().toISOString(),
    component,
    message,
    type
  };

  activityLogs.unshift(log);
  activityLogs = activityLogs.slice(0, MAX_LOGS);

  saveActivityLogs();
  renderActivityLogs();
}

function escapeLogText(value) {
  return String(value).replace(/[&<>"']/g, char => {
    const entities = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#039;"
    };

    return entities[char];
  });
}

function formatLogTime(value) {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "-";
  }

  return date.toLocaleString();
}

function renderActivityLogs() {
  const table = $("activityTableBody");
  if (!table) return;

  const filtered = activeFilter === "all"
    ? activityLogs
    : activityLogs.filter(log => log.type === activeFilter);

  if (filtered.length === 0) {
    table.innerHTML = `
      <tr>
        <td colspan="4" class="empty-log">
          No activity records found.
        </td>
      </tr>
    `;
  } else {
    table.innerHTML = filtered.map(log => `
      <tr>
        <td>${escapeLogText(formatLogTime(log.time))}</td>
        <td>${escapeLogText(log.component)}</td>
        <td>
          <span class="log-status ${escapeLogText(log.type)}">
            ${escapeLogText(log.type.toUpperCase())}
          </span>
        </td>
        <td>${escapeLogText(log.message)}</td>
      </tr>
    `).join("");
  }

  updateHealthCounters();

  const total = $("totalLogs");
  if (total) total.textContent = activityLogs.length;
}

function updateHealthCounters() {
  const values = Object.values(componentHealth);

  const healthy = values.filter(item => item.status === "success").length;
  const warning = values.filter(item => item.status === "warning").length;
  const errors = values.filter(item => item.status === "error").length;

  if ($("healthyComponents")) {
    $("healthyComponents").textContent = healthy;
  }

  if ($("warningComponents")) {
    $("warningComponents").textContent = warning;
  }

  if ($("errorComponents")) {
    $("errorComponents").textContent = errors;
  }

  Object.entries(componentHealth).forEach(([name, data]) => {
    const card = document.querySelector(
      `[data-component="${CSS.escape(name)}"]`
    );

    if (!card) return;

    const status = card.querySelector(".component-status");
    const message = card.querySelector(".component-message");

    if (status) {
      status.textContent = data.status.toUpperCase();
      status.className = `component-status ${data.status}`;
    }

    if (message) {
      message.textContent = data.message;
    }
  });
}

function updateComponentHealth(name, status, message) {
  if (!Object.prototype.hasOwnProperty.call(componentHealth, name)) {
    return;
  }

  const allowedStatuses = ["success", "warning", "error", "unknown"];

  if (!allowedStatuses.includes(status)) {
    status = "unknown";
  }

  const previous = componentHealth[name];

  if (
    previous.status !== status ||
    previous.message !== message
  ) {
    componentHealth[name] = {
      status,
      message: message || "No additional information"
    };

    const logType = status === "success"
      ? "success"
      : status === "unknown"
        ? "info"
        : status;

    logActivity(name, message || `Status changed to ${status}`, logType);
  }

  updateHealthCounters();
}

// ==========================================
// AUTOMATIC ACTIVITY LOG PAGE
// ==========================================

function createActivityPage() {
  const nav = document.querySelector(".sidebar nav");
  const content = document.querySelector(".content");

  if (!nav || !content) return;

  if (!$("activity")) {
    const settingsPage = $("settings");

    const activityHTML = `
      <section class="page" id="activity">
        <div class="section-intro">
          <span class="eyebrow">SYSTEM DIAGNOSTICS</span>
          <h2>Activity Log & Hardware Monitor</h2>
          <p>Monitor component status and review system activities.</p>
        </div>

        <div class="activity-stats">
          <div class="activity-stat">
            <span>Total Logs</span>
            <strong id="totalLogs">0</strong>
          </div>
          <div class="activity-stat">
            <span>Healthy</span>
            <strong id="healthyComponents">0</strong>
          </div>
          <div class="activity-stat">
            <span>Warning</span>
            <strong id="warningComponents">0</strong>
          </div>
          <div class="activity-stat">
            <span>Errors</span>
            <strong id="errorComponents">0</strong>
          </div>
        </div>

        <div class="panel component-panel">
          <div class="panel-heading">
            <div>
              <h3>Hardware Component Monitor</h3>
              <p>Live diagnostic information from the robot</p>
            </div>
            <i class="fa-solid fa-microchip"></i>
          </div>

          <div class="component-grid">
            ${Object.keys(componentHealth).map(name => `
              <div class="component-card" data-component="${name}">
                <div class="component-card-top">
                  <strong>${name}</strong>
                  <span class="component-status unknown">UNKNOWN</span>
                </div>
                <p class="component-message">Waiting for diagnostic data</p>
              </div>
            `).join("")}
          </div>

          <p class="control-note">
            UNKNOWN means the component has not provided diagnostic feedback.
            It does not necessarily mean the component is faulty.
          </p>
        </div>

        <div class="panel activity-panel">
          <div class="panel-heading">
            <div>
              <h3>System Activity History</h3>
              <p>Recorded events and hardware notifications</p>
            </div>
            <i class="fa-solid fa-clock-rotate-left"></i>
          </div>

          <div class="activity-toolbar">
            <div class="activity-filters">
              <button class="filter-btn active" data-filter="all">All</button>
              <button class="filter-btn" data-filter="success">Success</button>
              <button class="filter-btn" data-filter="warning">Warning</button>
              <button class="filter-btn" data-filter="error">Error</button>
              <button class="filter-btn" data-filter="info">Info</button>
            </div>

            <div class="activity-actions">
              <button class="secondary-btn" id="exportLogs">
                <i class="fa-solid fa-download"></i> Export CSV
              </button>
              <button class="secondary-btn" id="clearLogs">
                <i class="fa-solid fa-trash"></i> Clear Logs
              </button>
            </div>
          </div>

          <div class="activity-table-wrap">
            <table class="activity-table">
              <thead>
                <tr>
                  <th>Date & Time</th>
                  <th>Component</th>
                  <th>Type</th>
                  <th>Description</th>
                </tr>
              </thead>
              <tbody id="activityTableBody"></tbody>
            </table>
          </div>
        </div>
      </section>
    `;

    if (settingsPage) {
      settingsPage.insertAdjacentHTML("beforebegin", activityHTML);
    } else {
      content.insertAdjacentHTML("beforeend", activityHTML);
    }
  }

  if (!document.querySelector('[data-page="activity"]')) {
    nav.insertAdjacentHTML("beforeend", `
      <button class="nav-link" data-page="activity">
        <i class="fa-solid fa-clock-rotate-left"></i>
        Activity Log
      </button>
    `);
  }

  $("activity").querySelectorAll("[data-filter]").forEach(button => {
    button.addEventListener("click", () => {
      activeFilter = button.dataset.filter;

      document.querySelectorAll(".filter-btn").forEach(item => {
        item.classList.toggle("active", item === button);
      });

      renderActivityLogs();
    });
  });

  $("clearLogs").addEventListener("click", () => {
    if (!confirm("Are you sure you want to clear all activity logs?")) {
      return;
    }

    activityLogs = [];
    saveActivityLogs();
    renderActivityLogs();
    showToast("Activity logs cleared.");
  });

  $("exportLogs").addEventListener("click", exportActivityLogs);
}

function exportActivityLogs() {
  if (activityLogs.length === 0) {
    showToast("There are no logs to export.");
    return;
  }

  const rows = [
    ["Date & Time", "Component", "Type", "Description"],
    ...activityLogs.map(log => [
      formatLogTime(log.time),
      log.component,
      log.type,
      log.message
    ])
  ];

  const csv = rows.map(row =>
    row.map(value =>
      `"${String(value).replace(/"/g, '""')}"`
    ).join(",")
  ).join("\n");

  const blob = new Blob(["\uFEFF" + csv], {
    type: "text/csv;charset=utf-8;"
  });

  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");

  link.href = url;
  link.download = "NEXUS_Activity_Log.csv";
  link.click();

  setTimeout(() => URL.revokeObjectURL(url), 1000);

  showToast("Activity log exported.");
}

// ==========================================
// DARK MODE / LIGHT MODE
// ==========================================

function createThemeButton() {
  const topbarRight = document.querySelector(".topbar-right");
  if (!topbarRight || $("themeToggle")) return;

  const button = document.createElement("button");

  button.id = "themeToggle";
  button.className = "theme-toggle";
  button.type = "button";
  button.title = "Switch theme";
  button.setAttribute("aria-label", "Switch theme");

  button.innerHTML = `
    <i class="fa-solid fa-moon" id="themeIcon"></i>
  `;

  const status = $("connectionStatus");

  if (status) {
    topbarRight.insertBefore(button, status);
  } else {
    topbarRight.prepend(button);
  }

  button.addEventListener("click", () => {
    const current = document.body.dataset.theme || "light";
    setTheme(current === "light" ? "dark" : "light");
  });
}

function setTheme(theme) {
  const selectedTheme = theme === "dark" ? "dark" : "light";

  document.body.dataset.theme = selectedTheme;

  localStorage.setItem(THEME_STORAGE, selectedTheme);

  const icon = $("themeIcon");
  const button = $("themeToggle");

  if (icon) {
    icon.className = selectedTheme === "dark"
      ? "fa-solid fa-sun"
      : "fa-solid fa-moon";
  }

  if (button) {
    button.title = selectedTheme === "dark"
      ? "Switch to Light Mode"
      : "Switch to Dark Mode";

    button.setAttribute("aria-label", button.title);
  }
}

function initializeTheme() {
  createThemeButton();

  const savedTheme = localStorage.getItem(THEME_STORAGE) || "light";
  setTheme(savedTheme);
}

// ==========================================
// NOTIFICATION
// ==========================================

function showToast(message) {
  const toast = $("toast");
  if (!toast) return;

  toast.textContent = message;
  toast.classList.add("show");

  clearTimeout(toastTimer);

  toastTimer = setTimeout(() => {
    toast.classList.remove("show");
  }, 2600);
}

// ==========================================
// PAGE NAVIGATION
// ==========================================

const pageNames = {
  dashboard: "Dashboard",
  controller: "Robot Controller",
  camera: "Camera Monitoring",
  activity: "Activity Log",
  settings: "Settings"
};

function openPage(page) {
  document.querySelectorAll(".page").forEach(section => {
    section.classList.toggle("active", section.id === page);
  });

  document.querySelectorAll(".nav-link").forEach(button => {
    button.classList.toggle("active", button.dataset.page === page);
  });

  $("pageTitle").textContent = pageNames[page] || "Dashboard";
  $("sidebar").classList.remove("open");

  if (page === "camera" && state.cameraConnected) {
    refreshCamera();
  }

  if (page === "activity") {
    renderActivityLogs();
  }
}

function initializeNavigation() {
  document.querySelectorAll(".nav-link").forEach(button => {
    button.addEventListener("click", () => {
      openPage(button.dataset.page);
    });
  });

  document.querySelectorAll("[data-goto]").forEach(button => {
    button.addEventListener("click", () => {
      openPage(button.dataset.goto);
    });
  });

  $("menuBtn").addEventListener("click", () => {
    $("sidebar").classList.toggle("open");
  });
}

// ==========================================
// ESP32 WEBSOCKET CONNECTION
// ==========================================

function getWebSocketURL() {
  return $("wsUrl").value.trim();
}

function connectESP32() {
  const url = getWebSocketURL();

  if (!url) {
    showToast("Please enter the ESP32 WebSocket URL.");
    return;
  }

  if (state.socket) {
    state.socket.onopen = null;
    state.socket.onclose = null;
    state.socket.onerror = null;
    state.socket.onmessage = null;

    try {
      state.socket.close();
    } catch (error) {}
  }

  updateConnectionUI(false, "Connecting...");

  logActivity("ESP32", "Attempting to connect to ESP32.", "info");

  try {
    const socket = new WebSocket(url);
    state.socket = socket;

    socket.onopen = () => {
      if (state.socket !== socket) return;

      state.connected = true;

      updateConnectionUI(true, "Connected");

      showToast("ESP32 connected successfully.");

      sendCommand({
        type: "status"
      });
    };

    socket.onmessage = (event) => {
      if (state.socket !== socket) return;

      try {
        const data = JSON.parse(event.data);
        handleESP32Data(data);
      } catch (error) {
        console.log("ESP32 message:", event.data);
        logActivity("ESP32", "Received invalid JSON data.", "warning");
      }
    };

    socket.onerror = () => {
      if (state.socket !== socket) return;

      updateConnectionUI(false, "Connection error");
    };

    socket.onclose = () => {
      if (state.socket !== socket) return;

      state.connected = false;

      updateConnectionUI(false, "Disconnected");
      stopMovement(false);
    };

  } catch (error) {
    updateConnectionUI(false, "Connection failed");
    showToast("Unable to connect. Check the WebSocket URL.");
  }
}

function updateConnectionUI(connected, message) {
  const previous = state.connected;

  state.connected = connected;

  $("sideConnection").textContent = message;

  $("dashboardConnection").textContent =
    connected ? "Online" : "Offline";

  $("connectionStatus").innerHTML = `
    <span class="connection-dot ${connected ? "online" : ""}"></span>
    ${message}
  `;

  $("sideDot").classList.toggle("online", connected);

  if (previous !== connected) {
    logActivity(
      "ESP32",
      connected ? "ESP32 connected successfully." : message,
      connected ? "success" : "error"
    );

    updateComponentHealth(
      "ESP32",
      connected ? "success" : "error",
      connected ? "Main controller connected" : message
    );
  }
}

function sendCommand(data) {
  if (!state.socket || state.socket.readyState !== WebSocket.OPEN) {
    return false;
  }

  try {
    state.socket.send(JSON.stringify(data));
    return true;
  } catch (error) {
    logActivity("ESP32", "Failed to send command.", "error");
    return false;
  }
}

function handleESP32Data(data) {
  if (data.status) {
    console.log("Robot status:", data.status);
  }

  if (typeof data.speed === "number") {
    $("dashboardSpeed").textContent = `${data.speed}%`;
  }

  if (typeof data.audio === "boolean") {
    setAudioUI(data.audio);
  }

  // Hardware diagnostics received from ESP32 firmware.
  if (data.components && typeof data.components === "object") {
    const diagnosticMap = {
      esp32: "ESP32",
      motorDriver: "Motor Driver",
      irSensors: "IR Sensors",
      dfplayer: "DFPlayer Mini",
      speaker: "Speaker",
      camera: "ESP32-CAM"
    };

    Object.entries(diagnosticMap).forEach(([key, name]) => {
      const item = data.components[key];

      if (!item || typeof item !== "object") return;

      updateComponentHealth(
        name,
        item.status || "unknown",
        item.message || "Diagnostic data received"
      );
    });
  }
}

// ==========================================
// MOVEMENT CONTROLLER - VIRTUAL JOYSTICK
// ==========================================

const joystick = $("joystick");
const joystickKnob = $("joystickKnob");

const joystickLimit = 72;

function updateJoystickPosition(event) {
  const rect = joystick.getBoundingClientRect();

  const centerX = rect.left + rect.width / 2;
  const centerY = rect.top + rect.height / 2;

  let x = event.clientX - centerX;
  let y = event.clientY - centerY;

  const distance = Math.sqrt(x * x + y * y);

  if (distance > joystickLimit) {
    const ratio = joystickLimit / distance;
    x *= ratio;
    y *= ratio;
  }

  joystickKnob.style.left = `calc(50% + ${x}px)`;
  joystickKnob.style.top = `calc(50% + ${y}px)`;

  state.joystickX = Number((x / joystickLimit).toFixed(2));
  state.joystickY = Number((-y / joystickLimit).toFixed(2));

  updateMovementStatus();
  transmitMovement();
}

function updateMovementStatus() {
  const x = state.joystickX;
  const y = state.joystickY;

  let direction = "STOPPED";

  if (Math.abs(x) < 0.15 && Math.abs(y) < 0.15) {
    direction = "STOPPED";
  } else if (Math.abs(y) > Math.abs(x)) {
    direction = y > 0 ? "FORWARD" : "BACKWARD";
  } else {
    direction = x > 0 ? "RIGHT" : "LEFT";
  }

  $("movementStatus").textContent = direction;
}

function transmitMovement() {
  if (!state.connected || state.emergencyStopped) return;

  sendCommand({
    type: "movement",
    x: state.joystickX,
    y: state.joystickY,
    speed: state.speed
  });
}

function startMovement(event) {
  if (!state.connected) {
    showToast("Connect the ESP32 before controlling the robot.");
    return;
  }

  if (state.emergencyStopped) {
    showToast("Release Emergency Stop before moving.");
    return;
  }

  event.preventDefault();

  state.joystickActive = true;

  logActivity("Motor Driver", "Joystick movement started.", "info");

  try {
    joystick.setPointerCapture(event.pointerId);
  } catch (error) {}

  updateJoystickPosition(event);

  clearInterval(movementTimer);

  movementTimer = setInterval(() => {
    if (state.joystickActive) {
      transmitMovement();
    }
  }, 100);
}

function moveJoystick(event) {
  if (!state.joystickActive) return;

  event.preventDefault();
  updateJoystickPosition(event);
}

function stopMovement(sendStop = true) {
  const wasMoving =
    state.joystickActive ||
    Math.abs(state.joystickX) > 0.01 ||
    Math.abs(state.joystickY) > 0.01;

  state.joystickActive = false;
  state.joystickX = 0;
  state.joystickY = 0;

  clearInterval(movementTimer);

  joystickKnob.style.left = "50%";
  joystickKnob.style.top = "50%";

  updateMovementStatus();

  if (sendStop && state.connected) {
    sendCommand({
      type: "movement",
      x: 0,
      y: 0,
      speed: 0,
      command: "stop"
    });

    if (wasMoving) {
      logActivity("Motor Driver", "Robot movement stopped.", "success");
    }
  }
}

joystick.addEventListener("pointerdown", startMovement);
joystick.addEventListener("pointermove", moveJoystick);

joystick.addEventListener("pointerup", () => {
  stopMovement(true);
});

joystick.addEventListener("pointercancel", () => {
  stopMovement(true);
});

joystick.addEventListener("lostpointercapture", () => {
  if (state.joystickActive) stopMovement(true);
});

// ==========================================
// MOTOR SPEED
// ==========================================

$("speedSlider").addEventListener("input", (event) => {
  state.speed = Number(event.target.value);

  $("speedValue").textContent = `${state.speed}%`;
  $("dashboardSpeed").textContent = `${state.speed}%`;

  if (state.joystickActive) {
    transmitMovement();
  }
});

$("speedSlider").addEventListener("change", () => {
  logActivity(
    "Motor Driver",
    `Motor speed adjusted to ${state.speed}%.`,
    "info"
  );
});

// ==========================================
// EMERGENCY STOP
// ==========================================

$("emergencyBtn").addEventListener("click", () => {
  state.emergencyStopped = true;

  stopMovement(true);

  sendCommand({
    type: "emergency_stop",
    command: "stop"
  });

  $("movementStatus").textContent = "EMERGENCY STOP";

  logActivity(
    "Motor Driver",
    "Emergency stop activated.",
    "warning"
  );

  showToast("Emergency stop command sent.");
});

$("movementStatus").addEventListener("click", () => {
  if (!state.emergencyStopped) return;

  state.emergencyStopped = false;

  $("movementStatus").textContent = "STOPPED";

  logActivity(
    "Motor Driver",
    "Emergency stop released. Movement is ready.",
    "success"
  );

  showToast("Movement control is ready.");
});

// ==========================================
// AUDIO CONTROLLER - DFPLAYER MINI
// ==========================================

function setAudioUI(enabled) {
  const previous = state.audioEnabled;

  state.audioEnabled = enabled;

  $("audioToggle").classList.toggle("on", enabled);
  $("audioStatus").textContent = enabled ? "ON" : "OFF";
  $("dashboardAudio").textContent = enabled ? "ON" : "OFF";

  $("audioToggle").setAttribute("aria-pressed", String(enabled));

  document.querySelectorAll(".audio-control-btn, .track-item")
    .forEach(button => {
      button.disabled = !enabled;
    });

  if (previous !== enabled) {
    logActivity(
      "DFPlayer Mini",
      enabled ? "Audio system enabled." : "Audio system disabled.",
      enabled ? "success" : "info"
    );
  }
}

function audioCommand(action, extra = {}) {
  if (!state.connected) {
    showToast("Connect ESP32 before using audio controls.");
    return false;
  }

  return sendCommand({
    type: "audio",
    action,
    ...extra
  });
}

$("audioToggle").addEventListener("click", () => {
  const nextState = !state.audioEnabled;

  if (audioCommand(nextState ? "enable" : "disable")) {
    setAudioUI(nextState);

    showToast(
      nextState ? "Audio system enabled." : "Audio system disabled."
    );
  }
});

function playTrack(trackNumber) {
  if (!state.audioEnabled) {
    showToast("Turn on the audio system first.");
    return;
  }

  const success = audioCommand("play", {
    track: trackNumber
  });

  if (!success) return;

  state.currentTrack = trackNumber;
  state.isPlaying = true;

  $("trackName").textContent = getTrackName(trackNumber);

  $("trackNumber").textContent =
    `Track ${String(trackNumber).padStart(2, "0")}`;

  updatePlayButton();

  document.querySelectorAll(".track-item").forEach(item => {
    item.classList.toggle(
      "selected",
      Number(item.dataset.track) === trackNumber
    );
  });

  logActivity(
    "DFPlayer Mini",
    `Playing track ${trackNumber}: ${getTrackName(trackNumber)}.`,
    "success"
  );
}

function getTrackName(number) {
  const names = {
    1: "Welcome",
    2: "Robot Starting",
    3: "Warning",
    4: "Moving Forward",
    5: "Shutdown"
  };

  return names[number] || `Track ${number}`;
}

function updatePlayButton() {
  $("playPause").innerHTML = state.isPlaying
    ? '<i class="fa-solid fa-pause"></i>'
    : '<i class="fa-solid fa-play"></i>';

  $("playPause").setAttribute(
    "aria-label",
    state.isPlaying ? "Pause" : "Play"
  );
}

$("playPause").addEventListener("click", () => {
  if (!state.audioEnabled) {
    showToast("Turn on the audio system first.");
    return;
  }

  const action = state.isPlaying ? "pause" : "resume";

  if (audioCommand(action)) {
    state.isPlaying = !state.isPlaying;
    updatePlayButton();

    logActivity(
      "DFPlayer Mini",
      state.isPlaying ? "Audio playback resumed." : "Audio playback paused.",
      "info"
    );
  }
});

$("previousTrack").addEventListener("click", () => {
  if (!state.audioEnabled) return;

  const previous = state.currentTrack <= 1
    ? 5
    : state.currentTrack - 1;

  playTrack(previous);
});

$("nextTrack").addEventListener("click", () => {
  if (!state.audioEnabled) return;

  const next = state.currentTrack >= 5
    ? 1
    : state.currentTrack + 1;

  playTrack(next);
});

document.querySelectorAll(".track-item").forEach(button => {
  button.addEventListener("click", () => {
    playTrack(Number(button.dataset.track));
  });
});

$("volumeSlider").addEventListener("input", (event) => {
  state.volume = Number(event.target.value);
  $("volumeValue").textContent = state.volume;

  if (state.audioEnabled && state.connected) {
    sendCommand({
      type: "audio",
      action: "volume",
      volume: state.volume
    });
  }
});

$("volumeSlider").addEventListener("change", () => {
  logActivity(
    "DFPlayer Mini",
    `Volume adjusted to ${state.volume}.`,
    "info"
  );
});

// ==========================================
// ESP32-CAM CAMERA
// ==========================================

function getCameraURL() {
  return $("cameraUrl").value.trim();
}

function refreshCamera() {
  const url = getCameraURL();

  if (!url) {
    showToast("Enter the camera stream URL first.");
    return;
  }

  state.cameraConnected = false;

  $("cameraStatus").textContent = "CONNECTING";
  $("dashboardCamera").textContent = "Connecting";

  $("cameraPlaceholder").style.display = "flex";
  $("cameraStream").style.display = "none";

  logActivity("ESP32-CAM", "Attempting to connect to camera.", "info");

  const separator = url.includes("?") ? "&" : "?";

  $("cameraStream").src = `${url}${separator}t=${Date.now()}`;
}

$("cameraStream").addEventListener("load", () => {
  const previous = state.cameraConnected;

  state.cameraConnected = true;

  $("cameraStream").style.display = "block";
  $("cameraPlaceholder").style.display = "none";

  $("cameraStatus").textContent = "LIVE";
  $("dashboardCamera").textContent = "Connected";

  if (!previous) {
    logActivity("ESP32-CAM", "Camera stream connected.", "success");

    updateComponentHealth(
      "ESP32-CAM",
      "success",
      "Camera stream connected"
    );
  }
});

$("cameraStream").addEventListener("error", () => {
  state.cameraConnected = false;

  $("cameraStream").style.display = "none";
  $("cameraPlaceholder").style.display = "flex";

  $("cameraStatus").textContent = "OFFLINE";
  $("dashboardCamera").textContent = "Not connected";

  logActivity("ESP32-CAM", "Camera stream failed or disconnected.", "error");

  updateComponentHealth(
    "ESP32-CAM",
    "error",
    "Camera stream failed or disconnected"
  );
});

$("connectCamera").addEventListener("click", refreshCamera);

$("snapshotCamera").addEventListener("click", () => {
  const url = $("snapshotUrl").value.trim();

  if (!url) {
    showToast("Enter the snapshot URL first.");
    return;
  }

  window.open(url, "_blank", "noopener");

  logActivity("ESP32-CAM", "Snapshot page opened.", "info");
});

$("fullscreenCamera").addEventListener("click", async () => {
  const frame = $("cameraStream");

  if (!state.cameraConnected) {
    showToast("Connect the camera first.");
    return;
  }

  try {
    if (frame.requestFullscreen) {
      await frame.requestFullscreen();
    } else if (frame.webkitRequestFullscreen) {
      frame.webkitRequestFullscreen();
    }
  } catch (error) {
    showToast("Fullscreen is not available on this device.");
  }
});

// ==========================================
// SETTINGS
// ==========================================

function loadSettings() {
  const savedWS = localStorage.getItem("nexus_ws_url");
  const savedCamera = localStorage.getItem("nexus_camera_url");
  const savedSnapshot = localStorage.getItem("nexus_snapshot_url");

  if (savedWS) $("wsUrl").value = savedWS;
  if (savedCamera) $("cameraUrl").value = savedCamera;
  if (savedSnapshot) $("snapshotUrl").value = savedSnapshot;
}

$("saveConnection").addEventListener("click", () => {
  const url = getWebSocketURL();

  if (!url.startsWith("ws://") && !url.startsWith("wss://")) {
    showToast("Please enter a valid WebSocket URL.");
    return;
  }

  localStorage.setItem("nexus_ws_url", url);

  connectESP32();
});

$("saveCamera").addEventListener("click", () => {
  localStorage.setItem("nexus_camera_url", getCameraURL());

  localStorage.setItem(
    "nexus_snapshot_url",
    $("snapshotUrl").value.trim()
  );

  showToast("Camera settings saved.");

  logActivity("Settings", "Camera settings updated.", "success");
});

// ==========================================
// INITIALIZATION
// ==========================================

function initialize() {
  createActivityPage();
  initializeTheme();
  initializeNavigation();

  loadActivityLogs();
  loadSettings();

  setAudioUI(false);
  updatePlayButton();

  $("dashboardSpeed").textContent = `${state.speed}%`;
  $("speedValue").textContent = `${state.speed}%`;

  updateConnectionUI(false, "Disconnected");

  logActivity(
    "System",
    "NEXUS Robotics dashboard initialized.",
    "success"
  );

  updateHealthCounters();

  // No automatic hardware connection.
  // Use Settings > Save & Connect to connect.
}

initialize();

// ==========================================
// SAFETY: STOP MOTOR WHEN PAGE IS HIDDEN
// ==========================================

window.addEventListener("pagehide", () => {
  stopMovement(true);
});
