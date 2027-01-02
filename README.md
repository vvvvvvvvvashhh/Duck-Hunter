# Duck Hunter

[简体中文](docs/README.zh-CN.md) · [繁體中文](docs/README.zh-TW.md) · [日本語](docs/README.ja.md) · [한국어](docs/README.ko.md) · [Français](docs/README.fr.md) · [Deutsch](docs/README.de.md) · [Español](docs/README.es.md) · [Português (Brasil)](docs/README.pt-BR.md) · [Italiano](docs/README.it.md) · [Русский](docs/README.ru.md) · [Polski](docs/README.pl.md) · [Türkçe](docs/README.tr.md) · [Nederlands](docs/README.nl.md) · [Bahasa Indonesia](docs/README.id.md) · [Tiếng Việt](docs/README.vi.md)

**[Play on itch.io](https://n1n3vasthr33h.itch.io/duck-hunter)** · [Download](https://github.com/vvvvvvvvvashhh/Duck-Hunter/releases/latest)

Three shells, twelve ducks, and one very good dog.

[![Duck Hunter](docs/meadow.jpg)](https://n1n3vasthr33h.itch.io/duck-hunter)

Click or tap to shoot. Press **W** to call your beagle or **P** for settings.

The meadow, animals, weather, and sound are generated in code. The game detects 16 languages and runs offline in a WebGL 2 browser.

### Build · Node.js

```sh
npm ci
npm run build
```

Open `dist/index.html`. Press **P → HDR** for display status, paper white, peak and calibration. HDR is automatic on compatible displays. Embedded players stay in SDR. Run `npm test` for the simulation tests.

`npm run build:ab` builds both games with the same flight and retrieval rules. A uses the previous lighting and B uses the new renderer. Run `npm run compare` with Chromium installed to capture matched frames and package `dist/AB.html` with both games. The comparison page also launches pairs or trios for practice. Run `npm run test:compare` to check the package.

### [MIT + required attribution](LICENSE)

If you distribute or host the game or a derivative, keep the license and visibly credit `Duck Hunter by N1n3VASthR33H`.

[Three.js · MIT](THREE-LICENSE.txt)
