import asyncio
import json
import os
import vgamepad as vg
import websockets

WS_URL = os.environ.get("BRIDGE_WS_URL", "ws://127.0.0.1:3456")

BUTTON_MAP = {
    "A": vg.XUSB_BUTTON.XUSB_GAMEPAD_A,
    "B": vg.XUSB_BUTTON.XUSB_GAMEPAD_B,
    "X": vg.XUSB_BUTTON.XUSB_GAMEPAD_X,
    "Y": vg.XUSB_BUTTON.XUSB_GAMEPAD_Y,
    "LB": vg.XUSB_BUTTON.XUSB_GAMEPAD_LEFT_SHOULDER,
    "RB": vg.XUSB_BUTTON.XUSB_GAMEPAD_RIGHT_SHOULDER,
    "START": vg.XUSB_BUTTON.XUSB_GAMEPAD_START,
    "BACK": vg.XUSB_BUTTON.XUSB_GAMEPAD_BACK,
    "DPAD_UP": vg.XUSB_BUTTON.XUSB_GAMEPAD_DPAD_UP,
    "DPAD_DOWN": vg.XUSB_BUTTON.XUSB_GAMEPAD_DPAD_DOWN,
    "DPAD_LEFT": vg.XUSB_BUTTON.XUSB_GAMEPAD_DPAD_LEFT,
    "DPAD_RIGHT": vg.XUSB_BUTTON.XUSB_GAMEPAD_DPAD_RIGHT,
}


def apply_input(pad: vg.VX360Gamepad, control: str, value) -> None:
    if control in BUTTON_MAP:
        btn = BUTTON_MAP[control]
        if value:
            pad.press_button(button=btn)
        else:
            pad.release_button(button=btn)
        pad.update()
        return

    if control == "LT":
        pad.left_trigger(value=255 if value else 0)
        pad.update()
        return

    if control == "RT":
        pad.right_trigger(value=255 if value else 0)
        pad.update()
        return

    if control == "LS" and isinstance(value, dict):
        pad.left_joystick_float(
            x_value_float=float(value.get("x", 0.0)),
            y_value_float=float(value.get("y", 0.0)),
        )
        pad.update()
        return

    if control == "RS" and isinstance(value, dict):
        pad.right_joystick_float(
            x_value_float=float(value.get("x", 0.0)),
            y_value_float=float(value.get("y", 0.0)),
        )
        pad.update()


async def run_bridge() -> None:
    pads = {
        1: vg.VX360Gamepad(),
        2: vg.VX360Gamepad(),
    }
    print("Created 2 virtual Xbox 360 controllers (Pad 1 & Pad 2).")

    while True:
        try:
            async with websockets.connect(WS_URL, compression=None) as ws:
                await ws.send(json.dumps({"type": "register_bridge"}))
                print(f"Connected to {WS_URL} as Xbox Bridge.")

                async for raw in ws:
                    msg = json.loads(raw)
                    if msg.get("type") != "pad_input":
                        continue

                    slot = 2 if msg.get("slot") == 2 else 1
                    control = msg.get("control")
                    value = msg.get("value")
                    if control:
                        apply_input(pads[slot], control, value)
        except Exception as exc:
            print(f"Bridge connection lost ({exc}). Retrying in 2s...")
            await asyncio.sleep(2)


if __name__ == "__main__":
    asyncio.run(run_bridge())
