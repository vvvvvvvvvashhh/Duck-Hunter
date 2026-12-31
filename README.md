# Duck Hunter

[简体中文](docs/README.zh-CN.md) · [繁體中文](docs/README.zh-TW.md) · [日本語](docs/README.ja.md) · [한국어](docs/README.ko.md) · [Français](docs/README.fr.md) · [Deutsch](docs/README.de.md) · [Español](docs/README.es.md) · [Português (Brasil)](docs/README.pt-BR.md) · [Italiano](docs/README.it.md) · [Русский](docs/README.ru.md) · [Polski](docs/README.pl.md) · [Türkçe](docs/README.tr.md) · [Nederlands](docs/README.nl.md) · [Bahasa Indonesia](docs/README.id.md) · [Tiếng Việt](docs/README.vi.md)

**[Play on itch.io](https://n1n3vasthr33h.itch.io/duck-hunter)** · [Download](https://github.com/vvvvvvvvvashhh/Duck-Hunter/releases/latest)

Three shells, twelve ducks, and one very good dog.

[![Duck Hunter](docs/meadow.jpg)](https://n1n3vasthr33h.itch.io/duck-hunter)

Click or tap to shoot. Press **W** to call your beagle or **P** for settings.

With a webcam, press **G** and make a finger gun: your hand aims and your thumb is the trigger. The camera picture is processed on your computer and never sent anywhere.

The meadow, animals, weather, and sound are generated in code. The game detects 16 languages and runs offline in a WebGL 2 browser.

### Build · Node.js

```sh
npm ci
npm run build
```

Open `dist/index.html`. Run `npm test` for the simulation tests.

Hand control needs a web address and about 19 MB of extra files. `npm run hand` downloads the hand model once, builds `dist/hand/`, and serves the game at `http://localhost:8080`. To host it, upload `dist/hand/` next to `index.html`.

### [MIT + required attribution](LICENSE)

If you distribute or host the game or a derivative, keep the license and visibly credit `Duck Hunter by N1n3VASthR33H`.

[Three.js · MIT](THREE-LICENSE.txt) · [MediaPipe · Apache 2.0](MEDIAPIPE-LICENSE.txt), used by hand control
