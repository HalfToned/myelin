# Third-Party Notices

Myelin includes the following material from others. Thank you to everyone who made it.

## Anatomy data: Z-Anatomy and BodyParts3D

The brain and spinal-cord shapes are points sampled from **Z-Anatomy** (https://www.z-anatomy.com,
https://github.com/Z-Anatomy/The-blend), licensed under the Creative Commons Attribution-ShareAlike 4.0
International licence (https://creativecommons.org/licenses/by-sa/4.0/).

Z-Anatomy is derived from **BodyParts3D**, © The Database Center for Life Science, licensed under
Creative Commons Attribution-ShareAlike 2.1 Japan (https://creativecommons.org/licenses/by-sa/2.1/jp/).

**Changes made:** Myelin samples points from the brain, spinal dura, spinal ganglia and nerve-curve
models, rescales and compresses them, and stores them in `renderer/anatomy.js`. That adapted data is
shared under CC BY-SA 4.0, the same licence, and the full licence text is in
`renderer/anatomy-LICENSE.txt`. The licence covers the anatomy data only, not the rest of the app.

## Electron, Chromium and Node.js

Myelin is built with **Electron** (https://www.electronjs.org), © Electron contributors and GitHub Inc.,
under the MIT licence:

> Permission is hereby granted, free of charge, to any person obtaining a copy of this software and
> associated documentation files (the "Software"), to deal in the Software without restriction,
> including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense,
> and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so,
> subject to the following conditions:
>
> The above copyright notice and this permission notice shall be included in all copies or substantial
> portions of the Software.
>
> THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT
> LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN
> NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY,
> WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE
> SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

Electron includes **Chromium** and **Node.js**, each under its own open-source licences. Their full
notices ship with the app in `LICENSES.chromium.html` and `LICENSE`, next to the app's resources:

- Mac: `Myelin.app/Contents/Resources/` and the Electron framework inside it
- Windows and Linux: the app's install folder

## Model Context Protocol

Myelin's connection to Claude and Codex follows the Model Context Protocol specification
(https://modelcontextprotocol.io). Myelin implements it itself and includes no MCP library code.
