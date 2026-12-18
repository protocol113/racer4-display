# Control a Racer4 from an AI assistant

The assistant interprets ordinary language. The local **racer4** MCP server provides typed tools over standard input and output. No AI service or API key runs on the ESP32. Studio and the controller still work without an AI assistant.

## Use it

1. Follow [Studio pairing](STUDIO.md#local-wi-fi-preview) and start the local helper. Device tools use the existing helper at http://127.0.0.1:4184. Keep the controller on the same network. Project and scripting tools work offline.
2. In Studio choose **Agent projects → Share copy**. The copy gets a new ID. Browser drafts stay private until shared. Existing GIF slots can be played, but the agent cannot recover source layers from them.
3. Ask your assistant to use Racer4. For example, “Fork tidal-crossing as dusk. Keep the spine violet. Make the arm lights gold, slow them by half, and show me six frames before changing the drone.”
4. Ask “Preview dusk on the drone for ten seconds.” Preview uses RAM. Then ask “Save and play revision 3 of dusk.” This replaces one ESP32 loop. It does not consume LEDC GIF slots. Use “Resume the playlist” to return to the saved order.
5. Reopen **Agent projects** to see the latest version. Open a project to edit it. Undo returns to the previous browser draft. Share another copy to hand edits back.

## Connect another agent

Run npm ci from this checkout. Configure a local stdio MCP server called racer4 with your absolute Node executable, followed by the absolute path to agent/start.js and the argument mcp. The working directory is immaterial. The MCP process needs access to this checkout and localhost. Do not expose it as a public server. Use the paired Studio helper and matching 1.11.0 firmware for hardware playback. For an MCP client that accepts JSON, replace both paths below with absolute paths on your computer.

```json
{
  "mcpServers": {
    "racer4": {
      "command": "/absolute/path/to/node",
      "args": ["/absolute/path/to/Racer4-Studio/agent/start.js", "mcp"]
    }
  }
}
```

Restart the client. Ask it to read `catalog` and list the Room and Wall zones. Then try “Make a blue breathing layer on Room arms and a steady red layer on Wall arms. Inspect the draft before playing it.” The four individual targets are Room left, Room right, Wall left and Wall right. Use the Race layout. See [the output map](ARM-MAPPING.md).

For the music workflow, use `music_guide` or the `score_the_room` prompt. Use `song_analyze` for a local recording, `song_score` to save cues and `music_start` to play a revision. `music_listen` uses the board microphone to match selected recordings. Stop with `music_stop`. Ask before enabling listening or playing audio.

For agents with only a shell, run these commands from the checkout.

```sh
node agent/start.js
node agent/start.js catalog
node agent/start.js schema layer
node agent/start.js read '{"id":"tidal-crossing"}'
node agent/start.js fork '{"id":"tidal-crossing","to":"dusk"}'
node agent/start.js script '{"id":"dusk","revision":1,"index":0,"params":{"tint":[255,175,30]}}'
node agent/start.js timing '{"id":"dusk","revision":2,"seconds":10}'
node agent/start.js inspect '{"id":"dusk"}'
```

Use a dash for JSON on standard input. Errors exit nonzero. MCP returns tool errors to the assistant. Avoid retrying deploy after a network timeout until you check status.

## Tool guide

- **catalog, projects, read, history** discover effects, options, source and saved revisions. Read omits large media by default.
- **create, fork, restore, timing, layer, keyframes** edit drafts. Layer zero is on top. Each edit checks the current revision. Restore copies an older revision forward. Conflicts require reading the latest revision. Projects live under private/animations and are excluded from Git.
- **script** creates a Paint layer. Specify its zero-based index to edit code or just its parameters. Rebaking replaces hand edits to that layer's pixels. Keep manual edits on another layer. Source and parameters live inside the project. Imported projects do not execute scripts automatically.
- **inspect** returns six RGB332 frames and motion and blackout measurements. Columns 39 and 40 represent arm pairs. Numbers describe the digital signal, not a camera measurement. A seam much larger than typical frame-to-frame change warrants inspection. **export** writes an editable project or GIF. Text layers require Studio's browser canvas for rendering.
- **status, diagnostics** read the controller and frame counters. Shown is the last acknowledged sequence number. **preview** displays a draft for 1–30 seconds. **deploy** sends a specific revision at up to 20 fps and 122 frames. **playback** controls brightness, power, slot selection, next, playlist, resume and replay. Preview and deploy require the lights on. Physical brightness and project level multiply.

## JavaScript animations

Define pixel(x,y,t,ctx). Return an RGB triple in 0–255, a six-digit hex color, or null to let layers below show through. The optional frame(t,index) runs once per frame before pixels. Variables persist across frames during baking. t runs from zero up to but excluding one. Use whole cycle counts for a seamless loop. x runs from 0 to 38 on the spine and 39 to 40 on arm pairs. y runs from 0 to 12. ctx contains u, v, arm, group, index and seconds. The group is spine, A or B. Arm u runs from one to zero as y increases.

```js
function pixel(x,y,t,c) {
  const head = 0.5 + 0.45*sin(t + (c.group === 'B' ? 0.5 : 0))
  if (!c.arm) return hsv(0.68 + 0.1*sin(c.u-t), 0.85, 0.25)
  return blend([8,4,30], params.tint, pulse(c.u-head, params.width))
}
```

Pass params containing tint and width, for example {"tint":[255,120,40],"width":0.18}. Helpers include sin and cos in turns, TAU, clamp, mix, blend, hsv, noise and pulse. Math.random uses a seed. QuickJS has a three-second execution budget and 32 MiB heap. Scripts have no host bindings, filesystem, network, or controller API. The resulting pixels remain editable on the phone. Studio projects are limited to 24 layers and approximately 5 MB. Shorten dense scripts if needed.

Run node --test tests/agent.test.js to exercise MCP with a temporary library and no hardware.

## Music and MIDI

See [the music prompting guide](MUSIC.md) for microphone-only shows, MIDI clips and the score_the_room MCP prompt.
