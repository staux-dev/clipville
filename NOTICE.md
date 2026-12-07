# Clipville: credits and licenses

Clipville, by Staux. A Paperclip plugin that shows your agents' office in pixel art. MIT License, © 2026 Staux Dev
(`LICENSE`).

- **Office screen:** Habblaud v1.0.3 (https://github.com/marmottajr/habblaud), © 2026 Márcio Junior, MIT License.
  Its license text ships in the built package, at `dist/ui/office/LICENSE-habblaud.txt`. What Staux changed lives in
  two places: `patches/habblaud-1.0.3.patch` (the hook points in Habblaud's files: name and logo, texts, relative
  asset paths, the agent panel, the "My day" panel, the character editor, settings) and `habblaud/` (Clipville's own
  files, starting with `adapter.ts`, the bridge that replaces Habblaud's server with Paperclip data). The images are
  Habblaud's, under the same license; the reception sign was redrawn with the Clipville name in the same style
  (`placa.mjs`).
- **Plugin worker:** bundles the Paperclip plugin SDK (`@paperclipai/plugin-sdk`), © Paperclip AI, MIT License. Its
  license text ships in the built package, at `dist/LICENSE-paperclip-plugin-sdk.txt`.
