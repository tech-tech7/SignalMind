# SignalMind

[Open SignalMind · owner sign-in required](https://signalmind.surestone32768.chatgpt.site)

Visual engineering workspace for wiring, inspecting and simulating interconnected systems. The first application is a live-sound designer. The source in this repository is public. The hosted workspace is private to the owner.

## Try a system

Start with **Live Sound System**. The mic and computer feed an eight-channel digital console. The two main outputs drive active speakers.

1. Select **Simulate** to hear the signal. Start with low playback volume. The example uses a generated tone and a three-tone program signal. Select a source to load your own local audio.
2. Open the mixer, mute channel 2 and change the preamp gain on channel 1. Try the high-pass filter and check the response. Reorder the processing blocks on the **Chain** tab.
3. Click a port label to inspect its connector or connect to another terminal. Drag between sockets to wire devices. Select the cable to inspect compatibility, change loss or disconnect it.
4. Click a parameter label or a channel stage meter. Open its equation, follow the arrows to inspect individual relationships, or choose **Trace effects**. Use **Effects inside** on a strip to see exactly which mixer routes it feeds. Open the bottom status indicator for diagnostics.
5. Open the project menu to create another example or import JSON. All projects are stored locally in this browser. Use **Export** for backups. Audio clips stay in memory and must be reloaded after reopening a project.

| Example | Check |
| --- | --- |
| Live Sound System | Microphone and USB program source, main stereo bus and active speakers |
| Passive PA | Power amplifier in stereo mode with separate nominal 8 Ω loads |
| AUX monitors | Pre-fader send to an active monitor. Lower the channel fader and compare with post-fader mode. |
| 100V distribution | Three 10 W taps represent 30 W of nominal demand and about 333.33 Ω |
| 70V distribution | Three 10 W taps represent about 163.33 Ω at exactly 70 V |
| DC voltage divider | The 9 V supply drives two 1 kΩ resistors. A 10 MΩ meter reads approximately 4.4998 V. |
| Powered monitor | A 12 V supply feeds a 12 W monitor. Set the supply to 10 V or its limit to 0.9 A and watch the monitor switch off. |
| AC transformer | 24 V RMS and a 0.5 ideal turns ratio yield 12 V RMS |

## Try the routing and dependency tools

- In **Open mixer → Buses & paths**, create a mono or stereo bus, choose a channel and click **Add path**. Choose a tap, adjust its trim and add an insert. Feed another bus from the first bus to build a matrix. New output ports appear on the console.
- In **Channels → EQ**, change a band's gain, frequency and Q. **Dynamics** exposes the gate, compressor and limiter. **Chain** sets block order and bypass. Click a reading under **Meters** to see the samples and controls that determine it.
- In the **AUX monitors** example, trace a channel fader, then its preamp gain. The pre-fader monitor depends on the preamp. Select a post-fader tap to include the fader.
- Select a numeric property and choose **Link to another property**. A same-unit source, multiplier and offset drive the target within its declared limits. **Unlink** restores its independent value.
- Powered templates default to an internal supply so existing projects keep working. Select **DC** or **AC** under power settings, set the nominal voltage and demand, and connect both terminals. See the **Powered monitor** project for a complete example.

## Run locally

Use Node.js 24, npm and Python 3. The start script builds the app and serves the static files.

```sh
npm ci
npm test
npm start
```

Open [localhost on port 3000](http://localhost:3000). For a separate production host, run `npm run build` and serve `dist/` over HTTPS. Web Audio worklets require a secure browser context.

## Editing and extension

- Pan on the background, zoom with the wheel, and use **Fit view** to recenter. Shift-select several devices and group them. Double-click the group to enter it. A composite port binds to a specific internal device and port.
- Use **Create custom** for connector geometries and pin labels, cables, adapters and devices. Build a custom processing chain from gain, inversion, offset, low-pass and limit operations. Save device templates from the device menu. Templates and registry additions belong to the project.
- Customize the front panel by choosing an illustration and arranging visible controls. Edit terminal specifications on the rear panel. The help menu includes scheduled changes.
- Press `/` for library search, Space for transport, Delete to remove selected nodes, and Ctrl/Cmd + Z or Ctrl/Cmd + Shift + Z for undo and redo.

## Model and limitations

[Engineering notes](docs/engineering.md) describe the graph, equations, approximations and test coverage. All bundled devices and values are generic examples. No manufacturer specifications have been verified. Unknown ratings are not evidence of compatibility. Always check actual wiring, electrical limits and equipment documentation before installation.

The MIT license applies to the project source. Dependencies retain their own licenses.
