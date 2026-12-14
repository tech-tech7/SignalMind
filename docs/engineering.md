# Engineering notes

## Representation

A project is a JSON graph of nodes and edges with a sample rate, project-specific registry entries, templates and scheduled parameter changes. Nodes have stable local IDs, labels, classification, a behavioral operation, parameters, a panel control order, typed ports and another graph. Audio mixer strips and the summing bus are real child nodes. Generic composites can nest. Their port bindings resolve to leaf terminals before simulation. A connection stores both node IDs, both port IDs, cable type and loss.

| Module | Responsibility |
| --- | --- |
| [model.js](../src/model.js) | Registries, device factories, mixer strips, example systems, layout and graph traversal |
| [project.js](../src/project.js) | Composite boundaries and project validation |
| [engine.js](../src/engine.js) | Graph compilation, typed compatibility, discrete-time DSP and measurements |
| [electrical.js](../src/electrical.js) | Modified nodal analysis, matrix solution and nominal amplifier loading |
| [worklet.js](../src/worklet.js) | Stereo render callback and live measurement snapshots |
| [app.jsx](../src/app.jsx) | History, autosave, transport, file input and scheduled events |
| [canvas.jsx](../src/canvas.jsx) | Canvas coordinates, port wiring, selection and nested navigation |
| [ui.jsx](../src/ui.jsx) and [dialogs.jsx](../src/dialogs.jsx) | Inspector, front and rear controls, cards, routing, templates and model editor |

Connector definitions and contact labels are separate from signal domains, protocol names, direction and functional roles. New definitions can be included in the project registry. The operation and equation catalogs describe implemented code. Adding descriptive text alone does not introduce a solver. New executable domain primitives require a compiler or solver implementation. Users can compose the supplied primitives without running custom scripts.

## Signal path

Compatible audio links form a directed graph. A topological pass schedules processing. Feedback and paths dependent on unresolved cycles are suspended. Cable loss and voltage gain operate in the amplitude domain using `10^(dB/20)`. At −90 dB the level controls shut off. Equal-power panning uses cosine and sine. Main balance is normalized to unity at center. Sample playback uses the first decoded channel and loops it.

The mixer provides a stereo main bus, two mono AUX buses with shared pre/post selection per input, external return, one subgroup, one DCA, one matrix, one delay effect and a monitor feed. Main Solo listens to AUX 1 on the monitor feed. Channel Solo isolates the corresponding mix inputs. Mute also suppresses pre-fader sends. Subgroup and direct main sends are additive. A disabled main assignment avoids double routing. Logical strip outputs must connect directly to the internal summing bus.

The filter implementation uses normalized second-order biquads following the [Audio EQ Cookbook](https://www.w3.org/TR/audio-eq-cookbook/). EQ uses fixed peaking bands at 100 Hz, 1 kHz and 8 kHz. The response view shows the linear filter contribution at the selected stage. A peak envelope with immediate attack and about 60 ms release drives gate and compressor. Limiting is a hard clamp. The delay has one repeat. No room, microphone directivity or loudspeaker radiation model is implied.

Stopped meters show peaks of a calculated 4096-sample block. Running meters show sampled worklet blocks. Plots normalize amplitude for visibility. The stereo monitor mix is attenuated and soft-clipped separately from measurement. Audio graph edits can restart oscillators, file playback, filter history and delay buffers. Scheduled edits use browser timers and can drift. They are not sample-accurate automation. Projects have no backend or network audio streaming.

## Electrical assumptions

- DC branches are solved simultaneously. Ideal wires merge nodes. Each galvanically isolated network gets a reference. Resistive elements stamp conductances and voltage sources introduce current unknowns. The small dense matrix uses pivoted elimination. Singular and unconverged systems report diagnostics. The limit is 300 simultaneous unknowns.
- A capacitor is open in DC steady state. An inductor contributes its winding resistance. A closed switch or relay contact is modeled as 1 mΩ. Relay actuation is manual. A voltmeter places 10 MΩ across the measured nodes.
- A diode uses a piecewise forward drop and on resistance. The off-state approximation is 10 GΩ. A transistor is a simplified NPN threshold switch with a 100 Ω forward base branch. The solver allows up to 32 operating-point iterations. It does not simulate charge storage, current gain, breakdown or temperature.
- The AC model covers in-phase resistive RMS loads and an ideal transformer. It omits phase shifts, magnetizing current, reactive AC impedances and transients.
- Audio amplitude 1 represents a full-scale sine of 1 V RMS at the amplifier input. Sensitivity scales the input relative to that reference. The conventional voltage ceiling is estimated by `sqrt(rated watts × minimum load)`. Bridge mode doubles the voltage ceiling and minimum load. Parallel mode copies the input to both independent outputs. It does not combine output stages.
- Multiple direct loads on one output use the selected nominal series or parallel rule. A distributed line uses `Ztap = Vline² / Wtap` and parallel taps. A 70 V system uses exactly 70 V. Tap sum is rated demand at nominal voltage. Delivered power depends on actual signal level. The loudspeaker estimate assumes a sine, purely resistive impedance and a sensitivity specified at 1 W and 1 m. There is no thermal or frequency-dependent impedance model.

## Scope of checks

The software checks port direction, domain, transport labels, cable end families, specified voltage limits, direct phantom feeds, amplifier loads and selected clipping conditions. Auto wiring assumes suitable mating ends. Gender, channel count, pin assignments, shielding and grounding are descriptive and require independent verification. USB, network, synchronization and control labels do not emulate protocol negotiation, clock recovery or packets. Phantom power is a direct reverse dependency. Multi-device phantom pass-through is not inferred.

The interface distinguishes generic model inputs, calculated estimates and unknown pinouts or ratings. All examples are illustrative. No vendor database is embedded. Signal tracing highlights possible graph dependencies and can include an inactive route. This tool cannot certify installation safety or substitute for calibrated measurements.

## Reproducible checks

Run `npm test`. The tests build production assets, mount the editor in JSDOM, exercise the worklet in an isolated JavaScript context, round-trip examples and check selected signal and electrical results numerically. This does not measure physical sound or guarantee latency on a particular browser or machine.
