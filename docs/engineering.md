# Engineering notes

## System model

SignalMind stores a project as JSON with nested devices, typed ports, edges, a sample rate, project registries, templates, bindings and events. The editor and audio worklet compile the same model. Each composite exposes explicit bindings to internal ports. Compilation resolves the boundary to a leaf device before checking and processing a connection. Grouping rebases property links and scheduled targets. Import upgrades legacy consoles to bus and send graphs and checks required inputs before loading the project.

| Module | Responsibility |
| --- | --- |
| [model.js](../src/model.js) | Registry data, templates, mixer presets and migration |
| [project.js](../src/project.js) | Composite boundaries, reference paths and import validation |
| [dependencies.js](../src/dependencies.js) | Equation registry, property evaluation, tracing, bindings and block measurements |
| [engine.js](../src/engine.js) | Hierarchy resolution, graph compilation and rendering |
| [routing.js](../src/routing.js) | Scheduling, taps, sums, route controls and delay |
| [dsp.js](../src/dsp.js) | Ordered signal processors and frequency response |
| [compatibility.js](../src/compatibility.js) | Interface, cable and pin validation |
| [power.js](../src/power.js) and [electrical.js](../src/electrical.js) | Supply acceptance, amplifier loads, nodal equations and circuit solving |
| [worklet.js](../src/worklet.js) | Live stereo rendering, state transfer and revision-tagged measurements |
| [app.jsx](../src/app.jsx) and [canvas.jsx](../src/canvas.jsx) | Changes, history, transport, wiring and hierarchical tracing |
| [ui.jsx](../src/ui.jsx), [dialogs.jsx](../src/dialogs.jsx), [console.jsx](../src/console.jsx) and [dependency-ui.jsx](../src/dependency-ui.jsx) | Device panels, inspection cards, send and bus editors, property graph and meters |

## Executable relationships

Each value has a path such as `desk/ch1:param:fader`, `desk/ch1:stage:Post` or `desk:port:l`. A node holds input IDs, reverse links, its owner, a display label, a value and optional units, port and cable IDs. The three evaluation phases share these links.

1. Scalar equations consume previously declared values. `PropertyGraph.set` updates reachable equations in topological order and rolls back on evaluation errors. Project edits compile a fresh snapshot to account for structural choices such as a disabled send, a new tap or a removed wire.
2. Sample equations prepare coefficients once, then read parent slots on every frame. The compiler omits silent branches from the sample loop. Stage and route meters read peaks from those exact outputs.
3. Block measurements accumulate sample squares and calculate RMS, power and estimated sound pressure level. A card shows input and result peaks for a signal equation. Peaks in different paths may occur at different sample times.

For example, a binding in a project with device IDs `desk` and `player` can make a fader follow the source level with 6 dB attenuation.

```json
{
  "bindings": {
    "desk/ch1:param:fader": {
      "source": "player:param:level",
      "factor": 1,
      "offset": -6
    }
  }
}
```

The compiler resolves transitive bindings, rejects cycles and mismatched units, and clamps the effective value to the target range. The saved input remains available for unlinking. A property trace walks the compiled relationships in either direction. It describes causal reachability under the current configuration. It cannot predict whether a particular waveform will cross a limiter threshold. A device-level trace follows physical topology.

The project registry stores descriptions and user-defined definitions. Processing primitives and executable equations are implemented in code. A project can combine them using bindings, bus graphs, blocks and custom processing steps. Loading JSON never evaluates user-supplied JavaScript.

## Signal path and mixer

Compatible audio edges form a directed graph. A topological pass schedules processing. Feedback and consumers waiting on unresolved cycles are suspended. Amplitude gain is `10^(dB / 20)`. Level controls close at −90 dB. The source player loops the first decoded channel. Digital and network transports currently carry one modeled stream per port. Channel ranges validate wiring capacity without simulating separate packet lanes.

Mixer channels and buses are child devices. An internal edge can carry an enabled flag, tap, trim, loss, pan assignment, level reference and switch conditions. Channel taps include input, each ordered stage, pre-fader and post-fader. Linked sends follow the channel's pre-fader switch. Mute and solo gate channel sends. DCA and channel fader gain affect post-fader sends. Each bus sums paths, applies any delay and ordered inserts, then applies its own gain and mute. A pre-fader bus feed takes its value before that final gain and mute. Stereo sends use equal-power pan. A stereo-to-mono feed averages both sides. Duplicate paths add.

The console preset wires up the main bus, AUX sends, subgroup, matrix, delay, external return and monitoring. Main solo selects AUX 1 in the default monitor paths. Users can edit, remove or replace those connections. New mono and stereo buses expose separate output terminals. The main summing node remains the required anchor for compatibility with earlier projects.

The [Audio EQ Cookbook](https://www.w3.org/TR/audio-eq-cookbook/) provides the normalized second-order biquads. Each of three peaking bands has independent gain, frequency and Q. The graph excludes bypassed controls and excludes frequency and Q for a zero-gain band. The response view covers the selected device's linear filters. A hard-knee compressor targets `max(0, dB(|x|) − threshold) × (1 − 1/ratio)` dB reduction and adds makeup gain. A hysteretic gate tracks absolute amplitude, holds in samples and smooths a linear gain toward unity or its closed floor. Both use a one-pole coefficient of `exp(−1000 / (ms × sampleRate))` with immediate response at zero time. The limiter clamps and the delay has one repeat.

Stopped meters analyze 4,096 frames. Running meters sample every sixteenth worklet block. Waveform plots normalize amplitude. The stereo monitor mix is attenuated and soft-clipped separately from measurement. Oscillators and file positions survive control edits. Unchanged processors retain state across snapshots. Replacing audio files, reconfiguring a processor or changing routing can reset state. Scheduled changes use browser timers and can drift. The app stores projects in browser storage and keeps audio clips in memory.

## Electrical assumptions

- DC branches are solved simultaneously. Ideal wires merge nodes. Each galvanically isolated network gets a reference. Resistive elements stamp conductances and voltage sources introduce current unknowns. The small dense matrix uses pivoted elimination. Singular and unconverged systems report diagnostics. The limit is 300 simultaneous unknowns.
- A capacitor is open in DC steady state. An inductor contributes its winding resistance. A closed switch or relay contact is modeled as 1 mΩ. Relay actuation is manual. A voltmeter places 10 MΩ across the measured nodes.
- A diode uses a piecewise forward drop and on resistance. The off-state approximation is 10 GΩ. A transistor is a simplified NPN threshold switch with a 100 Ω forward base branch. The solver allows up to 32 operating-point iterations. It does not simulate charge storage, current gain, breakdown or temperature.
- The AC model covers in-phase resistive RMS loads and an ideal transformer. It omits phase shifts, magnetizing current, reactive AC impedances and transients.
- Audio amplitude 1 represents a full-scale sine of 1 V RMS at the amplifier input. Sensitivity scales the input relative to that reference. The conventional voltage ceiling is estimated by `sqrt(rated watts × minimum load)`. Bridge mode doubles the voltage ceiling and minimum load. Parallel mode copies the input to both independent outputs. It does not combine output stages.
- Multiple direct loads on one output use the selected nominal series or parallel rule. A distributed line uses `Ztap = Vline² / Wtap` and parallel taps. A 70 V system uses exactly 70 V. Tap sum is rated demand at nominal voltage. Delivered power depends on actual signal level. The loudspeaker estimate assumes purely resistive impedance and a sensitivity specified at 1 W and 1 m. There is no thermal or frequency-dependent impedance model.

For passive speakers, the amplifier sample scale is sine-normalized. Terminal RMS voltage is `sqrt(2 × mean(sample²))`. Mean power is `Vrms² / Z`. Listening gain and preview mute have no effect on this electrical load. The estimate at 1 m adds `10 log10(P / 1 W)` to the supplied sensitivity. Room acoustics, directivity, thermal compression and complex impedance are outside the model.

### Powered devices

Internal supply is the default for compatibility. An external AC or DC requirement adds two terminals and an equivalent resistor of `Vnominal² / Pnominal`. This is a fixed demand approximation independent of audio content. Each connected circuit has its own simultaneous solution. The dependency graph treats that solve as one operation, then extracts voltage, current and power for individual branches.

A missing terminal, unsolved circuit, invalid polarity, out-of-tolerance supply or exceeded source current limit inhibits audio. The source limit applies to loads in that circuit. Zero means an unknown limit. A supply lead or terminal's declared voltage rating is checked against the load voltage. A single conductor at a load terminal also has known branch current, so its current rating can be checked. Parallel wire sharing is unspecified. Inhibition gates the signal while the model still reports the candidate load for diagnosis. This is a static acceptance check, without startup transients or current foldback.

A direct shared phantom feed also depends on the receiving device's power state and phantom switch. No phantom pass-through is inferred across other devices.

## Compatibility and uncertainty

Validation checks direction, signal domain, protocol and modeled connector support, geometry at both cable ends, specified mating genders, contact counts, ordered pin mapping, known pin functions, logical channel capacity and ranges, declared sample rates and electrical ratings. Known conflicts suspend the affected path. A low analog input-to-source impedance ratio raises an advisory. Cable-specific overrides live in `edge.spec`. A contact map uses one-based destination pin numbers in cable A-to-B order.

Auto wiring assumes mating ends. Missing pin functions, missing ratings and unspecified custom adapter wiring require verification. Legacy adapters without a map can still model a logical signal, with an advisory. Grounding, shielding, clock recovery, hardware control, negotiation and network packets are outside this simulation. The model cannot certify installation safety. All bundled values are illustrative and have no manufacturer attribution.

## Reproducible checks

Run `npm test` to build production files and execute the suite. [Architecture tests](../tests/architecture.test.js) cover scalar rollback, causal isolation, migration, timing, sine response at three sample rates, RMS load power, distributed taps, routing and power faults. [Engine tests](../tests/engine.test.js) cover the example projects, nested devices, amplifier modes, nonlinear approximations and matrix solving. [Workflow](../tests/workflows.test.js) and [editor](../tests/editor.test.js) tests mount the production bundle in JSDOM and run the real worklet code against synthetic buffers. These tests do not measure sound from physical equipment or browser scheduling latency.
