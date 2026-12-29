---
description: Click or drag to select files; displays the file list and upload progress. Supports a real upload channel (action XHR / custom-request escape hatch), before-upload validation & transform, failure…
---

# Upload

Click or drag to select files; displays the file list and upload progress. Supports a real upload channel (`action` XHR / `custom-request` escape hatch), before-upload validation & transform, failure retry and cancel.

> Preview and crop dialogs portal to a body-level host by default (`portal="on"`; `portal="off"` keeps them in the component shadow), escaping `transform` / `overflow: hidden` card clipping. The crop dialog steps down by host container width (a `ResizeObserver` measures the host width and mirrors `data-crop-scale` onto the portal host, alongside `@container oas-upload`: tighter padding at ≤400px, smaller stage at ≤340px), independent of the viewport and identical in portal and in-place modes.

## Basic Usage

<DemoBlock title="Basic (select files)">
  <oas-upload></oas-upload>
</DemoBlock>

## Multiple & Limit

<DemoBlock title="Multiple + max">
  <oas-upload multiple max="3" accept="image/*"></oas-upload>
</DemoBlock>

`max` limits the maximum number of selectable files; `accept` filters file types. Files exceeding `max` are rejected and an `oas-exceed-limit` event is emitted.

## Auto Upload

<DemoBlock title="Auto upload (simulated progress)">
  <oas-upload auto-upload multiple></oas-upload>
</DemoBlock>

With `auto-upload`, adding a file automatically starts uploading. When neither `action` nor `custom-request` is set, progress is **simulated** (built-in timer fallback, no network request); the progress bar reuses `oas-progress`.

## Drag & Drop

<DemoBlock title="Drag & drop upload">
  <oas-upload id="upload-drag" multiple auto-upload></oas-upload>
</DemoBlock>

Drag files directly into the dashed area and release to add them (multiple supported); the area highlights while dragging. When `disabled`, the drag shows a not-allowed cursor and drops are ignored.

## Picture Wall

`list-type` controls the list style: `list` (default, text rows), `picture` (rows with small thumbnails), `picture-card` (card thumbnail wall).

### picture-card

<DemoBlock title="Picture wall (picture-card)">
  <oas-upload id="upload-wall" list-type="picture-card" multiple max="4" auto-upload accept="image/*"></oas-upload>
</DemoBlock>

Image files render thumbnails (`URL.createObjectURL`); non-image files show a file icon and name. Click a thumbnail to open the preview overlay (close with Esc or by clicking the mask); remove via the top-right ×, and hover shows preview/remove actions. A circular avatar card can be achieved with the CSS variable `--oas-upload-card-radius: 50%`.

On touch screens (pointer: coarse) there is no hover to rely on: the top-right remove × stays visible, the action overlay (preview/retry/cancel) stays visible on error/uploading cards, and the remove × / action buttons get a 44px hit target.

### Remove, preview & max rejection

<DemoBlock title="Picture wall · remove/preview/exceed">
  <oas-upload id="upload-wall-exceed" list-type="picture-card" multiple max="3" auto-upload accept="image/*"></oas-upload>
</DemoBlock>

A 4th file is rejected by `max="3"` and triggers `oas-exceed-limit` with a warning; clicking a thumbnail triggers `oas-preview`.

### picture rows with thumbnails

<DemoBlock title="Rows with thumbnails (picture)">
  <oas-upload list-type="picture" multiple auto-upload></oas-upload>
</DemoBlock>

In `list` / `picture` modes, clicking the **file name** also opens the preview overlay (the name is a focusable button).

### At the max

<DemoBlock title="Reached max (pre-filled with 3)">
  <oas-upload id="upload-full" list-type="picture-card" multiple max="3" accept="image/*"></oas-upload>
</DemoBlock>

Pre-filled to `max="3"`; further selections are rejected via `oas-exceed-limit`.

## Disabled

<DemoBlock title="Disabled">
  <oas-upload disabled></oas-upload>
</DemoBlock>

## Real Upload Channel (action)

With `action` set, the built-in XHR channel is used: `name` (form file field, default `file`), `data` (extra form fields JSON), `headers` (request headers JSON), `method` (default `POST`) and `with-credentials` are passed through; progress/success/failure come from real XHR events.

<DemoBlock title="action channel (with failure/retry demo)">
  <oas-upload id="upload-action" action="/api/upload" name="file" data='{"biz":"demo"}' method="POST" with-credentials auto-upload multiple></oas-upload>
</DemoBlock>

The docs site has no real upload endpoint — `/api/upload` returns 404, which conveniently demonstrates the **failure state**: the row turns red with a retry button (⟳); clicking retry re-sends the request; while uploading you can click × to cancel (emits `oas-cancel`). Success emits `oas-success` (`detail: { file, response }`, where `response` is parsed JSON or raw text); failure emits `oas-error` (`detail: { file, response, status }`).

## Error Summary & Batch Retry

An **error summary bar** renders conditionally above the list: `N files failed to upload` + `Retry all` + `Clear errors` (identical for every `list-type`; `role="status"` so screen readers announce it).

- `Retry all`: each failed file goes through the **existing per-file upload channel** (one `oas-retry` per file, followed by the usual `oas-upload` / `oas-success` / `oas-error` sequence)
- `Clear errors`: removes the failed files from the list (one `oas-remove` per file, a single `oas-change` at the end) — failed entries carry no recoverable data, so keeping them only leaves a red failure state
- Script parity: the `retryAll()` / `clearErrors()` public methods (for hosts that draw their own action area)

<DemoBlock title="Failure summary (error bar + retry all)">
  <oas-upload id="upload-summary" action="/api/upload" multiple auto-upload></oas-upload>
</DemoBlock>

This demo also targets the missing `/api/upload`: picking files shows the summary bar; "Retry all" re-sends the requests (the docs site still fails, so the bar stays); "Clear errors" drops the failed rows.

## Custom Request Channel (custom-request)

Chunked uploads, object-storage direct upload, WebSocket and other non-standard channels are taken over by the `custom-request` function property (the component does not care about request strategy):

<DemoBlock title="custom-request takes over the request">
  <oas-upload id="upload-request" auto-upload multiple></oas-upload>
</DemoBlock>

```js
el.customRequest = ({ file, name, action, onProgress, onSuccess, onError }) => {
  // send the request yourself; callback pacing is controlled by the host
  onProgress({ percent: 60 })
  onSuccess({ url: 'https://example.com/f.png' }) // or onError({ status: 500 })
  return { abort: () => {/* cancel */} } // optional: a cancel button appears while uploading
}
```

## Manual Upload

Without `auto-upload` the component is in manual mode: after selecting files, call `submit()` (an alias of `startUpload()`) to upload them together.

<DemoBlock title="Manual upload (submit together)">
  <oas-upload id="upload-manual" multiple></oas-upload>
  <oas-button type="primary" size="small" id="upload-manual-btn" style="margin-top: var(--oas-space-2)">Start upload</oas-button>
</DemoBlock>

## Before Upload (validation & transform)

The `before-upload` function property: return `false` to reject a file; return a new `File` to transform (rename/compress); async `Promise` is supported.

<DemoBlock title="before-upload validation & transform">
  <oas-upload id="upload-before" multiple></oas-upload>
</DemoBlock>

## Image Crop (crop)

`crop` enables pre-upload image cropping. Activation conditions: `list-type` is `picture` / `picture-card` **and** `accept` includes image types — selecting / dropping / pasting an image file then opens a **built-in lightweight crop dialog** (self-drawn overlay, zero dependencies) instead of queueing directly:

- **Move**: drag the stage's empty area to pan the image; drag the crop frame to move it (arrow keys nudge when focused, Shift to speed up)
- **Resize the frame**: drag the bottom-right handle; set a fixed aspect ratio with `crop-aspect` (e.g. `1:1`, `16:9`; invalid/missing = free ratio)
- **Zoom the image**: mouse wheel on the stage, or the zoom in/out buttons (100% = cover baseline, up to 800%)
- **Confirm**: an offscreen canvas exports the cropped region at the source's natural resolution; the result file is queued in place of the original and `oas-crop` is dispatched (`detail: { file, blob }`)
- **Cancel / Esc**: closes without queueing; with multi-select, files are cropped one by one (cancel skips the current one and continues), non-image files queue directly

<DemoBlock title="crop before upload (picture-card + 1:1)">
  <oas-upload id="upload-crop" crop crop-aspect="1:1" list-type="picture-card" accept="image/*" max="3" multiple></oas-upload>
  <span id="upload-crop-output" style="margin-left: var(--oas-space-3); color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm)"></span>
</DemoBlock>

Combined with `before-upload`, the hook runs first (validation/transform) and the transformed result enters cropping; queuing still respects `max` / `max-size` / `replace` (a cropped result may be smaller than the original — size limits are judged at queue time).

## File Size Limit (max-size)

`max-size` accepts bytes or a unit form (`512KB` / `2MB` / `1GB`); it also accepts the IEC forms `KiB` / `MiB` / `GiB` / `TiB` / `PiB` / `EiB` plus `TB`, all parsed in base 1024 (`1.5TiB`, `2PiB`, `1EiB` all work). Oversized files are rejected with `oas-exceed-limit` (`detail.type === 'size'`, including the `maxSize` in bytes). Invalid forms and boundaries: a non-empty but unparsable value (e.g. `2ZB`) means "unlimited" and emits a one-time `devWarn` **in development only** (deduplicated by string); production builds shake the warning away, so in production an invalid value is **silently unlimited** (documented behavior). A product that overflows double precision (huge number × `TB`) and a numeric literal beyond the representable double range are both clamped to `Number.MAX_SAFE_INTEGER`; a positive form that rounds to 0 (e.g. `0.4B`) is treated as 1 byte; an explicit `0` still means "unlimited".

> **Size display and units**: file sizes in list rows, the `[data-item-size]` binding, and the preview overlay use IEC units (`B` / `KiB` / `MiB` / `GiB` / `TiB` / `PiB` / `EiB`, base 1024) — the `B` tier rounds to an integer, other tiers use one fixed decimal; for example `2048` bytes renders as `2.0 KiB`, and `1.5 GiB` is no longer clamped to `1536.0 MB`. The `max-size` input forms `KB` / `MB` / `GB` are still parsed in base 1024; the numeric semantics match, only the display labels follow IEC (`KiB` / `MiB` / `GiB`).

<DemoBlock title="max-size (100KB)">
  <oas-upload id="upload-size" multiple max-size="100KB"></oas-upload>
</DemoBlock>

## Replace on Exceed

With `replace`, exceeding the count limit no longer rejects: the oldest file is removed to make room (for `max=1` / single-select this is "new replaces old" — no more "delete first, then select" for avatar-like scenarios).

<DemoBlock title="replace (max=1, selecting a new file replaces the old)">
  <oas-upload id="upload-replace" max="1" replace></oas-upload>
</DemoBlock>

## Directory & Paste Upload

`directory` enables directory upload (sets `webkitdirectory` on the input; the list shows relative paths). `paste` enables paste upload (Ctrl+V clipboard files directly on the component — great for screenshots; off by default).

<DemoBlock title="Directory upload (directory)">
  <oas-upload id="upload-dir" directory multiple></oas-upload>
</DemoBlock>

<DemoBlock title="Paste upload (paste)">
  <oas-upload id="upload-paste" paste multiple tip="Click to select files, or focus this area and Ctrl+V to paste a screenshot"></oas-upload>
</DemoBlock>

## Mobile Camera Capture (capture)

`capture` passes through to the file input's `capture` (`user` front camera / `environment` rear camera; bare presence with no value = `user`; explicit `"false"` disables it). Mobile browsers open the camera directly when picking a file; desktop browsers ignore this hint per the HTML spec and behave as if it were absent.

<DemoBlock title="Mobile camera capture (capture)">
  <oas-upload id="upload-capture" capture accept="image/*"></oas-upload>
</DemoBlock>

## Trigger, Tip & Item Customization

- `slot="trigger"`: replaces the drop zone content (click/drag semantics stay on the zone container — the zone itself is the focusable `role="button"` control, so **do not nest interactive elements (buttons/links) inside the trigger content** (nested-interactive is an axe violation); presentational content only)
- `tip` attribute or `template[slot="tip"]`: secondary hint text below the zone (attribute wins)
- `template[slot="item"]`: cloned into every `list` / `picture` row; `[data-item-name]` / `[data-item-size]` bind the file name and size automatically (IEC units; the `B` tier rounds to an integer, other tiers use one decimal, e.g. `2.0 KiB`)

<DemoBlock title="trigger / tip slots">
  <oas-upload id="upload-trigger" multiple tip="Any file type, up to 20MB each">
    <template slot="trigger">
      <span style="display:inline-flex;align-items:center;gap:var(--oas-space-1);padding:0 var(--oas-space-3);min-height:var(--oas-control-height-md);border:1px solid var(--oas-color-primary);border-radius:var(--oas-radius-md);color:var(--oas-color-primary);font-size:var(--oas-font-size-sm)"><oas-icon name="upload" size="14"></oas-icon>Select files</span>
      <span style="font-size: var(--oas-font-size-xs); color: var(--oas-color-text-secondary)">or drop files here</span>
    </template>
  </oas-upload>
</DemoBlock>

<DemoBlock title="item slot (custom list rows)">
  <oas-upload id="upload-item" multiple>
    <template slot="item">
      <oas-icon name="form" size="16"></oas-icon>
      <b data-item-name></b>
      <span style="font-size: var(--oas-font-size-xs); color: var(--oas-color-text-secondary)" data-item-size></span>
    </template>
  </oas-upload>
</DemoBlock>

## Echo Back & Hiding the List

- The `files` / `defaultFiles` properties accept `{ name, url, size? }` echo records (status done, preview uses the remote url) — the initial-value semantics for edit scenarios
- `show-file-list="false"` hides the built-in list, leaving only the trigger area (premise for host-drawn previews)

<DemoBlock title="Echo back (defaultFiles)">
  <oas-upload id="upload-echo" list-type="picture" multiple></oas-upload>
</DemoBlock>

<DemoBlock title="Avatar (show-file-list=false + custom trigger + before-upload validation)">
  <oas-upload id="upload-avatar" accept="image/*" replace show-file-list="false" list-type="picture-card">
    <template slot="trigger">
      <img id="upload-avatar-img" alt="Avatar preview" style="width: 104px; height: 104px; object-fit: cover; border-radius: var(--oas-upload-card-radius, var(--oas-radius-md)); display: none" />
      <oas-icon name="user" size="28"></oas-icon>
      <span style="font-size: var(--oas-font-size-xs)">Click or drag to upload an avatar</span>
    </template>
  </oas-upload>
</DemoBlock>

## File List Persistence (storage-key)

`storage-key` turns on **file list metadata persistence** (opt-in, zero change by default): what goes into `localStorage` is metadata only (`{ name, size, type, status, url? }`) — **file content is not persisted** (a File body can be tens of MB; storage neither fits nor needs it). After a reload the list is restored in place, but a real upload still needs the file to be picked again.

- `done` entries come back as completed (`value` is empty, no re-upload, no retry button) with a "persisted" hover hint; when the upload response carries `url` (or `data.url`), thumbnails/previews keep using the server address
- `error` / pending entries are restored as **pending** and one `oas-change` is dispatched (the file body is gone after a reload; silently resurrecting them as "done" would be unsafe — the host can guide the user to pick again)
- Changing `storage-key` reloads the list from the new key immediately; removing `storage-key` only stops writing (the restored/picked list stays as is)
- Robustness: broken JSON, wrong version (`v` mismatch) or wrong overall shape are silently ignored; when storage is unavailable (private mode / quota) writes degrade silently and the in-memory list keeps working

<DemoBlock title="Persisted file list (storage-key)">
  <oas-upload id="upload-persist" storage-key="oas-upload-demo" multiple></oas-upload>
  <oas-button size="small" id="upload-persist-clear" style="margin-top: var(--oas-space-2)">Clear saved list</oas-button>
</DemoBlock>

Pick one or two files and **reload the page**: the list is still there (file names/sizes come from the metadata); "Clear saved list" wipes both the list and the local storage entry.

## Events

<DemoBlock title="Change events">
  <oas-upload id="upload-event" multiple></oas-upload>
  <span id="upload-output" style="color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm); min-width: 200px"></span>
</DemoBlock>

Listen to `oas-change` / `oas-remove` / `oas-upload` / `oas-progress`:

- `oas-upload`: progress, `detail: { file, percent, status }` (`status` is only `uploading` / `done`; failures are not reported here but via `oas-error`)
- `oas-progress`: upload progress callback (PRD P2), `detail: { file, percent }` — internal progress already drives the UI; this event adds the outbound channel (emitted by real / mock / custom-request channels alike, with 100 on success)
- `oas-success` / `oas-error`: upload success/failure (real channel), `detail: { file, response, status? }`
- `oas-retry` / `oas-cancel`: retry started / upload cancelled, `detail: { file }`
- `oas-exceed-limit`: rejection, `detail: { files, max, total }` (count) or `{ files, type: 'size', maxSize, total }` (size)
- `oas-remove`: file removed, `detail: { file, index, replaced? }` (`replaced: true` means removed by the `replace` semantics)
- `oas-crop`: crop confirmed, `detail: { file, blob }` (`file` is the original file, `blob` the offscreen canvas crop result)

Methods: `submit()` (manual upload), `startUpload()` (equivalent), `abort(file?)` (cancel one/all in-flight uploads).

<DemoBlock title="oas-progress feedback">
  <oas-upload id="upload-progress" auto-upload multiple></oas-upload>
  <span id="upload-progress-output" style="color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm)"></span>
</DemoBlock>

## Third-party Composition Scenarios

These scenarios are not part of the component API; compose them via existing channels:

```js
// Large-file chunking / object-storage direct upload: take over via custom-request
// (chunking strategy is a business decision)
el.customRequest = async ({ file, onProgress, onSuccess, onError }) => {
  const chunks = sliceFile(file, 5 * 1024 * 1024) // chunk it yourself
  for (let i = 0; i < chunks.length; i++) {
    await uploadChunk(chunks[i], i)
    onProgress({ percent: ((i + 1) / chunks.length) * 100 })
  }
  onSuccess(await assembleChunks(file))
}
```

- **Avatar cropping**: covered by the built-in `crop` channel (see "Image Crop"); to use a third-party cropper instead, return the cropped new `File` from `before-upload`
- **List drag sorting**: customize rows via the `item` slot + reorder `files` with a third-party dnd library
- **Circular avatar card**: CSS variable `--oas-upload-card-radius: 50%` (no separate enum)

<script setup>
import { onMounted } from 'vue'
onMounted(async () => {
  const { message } = await import('@oas-ui/ui')
  window.message = message

  const el = document.getElementById('upload-event')
  const out = document.getElementById('upload-output')
  el?.addEventListener('oas-change', (e) => {
    out.textContent = `oas-change: ${e.detail.files.length} files`
  })
  el?.addEventListener('oas-remove', () => {
    out.textContent = `oas-remove`
  })
  el?.addEventListener('oas-upload', (e) => {
    out.textContent = `oas-upload: ${e.detail.file.name} ${e.detail.percent}%`
  })

  // oas-progress: outbound progress channel feedback
  const prog = document.getElementById('upload-progress')
  const progOut = document.getElementById('upload-progress-output')
  prog?.addEventListener('oas-progress', (e) => {
    progOut.textContent = `oas-progress: ${e.detail.file.name} ${e.detail.percent}%`
  })

  // Picture wall: max rejection + preview feedback
  const wall = document.getElementById('upload-wall-exceed')
  wall?.addEventListener('oas-exceed-limit', (e) => {
    message.warning(`Up to ${e.detail.max} files`)
  })
  wall?.addEventListener('oas-preview', (e) => {
    message.info(`Preview: ${e.detail.file.name}`)
  })

  // At-the-max demo: pre-fill 3 SVG images (max="3")
  const full = document.getElementById('upload-full')
  if (full) {
    const photo = (i) =>
      new File(
        [
          `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200" viewBox="0 0 200 200"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#0b6cff"/><stop offset="1" stop-color="#4d9fff"/></linearGradient></defs><rect width="200" height="200" rx="12" fill="url(#g)" opacity="0.92"/><text x="100" y="122" font-size="76" font-family="sans-serif" fill="#ffffff" text-anchor="middle">${i}</text></svg>`,
        ],
        `photo-${i}.svg`,
        { type: 'image/svg+xml' },
      )
    full.files = [photo(1), photo(2), photo(3)]
  }

  // Real channel (action): no endpoint on the docs site, 404 → failure + retry demo
  const action = document.getElementById('upload-action')
  action?.addEventListener('oas-success', (e) => {
    message.success(`${e.detail.file.name} uploaded`)
  })
  action?.addEventListener('oas-error', (e) => {
    message.error(`${e.detail.file.name} failed (HTTP ${e.detail.status ?? '?'}), click retry`)
  })

  // custom-request: host takes over the request (no network dependency)
  const req = document.getElementById('upload-request')
  if (req) {
    req.customRequest = ({ file, onProgress, onSuccess }) => {
      let percent = 0
      const timer = setInterval(() => {
        percent = Math.min(100, percent + 20)
        onProgress({ percent })
        if (percent >= 100) {
          clearInterval(timer)
          onSuccess({ url: `https://example.com/files/${encodeURIComponent(file.name)}` })
        }
      }, 150)
      return { abort: () => clearInterval(timer) }
    }
    req.addEventListener('oas-success', (e) => {
      message.success(`${e.detail.file.name} uploaded: ${e.detail.response.url}`)
    })
  }

  // Manual upload
  const manualBtn = document.getElementById('upload-manual-btn')
  const manual = document.getElementById('upload-manual')
  manualBtn?.addEventListener('click', () => manual?.submit())

  // before-upload: validate (size) + transform (rename)
  const before = document.getElementById('upload-before')
  if (before) {
    before.beforeUpload = (file) => {
      if (file.size > 100 * 1024) {
        message.warning(`${file.name} exceeds 100KiB, rejected`)
        return false
      }
      const renamed = new File([file], `demo-${Date.now()}-${file.name}`, { type: file.type })
      message.info(`Transformed name: ${renamed.name}`)
      return renamed
    }
  }

  // max-size feedback (KiB matches the component display units)
  const size = document.getElementById('upload-size')
  size?.addEventListener('oas-exceed-limit', (e) => {
    if (e.detail.type === 'size') {
      message.warning(`${e.detail.files[0].name} exceeds ${Math.round(e.detail.maxSize / 1024)}KiB, rejected`)
    } else {
      message.warning('Count limit exceeded')
    }
  })

  // replace feedback
  const rep = document.getElementById('upload-replace')
  rep?.addEventListener('oas-remove', (e) => {
    if (e.detail.replaced) message.info(`Old file "${e.detail.file.name}" was replaced`)
  })

  // crop feedback: show the crop result after confirmation (KiB matches the component display units)
  const crop = document.getElementById('upload-crop')
  const cropOut = document.getElementById('upload-crop-output')
  crop?.addEventListener('oas-crop', (e) => {
    const { file, blob } = e.detail
    const kib = Math.max(1, Math.round(blob.size / 1024))
    if (cropOut) cropOut.textContent = `oas-crop: ${file.name} → cropped result ${kib} KiB`
    message.success(`Cropped: ${file.name} (${kib} KiB)`)
  })

  // Echo back (defaultFiles: {name, url} records, status done)
  const echo = document.getElementById('upload-echo')
  if (echo) {
    const svg = (color, text) =>
      `data:image/svg+xml;charset=utf-8,${encodeURIComponent(
        `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120"><rect width="120" height="120" rx="12" fill="${color}"/><text x="60" y="74" font-size="44" fill="#ffffff" text-anchor="middle" font-family="sans-serif">${text}</text></svg>`,
      )}`
    echo.defaultFiles = [
      { name: 'brand-logo.svg', url: svg('#0b6cff', 'A'), size: 2048 },
      { name: 'poster.svg', url: svg('#18a058', 'B'), size: 4096 },
    ]
    echo.addEventListener('oas-preview', (e) => {
      message.info(`Preview: ${e.detail.file.name}`)
    })
  }

  // Avatar: before-upload validation + custom preview
  const avatar = document.getElementById('upload-avatar')
  if (avatar) {
    const img = document.getElementById('upload-avatar-img')
    avatar.beforeUpload = (file) => {
      if (!file.type.startsWith('image/')) {
        message.warning('Avatar must be an image')
        return false
      }
      if (file.size > 2 * 1024 * 1024) {
        message.warning('Avatar must be under 2MB')
        return false
      }
      return true
    }
    avatar.addEventListener('oas-change', (e) => {
      const f = e.detail.files[e.detail.files.length - 1]
      if (f && img) {
        img.src = URL.createObjectURL(f)
        img.style.display = 'block'
      }
    })
  }

  // persistence (storage-key): clear the saved list
  const persistClear = document.getElementById('upload-persist-clear')
  persistClear?.addEventListener('click', () => {
    const persist = document.getElementById('upload-persist')
    if (persist) persist.files = []
    window.localStorage.removeItem('oas-upload-demo')
    message.info('Saved file list cleared')
  })

  // error summary: perceivable feedback for retry all (the docs endpoint still 404s, so the bar stays)
  const summary = document.getElementById('upload-summary')
  summary?.addEventListener('oas-retry', (e) => {
    message.info(`Retrying ${e.detail.file.name}…`)
  })

  // form-wide validation: required + count + per-file size (rules read upload's metadata JSON)
  const uploadForm = document.getElementById('upload-form')
  if (uploadForm) {
    uploadForm.rules = {
      attachments: [
        { required: true, message: 'Please upload at least 1 file' },
        {
          validator: (value) => {
            const files = JSON.parse(value || '[]')
            if (files.length > 2) return 'At most 2 files'
            if (files.some((file) => file.size > 100 * 1024)) return 'Each file must be ≤ 100KiB'
            return true
          },
        },
      ],
    }
    document.getElementById('upload-form-submit')?.addEventListener('click', () => uploadForm.submit())
    uploadForm.addEventListener('oas-submit', (e) => {
      const files = JSON.parse(e.detail.values.attachments || '[]')
      message.success(`Validation passed: ${files.length} file(s)`)
    })
    uploadForm.addEventListener('oas-validate-fail', (e) => {
      message.warning(e.detail.errors.attachments)
    })
  }
})
</script>

## required

<DemoBlock title="required (native validation chain)">
  <oas-upload required name="attachment"></oas-upload>
</DemoBlock>

`required` drives the native validation chain (form-associated): when unfilled, `checkValidity()` returns false (`valueMissing`) and native form submission is blocked; it recovers to `:valid` once filled.

The current form value is available through the public `value` property for read/write: `el.value` returns the submittable `File` array (`{name,url}` echo records carry no file body and are not included; an empty array when there are no files); `el.value = [file]` replaces the whole file list (same controlled channel as the `files` property, no events dispatched).

## Form-wide Validation

upload is a **first-class `oas-form` control**: when a `rules` entry matches the upload's `name`, the field value read by the form is the **metadata JSON of submittable files** (`[{ name, size, type }]`; `''` for an empty list, matching the File-only semantics of `value`). So `required` agrees exactly with the native `valueMissing` check, and composite rules such as count/size can inspect the same JSON in a `validator`. On failure the message lands in the `oas-form-item` error slot (`aria-invalid` is synced onto the control), and `scroll-to-first-error` focuses and scrolls to the upload trigger.

The built-in `max` / `max-size` reject files **before they enter the list** (firing `oas-exceed-limit`). To surface an over-limit condition as a **form-wide error** (validated together with the other fields and located together), put the limit in a rule — the demo below validates count and per-file size that way.

<DemoBlock title="Form-wide validation (required + count + size)">
  <div style="max-height: 240px; overflow: auto; border: 1px solid var(--oas-color-border); border-radius: var(--oas-radius-md); padding: var(--oas-space-3); width: 380px">
    <oas-form id="upload-form" scroll-to-first-error>
      <oas-space direction="vertical" style="width: 100%">
        <oas-input name="title" placeholder="Title (optional)"></oas-input>
        <oas-input name="desc" placeholder="Description (optional)"></oas-input>
        <oas-form-item label="Attachments (required, 1-2 files, ≤ 100KiB each)">
          <oas-upload name="attachments" multiple tip="Drop a 3rd file or a file above 100KiB, then submit to see the form-level error"></oas-upload>
        </oas-form-item>
      </oas-space>
    </oas-form>
  </div>
  <div style="margin-top: var(--oas-space-3)">
    <oas-button type="primary" id="upload-form-submit">Submit (scroll to first error)</oas-button>
  </div>
</DemoBlock>

```js
form.rules = {
  attachments: [
    { required: true, message: 'Please upload at least 1 file' },
    {
      validator: (value) => {
        const files = JSON.parse(value || '[]')
        if (files.length > 2) return 'At most 2 files'
        if (files.some((file) => file.size > 100 * 1024)) return 'Each file must be ≤ 100KiB'
        return true
      },
    },
  ],
}
```

## Form Integration Notes

These four behaviors are current by design (not pending fixes) — align expectations before integrating:

- **`oas-form`'s `oas-values-change` covers upload (with the field value)**: upload's `oas-change` detail carries `value` alongside `files` — the submittable file metadata JSON (`[{ name, size, type }]`, `''` for an empty list), byte-identical to `form.getValues()[name]`. The form derives `oas-values-change` from it (`detail.value` and `detail.values[name]` are that string); picking a file, removing one, or a storage restore each fire it once. That `value` is a derived read-only summary (file bodies cannot be rebuilt from metadata), so the form does not write it back; listen to upload's own `oas-change` when you need per-`File` detail.
- **`clearErrors()` reports pre-removal snapshot indices in `oas-remove`**: each event's `index` is the list position at call start (not a live index during removal); for batch handling rely on `detail.file`.
- **Form read/write asymmetry**: the getter emits submittable `File` entries only (the metadata JSON has no `url`); the writer (`value` property / `initial-values` / the `reset` baseline) expects echo records `[{ name, url, size? }]`. When reading the form value back into `initial-values`, do not include the upload field (records without `url` are dropped); maintain records with `url` on the host side if you need echo-back.
- **Two restore paths (storage-key)**: restoring an all-`done` list (reload echo) fires **no events** — no `oas-change` / `oas-upload`, only the list echo plus a "saved" title hint per entry; restoring with any `pending` / `error` entry downgrades them all to `pending` (percent 0), fires **one** `oas-change`, and **does not start uploading** — call `startUpload()` / `submit()` from the host if needed.

## API

### oas-upload

#### Attributes

| Attribute | Description | Type | Default |
| --- | --- | --- | --- |
| `accept` | Accepted file types | `string` | — |
| `action` | Upload endpoint URL (real XHR channel; without it and customRequest, progress is simulated) | `string` | — |
| `auto-upload` | Auto-simulate upload after adding | `boolean` | — |
| `capture` | Mobile camera capture (`user` front / `environment` back; bare presence = `user`; `"false"` disables); ignored by desktop browsers per spec | `string` | — |
| `crop` | Pre-upload image cropping (picture/picture-card + image accept): picked images open the built-in crop dialog first; the canvas crop result is queued on confirm | `boolean` | — |
| `crop-aspect` | Fixed crop aspect ratio (e.g. `1:1`, `16:9`); invalid/missing = free ratio | `string` | — |
| `data` | Extra form fields (JSON string, submitted with the file) | — | — |
| `directory` | Directory upload (recursive folder intake) | `boolean` | — |
| `disabled` | Disabled | `boolean` | — |
| `headers` | Extra request headers (JSON string) | — | — |
| `list-type` | List style: `list` (default) / `picture` (rows with thumbnails) / `picture-card` (card thumbnail wall) | `string` | `list` |
| `max` | Maximum number of files | `string` | `0` |
| `max-size` | Per-file size limit (bytes, or `2KB` / `2KiB` / `1MB` / `1GiB` / `1TiB` / `1PiB` / `1EiB` / `2TB`, all parsed in base 1024); unparsable non-empty values mean "unlimited" and only warn via devWarn in development (silent in production builds); when the multiplication result or the numeric literal itself exceeds the representable double range it is clamped to MAX_SAFE_INTEGER and `0.4B` counts as 1 byte; over limit fires oas-exceed size form | `string` | — |
| `method` | HTTP method (default POST) | `string` | `POST` |
| `multiple` | Multiple selection | `boolean` | — |
| `name` | Form field name for the file (default `file`) | `string` | — |
| `paste` | Paste upload (off by default; clipboard files enter the list when on) | `boolean` | — |
| `portal` | Overlay mounting: defaults to `on` — image preview and crop dialogs mount into a body-level shared portal host while open (narrow-container crop stage zoom is preserved via mirrored `data-crop-scale`), restored to the component shadow on close; `off` keeps them in-place inside the component shadow (escapes `transform` / `overflow: hidden` ancestor clipping); SSR and embedding inside another component's shadow always stay in-place | `string` | `on` |
| `replace` | Replace semantics at max-count=1 (new file replaces the old instead of being rejected) | `boolean` | — |
| `required` | Required marker (drives the native valueMissing validation chain; not passed through to the inner control) | `boolean` | — |
| `show-file-list` | File list visibility (`"false"` hides it, keeping only the drop zone) | `string` | `true` |
| `storage-key` | Persistence key for file list metadata (opt-in): stores name/size/type/status/url in localStorage (**no file content**); restores after reload — done entries come back completed (no re-upload, persisted hover hint), error/pending come back as pending with one `oas-change`; changing the key reloads immediately, removing it stops writing; broken JSON or a version mismatch is ignored | `string` | — |
| `tip` | Drop-zone tip text (same as `template[slot="tip"]` for rich content) | `string` | — |
| `with-credentials` | Cross-origin credentials | `boolean` | — |

#### Property (JS property; see each row for attribute reflection)

| Property | Description | Type | Default |
| --- | --- | --- | --- |
| `files` | Controlled file list (property channel; assigning re-renders) | `Array<File \| UploadEchoFile>` | `[]` |
| `value` | Current value: the submittable `File[]` (file-body entries only; echo records without a body are excluded) | `File[] \| null` | `[]` |

#### Methods

| Method | Signature | Description |
| --- | --- | --- |
| `startUpload` | `startUpload(): void` | Upload entry: the real channel (action XHR / custom-request) is used per file; with no channel it falls back to simulated progress |
| `submit` | `submit(): void` | Alias of the manual upload entry (matching the common "submit" mental model) |
| `abort` | `abort(entry?: File): void` | Cancel uploads: passing an entry cancels that one; omitting it cancels all in-flight uploads |
| `retryAll` | `retryAll(): void` | Retries every failed file through the existing per-file upload channel (one `oas-retry` per file, then the usual progress/success/error events); a no-op when there is no real channel |
| `clearErrors` | `clearErrors(): void` | Removes all failed entries from the list (one `oas-remove` per file, a single `oas-change` at the end); successful/pending entries are kept |

#### Events

| Event | Description |
| --- | --- |
| `oas-cancel` | Upload cancelled, `detail: { file }` (cancel button on the item) |
| `oas-change` | File list change, `detail: { files, value }` (`files` is the entry snapshot; `value` is the submittable file metadata JSON `[{ name, size, type }]`, `''` for an empty list, from which oas-form derives oas-values-change) |
| `oas-crop` | Crop confirmed, `detail: { file, blob }` (file = original file, blob = offscreen canvas result) |
| `oas-error` | Upload failed, `detail: { file, response?, status? }` (retry button appears) |
| `oas-exceed` | [Compat alias] Same as oas-exceed-limit; will be removed later, `detail: { files: rejected, max, total: next.length } \| { files: sizeRejected, type: 'size', maxSize, total: next.length }` |
| `oas-exceed-limit` | Adding files rejected due to limit (canonical, aligned with checkbox-group/select/toggle-group), `detail: { files, max, total }`; emitted for both count and size rejections (size rejections also carry `type: 'size'` and `maxSize`) |
| `oas-preview` | Preview overlay opened, `detail: { file, url }` |
| `oas-progress` | Upload progress `{ file, percent }`, emitted across all channels with 100 on success, `detail: { file, percent: cur.percent } \| { file, percent: 100 } \| { file: f, percent: st.percent }` |
| `oas-remove` | File removed, `detail: { file, index }` |
| `oas-retry` | Retry clicked, `detail: { file }` (re-upload after failure) |
| `oas-success` | Upload succeeded, `detail: { file, response }` |
| `oas-upload` | Upload progress, `detail: { file, percent, status }` |

#### Slots

| Name | Description |
| --- | --- |
| `item` | Custom file row/card template: provide with `<template slot="item">` (cloned per row; `[data-item-name]`/`[data-item-size]` bindings; sizes shown in IEC `B`/`KiB`/`MiB`…, integer in `B`, 1 decimal otherwise) |
| `tip` | Drop-zone tip rich content template: provide with `<template slot="tip">` (cloned into the tip area; the tip attribute text wins) |
| `trigger` | Replaces the drop-zone trigger content (zone semantics kept): plain elements with `slot="trigger"` use native slot distribution; `<template slot="trigger">` uses the component clone channel because native slots do not render template elements (clones are a static snapshot without template-node listeners; clicking the zone still opens the file picker) |

#### CSS Variables

| CSS Variable | Default |
| --- | --- |
| `--oas-upload-card-radius` (derived) | `var(--oas-radius-md)` |

> ⚠️ Three limitations of `template[slot="trigger"]`: ① the template content is **cloned into the shadow DOM** — host-page stylesheets **do not apply** to cloned content (use inline styles / oas components / CSS variables instead); ② the clone is a **static snapshot** taken at component update() — template changes after connect do not auto-refresh (write the template before mounting the component, or nudge any attribute afterwards to trigger a re-sync); ③ `cloneNode` **does not carry event listeners** — `@click` / `addEventListener` bound on the template nodes are lost in the clone; use component events (`oas-change`, etc.) or delegate on the cloned zone container for interactivity.

Keyboard: `Enter` / `Space` on the drop zone opens the file picker; remove buttons are focusable; the preview overlay closes with Esc.
