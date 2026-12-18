# Four arm lighting zones on Racer4 V8 A/B

The 1.11.0 installer includes the four-zone mixer. Use the 25-column Race layout. Standard GIFs and unmarked live frames retain the original paired mapping. Each live frame is 533 RGB332 bytes.

The agent helper `arms(frame, strips)` takes four arrays of 26 samples in the order below. Within each strip, start near the body and move toward the motors. The controller expands each half to fit the boards. Eight unused spine columns carry the samples. The diagnostic raw mode addresses the entire output and blanks the spine. Exact positions within each row are approximate.

## Confirmed by lighting each output alone

Left and right are as seen from the room. Each output lights the two arms on one side, on the indicated surface only.

| Output | Driver pin | Addresses | Arms | LEDs facing |
|---|---:|---:|---|---|
| 0 | 6 | 0–59 | Both right | Wall |
| 1 | 17 | 0–59 | Both left | Wall |
| 2 | 3 | 0–51 | Both right | Room |
| 3 | 8 | 0–51 | Both left | Room |

The first five addresses lit near the body and the last five near the motors. The first and second halves correspond roughly to inner and outer sections. On output 3, sending red to address 0 alone lit one room-facing LED on each left arm. Those two LEDs share a logical address. Whether all addresses and outputs behave this way remains unverified. Earlier descriptions of top and bottom sometimes referred to arm position in the wall view.

## Combined animation observation

The first half of every output carried a gold chase, visible in the middle on both the room and wall sides. The second half of outputs 2 and 3 carried breathing blue, visible toward the motors on the room side of all four arms. The second half of outputs 0 and 1 carried solid red, visible toward the motors on the wall side. This contradicts the previous assumption that address halves separate the two sides.
