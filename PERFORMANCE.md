# Racer4 playback measurements

Measured December 18, 2026 on one paired XIAO ESP32-C3 running prototype 1.9.5-c3 with the matching LEDC companion. The public installer build has not been qualified for these results. The test loop contained 80 RGB332 frames across four seconds, 42,648 bytes including its header. Brightness was 128/255. Wi-Fi signal was around −80 dBm.

| Test | Observed result |
| --- | --- |
| Saved Studio loop | 1,541 intervals over 61.648 seconds, 25.0 updates/s, 1,542 controller acknowledgments |
| Saved frame spacing | Median 40 ms, 95th percentile 40 ms, 99th percentile 42 ms, maximum 61 ms |
| Mean completed frame transfer | 53.63 ms on instrumented 1.8.1, 5.67 ms on 1.9.5 |
| Save over an established connection | 1.081, 1.156 and 1.176 seconds for changed content. Identical content took 249 ms and skipped the rewrite |
| Four saves including a deliberate three-second mid-upload pause | 494 intervals, 99th percentile 50 ms, maximum 52 ms. An early 1.9.1 upload had a 5,188 ms gap |
| Studio transitions during those saves | 4 half-second fades, 48 blended frames, zero all-black blend buffers |
| Preview at 20 fps | Two 12-second runs, each 240/240 frames, 99th percentile 51 ms and maximum 52 ms. The earlier unbuffered test peaked at 135 ms during streaming |
| Native GIF changes | Slots 0, 1 and 7 verified with brightness restored. Ramps took 838, 757 and 894 ms. The first interval returning to the saved loop reached 70 ms |

The saved, upload and preview tests recorded zero renderer skips or transport errors. The bridge interpolates saved frames. A higher output cadence does not add source detail. Preview buffers about 125 ms of input and holds the final frame for one tick before returning to saved playback. Longer Wi-Fi interruptions can still interrupt preview. Cold connection setup, rendering in the browser and GIF archival are outside the save timings.

## Repeat on a paired Mac

Start the local Studio helper and play a saved loop. From the project directory run `node scripts/check-playback.js 60`. This reads counters without changing the lights. Expect 25 updates/s within 0.2, one acknowledgment per interval within one frame, no skips or errors and no gaps above 65 ms. The maximum and 99th percentile cover the full counter history since reset, while the other figures use the sampling interval. For a steady-state test leave playback unchanged. For an upload test send a different Studio loop during sampling.

The bridge measures wall time at completed frame handoffs. The LEDC acknowledges after its display routine returns. Its local clock loses time during LED output, so use the bridge clock for elapsed time. These tests do not measure emitted light. On 1.9.5, native GIF changes could dim and clear briefly. See the newer paired firmware results below. Direct GIF archival pauses playback. Use Send & play for continuous Studio transitions.

## Legacy GIF crossfades on the 1.9.6 paired prototype

The updated LEDC composites the last displayed image with the advancing incoming GIF at constant master brightness. The tests covered 16 requested changes across all 14 occupied slots and 10 timed changes at two-second intervals. All 26 completed, each with 12 blend updates. The mixer emitted no all-black blend buffers and reported no strip errors. Each requested change had intermediate RGB values and nonzero minimum summed intensity. Sampling waits for completion because source frame holds affect fade duration. These measurements apply to GIF-to-GIF changes. Returning to Studio after the cycling test showed one 96 ms handoff interval. The original Studio loop checksum and brightness were verified after testing.

## Mixed playback on the 1.9.9 paired prototype

The C3 continues sending Studio frames while the LEDC reads the incoming GIF. The LEDC keeps the decoder canvas separate and signals readiness independently of Studio frame numbers. Both directions blend the last displayed image into incoming frames over 12 updates. This implementation requires the matching LEDC and bridge. It has not been qualified in the public installer.

| Hardware test | Result |
| --- | --- |
| Saved Studio → each of 14 GIFs → saved Studio | 28 completed fades, 336 blend updates, no additional black outputs, strip errors or Studio skips |
| Bridge frame intervals on return to Studio | Maximum 60 ms across the 14 runs, down from the observed 96 ms |
| Studio → GIF | 9–22 additional Studio updates during loading, maximum 53.31 ms apart. Last Studio output to first GIF blend took 18.84–36.72 ms |
| GIF → Studio | 38–55 ms from bridge playback start to first display acknowledgment. Subsequent Studio blend intervals peaked at 45.75 ms |
| GIF → GIF | All 16 changes completed with 12 updates each and positive minimum summed output |
| GIF → live preview → GIF | Both fades completed without blank output. 240 of 240 packets played at 20 Hz, maximum bridge interval 52 ms, no late or missing packets |

The LEDC uses the 120 MHz cycle counter after strip output. GIF blend intervals reached 66.01 ms. The time between the previous GIF output and first Studio output reached 255.88 ms on a long-held source frame. This includes time before the switch request. The 38–55 ms acknowledgment timings exclude network and browser latency. A fully black source can still be black during ordinary playback. These tests cover playback changes, not writing the GIF archive or powering off.

## 1.11.0 four-zone prototype

The 225-second recorded show acknowledged 4,503 of 4,503 frames. The C3 reported zero missed, late or skipped frames, a 50 ms 95th percentile interval, a 55 ms maximum and no flash writes during streaming. A second 30-second demonstration of independent room and wall lighting played 600 frames with no misses.

The camera recorded the lights roughly 250 ms ahead of the Mac audio. The edited soundtrack compensates for that offset. Frame delivery measurements alone cannot verify audio sync. Adjust offsetMs for your own playback path. These are prototype results, not a qualification of the public installer.
