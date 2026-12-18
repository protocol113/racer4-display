# Racer4 Motion Studio

Run **Start Racer4 Display.command** on a built Mac checkout and choose **Animation studio**. The editor works with the drone unplugged.

## Make a loop

1. Pick a scene. Pause with Space and use the arrow keys to step through frames.
2. Add an effect, target the arms or spine, and try Screen to keep the underlying colors visible. Drag the clip to move it or pull either edge to trim. Solo a layer to isolate it.
3. Set a parameter and press the diamond to mark its value. Move forward and set a second value. Preview across the loop boundary.
4. Paint directly on the drone or the grid. A drawing holds until the next drawing. Advance a frame and choose **Copy here** to edit a copy or **Blank** to start fresh. **Remove** deletes the held drawing. **Clear** empties it.
5. Drop a GIF or audio file on the stage. Audio creates an Equalizer layer from the volume of the first loop of the clip. Set duration before importing. Only the volume data is saved. Playback on the drone is silent and independent of music.
6. Save the editable project with Command or Ctrl + S. Browser autosave keeps the latest session. Save separate files for alternate versions.

## Check the result

Export plays the encoded GIF back through the preview. Check small details, motion and the loop seam. The encoder can reduce palette size or frame count to fit 65,535 bytes. Shorter loops and fewer noisy layers give the encoder more room. Brightness in the editor is baked into the GIF and the controller may dim it further.

The 42 × 13 map uses columns 0–38 for the spine and 39–40 for paired arms. Column 41 is unused. The arm orientation is approximate. The SVG simulates geometry and color, not physical light output.

## Local Wi-Fi preview

The hosted editor supports design and GIF export. Use the local Studio package for live Wi-Fi playback, saved loops and agents.

1. At the end of USB setup choose **Save private Studio pairing file**. To return later, choose **Already installed → Manage Wi-Fi or get a pairing code → Already connected**.
2. Extract the [Studio release](https://github.com/protocol113/racer4-display/releases/download/v1.11.0-rc1/Racer4-Studio-1.11.0-rc1.zip), create a folder named `private` inside it if missing, and move the file there as `studio.r4pair`. Keep it private. It contains the device certificate and lighting token. Anyone with this file and network access can control playback and upload animations. It does not contain the device private key or Wi-Fi password. A new PIN only changes browser pairing.
3. Install Node.js 22 or newer. In the extracted folder run `npm ci` once and `npm start`. On a Mac you can use **Start Racer4 Display.command** after installing dependencies. For a source checkout, first follow the [build instructions](README.md#developer-setup).
4. Open [local Studio](http://127.0.0.1:4184/studio.html) on the same computer. Keep the helper running. Turn on the lights and select an existing GIF. If there are no GIFs, add Eclipse from the installer. Check the connected name before sending.
5. If the .local address fails, set the environment variable `R4_IP` to the current address shown by the installer and restart the helper. The certificate must still match. To use a different pairing file, set `R4_PAIR` to its absolute path before starting. For [agent controls](AGENT.md), keep the same server running.

On 1.11.0-display, **Send & play** saves one loop on the ESP32, replacing the previous Studio loop. It uses the same RGB332 colors as preview, up to 122 frames at up to 20 fps. Longer animations keep their duration with fewer frames. After the first frame is acknowledged you can close Studio. **Replay saved loop** recalls it after changing modes or restarting. **Playlist** returns to the LEDC playlist.

**Save to LEDC (slow)** saves a full GIF in a free slot and starts it. The LEDC pauses playback during this operation. On 1.7.0 this is the original Send & play behavior. Identical GIFs reuse their slot during the same helper session. **Playlist** resumes the saved order at its beginning.

**Live preview** needs 1.11.0-display and the matching LEDC companion. Turn on the lights first. Studio sends 41 × 13 RGB332 frames over local Wi-Fi (UDP 42147), targeting 20 frames per second. The bridge verifies the companion before submitting frames to the native mixer. No GIF slot or flash write is needed for live frames. Wi-Fi delays can drop frames. Use **Stop live** before saving a GIF. A 125 ms buffer smooths network jitter. After the queue drains, the controller holds one frame and returns to the saved loop if it was playing. Older builds time out after three seconds. Select **Playlist** to restart cycling if playback was paused.

## Playback on 1.11.0

Send & play keeps the current Studio loop running while Wi-Fi transfers the next one. The bridge checks each sector against the saved content, skips an identical save, and verifies changed data before switching banks. The saved loop retains the original duration. The C3 blends adjacent samples at 25 updates per second and fades between Studio loops over half a second. The input frame limit and RGB332 precision still apply. On 1.11.0-display with the matching LEDC firmware, switching between Studio and legacy GIFs in either direction uses a 12-step RGB crossfade at constant brightness. Earlier builds may dim during slot changes. Saving directly to LEDC still interrupts playback.

The local /drone/stats endpoint accepts the X-R4-Studio header set to 1. Use wallIntervals and wallMs for the bridge output rate, wallP99 and wallMax for frame spacing, and acks, skips and errors for delivery. The LEDC millisecond timer undercounts elapsed time while the LEDs are driven. Its elapsedMs is useful for detecting relative stalls only. Preview counters track received packets, played frames, late packets, missing frames and holds separately. A final hold when the queue drains is expected. See [performance tests](PERFORMANCE.md).

## Legacy GIF transitions

With the matching LEDC mixer, manual GIF changes and automatic playlist changes blend the last displayed image into the incoming GIF across twelve updates at constant master brightness. Slow GIFs get extra blend steps during long frame holds. Use Off to extinguish the display. An all-black incoming GIF will hold the previous image while the mixer waits for lit pixels. Saving a GIF to the LEDC still pauses playback.

## Room and wall lighting in 1.11.0

Choose **Race · 25**. Add a blue Breath layer targeting **Room arms** and a red Solid layer targeting **Wall arms**. Add a gold Scanner with Screen blending on **Room right** and duplicate it on **Wall left** with a phase offset. Switch to **Underside · wall** to check the reflected lighting. Left and right are named from your usual viewing position. Both arms on a given side share the pattern.

Use Live preview or Send & play with the four-zone companion. A GIF carries just the room-side arm pattern. Keep the project file to retain both sides. See [physical mapping](ARM-MAPPING.md).
