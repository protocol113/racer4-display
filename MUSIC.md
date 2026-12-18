# Music on Racer4

Use a paired local Studio helper on the Mac and an MCP client connected as described in [AGENT.md](AGENT.md). Restart the MCP connection after updating so the client discovers the new tools. The helper must stay running. Use the 1.11.0 experimental release for a verified V8 A/B controller. The earlier 1.9.10 RC3 lacks microphone support. Never mix private and public firmware.

## Try these prompts

- “Suggest three looks for slow atmospheric music. Tell me what happens between hits and at the drop. Draft my favorite without changing the lights.”
- “Use only the Racer4 mic. Make cyan waves move faster as the room gets louder and settle to a dim purple sculpture between songs. No backing beat. Show me 20 seconds.”
- “Read Afterglow.mid. Put the kick on the arms and use the hats for sparks. Change from rain to orbit on beat 4, fading for 1.5 beats. Preview without the microphone.”
- “Play that score for ten minutes with the board mic following the beat. Report missed frames after a minute.” A client must call music_status to check back.
- “Keep the timing and colors, soften the response, and give it a longer tail. Inspect the new revision before playing it.”
- “Stop the music show and return to my previous lights.”

## Agent checklist

1. Read catalog and music_guide. The MCP prompt score_the_room accepts a mood. Offer two or three distinct concepts and one concrete refinement. Clarify whether the user wants pure sound, a sequenced clip, or both.
2. For pure sound set pure true, notes and changes empty. No clock drives live motion. For MIDI put a file in private/midi under the checkout or set R4_MIDI to a local folder. Use music_midi with the basename. Use a constant-tempo format 0/1 clip with PPQ timing, 45–220 BPM, up to 128 beats, 1024 note attacks and 1 MiB. MIDI is a light score. The app does not synthesize sound or listen to a hardware MIDI port.
3. Use music_arrange with a fresh id or an existing id and current revision. Choose tide, orbit or rain. Supply colors as three hex strings for base, ribbon and accents. Notes are [quarter-note beat, MIDI key, velocity]. Keys 36, 38 and 42 map to low, middle and high accents. Other pitches also work. Changes are ordered objects like {"beat":4,"look":"orbit","fade":1.5}. Put a change on beat zero to set the return fade. Leave enough beats between changes for each fade.
4. Use music_score and inspect. Studio displays a baked illustration, with simulated activity for pure mode and a maximum preview length of 12 seconds. Live playback uses the saved score. Re-arranging rebuilds its paint layer. Fork before manual painting. Normal Studio playback and deploy use the baked frames only.
5. With permission, use music_play for 3–30 seconds or music_start for 5–14400 seconds. Specify id, revision, seconds and mic explicitly. Use music_status and music_stop for background shows. Keep Studio previews and uploads idle during a show. Playback uses RAM. No waveform is uploaded. The C3 sends aggregate volume, motion and onset measurements over local UDP to the streaming host. Use a trusted LAN.
6. Tune sensitivity (0.1–4), release (0.1–2 seconds), motion (0.2–3) and level (5–100). For MIDI start with the clip tempo. Set sync to 0 for a fixed clock or raise toward 1 for more phase correction. Positive offsetMs advances the visuals. Beat following estimates timing. To identify a selected song and its position, use music_listen. Ambient sound, echoes and offbeats can affect it. Check phase corrections, feedback updates, peak RMS, misses and mic errors. Frame counters describe digital output, not emitted light.

## Direct a show from a recording

Put a local WAV, MP3, M4A, AIFF or FLAC file in `private/audio/` or set R4_AUDIO for both the agent and helper. Use a simple filename with letters, numbers and spaces. Install FFmpeg with ffplay on the Mac. Keep tracks between one second and ten minutes and under 150 MB. The song stays local. Revisions contain its filename, decoded audio fingerprint, timestamp cues and 20 sets of band levels per second. Treat these as private.

Try asking the agent

> Analyze Night Drive.wav. Suggest two stories for the song based on its quiet passages and strongest changes. Draft one with dark violet shadows, turquoise ribbons and amber accents. Keep the arms restrained until the first drop. Show me your cue list before playing it.

> Keep the rest. At 42.5 seconds pull the light into the center, then bloom outward at 44. Start the final fade at 98 seconds. Let me hear it with the lights.

1. Call song_analyze with the basename. The detector suggests scenes from energy changes. Interpret the result as a starting point. It cannot recognize lyrics, instruments or exact musical structure.
2. Use song_score with a new id and file. To revise, supply the id, current revision and a complete ordered cues array, preserving unchanged cues from music_score. Start at zero and stay inside the track. Each entry uses seconds, scene and strength from 0.1 to 1.5. Example array follows.

```json
[{"at":0,"scene":"veil","strength":0.55},{"at":42.5,"scene":"eclipse","strength":0.3},{"at":44,"scene":"crown","strength":1.15},{"at":98,"scene":"eclipse","strength":0.25}]
```

Veil bends a ribbon through the spine. Split mirrors it across the center. Crown adds expanding bass rings and pulls the arms inward during the preceding 850 ms. Eclipse reduces the accents to leave a dim silhouette. Gains are three numbers from 0 to 3 for low, middle and high energy. The spine carries midrange sweeps and high edge sparks. Low attacks alternate the leading arm pair with a delayed answer. Enable fourZone for separate room-facing and wall-facing lighting on each side. Each output still drives both arms on that side.

3. Inspect the revision. Studio illustrates the first twelve seconds at most. Use music_start with mic false and seconds rounded up to the length of the song (minimum 5). Add audio true only with permission to play sound on the Mac. Playback uses ffplay at 30 percent of player volume. The track must match its fingerprint. Light timing runs from the host clock and startup latency varies. If LEDs lead audio by 250 ms, try offsetMs of -250 on a new revision. Calibrate on your own speakers. The edited demo uses the clean soundtrack aligned in post. music_stop interrupts both. Standard uploads do not include full song playback.

## Live concert mode

Use 1.11.0 for three-band feedback. Public hardware qualification remains open. Keep the paired private prototype on its own build.

Ask “Make a pure mic show with amber bass chases, cool green mids and sparse edge lights. Cut highs by half. Leave a dark blue glow in silence.” Use pure true and gains [1,1,0.5]. Pure and song modes use the concert renderer. The tide, orbit and rain selector applies to MIDI and clock-driven scores. Live mode changes its composition every four detected low attacks. The sensor takes short windows about 20 times per second. The three broad bands can miss short attacks and cannot reliably separate individual instruments. The controller sends levels and 31 spectral bins to the helper over the LAN. Silence should settle without running a backing clock.

## Join music already playing

Use the 1.11.0 C3 build and restart Studio and the MCP client after updating. The Mac must stay awake with the paired helper running and the original local audio files available. No automatic listening at boot. Ask “Listen for Tequila After Hours revision 4 for the next hour. Join wherever the song is playing. Use reactive lighting between songs.”

Run music_listen with one to four different recordings. Supply the exact saved song IDs and revisions in tracks, plus seconds from 5 to 14400. For example, from the project directory run

```sh
node agent/start.js music_listen '{"tracks":[{"id":"tequila-after-hours","revision":4}],"seconds":3600}'
node agent/start.js music_status
node agent/start.js music_stop
```

The listener uses the board microphone. It never launches an audio player. It streams reactive lights while waiting, crossfades to the saved score after two consistent matches, and releases the match after quiet or lost tracking. Stopping or timing out returns to normal saved playback. Keep other live controls idle. The Mac builds reference fingerprints in memory and compares recent changes in 31 frequency bins with local audio in a worker. The C3 sends those bins via local UDP during mic sessions. Use a trusted LAN. Normal recognition does not save microphone data. No audio goes to a cloud recognition service.

Check recognition.state and track. seconds predicts the queued frame. acknowledged reports the score time for a controller acknowledgment with an estimated wall timestamp. Neither measures emitted light. score and margin are similarity and separation from alternatives, not probabilities. Quiet speakers, other recordings, altered tempo, repeated passages, conversations or a long breakdown may delay or prevent a match. Use the same recording as the score. The system cannot identify arbitrary songs outside the selected library.

The optional leadMs parameter advances the show relative to the board microphone. It defaults to 124 ms based on the local Mac player clock test. Set it to 0 for uncompensated matching. Adjust between −500 and 500 ms for a different speaker or playback path. This adds to the stored score offset.

## Import and direct by ear

Use song_import with an authorized public YouTube Music watch link. The agent needs current yt-dlp, a supported JavaScript runtime and FFmpeg on its PATH. A private/song-tools/bin/yt-dlp installation takes precedence. Only the selected video is fetched. Local WAV files are cached in private/audio by video ID. A second import reuses that copy. This tool never starts the microphone or playback.

Ask “Import this song, find the strongest changes between 33 and 87 seconds and propose three places for a horn sweep.” Both song_import and song_analyze accept optional start and end seconds. They return scene suggestions and up to 48 leading changes in band energy. Use song_score to arrange and inspect a revision, then music_listen with permission. Reuse the original file for previously customized shows.

For a brass arrangement the optional song_score horns array holds [attackSeconds, MIDI pitch, accent, intensity] per event. Accent and intensity range from 0 to 1. These are timing and styling instructions, not isolated instruments. The tips light just ahead of the attack, the spine answers on the beat, and high intensity adds a counter-sweep. Existing revisions retain their cues unless explicitly edited.

## Scored four-zone shows

On 1.11.0 with the Race companion, ask the agent to “Revise my song using fourZone, pass the horn notes between the left and right arms, send a delayed echo onto the wall and save a new revision without playing it.” Set `fourZone: true` in `song_score` with a song and a cue sheet. Existing scores keep their earlier rendering unless revised. A cue with tequila and sweepSeconds adds the moving title before a burst. A final eclipse on a Tequila score brings the title back for the closing shot.

Studio stores the opening 12 seconds as an editable preview. Play the entire score through music_start with the saved revision, audio enabled, mic disabled and seconds rounded up to cover the song. Keep the Mac awake. For recognition, explicitly select the new revision in music_listen. Recorded music and personal scores stay local.
