# Snowcraft

 [简体中文](README.md) · [Install](#install) · [Controls](#controls) · [Contributing](CONTRIBUTING.md) · [Provenance](docs/PROVENANCE.md) · [MIT](LICENSE)

Snowcraft puts a playable snowbank on the chat composer in **DeepSeek Harness (DSH)**. Roll a snowball by moving the mouse, stack up to three layers into a snowman that follows your cursor with its eyes, or throw the ball and watch it land.

![Illustration of a snowball arcing above the composer toward a three-layer snowman](docs/preview.svg)

## Install

1. Choose **Code → Download ZIP** on GitHub and extract the archive to a permanent location, or clone the repository:

   ```sh
   git clone https://github.com/SunShine00911/dsh-snowcraft.git
   ```

2. In DSH, open **Plugins → Add plugin** and choose the local directory option. Select the folder containing both `package.json` and `cordis.patch.yml`, not the ZIP or the `src` folder.
3. Make sure **Snowcraft** is enabled. Open a conversation with a visible composer and move the mouse along its snowy top edge.

The repository includes a ready-to-load `client.js`. **No Node.js, package manager or API key is needed to install the plugin.** Keep the selected directory in place: DSH links to it. The declared DSH compatibility range is `^0.3.0-rc.3 || ^0.4.0-rc.1`. This is an independent community plugin.

## Controls

| Action | How |
| --- | --- |
| Roll | Move sideways through fresh snow on the composer without clicking. Unfinished rolls settle back into the bank. |
| Merge | Gently nudge a tiny ball into another one. Larger, similarly sized balls push one another instead. |
| Stack | Drag a smaller ball directly above a larger one, pause, then release. Stack up to three layers or lift the top one back off. |
| Overload | Place another ball on a finished three-layer snowman, or set a clearly larger ball on a smaller figure, and it collapses into a drift. |
| Press a crater | Gently set a large ball into deep snow. The surface sinks with a soft lip and leaves the ball half buried. |
| Throw | Lift a ball, flick and release. Hard impacts shatter snowballs. A well-aimed hit can knock off the top layer. |
| Rebuild | Drag the snowman's body to press it back into loose snow. |
| Clear the sill | After about a minute, snow starts collecting at the bottom of the window. Brush sideways to clear it, or drag to roll a ball. |
| Reach controls | Hold `Alt` to hide the overlay temporarily. Press `Esc` to cancel a drag. |

Everything runs locally in the window. The plugin does not read message contents, make network requests, call a model or save the scene to disk. Refreshing the window starts over. Each time a snowman takes shape (at two layers or with its third layer) it swings its right twig arm three times over about 2.4 seconds; this decorative motion stops when the system requests reduced motion. Snowcraft follows the DSH theme.

The bed itself is one continuous height field. Snowfall thickens it to a mature depth of roughly 35–45 px; a rolling ball excavates snow along its path and grows by that amount; a heavy ball compacts a crater on landing; and a collapsing figure deposits its volume back into the same field. Cut swaths keep catching snow and fill back in over roughly ten to twenty seconds. The height ceiling is 84 px so local drifts still have room above the mature bed.

## Provenance

Snowcraft was originally created by [TheLittilecat](https://github.com/TheLittilecat/dsh-claude-snow) under the MIT License. The upstream repository shipped only the generated `client.js`; this repository reconstructs `src/`, the locales and the basic tests from that output, verifies that the baseline `client.js` rebuilds byte-for-byte, and since December 2026 is maintained and evolved here as an independent repository rather than a fork tracking the original. See [provenance and reconstruction notes](docs/PROVENANCE.md).

## Development

Use Node.js 24. The build and test scripts use only Node.js built-ins, so there is no `npm install` step.

```sh
npm run build
npm test
```

Start with [physics](src/world.js), [drawing](src/paint.js) or [DSH integration and input](src/mount.js). Regenerate and commit `client.js` after changing the source or interaction hints. Do not edit the generated file directly.

See [Contributing](CONTRIBUTING.md) for bug reports and changes. Released under the [MIT License](LICENSE).
