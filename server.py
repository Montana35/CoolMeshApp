from __future__ import annotations

import asyncio
import inspect
import queue
import threading
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from fastapi import FastAPI, HTTPException, WebSocket, WebSocketDisconnect
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field
from pubsub import pub

ROOT = Path(__file__).resolve().parent
RADIO_LOCK = threading.RLock()
ACTIVE_RADIO: Any | None = None
EVENT_CLIENTS: set[queue.Queue[dict[str, Any]]] = set()


class ConnectRequest(BaseModel):
    address: str


class SendRequest(BaseModel):
    channel_index: int
    text: str = Field(min_length=1, max_length=233)


def _channel_value(channel: Any, key: str, default: Any = None) -> Any:
    if isinstance(channel, dict):
        return channel.get(key, default)
    return getattr(channel, key, default)


def _enabled_channels(radio: Any) -> list[dict[str, Any]]:
    channels = getattr(radio.localNode, "channels", [])
    entries = list(channels.items()) if isinstance(channels, dict) else list(enumerate(channels))
    result = []
    for fallback_index, channel in entries:
        index = int(_channel_value(channel, "index", fallback_index))
        role = int(_channel_value(channel, "role", 0))
        if role == 0:
            continue
        settings = _channel_value(channel, "settings")
        name = _channel_value(settings, "name", "") if settings else ""
        result.append({
            "index": index,
            "name": name or ("Primary" if index == 0 else f"Channel {index}"),
            "role": role,
        })
    return sorted(result, key=lambda item: item["index"])


def _node_number(radio: Any) -> str:
    my_info = getattr(radio, "myInfo", None)
    if my_info is None:
        return ""
    number = getattr(my_info, "my_node_num", None)
    if number is None and isinstance(my_info, dict):
        number = my_info.get("myNodeNum") or my_info.get("my_node_num")
    return str(number) if number is not None else ""


def _on_text(packet: dict[str, Any], radio: Any) -> None:
    with RADIO_LOCK:
        if radio is not ACTIVE_RADIO:
            return
        subscribers = tuple(EVENT_CLIENTS)

    decoded = packet.get("decoded") or {}
    text = decoded.get("text")
    if not text:
        return
    event = {
        "type": "message",
        "channel_index": int(packet.get("channel", 0)),
        "text": str(text),
        "sender": packet.get("fromId") or str(packet.get("from", "Unknown node")),
        "received_at": datetime.now(timezone.utc).isoformat(),
    }
    for subscriber in subscribers:
        try:
            subscriber.put_nowait(event)
        except queue.Full:
            try:
                subscriber.get_nowait()
                subscriber.put_nowait(event)
            except queue.Empty:
                pass


pub.subscribe(_on_text, "meshtastic.receive.text")


def _disconnect_radio() -> None:
    global ACTIVE_RADIO
    with RADIO_LOCK:
        radio, ACTIVE_RADIO = ACTIVE_RADIO, None
    if radio is not None:
        radio.close()


@asynccontextmanager
async def lifespan(_: FastAPI):
    try:
        yield
    finally:
        await asyncio.to_thread(_disconnect_radio)


app = FastAPI(title="CoolMesh", lifespan=lifespan)


def _scan_ble_devices(interface_type: type) -> list[Any]:
    scan_descriptor = inspect.getattr_static(interface_type, "scan")
    if isinstance(scan_descriptor, staticmethod):
        return interface_type.scan()

    # Older Meshtastic releases expose scan as an instance method; None avoids connecting.
    return interface_type(None).scan()


@app.get("/")
async def index() -> FileResponse:
    return FileResponse(ROOT / "index.html")


@app.get("/api/devices")
async def scan_devices() -> list[dict[str, str]]:
    try:
        from meshtastic.ble_interface import BLEInterface

        devices = await asyncio.to_thread(_scan_ble_devices, BLEInterface)
    except Exception as exc:
        raise HTTPException(status_code=503, detail=f"Bluetooth scan failed: {exc}") from exc
    return [
        {"address": device.address, "name": device.name or "Unnamed Meshtastic radio"}
        for device in devices
    ]


@app.post("/api/connect")
async def connect_radio(request: ConnectRequest) -> dict[str, Any]:
    global ACTIVE_RADIO
    await asyncio.to_thread(_disconnect_radio)
    try:
        from meshtastic.ble_interface import BLEInterface

        radio = await asyncio.to_thread(BLEInterface, request.address, timeout=60)
        channels = await asyncio.to_thread(_enabled_channels, radio)
        if not channels:
            radio.close()
            raise HTTPException(status_code=422, detail="The radio has no enabled channels.")
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Could not connect to radio: {exc}") from exc

    with RADIO_LOCK:
        ACTIVE_RADIO = radio
    return {
        "device_name": request.address,
        "node_num": _node_number(radio),
        "channels": channels,
    }


@app.post("/api/disconnect")
async def disconnect_radio() -> dict[str, bool]:
    await asyncio.to_thread(_disconnect_radio)
    return {"connected": False}


@app.post("/api/send")
async def send_message(request: SendRequest) -> dict[str, Any]:
    if len(request.text.encode("utf-8")) > 233:
        raise HTTPException(status_code=400, detail="Message exceeds the 233-byte Meshtastic limit.")
    with RADIO_LOCK:
        radio = ACTIVE_RADIO
    if radio is None:
        raise HTTPException(status_code=409, detail="Connect to a radio first.")
    channels = await asyncio.to_thread(_enabled_channels, radio)
    if request.channel_index not in {channel["index"] for channel in channels}:
        raise HTTPException(status_code=400, detail="That channel is not enabled on the radio.")
    try:
        sent = await asyncio.to_thread(
            radio.sendText,
            request.text,
            channelIndex=request.channel_index,
        )
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Message send failed: {exc}") from exc
    return {"sent": True, "packet_id": getattr(sent, "id", None)}


@app.websocket("/api/events")
async def message_events(websocket: WebSocket) -> None:
    await websocket.accept()
    subscriber: queue.Queue[dict[str, Any]] = queue.Queue(maxsize=100)
    with RADIO_LOCK:
        EVENT_CLIENTS.add(subscriber)
    try:
        while True:
            try:
                event = await asyncio.to_thread(subscriber.get, True, 15)
            except queue.Empty:
                await websocket.send_json({"type": "heartbeat"})
                continue
            await websocket.send_json(event)
    except (WebSocketDisconnect, RuntimeError):
        pass
    finally:
        with RADIO_LOCK:
            EVENT_CLIENTS.discard(subscriber)


app.mount("/", StaticFiles(directory=ROOT, html=True), name="static")


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host="127.0.0.1", port=8765)
