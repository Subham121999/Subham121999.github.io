# Hollow Purple • Mugen Studio

A fingertip-controlled camera effect with a built-in gesture tutorial and video recorder. Everything runs in the browser.

## Your first take

1. Open the site in Chrome or Safari over HTTPS. Use a phone upright for a vertical clip. Put your phone on a steady surface and light your hand from the front.
2. Choose **Start camera** and allow camera access. On the first run, let the hand tracker finish loading.
3. Show one hand with the wrist in frame. Raise just your index finger for blue. Raise your middle finger too. Keep the two fingers in a V. Blue stays on the index finger and red follows the middle finger.
4. Bring those two fingertips together and hold for about a second. The orbs spiral together into purple. Flick the joined fingers up to launch it, or keep holding for an automatic release. Spread your fingers again to reset.
5. Tap **Record** before you perform. Tap **Stop** to preview your take, then **Download** to keep it. Recordings include the effect without the interface. Each take stops after two minutes. Clips are temporary until downloaded. Microphone capture is optional.

Try the tutorial to see the motion without giving the site camera access. If the camera prompt is blocked inside another app, open the link directly in your browser and allow camera access in site settings.

## Hosting

Serve this directory as static files. On GitHub Pages, use the main branch and the root folder. If these files are under `hollow-purple/`, open that path on the published site.

For development, run `python3 -m http.server 8000` in the folder containing index.html and visit http://localhost:8000 on the same computer. Opening the file directly or connecting to a plain HTTP address from another device can prevent camera access.

## Technology and privacy

[MediaPipe Hand Landmarker](https://ai.google.dev/edge/mediapipe/solutions/vision/hand_landmarker/web_js) detects hand landmarks. Canvas draws the camera and effects together, and MediaRecorder captures the result in a format supported by your browser. The app does not upload video, audio, or hand coordinates. The tracker downloads its runtime and model when needed. The app includes no analytics or recording server.
