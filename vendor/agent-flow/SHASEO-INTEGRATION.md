# Shaseo render-layer integration

The `web/` renderer and its existing Shaseo patches were initially recovered from
Shaseo's frozen `95a19522a191394a874320041eaf05f6c5f3c682` tree. The source is
Apache-2.0 licensed; see LICENSE and TRADEMARK.md. Shaseo's product UI calls this
feature Visualizer. Attribution is displayed in Settings, About.

Only rendering code is present. The upstream extension, CLI, collectors, relay,
server and provider-log ingestion are excluded. `packages/shaseo-visualizer` owns
the offline build, fonts and validated guest bridge. `packages/app/src/shaseo/visualizer`
projects the current Paseo timeline and owns app integration. No upstream vendor
runtime or second chat/session store runs alongside Shaseo.

The current restoration patches are listed in SHASEO-PATCHES.md. The offline
Tailwind build scans only this renderer, so unrelated checkout or scratch files
cannot change the committed package.

Preserve SHASEO-PATCHES.md as the historical renderer patch log. Document additional
renderer patches there; keep app orchestration outside this vendor directory.
