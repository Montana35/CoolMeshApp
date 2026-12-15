# CoolMeshApp

A lightweight browser messenger for connecting to nearby mesh devices over Bluetooth Low Energy or MQTT over WebSockets, organizing local channels, and composing formatted messages.

## Run locally

Web Bluetooth requires a supported browser and a secure context. `localhost` is considered secure for local development.

```sh
python3 -m http.server 8000
```

Open [http://localhost:8000](http://localhost:8000) in a browser that supports Web Bluetooth. Click **Connect device**, then **Find connectable devices** to open the browser's Bluetooth picker and select a nearby device. Windows and the browser control the device list; web pages cannot directly enumerate nearby Bluetooth devices. Channels are saved in the current browser.

For an Arduino connected over USB, use **Arduino serial monitor** in a Web Serial-compatible browser such as desktop Chrome or Edge. Click **Connect serial**, choose the Arduino's COM port, and set the baud rate to match your sketch (9600 by default). The indicator lights green while serial data is arriving and returns to waiting if no data arrives for three seconds. The browser requires you to choose the port; the app cannot silently scan COM ports.

To use the Meshtastic MQTT configuration, the app uses the WebSocket bridge referenced by the mesh app, `wss://jolly-star-7fed.chrisivongxay.workers.dev/mqtt`. It automatically uses root topic `msh/US`, channel `SENG3240`, username `meshdev`, password `large4cats`, and the provided PSK. Direct TCP broker port 1883 is not accessible from a browser.

The app now defaults to MQTT. Use the LoRa/MQTT switch in the top bar to choose the transport. MQTT automatically connects to the `SENG3240` channel, subscribes to `msh/US/2/e/SENG3240/#`, and does not require a nearby radio or any MQTT/channel configuration fields. It creates and remembers a browser node identity for publishing. Switching to LoRa restores the Bluetooth/serial radio connection flows.

The app subscribes to `msh/US/2/e/SENG3240/#` and publishes to `msh/US/2/e/SENG3240/!<node-id>`. It builds a Meshtastic `ServiceEnvelope`, AES-256-CTR encrypts the text payload, and sends compact JSON under 237 bytes. Broker URL, root topic, channel name, node ID, username, and JSON node name are remembered locally. Password and channel PSK are not saved.

## What is and isn't implemented

- The **Connect device** flow uses the browser's Web Bluetooth device picker and opens a GATT connection.
- The **Arduino serial monitor** opens a user-selected COM port and indicates when data is being received; it does not interpret or store the serial data.
- The **MQTT connection** connects with mqtt.js over WebSockets, subscribes to the active channel topic, publishes channel messages, and previews incoming messages.
- Channels are names saved locally in the browser; they are not yet created on the mesh device.
- The composer supports bold, italic, and inline-code Markdown in the prepared preview.
- The send action publishes JSON over MQTT when MQTT is connected.
- The send action builds a channel-message payload for Bluetooth, but does **not** write it because device-specific GATT UUIDs and encoding are not configured.

To implement mesh messaging, fill in `sendToChannel()` in `app.js` with your device's mesh service UUID, writable characteristic UUID, and required message encoding. The Bluetooth service and message protocol vary by device, so the starter intentionally does not guess them. Use HTTPS when hosting outside localhost.
