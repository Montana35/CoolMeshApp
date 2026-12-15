const CHANNELS_STORAGE_KEY = 'coolmesh.channels';
const MQTT_SETTINGS_STORAGE_KEY = 'coolmesh.mqtt-settings';
const NODE_IDENTITY_STORAGE_KEY = 'coolmesh.node-identity';
const TRANSPORT_STORAGE_KEY = 'coolmesh.transport';
const MQTT_URL = 'wss://jolly-star-7fed.chrisivongxay.workers.dev/mqtt';
const MQTT_USERNAME = 'meshdev';
const MQTT_PASSWORD = 'large4cats';
const MQTT_ROOT = 'msh/US';
const MQTT_CHANNEL = 'SENG3240';
const MQTT_PSK = '/lUmI6wPrYPjwzvhaUgip7yiVLI939xy4tAcXwGlANQ=';

const channelList = document.querySelector('#channel-list');
const channelEmpty = document.querySelector('#channel-empty');
const addChannelButton = document.querySelector('#add-channel-button');
const headerAddChannelButton = document.querySelector('#header-add-channel-button');
const channelDialog = document.querySelector('#channel-dialog');
const channelForm = document.querySelector('#channel-form');
const channelNameInput = document.querySelector('#channel-name');
const dialogError = document.querySelector('#dialog-error');
const closeDialogButton = document.querySelector('#close-dialog-button');
const connectButton = document.querySelector('#connect-button');
const deviceAction = document.querySelector('#device-action');
const deviceDialog = document.querySelector('#device-dialog');
const closeDeviceDialogButton = document.querySelector('#close-device-dialog-button');
const scanDevicesButton = document.querySelector('#scan-devices-button');
const deviceDialogCopy = document.querySelector('#device-dialog-copy');
const connectionStatus = document.querySelector('#connection-status');
const connectionLabel = document.querySelector('#connection-label');
const serialStatus = document.querySelector('#serial-status');
const serialLabel = document.querySelector('#serial-label');
const serialBaudRateInput = document.querySelector('#serial-baud-rate');
const serialConnectButton = document.querySelector('#serial-connect-button');
const mqttStatus = document.querySelector('#mqtt-status');
const mqttLabel = document.querySelector('#mqtt-label');
const mqttConnectButton = document.querySelector('#mqtt-connect-button');
const transportToggle = document.querySelector('#transport-toggle');
const loraLabel = document.querySelector('#lora-label');
const mqttLabelToggle = document.querySelector('#mqtt-label-toggle');
const deviceDescription = document.querySelector('#device-description');
const activeChannelTitle = document.querySelector('#active-channel-title');
const activeChannelDescription = document.querySelector('#active-channel-description');
const messageForm = document.querySelector('#message-form');
const messageInput = document.querySelector('#message-input');
const sendButton = document.querySelector('#send-button');
const composerNote = document.querySelector('#composer-note');
const messagesArea = document.querySelector('#messages-area');
const welcomeMessage = document.querySelector('#welcome-message');

let channels = loadChannels();
let activeChannelId = null;
let bluetoothDevice = null;
let gattServer = null;
let serialPort = null;
let serialReader = null;
let serialReadTask = null;
let serialActivityTimeout = null;
let latestPreview = null;
let mqttClient = null;
let mqttSubscribedTopic = null;
let transportMode = 'mqtt';
let nodeIdentity = null;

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

  function loadOrCreateNodeIdentity() {
    try {
      const saved = JSON.parse(localStorage.getItem(NODE_IDENTITY_STORAGE_KEY) || 'null');
      if (saved && /^[0-9a-f]{8}$/i.test(saved.nodeId || '') && /^[a-z0-9_-]+$/.test(saved.nodeName || '')) {
        return { nodeId: saved.nodeId.toLowerCase(), nodeName: saved.nodeName };
      }
    } catch (error) {
      console.error('Could not load saved node identity.', error);
    }

    const nodeId = crypto.getRandomValues(new Uint32Array(1))[0].toString(16).padStart(8, '0');
    const nodeName = `coolmesh_${nodeId.slice(-6)}`;
    const identity = { nodeId, nodeName };
    try {
      localStorage.setItem(NODE_IDENTITY_STORAGE_KEY, JSON.stringify(identity));
    } catch (error) {
      console.error('Could not save node identity.', error);
    }
    return identity;
  }
}

function saveChannels() {
  try {
    localStorage.setItem(CHANNELS_STORAGE_KEY, JSON.stringify(channels));
  } catch (error) {
    console.error('Could not save channels.', error);
    setConnectionMessage('Could not save channels in this browser.', 'error');
  }

  function loadMqttSettings() {
    try {
      const saved = JSON.parse(localStorage.getItem(MQTT_SETTINGS_STORAGE_KEY) || '{}');
      return saved && typeof saved === 'object' ? saved : {};
    } catch (error) {
      console.error('Could not load saved MQTT settings.', error);
      return {};
    }
  }

  function saveMqttSettings(settings) {
    try {
      localStorage.setItem(MQTT_SETTINGS_STORAGE_KEY, JSON.stringify(settings));
    } catch (error) {
      console.error('Could not save MQTT settings.', error);
    }
  }
}

function normalizeChannelName(value) {
  return value.trim().replace(/^#+/, '').replace(/\s+/g, '-').toLowerCase();
}

function renderChannels() {
  channelList.replaceChildren();
  channelEmpty.hidden = channels.length > 0;

  channels.forEach((channel) => {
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
    channelList.append(item);
  });
}

function selectChannel(id) {
  activeChannelId = id;
  latestPreview = null;
  renderChannels();
  renderActiveChannel();
  updateComposerState();
  renderPreview();
  subscribeToActiveChannel();
}

function renderActiveChannel() {
  const channel = channels.find((entry) => entry.id === activeChannelId);
  activeChannelTitle.textContent = channel ? channel.name : 'Select a channel';
  activeChannelDescription.textContent = channel
    ? 'Messages prepared for this channel will appear here.'
    : 'Add a channel to start composing a message.';
}

function updateComposerState() {
  const ready = transportMode === 'mqtt'
    ? Boolean(activeChannelId && mqttClient?.connected)
    : Boolean(activeChannelId && gattServer?.connected);
  messageInput.disabled = !ready;
  sendButton.disabled = !ready || !messageInput.value.trim();
  document.querySelectorAll('.format-button').forEach((button) => {
    button.disabled = !ready;
  });

  if (transportMode === 'mqtt') {
    if (mqttClient?.connected) composerNote.textContent = 'Ready to publish on SENG3240 via MQTT.';
    else composerNote.textContent = 'Connecting to SENG3240 via MQTT…';
  } else if (!activeChannelId) {
    composerNote.textContent = 'Add a channel to compose a message.';
  } else if (!gattServer?.connected && !mqttClient?.connected) {
    composerNote.textContent = 'Connect a device or MQTT broker to prepare a message.';
  } else if (mqttClient?.connected) {
    composerNote.textContent = 'Ready to publish through MQTT.';
  } else {
    composerNote.textContent = 'Bluetooth is connected; configure the mesh characteristic to transmit.';
  }
}

function setConnectionMessage(message, state = '') {
  connectionLabel.textContent = message;
  connectionStatus.classList.toggle('connected', state === 'connected');
  connectionStatus.classList.toggle('error', state === 'error');
}

function setSerialMessage(message, state = '') {
  serialLabel.textContent = message;
  serialStatus.classList.toggle('connected', state === 'connected');
  serialStatus.classList.toggle('waiting', state === 'waiting');
  serialStatus.classList.toggle('error', state === 'error');
}

function resetSerialButton() {
  serialConnectButton.disabled = false;
  serialConnectButton.textContent = 'Connect serial';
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
            setSerialMessage('Receiving serial data', 'connected');
            clearTimeout(serialActivityTimeout);
            serialActivityTimeout = setTimeout(() => {
              if (serialPort === port) setSerialMessage('Port open; no recent data', 'waiting');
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
      setSerialMessage(error.message || 'Could not read from the serial port.', 'error');
    }
  } finally {
    if (serialPort === port) {
      serialPort = null;
      clearTimeout(serialActivityTimeout);
      resetSerialButton();
      if (!serialStatus.classList.contains('error')) {
        setSerialMessage('Serial port disconnected');
      }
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
    await disconnectSerialDevice();
    return;
  }

  if (!window.isSecureContext) {
    setSerialMessage('Open this app over HTTPS or localhost.', 'error');
    return;
  }
  if (!navigator.serial) {
    setSerialMessage('Web Serial is unavailable in this browser.', 'error');
    return;
  }

  const baudRate = Number(serialBaudRateInput.value);
  if (!Number.isInteger(baudRate) || baudRate < 1) {
    setSerialMessage('Enter a valid baud rate.', 'error');
    serialBaudRateInput.focus();
    return;
  }

  serialConnectButton.disabled = true;
  setSerialMessage('Choose the Arduino COM port in the browser prompt…');

  try {
    const port = await navigator.serial.requestPort();
    await port.open({ baudRate });
    serialPort = port;
    serialConnectButton.textContent = 'Disconnect serial';
    setSerialMessage('Port open; waiting for data', 'waiting');
    serialReadTask = monitorSerialPort(port);
  } catch (error) {
    if (error.name === 'NotFoundError') {
      setSerialMessage('No serial port selected');
    } else {
      console.error('Serial port connection failed.', error);
      setSerialMessage(error.message || 'Could not open the serial port.', 'error');
    }
    resetSerialButton();
  }
}

async function disconnectSerialDevice() {
  const port = serialPort;
  if (!port) return;

  serialConnectButton.disabled = true;
  serialPort = null;
  clearTimeout(serialActivityTimeout);
  try {
    if (serialReader) await serialReader.cancel();
    await serialReadTask;
    await port.close();
    setSerialMessage('Serial port disconnected');
  } catch (error) {
    console.error('Serial port disconnect failed.', error);
    setSerialMessage(error.message || 'Could not close the serial port.', 'error');
  } finally {
    serialReader = null;
    serialReadTask = null;
    resetSerialButton();
  }
}

function setMqttMessage(message, state = '') {
  mqttLabel.textContent = message;
  mqttStatus.classList.toggle('connected', state === 'connected');
  mqttStatus.classList.toggle('error', state === 'error');
}

function getMqttTopicPrefix() {
  return MQTT_ROOT;
}

function getChannelTopic(channel) {
  return `${MQTT_ROOT}/2/e/${MQTT_CHANNEL}/!${nodeIdentity.nodeId}`;
}

function subscribeToActiveChannel() {
  if (!mqttClient?.connected) return;
  const channel = channels.find((entry) => entry.id === activeChannelId);
  if (!channel) return;

  const channelName = MQTT_CHANNEL;
  const wildcardTopic = `${getMqttTopicPrefix()}/2/e/${channelName}/#`;

  if (mqttSubscribedTopic && mqttSubscribedTopic !== wildcardTopic) {
    mqttClient.unsubscribe(mqttSubscribedTopic, (error) => {
      if (error) console.error('Could not unsubscribe from MQTT topic.', error);
    });
  }

  function encodeProtobufVarint(value) {
    const bytes = [];
    let remaining = value >>> 0;
    while (remaining > 0x7f) {
      bytes.push((remaining & 0x7f) | 0x80);
      remaining = Math.floor(remaining / 128);
    }
    bytes.push(remaining);
    return new Uint8Array(bytes);
  }

  function concatBytes(...arrays) {
    const length = arrays.reduce((total, array) => total + array.length, 0);
    const result = new Uint8Array(length);
    let offset = 0;
    arrays.forEach((array) => {
      result.set(array, offset);
      offset += array.length;
    });
    return result;
  }

  function encodeProtobufBytes(fieldNumber, value) {
    const key = encodeProtobufVarint(fieldNumber * 8 + 2);
    return concatBytes(key, encodeProtobufVarint(value.length), value);
  }

  function encodeProtobufVarintField(fieldNumber, value) {
    if (!value) return new Uint8Array();
    return concatBytes(encodeProtobufVarint(fieldNumber * 8), encodeProtobufVarint(value));
  }

  function encodeFixed32Field(fieldNumber, value) {
    return concatBytes(
      encodeProtobufVarint(fieldNumber * 8 + 5),
      new Uint8Array([
        value & 0xff,
        (value >>> 8) & 0xff,
        (value >>> 16) & 0xff,
        (value >>> 24) & 0xff
      ])
    );
  }

  function base64ToBytes(value) {
    const normalized = value.trim().replace(/-/g, '+').replace(/_/g, '/');
    const binary = atob(normalized);
    return Uint8Array.from(binary, (character) => character.charCodeAt(0));
  }

  function xorChannelHash(bytes) {
    let result = 0;
    bytes.forEach((byte) => {
      result ^= byte;
    });
    return result;
  }

  function generateChannelHash(channelName, psk) {
    return xorChannelHash(new TextEncoder().encode(channelName)) ^ xorChannelHash(psk);
  }

  async function aesCtrCrypt(keyBytes, nonce, plaintext) {
    const key = await crypto.subtle.importKey('raw', keyBytes, { name: 'AES-CTR' }, false, ['encrypt', 'decrypt']);
    const buffer = await crypto.subtle.encrypt(
      { name: 'AES-CTR', counter: nonce, length: 64 },
      key,
      plaintext
    );
    return new Uint8Array(buffer);
  }

  function readProtobufVarint(bytes, offset) {
    let value = 0;
    let multiplier = 1;
    while (offset < bytes.length) {
      const byte = bytes[offset];
      offset += 1;
      value += (byte & 0x7f) * multiplier;
      multiplier *= 128;
      if ((byte & 0x80) === 0) return { value, offset };
    }
    throw new Error('Invalid protobuf varint.');
  }

  function parseProtobufFields(bytes) {
    const fields = [];
    let offset = 0;
    while (offset < bytes.length) {
      const key = readProtobufVarint(bytes, offset);
      offset = key.offset;
      const fieldNumber = Math.floor(key.value / 8);
      const wireType = key.value % 8;
      if (wireType === 0) {
        const value = readProtobufVarint(bytes, offset);
        offset = value.offset;
        fields.push({ fieldNumber, wireType, value: value.value });
      } else if (wireType === 2) {
        const length = readProtobufVarint(bytes, offset);
        offset = length.offset;
        const value = bytes.slice(offset, offset + length.value);
        offset += length.value;
        fields.push({ fieldNumber, wireType, value });
      } else if (wireType === 5) {
        fields.push({ fieldNumber, wireType, value: bytes.slice(offset, offset + 4) });
        offset += 4;
      } else {
        throw new Error(`Unsupported protobuf wire type: ${wireType}`);
      }
    }
    return fields;
  }

  async function decryptMeshtasticEnvelope(payload) {
    const psk = base64ToBytes(MQTT_PSK);
    if (psk.length !== 32) return null;
    const envelope = parseProtobufFields(payload);
    const packetField = envelope.find((field) => field.fieldNumber === 1 && field.wireType === 2);
    if (!packetField) return null;
    const packet = parseProtobufFields(packetField.value);
    const idField = packet.find((field) => field.fieldNumber === 6);
    const fromField = packet.find((field) => field.fieldNumber === 1);
    const dataField = packet.find((field) => field.fieldNumber === 5 && field.wireType === 2);
    if (!idField || !fromField || !dataField) return null;

    const nonce = new Uint8Array(16);
    const packetId = idField.value instanceof Uint8Array
      ? new DataView(idField.value.buffer, idField.value.byteOffset, 4).getUint32(0, true)
      : idField.value >>> 0;
    const fromNum = fromField.value instanceof Uint8Array
      ? new DataView(fromField.value.buffer, fromField.value.byteOffset, 4).getUint32(0, true)
      : fromField.value >>> 0;
    nonce.set([
      packetId & 0xff,
      (packetId >>> 8) & 0xff,
      (packetId >>> 16) & 0xff,
      (packetId >>> 24) & 0xff,
      fromNum & 0xff,
      (fromNum >>> 8) & 0xff,
      (fromNum >>> 16) & 0xff,
      (fromNum >>> 24) & 0xff
    ]);
    const decryptedData = await aesCtrCrypt(psk, nonce, dataField.value);
    const data = parseProtobufFields(decryptedData);
    const payloadField = data.find((field) => field.fieldNumber === 2 && field.wireType === 2);
    return payloadField ? new TextDecoder().decode(payloadField.value) : null;
  }

  async function createMeshtasticEnvelope(jsonText) {
    const nodeIdHex = nodeIdentity.nodeId;
    const psk = base64ToBytes(MQTT_PSK);
    if (psk.length !== 32) {
      throw new Error('Channel PSK must decode to exactly 32 bytes.');
    }

    const fromNum = Number.parseInt(nodeIdHex, 16) >>> 0;
    const packetId = crypto.getRandomValues(new Uint32Array(1))[0] >>> 0;
    const channelName = MQTT_CHANNEL;
    const channelHash = generateChannelHash(channelName, psk);

    const nonce = new Uint8Array(16);
    nonce.set(new Uint8Array([
      packetId & 0xff,
      (packetId >>> 8) & 0xff,
      (packetId >>> 16) & 0xff,
      (packetId >>> 24) & 0xff,
      fromNum & 0xff,
      (fromNum >>> 8) & 0xff,
      (fromNum >>> 16) & 0xff,
      (fromNum >>> 24) & 0xff
    ]));

    const plaintext = new TextEncoder().encode(jsonText);
    const ciphertext = await aesCtrCrypt(psk, nonce, plaintext);
    const data = concatBytes(
      encodeProtobufVarintField(1, 1),
      encodeProtobufBytes(2, plaintext)
    );
    const meshPacket = concatBytes(
      encodeFixed32Field(1, fromNum),
      encodeFixed32Field(2, 0xffffffff),
      encodeProtobufVarintField(3, channelHash),
      encodeProtobufBytes(5, await aesCtrCrypt(psk, nonce, data)),
      encodeFixed32Field(6, packetId),
      encodeProtobufVarintField(9, 3),
      encodeProtobufVarintField(15, 3)
    );
    const envelope = concatBytes(
      encodeProtobufBytes(1, meshPacket),
      encodeProtobufBytes(2, new TextEncoder().encode(channelName)),
      encodeProtobufBytes(3, new TextEncoder().encode(`!${nodeIdHex}`))
    );

    return { envelope, packetId, channelName };
  }

  const topic = wildcardTopic;
  mqttSubscribedTopic = topic;
  mqttClient.subscribe(topic, { qos: 0 }, (error) => {
    if (error) {
      console.error('Could not subscribe to MQTT topic.', error);
      setMqttMessage(error.message || 'Could not subscribe to channel topic.', 'error');
    } else {
      setMqttMessage(`Connected · ${topic}`, 'connected');
    }
  });
}

async function connectMqtt() {
  if (mqttClient?.connected) {
    mqttClient.end(true);
    mqttClient = null;
    mqttSubscribedTopic = null;
    setMqttMessage('MQTT disconnected');
    mqttConnectButton.textContent = 'Reconnect';
    updateComposerState();
    return;
  }
  if (!window.mqtt?.connect) {
    setMqttMessage('MQTT library could not be loaded.', 'error');
    return;
  }

  mqttConnectButton.disabled = true;
  setMqttMessage('Connecting to MQTT broker…');

  const options = {
    clientId: `coolmesh-${nodeIdentity.nodeId}`,
    clean: true,
    connectTimeout: 10000,
    reconnectPeriod: 3000,
    username: MQTT_USERNAME,
    password: MQTT_PASSWORD
  };

  try {
    mqttClient = window.mqtt.connect(MQTT_URL, options);
  } catch (error) {
    console.error('Could not create the MQTT connection.', error);
    setMqttMessage(error.message || 'Could not connect to MQTT.', 'error');
    mqttConnectButton.disabled = false;
    return;
  }

  mqttClient.on('connect', () => {
    mqttConnectButton.disabled = false;
    mqttConnectButton.textContent = 'Reconnect';
    setMqttMessage(`Connected · ${MQTT_CHANNEL}`, 'connected');
    subscribeToActiveChannel();
    connectionLabel.textContent = `MQTT connected · ${MQTT_CHANNEL}`;
    connectionStatus.classList.add('connected');
    transportToggle.checked = true;
    transportMode = 'mqtt';
    updateComposerState();
  });

  mqttClient.on('message', async (topic, payload) => {
    let data;
    let incomingText = '';
    try {
      incomingText = await decryptMeshtasticEnvelope(new Uint8Array(payload));
      data = incomingText ? JSON.parse(incomingText) : null;
    } catch (error) {
      console.warn('Could not decrypt MQTT Meshtastic payload.', error);
      data = null;
    }
    if (!data) {
      incomingText = payload.toString();
      data = { text: incomingText, timestamp: new Date().toISOString(), from: 'MQTT' };
    } else if (Array.isArray(data.data_packs) && data.data_packs.length) {
      incomingText = data.data_packs.map((pack) =>
        typeof pack.value === 'string' ? pack.value : JSON.stringify(pack.value)
      ).join('\n');
    } else {
      incomingText = typeof data.text === 'string' ? data.text : incomingText;
    }
    latestPreview = {
      text: incomingText,
      timestamp: data.timestamp || new Date().toISOString(),
      transmitted: true,
      incoming: true,
      topic
    };
    renderPreview();
  });

  mqttClient.on('error', (error) => {
    console.error('MQTT connection error.', error);
    setMqttMessage(error.message || 'MQTT connection error.', 'error');
  });

  mqttClient.on('close', () => {
    if (!mqttClient) return;
    mqttSubscribedTopic = null;
    mqttConnectButton.disabled = false;
    mqttConnectButton.textContent = 'Reconnect';
    setMqttMessage('MQTT disconnected');
    updateComposerState();
  });

  mqttClient.on('offline', () => {
    setMqttMessage('MQTT broker offline', 'error');
  });

  mqttClient.on('reconnect', () => {
    mqttConnectButton.disabled = false;
    setMqttMessage('Reconnecting to MQTT broker…');
  });
}

function setConnectedDevice(device, server) {
  bluetoothDevice = device;
  gattServer = server;
  setConnectionMessage(device.name || 'Bluetooth device connected', 'connected');
  deviceDescription.textContent = `${device.name || 'Bluetooth device'} is connected over Bluetooth LE.`;
  connectButton.querySelector('span:last-child').textContent = 'Disconnect';
  deviceAction.textContent = 'Connected';
  deviceDialog.close();
  device.addEventListener('gattserverdisconnected', handleDisconnect);
  updateComposerState();
}

function handleDisconnect() {
  gattServer = null;
  setConnectionMessage('Device disconnected');
  deviceDescription.textContent = 'Connect over Bluetooth Low Energy to get started.';
  connectButton.querySelector('span:last-child').textContent = 'Connect device';
  deviceAction.textContent = 'Find device';
  updateComposerState();
}

async function connectDevice() {
  if (!window.isSecureContext) {
    setConnectionMessage('Open this app over HTTPS or localhost.', 'error');
    deviceDescription.textContent = 'Bluetooth access is blocked on this page because it is not in a secure context.';
    deviceDialogCopy.textContent = 'Bluetooth access requires a secure page. Open this app over HTTPS or localhost, then try again.';
    return;
  }

  if (!navigator.bluetooth) {
    setConnectionMessage('This browser does not support Web Bluetooth.', 'error');
    deviceDescription.textContent = 'Try a Web Bluetooth-compatible browser, such as desktop Chrome or Edge.';
    deviceDialogCopy.textContent = 'This browser does not support Web Bluetooth. Try a compatible desktop browser, such as Chrome or Edge.';
    return;
  }

  scanDevicesButton.disabled = true;
  deviceDialogCopy.textContent = 'Looking for nearby Bluetooth devices… Choose your device in the browser picker.';
  setConnectionMessage('Choose a device in the browser prompt…');

  try {
    const device = await navigator.bluetooth.requestDevice({
      acceptAllDevices: true
    });

    if (!device.gatt) {
      throw new Error('The selected device does not support a GATT connection.');
    }

    const server = await device.gatt.connect();
    setConnectedDevice(device, server);
  } catch (error) {
    if (error.name === 'NotFoundError') {
      setConnectionMessage('No device selected.');
      deviceDialogCopy.textContent = 'No device was selected. Try again when your device is nearby and ready to connect.';
    } else {
      console.error('Bluetooth connection failed.', error);
      setConnectionMessage(error.message || 'Could not connect to the device.', 'error');
      deviceDescription.textContent = 'Check that the device is nearby and available, then try again.';
      deviceDialogCopy.textContent = error.message || 'Could not connect. Check that the device is nearby and available, then try again.';
    }
  } finally {
    scanDevicesButton.disabled = false;
  }
}

function disconnectDevice() {
  if (bluetoothDevice?.gatt?.connected) {
    bluetoothDevice.gatt.disconnect();
  }
  handleDisconnect();
}

function openChannelDialog() {
  dialogError.textContent = '';
  channelNameInput.value = '';
  channelDialog.showModal();
  channelNameInput.focus();
}

function createChannel(event) {
  event.preventDefault();
  const name = normalizeChannelName(channelNameInput.value);
  if (!name) {
    dialogError.textContent = 'Enter a channel name.';
    return;
  }
  if (channels.some((channel) => channel.name === name)) {
    dialogError.textContent = 'A channel with that name already exists.';
    return;
  }

  const channel = { id: crypto.randomUUID(), name };
  channels.push(channel);
  saveChannels();
  channelDialog.close();
  selectChannel(channel.id);
}

function insertFormatting(format) {
  const wrappers = { bold: ['**', '**'], italic: ['_', '_'], code: ['`', '`'] };
  const [before, after] = wrappers[format];
  const start = messageInput.selectionStart;
  const end = messageInput.selectionEnd;
  const selectedText = messageInput.value.slice(start, end);

  messageInput.setRangeText(`${before}${selectedText || 'text'}${after}`, start, end, 'select');
  if (!selectedText) {
    messageInput.setSelectionRange(start + before.length, start + before.length + 4);
  }
  messageInput.focus();
  updateComposerState();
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
      : token.startsWith('_')
        ? document.createElement('em')
        : document.createElement('code');
    element.textContent = token.startsWith('**')
      ? token.slice(2, -2)
      : token.slice(1, -1);
    parent.append(element);
    cursor = pattern.lastIndex;
  }
  parent.append(document.createTextNode(text.slice(cursor)));
}

function renderPreview() {
  if (!latestPreview) {
    messagesArea.replaceChildren(welcomeMessage);
    welcomeMessage.hidden = false;
    return;
  }

  welcomeMessage.hidden = true;
  const wrapper = document.createElement('div');
  const label = document.createElement('p');
  const card = document.createElement('div');
  const meta = document.createElement('div');
  const author = document.createElement('strong');
  const timestamp = document.createElement('time');
  const body = document.createElement('div');
  const paragraph = document.createElement('p');
  const status = document.createElement('p');
  const statusIcon = document.createElement('span');

  wrapper.className = 'message-preview';
  label.className = 'preview-label';
  label.textContent = 'Prepared message preview';
  card.className = 'preview-card';
  meta.className = 'preview-meta';
  author.textContent = 'You';
  timestamp.dateTime = latestPreview.timestamp;
  timestamp.textContent = new Date(latestPreview.timestamp).toLocaleTimeString([], {
    hour: 'numeric',
    minute: '2-digit'
  });
  meta.append(author, timestamp);
  body.className = 'preview-body';
  appendFormattedText(paragraph, latestPreview.text);
  body.append(paragraph);
  status.className = 'preview-status';
  if (latestPreview.transmitted) {
    statusIcon.textContent = latestPreview.incoming ? '↓' : '✓';
    status.style.color = '#b7fa74';
    status.append(statusIcon, document.createTextNode(
      latestPreview.incoming
        ? `Received through MQTT on ${latestPreview.topic}`
        : `Published through MQTT to ${latestPreview.topic}`
    ));
  } else {
    statusIcon.textContent = 'ⓘ';
    status.append(statusIcon, document.createTextNode('Not transmitted: add your mesh service and characteristic UUIDs in app.js.'));
  }
  card.append(meta, body, status);
  wrapper.append(label, card);
  messagesArea.replaceChildren(wrapper);
}

async function sendToChannel(channel, message) {
  if (mqttClient?.connected) {
    const topic = getChannelTopic(channel);
    const payloadObject = {
      node_id: nodeIdentity.nodeName,
      timestamp: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
      data_packs: [{ variable: 'text', value: message }]
    };
    const payload = JSON.stringify(payloadObject);
    if (payload.length >= 237) {
      throw new Error(`MQTT payload is ${payload.length} bytes; keep it under 237 bytes.`);
    }
    const { envelope } = await createMeshtasticEnvelope(payload);

    await new Promise((resolve, reject) => {
      mqttClient.publish(topic, envelope, { qos: 0, retain: false }, (error) => {
        if (error) reject(error);
        else resolve();
      });
    });
    return { topic };
  }

  if (!gattServer?.connected) {
    throw new Error('Connect a Bluetooth device or MQTT broker before sending a message.');
  }

  // TODO: Discover the device's mesh service and writable characteristic, then write the protocol payload.
  // The mesh protocol and UUIDs are device-specific, so this starter does not send BLE data yet.
  console.info('Mesh message payload ready for transport:', {
    type: 'channel_message',
    channel: { id: channel.id, name: channel.name },
    text: message,
    timestamp: new Date().toISOString()
  });
  throw new Error('Bluetooth is connected, but the mesh write is not configured yet.');
}

async function handleSend(event) {
  event.preventDefault();
  const channel = channels.find((entry) => entry.id === activeChannelId);
  const text = messageInput.value.trim();
  if (!channel || !text) return;
  if (transportMode === 'mqtt' && !mqttClient?.connected) return;
  if (transportMode === 'lora' && !gattServer?.connected) return;

  const payload = { text, timestamp: new Date().toISOString() };
  try {
    const transport = await sendToChannel(channel, payload.text);
    latestPreview = {
      ...payload,
      transmitted: true,
      topic: transport?.topic
    };
    renderPreview();
    messageInput.value = '';
    updateComposerState();
  } catch (error) {
    console.warn(error.message);
    latestPreview = payload;
    renderPreview();
  }
}

connectButton.addEventListener('click', () => {
  if (gattServer?.connected) disconnectDevice();
  else {
    deviceDialogCopy.textContent = 'Choose a nearby Bluetooth device. Windows and your browser will show devices that are available to connect.';
    deviceDialog.showModal();
  }
});
deviceAction.addEventListener('click', () => {
  if (gattServer?.connected) disconnectDevice();
  else connectButton.click();
});
scanDevicesButton.addEventListener('click', connectDevice);
serialConnectButton.addEventListener('click', connectSerialDevice);
mqttConnectButton.addEventListener('click', connectMqtt);
transportToggle.addEventListener('change', () => {
  transportMode = transportToggle.checked ? 'mqtt' : 'lora';
  loraLabel.classList.toggle('active', transportMode === 'lora');
  mqttLabelToggle.classList.toggle('active', transportMode === 'mqtt');
  localStorage.setItem(TRANSPORT_STORAGE_KEY, transportMode);
  document.querySelector('#mqtt-card')?.classList.toggle('transport-hidden', transportMode !== 'mqtt');

  if (transportMode === 'mqtt') {
    if (!mqttClient?.connected) connectMqtt();
  } else {
    connectionStatus.classList.remove('connected');
    connectionLabel.textContent = gattServer?.connected
      ? bluetoothDevice?.name || 'Bluetooth device connected'
      : 'No device connected';
  }
  updateComposerState();
});
closeDeviceDialogButton.addEventListener('click', () => deviceDialog.close());
addChannelButton.addEventListener('click', openChannelDialog);
headerAddChannelButton.addEventListener('click', openChannelDialog);
closeDialogButton.addEventListener('click', () => channelDialog.close());
channelForm.addEventListener('submit', createChannel);
messageForm.addEventListener('submit', handleSend);
messageInput.addEventListener('input', updateComposerState);
document.querySelectorAll('.format-button').forEach((button) => {
  button.addEventListener('click', () => insertFormatting(button.dataset.format));
});

nodeIdentity = loadOrCreateNodeIdentity();
transportMode = localStorage.getItem(TRANSPORT_STORAGE_KEY) || 'mqtt';
transportToggle.checked = transportMode === 'mqtt';
loraLabel.classList.toggle('active', transportMode === 'lora');
mqttLabelToggle.classList.toggle('active', transportMode === 'mqtt');
document.querySelector('#mqtt-card')?.classList.toggle('transport-hidden', transportMode !== 'mqtt');

if (!channels.some((channel) => channel.name === MQTT_CHANNEL)) {
  channels.unshift({ id: crypto.randomUUID(), name: MQTT_CHANNEL });
  saveChannels();
}
if (!activeChannelId) activeChannelId = channels.find((channel) => channel.name === MQTT_CHANNEL)?.id || channels[0]?.id || null;

renderChannels();
renderActiveChannel();
updateComposerState();
if (transportMode === 'mqtt') connectMqtt();
