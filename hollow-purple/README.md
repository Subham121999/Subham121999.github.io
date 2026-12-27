# Hollow Purple • Mugen Studio

[Open Hollow Purple](https://subham121999.github.io/hollow-purple/)

A fingertip-controlled camera effect with a built-in gesture tutorial and video recorder. Everything runs in the browser.

## Your first take

1. Open the site in Chrome or Safari over HTTPS. Use a phone upright for a vertical clip. Put your phone on a steady surface and light your hand from the front.
2. Choose **Start camera** and allow camera access. On the first run, let the hand tracker finish loading.
3. Show one hand with the wrist in frame. Raise just your index finger for blue. Raise your middle finger too. Keep the two fingers in a V. Blue stays on the index finger and red follows the middle finger.
4. Bring those two fingertips together and hold for about a second. The orbs spiral together into purple. Flick the joined fingers up to launch it, or keep holding for an automatic release. Spread your fingers again to reset.
5. Tap **Record** before you perform. Tap **Stop** to preview your take, then **Download** to keep it. Recordings include the effect without the interface. Each take stops after two minutes. Clips are temporary until downloaded. Microphone capture is optional.

Try the tutorial to see the motion without giving the site camera access. If the camera prompt is blocked inside another app, open the link directly in your browser and allow camera access in site settings.

## Controls and troubleshooting

- **Play demo** animates the gestures with the same energy renderer as the camera. The opening picture is artwork. It never appears in live recordings.
- Use the framing button to choose vertical 9:16, wide 16:9 or square 1:1. The automatic setting chooses vertical on small screens. Use the microphone toggle before starting a take if you want to record sound.
- In **Settings**, choose a countdown, mirrored selfie view, gesture hints, reduced flashes and recording resolution. Standard quality is a good starting point for older phones.
- **My clips** reopens your takes in the same tab. Download saves MP4 or WebM depending on browser support. Keep the tab in front while recording. Switching away releases the camera and finishes your take.
- If the red light is missing, turn your palm toward the lens and leave a clear gap between the index and middle fingertips. Keep your ring and little fingers curled. A browser without graphics acceleration may take longer to see a new pose. Move slowly and hold each sign steady.

## Hosting

Serve this directory as static files. On GitHub Pages, use the main branch and the root folder. If these files are under `hollow-purple/`, open that path on the published site.

For development, run `python3 -m http.server 8000` in the folder containing index.html and visit http://localhost:8000 on the same computer. Opening the file directly or connecting to a plain HTTP address from another device can prevent camera access.

## Technology and privacy

[MediaPipe Hand Landmarker](https://ai.google.dev/edge/mediapipe/solutions/vision/hand_landmarker/web_js) detects hand landmarks. Canvas draws the camera and effects together, and MediaRecorder captures the result in a format supported by your browser. The app does not upload video, audio, or hand coordinates. The tracker downloads its runtime and model when needed. The app includes no analytics or recording server.


The primary detector uses MediaPipe Tasks Vision 0.10.32. Browsers without WebGL use [Human 3.3.6](https://github.com/vladmandic/human), the converted [MediaPipe hand models](https://github.com/vladmandic/human-models) and TensorFlow.js WASM 4.22.0. Only hand detection is enabled. Runtime files, model weights and fonts are served from this site. Third-party license files are in the corresponding asset directories.
