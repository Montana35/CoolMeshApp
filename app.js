const CHANNELS_STORAGE_KEY = 'coolmesh.channels';
const NODE_IDENTITY_STORAGE_KEY = 'coolmesh.node-identity';
const TRANSPORT_STORAGE_KEY = 'coolmesh.transport';
const MQTT_KEY_STORAGE_KEY = 'coolmesh.seng3240-key';
const MQTT_URL = 'wss://jolly-star-7fed.chrisivongxay.workers.dev/mqtt';
const MQTT_USERNAME = 'meshdev';
const MQTT_PASSWORD = 'large4cats';
const MQTT_ROOT = 'msh/US';
const MQTT_CHANNEL = 'SENG3240';
const MQTT_TOPIC = `${MQTT_ROOT}/2/e/${MQTT_CHANNEL}`;
const SENSOR_API_URL = 'https://nodered.nicktorstenson.com/sensor-api';
const SENSOR_FIELDS = [
  ['verification_key', 'Verification key', 'Christian'],
  ['ambient_temperature', 'Ambient temperature', 'Brandon'],
  ['ambient_humidity', 'Ambient humidity', 'Brandon'],
  ['barometric_pressure', 'Barometric pressure', 'Brandon'],
  ['soil_humidity', 'Soil humidity 1', 'John'],
  ['soil_humidity_2', 'Soil humidity 2', 'Ahmed'],
  ['door_open', 'Door', 'Jose'],
  ['light_level', 'Light level', 'Ed'],
  ['temperature', 'Temperature', 'Ed'],
  ['is_at_school', 'At school', 'Vincent'],
  ['air_quality', 'Air quality', 'Nick'],
  ['grade', 'Grade', 'Jenni']
];

const elements = {
  channelList: document.querySelector('#channel-list'),
  channelEmpty: document.querySelector('#channel-empty'),
  addChannel: document.querySelector('#add-channel-button'),
  headerAddChannel: document.querySelector('#header-add-channel-button'),
  channelDialog: document.querySelector('#channel-dialog'),
  channelForm: document.querySelector('#channel-form'),
  channelName: document.querySelector('#channel-name'),
  channelError: document.querySelector('#dialog-error'),
  closeChannelDialog: document.querySelector('#close-dialog-button'),
  connect: document.querySelector('#connect-button'),
  deviceAction: document.querySelector('#device-action'),
  deviceDialog: document.querySelector('#device-dialog'),
  closeDeviceDialog: document.querySelector('#close-device-dialog-button'),
  scanDevices: document.querySelector('#scan-devices-button'),
  radioSelect: document.querySelector('#radio-device-select'),
  connectRadio: document.querySelector('#connect-radio-button'),
  deviceDialogCopy: document.querySelector('#device-dialog-copy'),
  connectionStatus: document.querySelector('#connection-status'),
  connectionLabel: document.querySelector('#connection-label'),
  deviceDescription: document.querySelector('#device-description'),
  serialStatus: document.querySelector('#serial-status'),
  serialLabel: document.querySelector('#serial-label'),
  serialBaudRate: document.querySelector('#serial-baud-rate'),
  serialConnect: document.querySelector('#serial-connect-button'),
  mqttStatus: document.querySelector('#mqtt-status'),
  mqttLabel: document.querySelector('#mqtt-label'),
  mqttConnect: document.querySelector('#mqtt-connect-button'),
  mqttCard: document.querySelector('#mqtt-card'),
  transportToggle: document.querySelector('#transport-toggle'),
  loraLabel: document.querySelector('#lora-label'),
  mqttToggleLabel: document.querySelector('#mqtt-label-toggle'),
  activeChannelTitle: document.querySelector('#active-channel-title'),
  activeChannelDescription: document.querySelector('#active-channel-description'),
  messageForm: document.querySelector('#message-form'),
  messageInput: document.querySelector('#message-input'),
  sendButton: document.querySelector('#send-button'),
  composerNote: document.querySelector('#composer-note'),
  messagesArea: document.querySelector('#messages-area'),
  welcomeMessage: document.querySelector('#welcome-message'),
  clearMessages: document.querySelector('#clear-message-log'),
  sensorGrid: document.querySelector('#sensor-grid'),
  sensorStatus: document.querySelector('#sensor-api-status'),
  sensorRefresh: document.querySelector('#sensor-refresh'),
  sensorUpdated: document.querySelector('#sensor-updated'),
  mqttLog: document.querySelector('#mqtt-log'),
  mqttMessage: document.querySelector('#mqtt-message-input'),
  mqttSend: document.querySelector('#mqtt-send-button'),
  mqttChangeKey: document.querySelector('#mqtt-change-key-button'),
  mqttKeyDialog: document.querySelector('#mqtt-key-dialog'),
  mqttKeyForm: document.querySelector('#mqtt-key-form'),
  mqttKeyInput: document.querySelector('#mqtt-key-input'),
  mqttKeyError: document.querySelector('#mqtt-key-error'),
  closeMqttKey: document.querySelector('#close-mqtt-key-button'),
  cancelMqttKey: document.querySelector('#cancel-mqtt-key-button')
};

let channels = loadChannels();
let activeChannelId = null;
let radioChannels = null;
let radioDevice = null;
let radioConnected = false;
let eventSocket = null;
let messages = [];
let mqttMessages = [];
let mqttClient = null;
let mqttSubscribedTopic = null;
let mqttNodeId = '';
let mqttKey = '';
let transportMode = 'mqtt';
let toastTimer;
let sensorRequestActive = false;
let serialPort = null;
let serialReader = null;
let serialReadTask = null;
let serialActivityTimeout = null;

function loadChannels() {
  try {
    const saved = JSON.parse(localStorage.getItem(CHANNELS_STORAGE_KEY) || '[]');
    return Array.isArray(saved)
      ? saved.filter((channel) =>
          channel &&
          typeof channel.id === 'string' &&
          typeof channel.name === 'string'
        )
      : [];
  } catch (error) {
    console.error('Could not load saved channels.', error);
    return [];
  }
}

function saveChannels() {
  try {
    localStorage.setItem(CHANNELS_STORAGE_KEY, JSON.stringify(channels));
  } catch (error) {
    console.error('Could not save channels.', error);
    showToast('Could not save channels in this browser.');
  }
}

function loadNodeIdentity() {
  try {
    const saved = JSON.parse(localStorage.getItem(NODE_IDENTITY_STORAGE_KEY) || 'null');
    if (saved && /^[0-9a-f]{8}$/i.test(saved.nodeId || '')) return saved.nodeId.toLowerCase();
  } catch (error) {
    console.error('Could not load the saved MQTT node identity.', error);
  }
  const identity = crypto.getRandomValues(new Uint32Array(1))[0].toString(16).padStart(8, '0');
  try {
    localStorage.setItem(NODE_IDENTITY_STORAGE_KEY, JSON.stringify({ nodeId: identity }));
  } catch (error) {
    console.error('Could not save the MQTT node identity.', error);
  }
  return identity;
}

async function request(path, options = {}) {
  const response = await fetch(path, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...options.headers }
  });
  let data = {};
  try {
    data = await response.json();
  } catch {
    data = {};
  }
  if (!response.ok) throw new Error(data.detail || `Request failed (${response.status})`);
  return data;
}

function showToast(message) {
  let toast = document.querySelector('#toast');
  if (!toast) {
    toast = document.createElement('div');
    toast.id = 'toast';
    toast.className = 'toast';
    toast.setAttribute('role', 'status');
    toast.setAttribute('aria-live', 'polite');
    document.body.append(toast);
  }
  toast.textContent = message;
  toast.classList.add('visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('visible'), 3500);
}

function setConnectionMessage(message, state = '') {
  elements.connectionLabel.textContent = message;
  elements.connectionStatus.classList.toggle('connected', state === 'connected');
  elements.connectionStatus.classList.toggle('error', state === 'error');
}

function formatSensorValue(key, value) {
  if (value === null || value === undefined || value === '') return '—';
  if (key === 'door_open') {
    if (value === true || value === 1 || value === '1') return 'Open';
    if (value === false || value === 0 || value === '0') return 'Closed';
  }
  return typeof value === 'boolean' ? (value ? 'Yes' : 'No') : String(value);
}

function renderSensors(values, metadata = {}) {
  elements.sensorGrid.replaceChildren();
  for (const [key, label, owner] of SENSOR_FIELDS) {
    const card = document.createElement('article');
    card.className = 'sensor-card';
    const heading = document.createElement('div');
    heading.className = 'sensor-card-heading';
    const title = document.createElement('h3');
    title.textContent = label;
    const source = document.createElement('span');
    source.textContent = owner;
    heading.append(title, source);
    const value = document.createElement('strong');
    value.className = 'sensor-value';
    value.textContent = formatSensorValue(key, values[key]);
    const details = document.createElement('div');
    details.className = 'sensor-card-meta';
    const itemMeta = metadata[key];
    if (itemMeta?.node_id) {
      const node = document.createElement('span');
      node.textContent = itemMeta.node_id;
      details.append(node);
    }
    if (itemMeta?.timestamp) {
      const date = new Date(itemMeta.timestamp);
      const time = document.createElement('time');
      time.dateTime = itemMeta.timestamp;
      time.textContent = Number.isNaN(date.getTime()) ? itemMeta.timestamp : date.toLocaleString();
      details.append(time);
    }
    card.append(heading, value, details);
    elements.sensorGrid.append(card);
  }
}

function setSensorStatus(message, state = '') {
  elements.sensorStatus.textContent = message;
  elements.sensorStatus.classList.toggle('connected', state === 'connected');
  elements.sensorStatus.classList.toggle('error', state === 'error');
}

async function refreshSensors() {
  if (sensorRequestActive) return;
  sensorRequestActive = true;
  elements.sensorRefresh.disabled = true;
  setSensorStatus('Updating…');
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetch(SENSOR_API_URL, { cache: 'no-store', signal: controller.signal });
    if (!response.ok) throw new Error(`Sensor API returned ${response.status}`);
    const result = await response.json();
    if (!result?.values || typeof result.values !== 'object') {
      throw new Error('Sensor API response is missing its values object.');
    }
    renderSensors(result.values, result.meta || {});
    setSensorStatus('Connected', 'connected');
    elements.sensorUpdated.textContent = `Last checked ${new Date().toLocaleTimeString()}`;
  } catch (error) {
    setSensorStatus('Unavailable', 'error');
    elements.sensorUpdated.textContent = error.name === 'AbortError'
      ? 'Sensor API request timed out. Retrying shortly.'
      : `${error.message}. Retrying shortly.`;
  } finally {
    clearTimeout(timeout);
    sensorRequestActive = false;
    elements.sensorRefresh.disabled = false;
  }
}

function visibleChannels() {
  return transportMode === 'lora' && radioChannels ? radioChannels : channels;
}

function renderChannels() {
  const entries = visibleChannels();
  elements.channelList.replaceChildren();
  elements.channelEmpty.hidden = entries.length > 0;
  for (const channel of entries) {
    const item = document.createElement('li');
    const button = document.createElement('button');
    const hash = document.createElement('span');
    const name = document.createElement('span');
    button.type = 'button';
    button.className = `channel-item${channel.id === activeChannelId ? ' active' : ''}`;
    button.setAttribute('aria-current', channel.id === activeChannelId ? 'page' : 'false');
    hash.className = 'hash';
    hash.textContent = '#';
    name.textContent = channel.name;
    button.append(hash, name);
    button.addEventListener('click', () => selectChannel(channel.id));
    item.append(button);
    elements.channelList.append(item);
  }
}

function selectedChannel() {
  return visibleChannels().find((channel) => channel.id === activeChannelId) || null;
}

function selectChannel(id) {
  activeChannelId = id;
  renderChannels();
  renderActiveChannel();
  renderMessages();
  updateComposerState();
  subscribeToActiveChannel();
}

function renderActiveChannel() {
  const channel = selectedChannel();
  elements.activeChannelTitle.textContent = channel ? channel.name : 'Select a channel';
  elements.activeChannelDescription.textContent = channel
    ? transportMode === 'mqtt'
      ? channel.name === MQTT_CHANNEL
        ? `Messages are sent on the ${MQTT_CHANNEL} Meshtastic MQTT channel.`
        : `This browser-only channel is not connected to MQTT; select ${MQTT_CHANNEL} to send.`
      : radioConnected && Number.isInteger(channel.index)
        ? `Messages are sent over LoRa on radio channel ${channel.index}.`
        : 'Connect a Meshtastic radio to load and use its enabled channels.'
    : radioConnected
      ? 'Choose an enabled radio channel to view its messages.'
      : 'Connect a radio or select a channel to start composing.';
  elements.composerNote.textContent = channel
    ? transportMode === 'mqtt'
      ? channel.name !== MQTT_CHANNEL
        ? `Select ${MQTT_CHANNEL}; local channels are not MQTT channels.`
        : mqttClient?.connected ? `Ready to publish on ${MQTT_CHANNEL} via MQTT.` : `Connecting to ${MQTT_CHANNEL} via MQTT…`
      : radioConnected && Number.isInteger(channel.index)
        ? `Ready to send on ${channel.name} via LoRa.`
        : 'Connect a Meshtastic radio to send over LoRa.'
    : 'Connect a radio and select an enabled channel to compose.';
  document.querySelector('#log-channel').textContent = channel?.name || 'No channel';
  document.querySelector('#message-count').textContent = `${messages.filter((message) => message.channelId === channel?.id && message.incoming).length} RECEIVED`;
}

function updateComposerState() {
  const channel = selectedChannel();
  const ready = Boolean(channel) && (
    transportMode === 'mqtt'
      ? channel.name === MQTT_CHANNEL && Boolean(mqttClient?.connected)
      : radioConnected && Number.isInteger(channel.index)
  );
  elements.messageInput.disabled = !ready;
  elements.sendButton.disabled = !ready || !elements.messageInput.value.trim();
  document.querySelectorAll('.format-button').forEach((button) => {
    button.disabled = !ready;
  });
  elements.mqttSend.disabled = !mqttClient?.connected
    || selectedChannel()?.name !== MQTT_CHANNEL
    || !elements.mqttMessage.value.trim();
  renderActiveChannel();
}

function appendFormattedText(parent, text) {
  const pattern = /(\*\*[^*\n]+\*\*|_[^_\n]+_|`[^`\n]+`)/g;
  let cursor = 0;
  let match;
  while ((match = pattern.exec(text)) !== null) {
    parent.append(document.createTextNode(text.slice(cursor, match.index)));
    const token = match[0];
    const element = token.startsWith('**')
      ? document.createElement('strong')
      : token.startsWith('_') ? document.createElement('em') : document.createElement('code');
    element.textContent = token.startsWith('**') ? token.slice(2, -2) : token.slice(1, -1);
    parent.append(element);
    cursor = pattern.lastIndex;
  }
  parent.append(document.createTextNode(text.slice(cursor)));
}

function renderMessages() {
  const channel = selectedChannel();
  const entries = messages.filter((message) => message.channelId === channel?.id);
  if (!entries.length) {
    elements.messagesArea.classList.remove('has-messages');
    elements.messagesArea.replaceChildren(elements.welcomeMessage);
    elements.welcomeMessage.hidden = false;
    elements.welcomeMessage.querySelector('p').textContent = channel
      ? 'Messages received on this channel will appear here.'
      : 'Connect a device and select a channel to prepare your first message.';
    document.querySelector('#message-count').textContent = '0 RECEIVED';
    return;
  }
  elements.messagesArea.classList.add('has-messages');
  elements.welcomeMessage.hidden = true;
  const fragment = document.createDocumentFragment();
  for (const entry of entries.slice(-100)) {
    const card = document.createElement('article');
    card.className = 'preview-card';
    const meta = document.createElement('div');
    meta.className = 'preview-meta';
    const sender = document.createElement('strong');
    sender.textContent = entry.sender || (entry.incoming ? 'Mesh node' : 'You');
    const time = document.createElement('time');
    time.dateTime = entry.timestamp;
    time.textContent = new Date(entry.timestamp).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    meta.append(sender, time);
    const body = document.createElement('div');
    body.className = 'preview-body';
    const paragraph = document.createElement('p');
    appendFormattedText(paragraph, entry.text);
    body.append(paragraph);
    const status = document.createElement('p');
    status.className = 'preview-status';
    status.textContent = `${entry.incoming ? 'Received' : 'Sent'} via ${entry.transport}`;
    card.append(meta, body, status);
    fragment.append(card);
  }
  elements.messagesArea.replaceChildren(fragment);
  document.querySelector('#message-count').textContent = `${entries.filter((message) => message.incoming).length} RECEIVED`;
  elements.messagesArea.scrollTop = elements.messagesArea.scrollHeight;
}

function addMessage(entry) {
  messages.push(entry);
  if (messages.length > 300) messages.splice(0, messages.length - 300);
  if (entry.transport === 'MQTT') {
    mqttMessages.unshift(entry);
    mqttMessages = mqttMessages.slice(0, 20);
    renderMqttLog();
  }
  renderMessages();
  if (entry.channelId === activeChannelId) renderActiveChannel();
}

function renderMqttLog() {
  elements.mqttLog.replaceChildren();
  if (!mqttMessages.length) {
    const empty = document.createElement('p');
    empty.className = 'mqtt-empty';
    empty.textContent = 'Messages from SENG3240 will appear here when MQTT connects.';
    elements.mqttLog.append(empty);
    return;
  }
  for (const message of mqttMessages) {
    const entry = document.createElement('article');
    entry.className = 'mqtt-entry';
    const heading = document.createElement('div');
    heading.className = 'mqtt-entry-heading';
    const topic = document.createElement('code');
    topic.textContent = message.topic || MQTT_TOPIC;
    const time = document.createElement('time');
    time.textContent = new Date(message.timestamp).toLocaleTimeString();
    heading.append(topic, time);
    const text = document.createElement('pre');
    text.textContent = `${message.sender}: ${message.text}`;
    entry.append(heading, text);
    elements.mqttLog.append(entry);
  }
}

function normalizeChannelName(value) {
  return value.trim().replace(/^#+/, '').replace(/\s+/g, '-').toLowerCase();
}

function openChannelDialog() {
  elements.channelError.textContent = '';
  elements.channelName.value = '';
  elements.channelDialog.showModal();
  elements.channelName.focus();
}

function createChannel(event) {
  event.preventDefault();
  const name = normalizeChannelName(elements.channelName.value);
  if (!name) {
    elements.channelError.textContent = 'Enter a channel name.';
    return;
  }
  if (channels.some((channel) => channel.name === name)) {
    elements.channelError.textContent = 'A channel with that name already exists.';
    return;
  }
  const channel = { id: crypto.randomUUID(), name };
  channels.push(channel);
  saveChannels();
  elements.channelDialog.close();
  selectChannel(channel.id);
}

function insertFormatting(format) {
  const wrappers = { bold: ['**', '**'], italic: ['_', '_'], code: ['`', '`'] };
  const [before, after] = wrappers[format];
  const start = elements.messageInput.selectionStart;
  const end = elements.messageInput.selectionEnd;
  const selected = elements.messageInput.value.slice(start, end);
  elements.messageInput.setRangeText(`${before}${selected || 'text'}${after}`, start, end, 'select');
  if (!selected) elements.messageInput.setSelectionRange(start + before.length, start + before.length + 4);
  elements.messageInput.focus();
  updateComposerState();
}

function showDeviceDialog() {
  elements.deviceDialogCopy.textContent = 'Scan for a nearby Meshtastic radio using the local companion service.';
  elements.deviceDialog.showModal();
}

async function scanRadios() {
  elements.scanDevices.disabled = true;
  elements.radioSelect.disabled = true;
  elements.radioSelect.replaceChildren(new Option('Scanning radios…', ''));
  setConnectionMessage('Scanning nearby Meshtastic radios…');
  try {
    const devices = await request('/api/devices');
    elements.radioSelect.replaceChildren();
    if (!devices.length) {
      elements.radioSelect.add(new Option('No radios found', ''));
      elements.deviceDialogCopy.textContent = 'No Meshtastic radios were found. Make sure Bluetooth is enabled and the device is awake.';
      setConnectionMessage('No radios found');
      return;
    }
    for (const device of devices) {
      const option = new Option(`${device.name} · ${device.address}`, device.address);
      elements.radioSelect.add(option);
    }
    elements.radioSelect.disabled = false;
    elements.connectRadio.disabled = false;
    elements.deviceDialogCopy.textContent = `${devices.length} radio${devices.length === 1 ? '' : 's'} found. Select one to connect.`;
    setConnectionMessage('Choose a radio to connect');
  } catch (error) {
    elements.radioSelect.replaceChildren(new Option('Could not scan for radios', ''));
    elements.deviceDialogCopy.textContent = `${error.message}. Start the CoolMesh companion service, then scan again.`;
    setConnectionMessage(error.message, 'error');
  } finally {
    elements.scanDevices.disabled = false;
  }
}

function connectRadioEvents() {
  if (eventSocket) eventSocket.close();
  const protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
  eventSocket = new WebSocket(`${protocol}//${location.host}/api/events`);
  eventSocket.addEventListener('message', (event) => {
    let data;
    try {
      data = JSON.parse(event.data);
    } catch (error) {
      console.warn('Ignoring an invalid radio event.', error);
      return;
    }
    if (data.type !== 'message') return;
    const channel = radioChannels?.find((item) => item.index === data.channel_index);
    if (!channel) return;
    addMessage({
      channelId: channel.id,
      sender: data.sender || 'Unknown node',
      text: data.text,
      timestamp: data.received_at || new Date().toISOString(),
      transport: 'LoRa',
      incoming: true
    });
  });
  eventSocket.addEventListener('close', () => {
    if (radioConnected) showToast('Radio message stream disconnected. Reconnect the radio to resume live messages.');
  });
  eventSocket.addEventListener('error', () => {
    showToast('Could not open the radio message stream.');
  });
}

async function connectRadio() {
  const address = elements.radioSelect.value;
  if (!address) {
    elements.deviceDialogCopy.textContent = 'Select a radio from the list before connecting.';
    return;
  }
  elements.connectRadio.disabled = true;
  try {
    const result = await request('/api/connect', {
      method: 'POST',
      body: JSON.stringify({ address })
    });
    radioChannels = result.channels.map((channel) => ({
      ...channel,
      id: `radio:${channel.index}`
    }));
    radioDevice = result.device_name || address;
    radioConnected = true;
    elements.deviceDialog.close();
    elements.deviceDescription.textContent = `${radioDevice} is connected. ${radioChannels.length} enabled channel${radioChannels.length === 1 ? '' : 's'} loaded.`;
    elements.connect.querySelector('span:last-child').textContent = 'Disconnect';
    elements.deviceAction.textContent = 'Connected';
    setConnectionMessage(`${radioDevice} connected`, 'connected');
    activeChannelId = radioChannels[0]?.id || null;
    connectRadioEvents();
    renderChannels();
    renderActiveChannel();
    renderMessages();
    updateComposerState();
  } catch (error) {
    elements.deviceDialogCopy.textContent = error.message;
    setConnectionMessage(error.message, 'error');
  } finally {
    elements.connectRadio.disabled = false;
  }
}

async function disconnectRadio() {
  if (eventSocket) {
    eventSocket.close();
    eventSocket = null;
  }
  radioConnected = false;
  radioChannels = null;
  radioDevice = null;
  try {
    await request('/api/disconnect', { method: 'POST', body: '{}' });
  } catch (error) {
    console.error('Could not disconnect the Meshtastic radio cleanly.', error);
    setConnectionMessage(error.message, 'error');
  }
  elements.deviceDescription.textContent = 'Connect to a nearby Meshtastic radio to load its channels.';
  elements.connect.querySelector('span:last-child').textContent = 'Connect device';
  elements.deviceAction.textContent = 'Find device';
  setConnectionMessage('No device connected');
  activeChannelId = channels.find((channel) => channel.name === MQTT_CHANNEL)?.id || channels[0]?.id || null;
  renderChannels();
  renderActiveChannel();
  renderMessages();
  updateComposerState();
}

function decodeBase64(value) {
  const normalized = value.trim().replace(/-/g, '+').replace(/_/g, '/');
  const binary = atob(normalized);
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

function expandChannelKey(value) {
  const raw = decodeBase64(value);
  if (raw.length === 16 || raw.length === 32) return raw;
  if (raw.length === 1 && raw[0] !== 0) {
    const defaultKey = Uint8Array.from([
      0xd4, 0xf1, 0xbb, 0x3a, 0x20, 0x29, 0x07, 0x59,
      0xf0, 0xbc, 0xff, 0xab, 0xcf, 0x4e, 0x69, 0x01
    ]);
    if (raw[0] > 1) defaultKey[15] = (defaultKey[15] + raw[0] - 1) & 0xff;
    return defaultKey;
  }
  throw new Error('Channel key must be Base64 for 1, 16, or 32 bytes.');
}

function encodeVarint(value) {
  const bytes = [];
  let remaining = value >>> 0;
  while (remaining > 0x7f) {
    bytes.push((remaining & 0x7f) | 0x80);
    remaining >>>= 7;
  }
  bytes.push(remaining);
  return Uint8Array.from(bytes);
}

function concatBytes(...values) {
  const result = new Uint8Array(values.reduce((length, value) => length + value.length, 0));
  let offset = 0;
  for (const value of values) {
    result.set(value, offset);
    offset += value.length;
  }
  return result;
}

function encodeLengthField(fieldNumber, value) {
  return concatBytes(encodeVarint(fieldNumber * 8 + 2), encodeVarint(value.length), value);
}

function encodeFixed32Field(fieldNumber, value) {
  const bytes = new Uint8Array(4);
  new DataView(bytes.buffer).setUint32(0, value >>> 0, true);
  return concatBytes(encodeVarint(fieldNumber * 8 + 5), bytes);
}

function readVarint(bytes, offset) {
  let value = 0;
  let multiplier = 1;
  for (let index = 0; index < 5; index += 1) {
    if (offset >= bytes.length) throw new Error('Incomplete protobuf varint.');
    const byte = bytes[offset++];
    value += (byte & 0x7f) * multiplier;
    if (!(byte & 0x80)) return { value, offset };
    multiplier *= 128;
  }
  throw new Error('Invalid protobuf varint.');
}

function parseProtobuf(bytes) {
  const fields = new Map();
  let offset = 0;
  while (offset < bytes.length) {
    const key = readVarint(bytes, offset);
    offset = key.offset;
    const fieldNumber = Math.floor(key.value / 8);
    const wireType = key.value & 7;
    if (!fieldNumber) throw new Error('Invalid protobuf field number.');
    let value;
    if (wireType === 0) {
      const parsed = readVarint(bytes, offset);
      value = parsed.value;
      offset = parsed.offset;
    } else if (wireType === 1) {
      if (offset + 8 > bytes.length) throw new Error('Incomplete protobuf field.');
      value = bytes.slice(offset, offset + 8);
      offset += 8;
    } else if (wireType === 2) {
      const length = readVarint(bytes, offset);
      offset = length.offset;
      if (offset + length.value > bytes.length) throw new Error('Incomplete protobuf field.');
      value = bytes.slice(offset, offset + length.value);
      offset += length.value;
    } else if (wireType === 5) {
      if (offset + 4 > bytes.length) throw new Error('Incomplete protobuf field.');
      value = new DataView(bytes.buffer, bytes.byteOffset + offset, 4).getUint32(0, true);
      offset += 4;
    } else {
      throw new Error(`Unsupported protobuf wire type ${wireType}.`);
    }
    const values = fields.get(fieldNumber) || [];
    values.push(value);
    fields.set(fieldNumber, values);
  }
  return fields;
}

function firstField(fields, number) {
  return fields.get(number)?.[0];
}

function xorBytes(bytes) {
  return bytes.reduce((value, byte) => value ^ byte, 0);
}

function channelHash(key) {
  return xorBytes(new TextEncoder().encode(MQTT_CHANNEL)) ^ xorBytes(key);
}

async function cryptPayload(key, packetId, fromNode, bytes) {
  const nonce = new Uint8Array(16);
  const view = new DataView(nonce.buffer);
  view.setUint32(0, packetId >>> 0, true);
  view.setUint32(8, fromNode >>> 0, true);
  const cryptoKey = await crypto.subtle.importKey('raw', key, 'AES-CTR', false, ['encrypt', 'decrypt']);
  return new Uint8Array(await crypto.subtle.encrypt(
    { name: 'AES-CTR', counter: nonce, length: 64 },
    cryptoKey,
    bytes
  ));
}

function fixed32Value(value) {
  if (typeof value === 'number') return value >>> 0;
  if (!(value instanceof Uint8Array) || value.length < 4) throw new Error('Invalid fixed32 field.');
  return new DataView(value.buffer, value.byteOffset, 4).getUint32(0, true);
}

async function decodeMeshtasticText(payload) {
  const envelope = parseProtobuf(payload);
  const packetBytes = firstField(envelope, 1);
  if (!(packetBytes instanceof Uint8Array)) return null;
  const packet = parseProtobuf(packetBytes);
  const from = fixed32Value(firstField(packet, 1));
  const packetId = fixed32Value(firstField(packet, 6));
  const encrypted = firstField(packet, 5);
  const unencrypted = firstField(packet, 4);
  const dataBytes = encrypted instanceof Uint8Array
    ? await cryptPayload(expandChannelKey(mqttKey), packetId, from, encrypted)
    : unencrypted;
  if (!(dataBytes instanceof Uint8Array)) return null;
  const data = parseProtobuf(dataBytes);
  if (firstField(data, 1) !== 1) return null;
  const text = firstField(data, 2);
  if (!(text instanceof Uint8Array)) return null;
  return {
    sender: `!${from.toString(16).padStart(8, '0')}`,
    text: new TextDecoder().decode(text)
  };
}

async function createMeshtasticTextPacket(text) {
  const textBytes = new TextEncoder().encode(text);
  if (textBytes.length > 233) throw new Error('Message exceeds the 233-byte Meshtastic limit.');
  const key = expandChannelKey(mqttKey);
  const from = Number.parseInt(mqttNodeId, 16) >>> 0;
  const packetId = crypto.getRandomValues(new Uint32Array(1))[0] >>> 0;
  const data = concatBytes(
    encodeVarint(8),
    encodeVarint(1),
    encodeLengthField(2, textBytes)
  );
  const encrypted = await cryptPayload(key, packetId, from, data);
  const packet = concatBytes(
    encodeFixed32Field(1, from),
    encodeFixed32Field(2, 0xffffffff),
    encodeVarint(24),
    encodeVarint(channelHash(key)),
    encodeLengthField(5, encrypted),
    encodeFixed32Field(6, packetId),
    encodeVarint(72),
    encodeVarint(3),
    encodeVarint(120),
    encodeVarint(3)
  );
  const nodeId = `!${mqttNodeId}`;
  return {
    bytes: concatBytes(
      encodeLengthField(1, packet),
      encodeLengthField(2, new TextEncoder().encode(MQTT_CHANNEL)),
      encodeLengthField(3, new TextEncoder().encode(nodeId))
    ),
    nodeId,
    topic: `${MQTT_TOPIC}/${nodeId}`
  };
}

function setMqttStatus(message, state = '') {
  elements.mqttLabel.textContent = message;
  elements.mqttStatus.classList.toggle('connected', state === 'connected');
  elements.mqttStatus.classList.toggle('error', state === 'error');
  updateComposerState();
}

function openMqttKeyDialog() {
  elements.mqttKeyInput.value = '';
  elements.mqttKeyError.textContent = '';
  elements.mqttKeyDialog.showModal();
  elements.mqttKeyInput.focus();
}

function connectMqtt() {
  if (mqttClient?.connected) return;
  if (!window.mqtt?.connect) {
    setMqttStatus('MQTT library could not be loaded.', 'error');
    return;
  }
  try {
    mqttKey = localStorage.getItem(MQTT_KEY_STORAGE_KEY) || '';
  } catch (error) {
    setMqttStatus('Browser storage unavailable.', 'error');
    showToast(`Could not read the saved channel key: ${error.message}`);
    return;
  }
  if (!mqttKey) {
    setMqttStatus('Channel key required');
    openMqttKeyDialog();
    return;
  }
  try {
    expandChannelKey(mqttKey);
  } catch (error) {
    setMqttStatus('Invalid channel key', 'error');
    showToast(error.message);
    openMqttKeyDialog();
    return;
  }
  setMqttStatus('Connecting to MQTT broker…');
  elements.mqttConnect.disabled = true;
  try {
    mqttClient = window.mqtt.connect(MQTT_URL, {
      clientId: `coolmesh-${mqttNodeId}`,
      clean: true,
      connectTimeout: 10000,
      reconnectPeriod: 3000,
      username: MQTT_USERNAME,
      password: MQTT_PASSWORD
    });
  } catch (error) {
    elements.mqttConnect.disabled = false;
    setMqttStatus(error.message || 'Could not connect to MQTT.', 'error');
    return;
  }
  mqttClient.on('connect', () => {
    elements.mqttConnect.disabled = false;
    elements.mqttConnect.textContent = 'Disconnect';
    setMqttStatus(`Connected · ${MQTT_CHANNEL}`, 'connected');
    subscribeToActiveChannel();
    if (transportMode === 'mqtt') setConnectionMessage(`MQTT connected · ${MQTT_CHANNEL}`, 'connected');
  });
  mqttClient.on('message', (topic, payload) => {
    void decodeMeshtasticText(new Uint8Array(payload))
      .then((decoded) => {
        if (!decoded || decoded.sender === `!${mqttNodeId}`) return;
        const channel = channels.find((item) => item.name === MQTT_CHANNEL) || channels[0];
        if (!channel) return;
        addMessage({
          channelId: channel.id,
          sender: decoded.sender,
          text: decoded.text,
          timestamp: new Date().toISOString(),
          transport: 'MQTT',
          incoming: true,
          topic
        });
      })
      .catch((error) => {
        console.warn('Could not decode an MQTT packet.', error);
        showToast('Could not decode an MQTT message. Check the SENG3240 key.');
      });
  });
  mqttClient.on('error', (error) => setMqttStatus(`MQTT error: ${error.message}`, 'error'));
  mqttClient.on('close', () => {
    if (!mqttClient) return;
    mqttSubscribedTopic = null;
    elements.mqttConnect.disabled = false;
    elements.mqttConnect.textContent = 'Reconnect';
    setMqttStatus('MQTT disconnected');
  });
  mqttClient.on('offline', () => setMqttStatus('MQTT broker offline', 'error'));
  mqttClient.on('reconnect', () => setMqttStatus('Reconnecting to MQTT broker…'));
}

function disconnectMqtt() {
  const client = mqttClient;
  mqttClient = null;
  mqttSubscribedTopic = null;
  if (client) client.end(true);
  elements.mqttConnect.disabled = false;
  elements.mqttConnect.textContent = 'Reconnect';
  setMqttStatus('MQTT disconnected');
}

function subscribeToActiveChannel() {
  if (!mqttClient?.connected) return;
  const topic = `${MQTT_TOPIC}/+`;
  if (mqttSubscribedTopic === topic) return;
  if (mqttSubscribedTopic) mqttClient.unsubscribe(mqttSubscribedTopic);
  mqttClient.subscribe(topic, { qos: 0 }, (error) => {
    if (error) {
      setMqttStatus(`Subscription failed: ${error.message}`, 'error');
      return;
    }
    mqttSubscribedTopic = topic;
    setMqttStatus(`Connected · ${MQTT_CHANNEL}`, 'connected');
  });
}

function setTransportMode(mode, persist = true) {
  transportMode = mode;
  elements.transportToggle.checked = mode === 'mqtt';
  elements.loraLabel.classList.toggle('active', mode === 'lora');
  elements.mqttToggleLabel.classList.toggle('active', mode === 'mqtt');
  elements.mqttCard.classList.toggle('transport-hidden', mode !== 'mqtt');
  if (persist) {
    try {
      localStorage.setItem(TRANSPORT_STORAGE_KEY, mode);
    } catch (error) {
      console.error('Could not save the selected transport.', error);
    }
  }
  if (mode === 'mqtt') {
    activeChannelId = channels.find((channel) => channel.name === MQTT_CHANNEL)?.id || channels[0]?.id || null;
    if (!mqttClient?.connected) connectMqtt();
  } else {
    activeChannelId = radioChannels?.[0]?.id || null;
    if (!radioConnected) setConnectionMessage('No device connected');
  }
  renderChannels();
  renderActiveChannel();
  renderMessages();
  updateComposerState();
}

async function publishMqttText(text) {
  if (!mqttClient?.connected) throw new Error('Connect to MQTT before sending.');
  if (!text.trim()) return;
  const packet = await createMeshtasticTextPacket(text.trim());
  await new Promise((resolve, reject) => {
    mqttClient.publish(packet.topic, packet.bytes, { qos: 0, retain: false }, (error) => {
      if (error) reject(new Error(`MQTT send failed: ${error.message}`));
      else resolve();
    });
  });
  const channel = channels.find((item) => item.name === MQTT_CHANNEL) || channels[0];
  addMessage({
    channelId: channel?.id,
    sender: packet.nodeId,
    text: text.trim(),
    timestamp: new Date().toISOString(),
    transport: 'MQTT',
    incoming: false,
    topic: packet.topic
  });
}

async function sendToChannel(channel, text) {
  if (transportMode === 'mqtt') {
    if (channel.name !== MQTT_CHANNEL) {
      throw new Error(`MQTT currently supports only the ${MQTT_CHANNEL} channel.`);
    }
    await publishMqttText(text);
    return;
  }
  if (!radioConnected || !Number.isInteger(channel.index)) {
    throw new Error('Connect a Meshtastic radio and select one of its enabled channels.');
  }
  await request('/api/send', {
    method: 'POST',
    body: JSON.stringify({ channel_index: channel.index, text })
  });
  addMessage({
    channelId: channel.id,
    sender: 'You',
    text,
    timestamp: new Date().toISOString(),
    transport: 'LoRa',
    incoming: false
  });
}

async function sendMessage(text, input) {
  const channel = selectedChannel();
  if (!channel || !text.trim()) return;
  try {
    await sendToChannel(channel, text.trim());
    input.value = '';
    updateComposerState();
  } catch (error) {
    showToast(error.message || 'Message could not be sent.');
  }
}

async function handleMainSend(event) {
  event.preventDefault();
  await sendMessage(elements.messageInput.value, elements.messageInput);
}

async function handleMqttSend() {
  await sendMessage(elements.mqttMessage.value, elements.mqttMessage);
}

async function monitorSerialPort(port) {
  try {
    while (port.readable && serialPort === port) {
      const reader = port.readable.getReader();
      serialReader = reader;
      try {
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          if (value?.length) {
            elements.serialStatus.classList.add('connected');
            elements.serialStatus.classList.remove('waiting');
            elements.serialLabel.textContent = 'Receiving serial data';
            clearTimeout(serialActivityTimeout);
            serialActivityTimeout = setTimeout(() => {
              if (serialPort === port) {
                elements.serialStatus.classList.remove('connected');
                elements.serialStatus.classList.add('waiting');
                elements.serialLabel.textContent = 'Port open; no recent data';
              }
            }, 3000);
          }
        }
      } finally {
        reader.releaseLock();
        serialReader = null;
      }
    }
  } catch (error) {
    if (serialPort === port) {
      console.error('Serial port read failed.', error);
      elements.serialLabel.textContent = error.message || 'Could not read from the serial port.';
      elements.serialStatus.classList.add('error');
    }
  } finally {
    if (serialPort === port) {
      serialPort = null;
      clearTimeout(serialActivityTimeout);
      elements.serialConnect.disabled = false;
      elements.serialConnect.textContent = 'Connect serial';
      elements.serialStatus.classList.remove('connected', 'waiting');
      if (!elements.serialStatus.classList.contains('error')) elements.serialLabel.textContent = 'Serial port disconnected';
      try {
        await port.close();
      } catch (error) {
        console.warn('Could not close the serial port cleanly.', error);
      }
    }
  }
}

async function connectSerialDevice() {
  if (serialPort) {
    const port = serialPort;
    serialPort = null;
    clearTimeout(serialActivityTimeout);
    try {
      if (serialReader) await serialReader.cancel();
      await serialReadTask;
      await port.close();
      elements.serialLabel.textContent = 'Serial port disconnected';
    } catch (error) {
      console.error('Serial port disconnect failed.', error);
      elements.serialLabel.textContent = error.message || 'Could not close the serial port.';
      elements.serialStatus.classList.add('error');
    } finally {
      elements.serialConnect.disabled = false;
      elements.serialConnect.textContent = 'Connect serial';
      serialReader = null;
      serialReadTask = null;
      elements.serialStatus.classList.remove('connected', 'waiting');
    }
    return;
  }
  if (!window.isSecureContext || !navigator.serial) {
    elements.serialLabel.textContent = 'Web Serial requires a supported browser and secure context.';
    elements.serialStatus.classList.add('error');
    return;
  }
  const baudRate = Number(elements.serialBaudRate.value);
  if (!Number.isInteger(baudRate) || baudRate < 1) {
    elements.serialLabel.textContent = 'Enter a valid baud rate.';
    elements.serialStatus.classList.add('error');
    elements.serialBaudRate.focus();
    return;
  }
  elements.serialConnect.disabled = true;
  elements.serialLabel.textContent = 'Choose a port in the browser prompt…';
  elements.serialStatus.classList.remove('error', 'connected', 'waiting');
  try {
    const port = await navigator.serial.requestPort();
    await port.open({ baudRate });
    serialPort = port;
    elements.serialConnect.disabled = false;
    elements.serialConnect.textContent = 'Disconnect serial';
    elements.serialLabel.textContent = 'Port open; waiting for data';
    elements.serialStatus.classList.add('waiting');
    serialReadTask = monitorSerialPort(port);
  } catch (error) {
    elements.serialConnect.disabled = false;
    elements.serialLabel.textContent = error.name === 'NotFoundError' ? 'No serial port selected' : error.message;
    elements.serialStatus.classList.add('error');
  }
}

function saveMqttKey(event) {
  event.preventDefault();
  try {
    expandChannelKey(elements.mqttKeyInput.value);
    localStorage.setItem(MQTT_KEY_STORAGE_KEY, elements.mqttKeyInput.value.trim());
    elements.mqttKeyDialog.close();
    mqttKey = elements.mqttKeyInput.value.trim();
    if (mqttClient) disconnectMqtt();
    connectMqtt();
  } catch (error) {
    elements.mqttKeyError.textContent = error.message || 'Could not save the channel key.';
  }
}

elements.connect.addEventListener('click', () => {
  if (radioConnected) void disconnectRadio();
  else showDeviceDialog();
});
elements.deviceAction.addEventListener('click', () => {
  if (radioConnected) void disconnectRadio();
  else showDeviceDialog();
});
elements.scanDevices.addEventListener('click', () => void scanRadios());
elements.connectRadio.addEventListener('click', () => void connectRadio());
elements.radioSelect.addEventListener('change', () => {
  elements.connectRadio.disabled = !elements.radioSelect.value;
});
elements.closeDeviceDialog.addEventListener('click', () => elements.deviceDialog.close());
elements.addChannel.addEventListener('click', openChannelDialog);
elements.headerAddChannel.addEventListener('click', openChannelDialog);
elements.closeChannelDialog.addEventListener('click', () => elements.channelDialog.close());
elements.channelForm.addEventListener('submit', createChannel);
elements.messageForm.addEventListener('submit', handleMainSend);
elements.messageInput.addEventListener('input', updateComposerState);
elements.clearMessages.addEventListener('click', () => {
  const channel = selectedChannel();
  messages = messages.filter((message) => message.channelId !== channel?.id);
  mqttMessages = mqttMessages.filter((message) => message.channelId !== channel?.id);
  renderMqttLog();
  renderMessages();
});
document.querySelectorAll('.format-button').forEach((button) => {
  button.addEventListener('click', () => insertFormatting(button.dataset.format));
});
elements.serialConnect.addEventListener('click', () => void connectSerialDevice());
elements.mqttConnect.addEventListener('click', () => {
  if (mqttClient?.connected) disconnectMqtt();
  else connectMqtt();
});
elements.transportToggle.addEventListener('change', () => {
  setTransportMode(elements.transportToggle.checked ? 'mqtt' : 'lora');
});
elements.mqttSend.addEventListener('click', handleMqttSend);
elements.mqttMessage.addEventListener('input', updateComposerState);
elements.mqttMessage.addEventListener('keydown', (event) => {
  if (event.key === 'Enter') {
    event.preventDefault();
    void handleMqttSend();
  }
});
elements.mqttChangeKey.addEventListener('click', openMqttKeyDialog);
elements.mqttKeyForm.addEventListener('submit', saveMqttKey);
elements.closeMqttKey.addEventListener('click', () => elements.mqttKeyDialog.close());
elements.cancelMqttKey.addEventListener('click', () => elements.mqttKeyDialog.close());
elements.sensorRefresh.addEventListener('click', () => void refreshSensors());

if (!channels.some((channel) => channel.name === MQTT_CHANNEL)) {
  channels.unshift({ id: crypto.randomUUID(), name: MQTT_CHANNEL });
  saveChannels();
}
activeChannelId = channels.find((channel) => channel.name === MQTT_CHANNEL)?.id || channels[0]?.id || null;
mqttNodeId = loadNodeIdentity();
try {
  transportMode = localStorage.getItem(TRANSPORT_STORAGE_KEY) === 'lora' ? 'lora' : 'mqtt';
} catch (error) {
  console.error('Could not read the saved transport choice.', error);
}
elements.transportToggle.checked = transportMode === 'mqtt';
elements.loraLabel.classList.toggle('active', transportMode === 'lora');
elements.mqttToggleLabel.classList.toggle('active', transportMode === 'mqtt');
elements.mqttCard.classList.toggle('transport-hidden', transportMode !== 'mqtt');
renderChannels();
renderActiveChannel();
renderMessages();
updateComposerState();
if (transportMode === 'mqtt') connectMqtt();
void refreshSensors();
setInterval(() => void refreshSensors(), 30000);
