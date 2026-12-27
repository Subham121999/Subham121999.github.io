# Hollow Purple • Mugen Studio

[Open the camera studio](https://subham121999.github.io/hollow-purple/)

Cast a fingertip effect, aim a purple shot and record a video in your browser. Use **Play demo** to try a complete take without camera access, or **Tutorial** for a six-step walkthrough.

[See all 50 upgrades](UPGRADES.md) · Start at **Auto, 720p, 30 fps**. On a slower phone use **Settings → Smooth** and **Light · 540p**.

## Make your first reel

1. Open the studio directly in Chrome or Safari. Hold the phone upright and choose **9:16**. Prop it up and light your hand from the front.
2. Tap the speaker to preview **Japanese**, **English**, **Hindi** or **Effects only**. Japanese is the default. Leave the microphone off unless you want your own voice or room sound.
3. Tap **Start camera**, allow access and wait for hand tracking to load. Keep one hand and its wrist visible. Tap **Record** and wait for the countdown.
4. Raise just your index finger for blue. Raise your middle finger next to it for red. Keep a clear V between the two fingers, with the other fingers curled.
5. Bring your fingertips together and hold for about a second. The two colours become one purple orb. Keep the fingers together and point them across the frame toward your target.
6. Flick your joined fingers along that line to launch, or keep pointing for automatic release about 2.5 seconds after contact. The arrow previews your direction. Select **Settings → Launch → Flick only** to disable automatic release. Spread the fingers again to reset.
7. Tap **Stop** to preview the result. Use **Download** or the share button when available. Each take stops after two minutes. Download anything you want to keep before closing or refreshing this tab.

## Controls and troubleshooting

- **Sound and voice** controls the levels of the charge, voice and blast together. These are mixed into recordings independently of microphone access. Use **Choose clip** to trim your own local line. MP3 and WAV are good choices. Some browsers also decode MP4 and WebM audio. Custom clips stay in this tab.
- **Settings** includes Auto, Smooth and Detail modes, front camera mirror, the countdown, hints, an aim guide, reduced flashes, 540p, 720p and 1080p, and 30 or 60 fps targets. Set 60 fps on a faster device in good light. The actual frame rate depends on camera, processor, encoder and browser support.
- **Show performance stats** measures preview frames per second, hand scans per second and recent detection time. These figures can vary independently. Performance settings are remembered locally. Use **Reset settings** to restore all defaults.
- **My clips** stores takes in memory. The camera, effect and chosen audio are recorded together. Use **¼×**, **½×** and **Loop** for slow-motion review at the original resolution. The export keeps its original speed. Buttons, the arrow, charge bar, counters and hints stay out of the export. MP4 is preferred when supported, with WebM as a fallback. Keep the tab in front while recording. Leaving the page releases the camera and ends the take.
- If the red orb disappears, turn your palm toward the camera and widen the V. If the shot points the wrong way, keep the fingers parallel, visible from knuckle to tip, and aim across the screen. A finger pointing straight into the lens has no clear direction in the image.
- If camera permission is blocked inside another app, open the HTTPS link in your browser and allow the camera in site settings.

## How it works

[MediaPipe Hand Landmarker](https://ai.google.dev/edge/mediapipe/solutions/vision/hand_landmarker/web_js) measures one hand. The app checks finger extension, alignment and separation relative to palm size. It filters positions and measures the pointing direction in the same cropped and mirrored coordinates used for the recording. A launch freezes that direction. The next cast is locked until the fingers separate.

Where supported, the detector runs in a worker. On slower devices, a small image patch at each fingertip helps follow motion between detections. A browser without WebGL uses [Human 3.3.6](https://github.com/vladmandic/human), converted [MediaPipe hand models](https://github.com/vladmandic/human-models) and TensorFlow.js WASM 4.22.0. The primary model uses MediaPipe Tasks Vision 0.10.32. Runtime files, weights and fonts are served from this site. Third-party license files are in the corresponding directories.

Canvas renders the camera and effects. Web Audio combines the sound effects, selected dub and optional microphone into one track. Where available, a video track generator feeds completed frames into MediaRecorder. Other browsers use a canvas capture track. The app has no analytics, recording server or upload endpoint. Its built-in audio includes edited excerpts from supplied reference clips and original sound effects. The opening image is preview artwork.

## Run locally

Serve the folder containing index.html with `python3 -m http.server 8000` and visit http://localhost:8000 on the same computer. Camera access on a different device requires HTTPS. GitHub Pages serves the public app at `/hollow-purple/`.

Run `node --test tests/*.mjs` with a recent Node.js release for gesture, aiming, motion and audio regression tests.
