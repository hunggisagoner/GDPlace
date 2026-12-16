# TODO

- [ ] Inspect repository and verify project structure.
- [ ] Map frontend/editor entry points and rendering flow.
- [ ] Map authentication and API request flow.
- [ ] Verify D1 schema and migration process.
- [ ] Document synchronization and chunk behavior.

## Port Web Dashers editor features (approved approach: feature by feature into the current Svelte/Pixi editor)
Source of truth for behaviour: web-dashers level-editor.js (_moveObject, _rotateObject, _flipObject, _duplicateSelectedObject, box select, group/layer/z-order/trigger popups).
- Stage 1 (DONE, verified move end-to-end locally; rotate/flip/scale use the same path): Move / rotate / flip / scale of PLACED objects via update-batch with transform:true, no-cooldown players only (originally needed a new server route that updates an object; impact on obj_history, chunks, permissions and cooldown must be approved first).
- Stage 2 (DONE, verified 3-object paste + Place locally): Copy / Paste / Copy+Paste of a multi-selection (staged multi-object preview, placed in one batch).
- Stage 3: Edit Group / Edit Special / Go To Layer / Z layer + Z order stored per object (needs new object fields and server validation).
- Stage 4: Trigger configuration popups beyond the current ones (move, spawn, colour triggers) and text objects.
- Stage 5: Undo / redo for edits, link/unlink, snap, free rotate, warp.
- TODO: verify which WD features are already covered by the current editor before each stage.
