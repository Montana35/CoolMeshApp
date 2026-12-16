# CoolMesh

CoolMesh is a browser dashboard for live sensor readings and Meshtastic messages over a nearby LoRa radio or MQTT. It also includes a browser-based Arduino serial activity monitor.

## Run with Meshtastic Bluetooth support

The local companion service uses the official Meshtastic Python client for radio discovery, channel enumeration, BLE connection, message reception, encryption, and sending. Python 3.10+ and Bluetooth support are required.

```sh
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
python server.py
```

On Windows PowerShell, activate with `.venv\Scripts\Activate.ps1`. Then open <http://127.0.0.1:8765>, choose **LoRa**, select **Connect device**, scan for radios, and choose an enabled channel. The local service sends your composed text to the selected radio channel and streams received text messages to the browser.

The Bluetooth connection is handled by the local service, not by a generic Web Bluetooth characteristic. Keep the companion service running while using LoRa. The browser has to be open on the same computer as the radio.

## MQTT

Choose **MQTT** to connect without a nearby radio. The dashboard subscribes to the Meshtastic `SENG3240` channel through the configured secure WebSocket relay, decrypts incoming text packets in the browser, and publishes typed messages as Meshtastic text packets.

On first setup, enter the channel's Base64 PSK when prompted. It is stored in this browser's local storage so later visits can reconnect. Local storage is not a secure vault; other scripts running on the site could access the key. Use **Change channel key** to replace it. The app does not include the channel key in its source.

MQTT broker, relay, and channel settings are configured in `app.js`. MQTT is independent of the local Bluetooth companion service.

## Sensors and serial monitor

The sensor dashboard fetches the configured sensor API directly from the browser and refreshes every 30 seconds. **Refresh** requests an immediate update. Sensor availability depends on that API and its cross-origin settings.

The Arduino serial monitor uses Web Serial in a compatible desktop browser such as Chrome or Edge. Select **Connect serial**, choose the port in the browser prompt, and set the baud rate to match the Arduino sketch. The status shows whether data is arriving; serial data is not interpreted or saved.

## Browser and deployment notes

Use a current Chrome- or Edge-based desktop browser for Web Serial. The MQTT dashboard and sensor panel can also run as static pages, but radio discovery, channel enumeration, live LoRa messages, and LoRa sending require `server.py`. For a public deployment, serve the site over HTTPS and configure the MQTT WebSocket relay to allow the deployed origin.
