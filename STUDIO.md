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

For the existing Wi-Fi prototype, save the GIF and upload through its portal. The optional USB action targets a community bridge with a free slot. It has not been tested on hardware.
