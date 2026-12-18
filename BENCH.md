# Bench wiring

Only the DRL-R4-EA-LCC-03 V8 LED board with the A/B layout is in scope. The A/B layout requires owner confirmation. The chip ID alone cannot distinguish LED layouts.

Use the five-contact J3 beside the microSD slot. Pin 1 is the end next to the J3 label and dot. Do not count from the cable’s mating face. Wire colors vary. Verify continuity with power removed.

| J3 | Function | XIAO ESP32-C3 |
|---|---|---|
| 1 | 3.3 V rail | Leave insulated |
| 2 | Ground | GND |
| 3 | Reset | D4 / GPIO6 |
| 4 | SWCLK | D3 / GPIO5 |
| 5 | SWDIO | D2 / GPIO4 |

For initial testing, power the XIAO from USB and the LED board from the original regulated system. Keep the two 3.3 V outputs separate. Use a stable supply, remove propellers and disconnect motor power. The prototype’s permanent power arrangement needs load and thermal testing before becoming a community recommendation.

For a stock restore or interrupted restore, follow [Restore Original Firmware](INSTALL.md#restore-original-firmware). If a Display installation stops, keep the backup and power stable. Reconnect the installed bridge and choose recovery. This resumes a recognized interrupted conversion from the same build. It is not a general factory restore. Stop if the saved user row, firmware, bootloader or untouched blocks differ. No chip erase or unlock is supported on the LED board.
