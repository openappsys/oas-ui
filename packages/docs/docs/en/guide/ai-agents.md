---
description: Official integration guide for AI / Agent consumers — on-demand contract reading (per-page Markdown mirrors, api-manifest, deprecations.json), installing skills/using-oas-ui, the read-only host wiring doctor script, and common wiring pitfalls.
---

# AI / Agent Integration

An official integration guide for AI coding assistants and agents. The goal is to read accurate contracts with minimal context and mechanically verify that a host project has theme, component registration, and event wiring covered.

## On-demand contract reading

Do not fetch the whole `llms-full.txt` on every task. Choose the smallest source for the job:

| What you need | Where to read | Notes |
| --- | --- | --- |
| Single-component API / usage / demos | `https://oas-ui.dev/components/<name>.md` (English `https://oas-ui.dev/en/components/<name>.md`) | Per-page Markdown mirror copied verbatim into the build output |
| Structured attrs / events / slots / CSS vars | `https://oas-ui.dev/api-manifest/oas-<name>.json` | Same source as API tables; in repo `docs/api-manifest/oas-<name>.json` |
| Migrations / deprecated aliases | `https://oas-ui.dev/deprecations.json` | In repo `docs/deprecations.json` |
| Full corpus | `https://oas-ui.dev/llms-full.txt` | Read only for cross-component search |

The site `head` links `/llms.txt` via `rel="describedby"`, and `/llms.txt` lists the same priority order. Mirror files are written only to the build output `dist/`, **not `public/`**, so they never collide with VitePress `.md` page-module routes.

## Install and use the skill

`skills/using-oas-ui/SKILL.md` summarizes the integration contract (registration, events, theme, i18n, data components, SSR):

```bash
npx skills add openappsys/oas-ui --skill using-oas-ui
```

The skill's `## References` section lists the same on-demand entry points.

## Read-only host wiring doctor

The repo ships a zero-dependency read-only script that checks HTML, source directories, and build output:

```bash
node scripts/doctor/check-host.mjs <target directory or HTML file>
node scripts/doctor/check-host.mjs <target directory or HTML file> --json
```

When invoking through pnpm, use `pnpm run doctor <target directory or HTML file>` (to avoid colliding with pnpm's built-in `pnpm doctor` command), or call `node scripts/doctor/check-host.mjs <target>` directly.

Exit codes: `1` when any FAIL exists, `0` when only WARN or all PASS, `2` for bad arguments or target errors. The script is read-only by default and never modifies target files.

### Checks

| Level | Check | Trigger | Fix |
| --- | --- | --- | --- |
| FAIL | `missing-theme` | Uses `<oas-*>` tags but no entry/HTML imports `@oas-ui/theme` (or `theme/index.css` / CDN link) | Add `import '@oas-ui/theme'` in an entry, or the CDN stylesheet |
| FAIL | `unregistered-tag` | Uses a concrete `<oas-*>` tag with no matching subpath registration import and no `@oas-ui/ui` full import / `cdn.js` | Import the matching `@oas-ui/ui/<group>/<name>`; sub-component exemptions derive from actual source registration |
| FAIL | `internal-dist-import` | Imports internal `@oas-ui/ui/dist/...` file paths | Switch to the subpath entry (such as `@oas-ui/ui/basic/button`) that self-registers |
| WARN | `hardcoded-color` | Hex / rgb / hsl color literals in inline `style` or `<style>` blocks | Use `var(--oas-*)` design tokens |
| WARN | `vue-hijack-attr` | `.vue` / HTML templates use attribute names that collide with DOM methods or properties (`prepend`, `prefix`, `suffix`, `blur`, ...) | Use the canonical component attribute or assign properties through a ref |
| WARN | `icon-register` | Uses `<oas-icon>` explicitly without any icon-set registration | Add one `import '@oas-ui/icons/register'` |

`--json` prints `{ ok, errors, warnings, findings[] }`; every finding carries `severity / code / file / line / message / suggestion`.

## Common wiring pitfalls

- **Missing theme**: components render without tokens, so colors, radii, and spacing break; CDN pages must also load `theme/index.css`.
- **Missing registration**: only `import '@oas-ui/ui'` registers everything; a subpath import registers that component plus the entries it actually imports statically (for example `@oas-ui/ui/form/select` registers both `oas-select` and `oas-option`, while `oas-form-item` needs `@oas-ui/ui/form/form-item` or an entry such as `schema-form` that imports it).
- **Internal `dist/` files**: `oas-*.js` files only export classes and do not self-register; always use package `exports` subpath entries.
- **Framework events**: Vue uses `@oas-click="handler"`; React 19 uses all-lowercase `onoas-click={handler}`; React 17/18 use `ref` + `addEventListener('oas-click', …)`.
- **Attributes vs properties**: assign arrays/objects through properties after the element upgrades; plain strings work as HTML attributes; never listen for `oas-*` with `onClick` / `onOasClick`.
- **Named icons**: `<oas-button icon="check">` and `<oas-icon name="close">` need `@oas-ui/icons/register` (or the full CDN bundle, or an icon slot).

## Further reading

- [Getting started](/en/guide/getting-started)
- [Framework Integration (React, Vue, etc.)](/en/guide/frameworks)
- [Integration FAQ](/en/guide/faq)
