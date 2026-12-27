# Hollow Purple · 50 upgrades

[Open the studio](https://subham121999.github.io/hollow-purple/) · [Camera tutorial](README.md#make-your-first-reel)

For a first take, open **Settings** and keep **Auto**, **720p** and **30 fps**. If the preview stutters or the phone gets warm, try **Smooth** with **Light · 540p**. Choose **Flick only** if you want to keep aiming without a timer.

## Frame pacing and performance

1. **Auto** reduces the effect detail when the phone starts missing frames and restores it after sustained recovery.
2. **Smooth** uses a lighter effect and a smaller input image for the main hand detector.
3. **Detail** keeps the highest effect setting throughout a take.
4. **Show performance stats** displays preview fps, completed hand scans per second, approximate detection time and active effect detail. These numbers stay out of the file.
5. A display-synced clock spaces frames at the selected rate across common 60, 90, 120 and 144 Hz screens.
6. A deadline timer replaces continuous 10 ms polling and covers delayed screen callbacks.
7. After a stall, the renderer skips missed deadlines to avoid a burst of late frames.
8. Opening settings or reviewing a clip pauses background drawing and hand detection. Only the tutorial animates while its panel is open.
9. Demo playback resumes from the same position after closing a panel.
10. The opening artwork runs at a lower update rate and stops animating when intensity is zero or reduced motion is active.

## Effects and camera

11. Orb textures prepare in short chunks during idle time to reduce first-use hitches.
12. Shockwaves reuse a pre-rendered rim and sparks.
13. Branches of lightning draw in groups, reducing separate paint operations.
14. Particle streaks share a stroke, and the blast trail batches its lines.
15. Lighter effects use fewer vortex and plasma curve segments while preserving the circular core.
16. Live controls use a translucent background and avoid blurring each new camera frame.
17. A transform moves the demo progress bar without resizing it on each frame.
18. Camera startup overlaps video playback initialization with tracker loading.
19. The primary hand model downloads while its runtime module loads.
20. The camera recalculates its crop and clears the old fingertip coordinates if the feed changes dimensions.
21. A stalled camera shows a waiting hint and tries to resume if the video was paused.
22. An idle tracker is released after 45 seconds, leaving time for a quick retake.

## Fingertips and launch

23. New camera frame notifications avoid repeated detections on the same presented image.
24. The tracking worker can receive a transferred canvas bitmap without an extra image copy.
25. The software tracker skips a redundant resize and checks the full frame again after losing the hand.
26. Small image patches are sampled only when following an active gesture on a slow detector.
27. Patch matching reuses pixel buffers while protecting images still being processed.
28. Failed patch matches fall back to landmark positions instead of reusing an unrelated offset.
29. Out-of-order, duplicate and excessively delayed detector results are ignored.
30. Missing points and tips outside the frame cannot create stray lights.
31. A single large wrist jump no longer discards an otherwise stable charge.
32. Motion estimates use the time of the input frame, so varying detection times have less effect on speed.
33. Small movements receive stronger smoothing. A dead zone suppresses drift in the predicted position of a stationary finger.
34. Pointing direction stabilizes while holding still and responds faster to deliberate turns.
35. A brief fingertip occlusion holds the last reliable position before dropping the gesture.
36. Losing the hand blocks automatic launch even just before the release deadline.
37. Flick detection accounts for slower sampling and checks a fingertip-only jump against the next frame.
38. **Flick only** lets you hold Purple until you choose to fire. **Flick or hold** remains the default.
39. An optional arrow shows the release direction without adding another orb or appearing in the exported clip.
40. A thin charge indicator shows when Purple is ready. Hide it with **Gesture hints**.

## Recording, sound and playback

41. **Light · 540p** lowers recording resolution and bitrate for slower devices.
42. Compatible browsers send completed video frames directly to the recorder with a bounded write queue.
43. The compatibility path also accepts normal canvas repaints to help when a browser combines manual frame requests.
44. The recorder chooses AVC levels using the actual frame dimensions and rate, including 16:10 and 60 fps.
45. The countdown follows elapsed time, with a separate two-minute recording cutoff that runs even if drawing stalls.
46. Recording requests a screen wake lock where supported and releases it when recording ends.
47. Recorder failures clean up tracks once, with a timeout for an encoder that never finishes saving.
48. The sound mixer keeps the track active through quiet gaps. Built-in sounds can load independently and missing clips retry on the next recording or sound-panel visit.
49. **My clips** shows the actual frame dimensions. Replay at quarter, half or normal speed, with optional looping. Playback settings do not alter the downloaded video.
50. Settings persist on this browser with a one-tap reset. Camera permission, mic activation, custom audio and recordings are never stored in the preferences.

## How to check your device

1. Turn on **Show performance stats**. Open the camera and make a full cast in good light.
2. If the first number is well below your target, choose **Smooth**. The scan rate is measured separately. A slow detector may miss a short flick even when video is fluid.
3. If the detector struggles, keep the hand in view, including the wrist. Choose **Flick or hold** and point the joined fingers for about 2.5 seconds.
4. Record, then replay at half speed to check the alignment. Download your take before refreshing or closing the tab.

The meter reports preview speed. Export speed also depends on the browser, camera, graphics support and encoder. Run `node --test tests/*.mjs` for the timing, gesture, sound and recorder regression tests.
