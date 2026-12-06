# Editorial Slideshow

A lightweight slideshow for a portrait-oriented TV display. It uses only HTML, CSS, and JavaScript; there is no build step or account. Local image playback works without a network connection, and an optional public manifest can load a shared online library.

## Run it on macOS

1. Keep `index.html`, `styles.css`, `app.js`, and the lowercase `asset/` folder together.
2. Open `index.html` in Safari or Chrome.
3. Choose **Play included assets** to play the images in `asset/`, or select multiple JPG, PNG, or WebP pages. Uploaded images appear in the order selected in the file picker.
4. Press **F** or use the fullscreen button, then move the browser window to the TV if needed.
5. To replace the set, move the mouse to reveal the controls and choose **Change images**.

Images are held in browser memory for the current page session only. Reloading or closing the tab clears them; nothing is uploaded or saved. For a permanent exhibition, keep the source files backed up separately and prevent the Mac from sleeping.

## Controls

| Input | Action |
| --- | --- |
| Left Arrow | Previous page |
| Right Arrow | Next page |
| Space | Pause or resume |
| F | Enter or exit fullscreen |
| Scroll down / up | Next / previous page |
| Volume Up / Down media key | Next / previous page, if browser receives it |
| On-screen arrows and pause button | Previous / next / pause |

Pages advance every 10 seconds. A manual page change restarts the 10-second timer and resumes autoplay. Inputs during a transition keep only the latest pending direction, preventing rapid knob turns from building a long playback queue. The slideshow wraps at either end. Arrow keys and scrolling do not reveal the controls; moving the mouse does. Controls and the mouse cursor hide after a short idle period. Wheel gestures are debounced and use a slightly springy slide transition. The page counter and timer progress are shown with the controls.

For the portrait TV, configure the Mac display orientation in macOS System Settings, connect the TV, open the app on that display, and enter fullscreen. The app uses the actual browser viewport, fits each page without cropping or stretching, and uses a white background behind the pages.

### Rotary knob

The app maps Volume Up to next page and Volume Down to previous page when the browser receives standard `AudioVolumeUp` / `AudioVolumeDown` key events. macOS or the browser may intercept these media keys before the page receives them, so direct handling is not guaranteed. If the knob changes system volume instead of changing slides, use Karabiner-Elements to remap Volume Up and Volume Down to Right and Left Arrow:

1. Install Karabiner-Elements from [karabiner-elements.pqrs.org](https://karabiner-elements.pqrs.org/).
2. Save the JSON below as `volume-to-slideshow-arrows.json` in `~/.config/karabiner/assets/complex_modifications/`.
3. In Karabiner-Elements, open **Complex Modifications → Add predefined rule**, enable **Map volume keys to slideshow arrows**, then check the key events with Karabiner's EventViewer.
4. Turn the knob while the slideshow is open. If the keys are reversed for your knob, swap `right_arrow` and `left_arrow` in the rule.

```json
{
  "title": "Slideshow rotary knob",
  "rules": [
    {
      "description": "Map Volume Up to Right Arrow and Volume Down to Left Arrow",
      "manipulators": [
        {
          "type": "basic",
          "from": {
            "consumer_key_code": "volume_increment",
            "modifiers": { "optional": ["any"] }
          },
          "to": [{ "key_code": "right_arrow" }]
        },
        {
          "type": "basic",
          "from": {
            "consumer_key_code": "volume_decrement",
            "modifiers": { "optional": ["any"] }
          },
          "to": [{ "key_code": "left_arrow" }]
        }
      ]
    }
  ]
}
```

### Optional online photo library

For a shared online photo library, **Supabase Storage** is a better fit than Airtable for serving full-resolution images. Create a public, read-only bucket, upload the pages, and upload a `manifest.json` listing public image URLs in display order. Free-tier limits and terms can change; check Supabase's current plan before relying on it for an exhibition.

Use **Load online library** and paste the HTTPS URL to that manifest. The app expects an `images` array of URL strings or objects with `url` and optional `name` fields:

```json
{
  "images": [
    { "url": "https://your-project.supabase.co/storage/v1/object/public/exhibition/page-01.webp", "name": "Page 1" },
    { "url": "https://your-project.supabase.co/storage/v1/object/public/exhibition/page-02.jpg", "name": "Page 2" }
  ]
}
```

The manifest and all listed images must be publicly readable over HTTPS; the manifest host must allow browser CORS requests. Do not put secret keys in the manifest or app. A public bucket means anyone with its URLs can access those images. Remote loading needs internet, so keep local image files available as a fallback. Airtable can help manage editorial metadata, but its API credentials should not be embedded in static browser code, and attachment links/rate limits make it a less suitable image-delivery layer.

## Test the features

1. **Bundled images:** choose **Play included assets** and confirm the ten pages in `asset/` load and advance.
2. **Upload and fit:** select several portrait pages, plus a landscape page. Confirm the full page is visible, centered, and not stretched on the portrait display.
3. **Automatic playback:** wait for a page to advance after 10 seconds. The counter and progress bar appear when controls are revealed.
4. **Manual navigation and looping:** use Left/Right Arrow, the on-screen arrows, and mouse wheel up/down. Test previous from the first page and next from the last page.
5. **Timer reset and pause:** manually change a page, then verify the next automatic change occurs about 10 seconds later. Press Space to pause, wait more than 10 seconds, and verify the slide does not move; press Space again to resume.
6. **Rapid input:** press or hold an arrow during a transition, then stop. The current slide finishes, with at most one pending slide change; navigation must not keep running through a backlog.
7. **Fullscreen and idle controls:** press F twice to enter and exit fullscreen. Move the pointer, then leave it still; the cursor and controls should disappear.
8. **Wheel cooldown:** keep scrolling in one direction. The app should accept at most one wheel navigation per cooldown window rather than skipping on every wheel event.
9. **Rotary knob:** test Volume Up / Down. If those events change system volume or do nothing, enable the Karabiner rule above and test again.
10. **Online library (optional):** host a public manifest and images over HTTPS and load its manifest URL. Then disconnect Wi-Fi, use **Change images** to load local files, and verify offline playback still works.
