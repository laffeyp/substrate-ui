# DISPLAY EMULATION AND SKINS — research (2026-11-04)

*Research for sheet turn 26. Two features: (1) the whole app subtly appears on a CRT, generalised to emulating any kind of monitor; (2) the app is skinnable — colour palettes edited visually (substrate UI inside substrate UI: click an element, change its colour), plus images and textures as skins, in the spirit of the customisable programs of the late 1990s and 2000s. Palette rule carried from the Architect: no yellow, amber or gold anywhere, so amber-phosphor presets are excluded.*

---

## 1. What makes a CRT look like a CRT

Every serious CRT shader decomposes the look into the same parts. One summary lists "RGB color masking, pixelation, chromatic aberration, screen curvature, vignette, pulsing, scanlines, and bloom" (GM Shaders, *Mini: CRT*).

| Part | What it is physically | How it is drawn |
|---|---|---|
| **Scanlines** | the beam draws horizontal lines with dark gaps between them | a periodic darkening by row; brighter pixels "bleed" into the gap (beam width varies with brightness) |
| **Phosphor mask** | the RGB structure on the glass | three layouts: **aperture grille** (Sony Trinitron, fine vertical wires: vertical RGB stripes, brighter image), **slot mask** (staggered slots; most TVs), **shadow mask** (a punched sheet of round holes, dotted texture; most monitors) |
| **Bloom / halation** | phosphor keeps glowing briefly; light scatters inside the glass | blur of bright areas added back; halation is a wide, faint haze |
| **Curvature** | the tube's glass bulges | barrel distortion of the image; Trinitron tubes curve only horizontally (cylindrical) |
| **Vignette** | edges are dimmer | radial darkening |
| **Convergence / chromatic aberration** | the three beams don't land exactly together | tiny per-channel offsets |
| **Noise, flicker, rolling** | signal and refresh artefacts | time-varying luminance |
| **Glass reflection** | the front glass catches room light | a faint gradient highlight |

**Reference implementations (libretro / RetroArch):**
- **crt-royale:** simulates "almost every aspect of the CRT screen"; it offers aperture grille, slot mask and EDP shadow mask, and flat, spherical, bulbous or cylindrical (Trinitron) geometry.
- **crt-lottes:** a slot-mask arcade-monitor look with bloom.
- **crt-aperture:** a Sony PVM / Wega look.
- **crt-geom:** a versatile aperture-grille shader.
- **GTU:** blur-focused.

Two practical lessons from the emulation community:
- **Aperture grille is the easiest mask to render well at desktop resolutions;** dot and shadow masks need very high resolution.
- **Integer scaling avoids uneven scanlines.** For us this means tying scanline pitch to device pixels, never to CSS pixels.

---

## 2. How existing terminals do it

- **Ghostty: custom shaders.** `custom-shader` runs Shadertoy-style GLSL fragment shaders over the terminal's rendered image every frame. They chain in order, each output becoming the next input (`iChannel0`). There is a large community library: crt, bettercrt, retro-terminal, bloom, in-game-crt, tft, vhs, phosphor variants. The shaders are stateless; only the frame image and built-in uniforms are available.
- **Ghostty compatibility is spreading.** Other terminals now accept "Ghostty-compatible" shaders unchanged, using the same uniforms and the same `mainImage` entry point.
- **Implication:** adopting the Ghostty shader dialect gives substrate an existing ecosystem for free.

---

## 3. How a web-rendered desktop app can do it

The UI is HTML/React inside a desktop shell. There are two honest paths, plus a hybrid:

**A. Full post-process: GPU shader over the whole window.**
- Electron's **offscreen rendering** delivers each frame of a BrowserWindow as a bitmap or as a **shared GPU texture**. The texture is fast because it avoids CPU–GPU copies, and it can be fed into your own renderer.
- Draw that texture to the visible window through a fullscreen WebGL/WebGPU pass running the CRT shader. Ghostty-dialect shaders paste in.
- **Cost:** curvature and convergence move pixels, so pointer input must be inverse-mapped through the same distortion, and text selection, caret placement and hit-testing must agree with what is drawn. The app also takes on its own compositing, popups included: with shared textures, Electron does not compose popup widgets for you.

**B. Overlay effects: CSS layers over the DOM.**
- Scanlines, a phosphor mask, a vignette, a glass highlight and a faint glow can be drawn as fixed, click-through layers: repeating gradients, radial gradients, and a text-shadow glow.
- Nothing moves, so input mapping is unaffected and accessibility tools see real text.
- **Cost:** no true curvature, bloom or convergence.

**C. The hybrid (the recommendation).**
- Use **B for the subtle default.** The "subtly on a CRT" look is mostly scanlines, mask, vignette, glow and glass, all non-geometric and cheap.
- Use **A as an opt-in monitor mode** for full emulation (curvature, bloom, convergence, noise), with input inverse-mapping, Ghostty-compatible shader files, and per-preset parameters.

**Constraints to respect in either path:**
- contrast stays at or above 4.5:1 for text after the effect (check the composited result, not the palette);
- the effect respects reduced-motion (no flicker or roll when reduced-motion is set);
- effects run at display refresh and pause when nothing changes (Ghostty's animation modes are the model);
- the user can turn emulation off in one keystroke.

---

## 4. Monitor emulation as a system

Treat the display as a **monitor model** with parameters, of which "CRT" is one family:

| Preset | Character |
|---|---|
| Flat panel (off) | no effect |
| Consumer CRT | slot mask, mild spherical curvature, soft scanlines, warm bloom |
| Trinitron | aperture grille, cylindrical curvature, crisp scanlines |
| Broadcast monitor (PVM) | aperture grille, flat, strong scanlines, low bloom |
| Monochrome white (P4) | single phosphor, glow, no mask |
| Monochrome green (P1) | single phosphor, glow, no mask |
| LCD with visible subpixels | RGB stripe grid, no scanlines |
| Custom shader | any Ghostty-dialect `.glsl` file |

Parameters common to all: scanline strength and pitch, mask type and strength, curvature, bloom, halation, vignette, convergence, noise, flicker, glass reflection, brightness and gamma. Amber phosphor (P3) is deliberately absent.

---

## 5. Skins: what the old customisable programs did

- **Winamp classic skins (.wsz)** are ZIP archives of fixed-name bitmaps (MAIN, TITLEBAR, CBUTTONS, NUMBERS, TEXT and so on) plus small config files such as VISCOLOR.TXT and PLEDIT.TXT. **Any file a skin leaves out falls back to the base skin.** Modern skins (.wal) are XML plus images. Tools like Skinamp generated whole skins from one source image, and archives hold tens of thousands of them.
- **WindowBlinds** skinned the whole Windows shell. It had compound skins (subskins), user recolouring of skins, and an editor, SkinStudio, that let artists build skins without learning the file format.
- **Today's equivalents** are colour themes as token files (VS Code JSON themes, Ghostty and iTerm colour schemes): colours only, no textures.

**Lessons for substrate:**
1. **A skin is a package of named parts,** and missing parts fall back to the base (Winamp).
2. **Recolouring is separate from re-texturing** (WindowBlinds' user recolouring): a palette can be changed without touching images.
3. **A visual editor matters more than the format** (SkinStudio).
4. **Tokens, not hard-coded colours.** Every colour in the UI must come from a named token, so a skin can reach it.

---

## 6. What a substrate skin would contain

A folder or zip, e.g. `night-studio.substrate-skin/`:
- `skin.json` holds:
  - **palette tokens:** surfaces, text tiers, accent, status, lens and event-kind colours, delegate-depth hues, language-group colours;
  - **type:** family, size, line height;
  - **metrics:** radii, hairline weights;
  - **textures:** image per surface, blend mode, opacity, tiling;
  - **the monitor preset and its parameters**;
  - **an optional shader path.**
- `textures/`: images, such as the window background, header, panel grain and bezel.
- `shaders/`: optional `.glsl` files in the Ghostty dialect.

Rules: missing tokens fall back to the base skin; the editor checks contrast on every change; textures carry their own opacity so text stays legible.

**The editor (substrate inside substrate).** A view showing a live, scaled copy of the real UI. Clicking any element selects the token(s) that colour it ("header background", "accent"), and the inspector shows a colour picker. A change applies everywhere that token is used, live. There is also a texture well per surface, the monitor preset and its sliders, and export as a skin package.

**Tool parity (D92).** `skin.json` is a file, so the session can edit it: "make it look like a 1990s Unix workstation" is a request the model can carry out with edit_file, and the editor shows the change land (D93).

---

## 6.1 Image fills

**The term.** A surface painted with a picture instead of a colour is an **image fill**: Figma, Sketch and Keynote all call it that, and CSS's equivalent is a background image. **Texture** is the narrower word for an image meant to repeat or blend over a surface: grain, brushed metal, paper. Winamp's skins called their pictures **bitmaps**. substrate uses **image fill** for the setting and **texture** for the kind of image.

**What takes one.** Any surface token can be a colour or an image fill. The key surfaces are the window background, the pane header (and the lights strip), the prompt bar, panels and inspectors, and the footer.

**Options per fill:**
- fit: fill (cover) · fit (contain) · tile · stretch;
- opacity;
- tint (a colour laid over the image);
- position.

**Readability rule.** Contrast is checked over the whole image area, not one sample: text on an image fill must keep 4.5 : 1 at every point, or the editor raises the tint until it does.

**In the package.** The image goes in `textures/`. In `skin.json`, the token holds a fill object instead of a hex value:

`{ "surface.header": { "image": "textures/walnut.jpg", "fit": "fill", "opacity": 1, "tint": null } }`

**Tool parity.** The session can set an image fill by editing `skin.json` and pointing at an image in the workspace.

## 7. Geometry belongs to CRTs only

Curvature, rounded tube corners and edge darkening are properties of a cathode-ray tube's glass. They appear only in CRT models (consumer, Trinitron, broadcast, monochrome P1/P4). Film stocks are projected or scanned flat; OLED, mini-LED, LCD and e-ink panels are flat and square. The curvature parameter exists only on CRT presets.

## 8. Grounding for the drawn models (sheet 26d–26j)

| Model | Data used | Source |
|---|---|---|
| P1 green | chromaticity x .218, y .712 (commonly quoted JEDEC value — verify against JEDEC TEP116); peak ≈ 525 nm; mapped into sRGB by mixing 37 % toward D65 white (it lies outside sRGB) then scaling to the brightest channel | TubeTime, *CRT Phosphor Video* (peak, appearance); JEDEC |
| P1 persistence | medium; quoted from ≈ 20 ms to 80–150 ms depending on manufacturer — a time effect, not drawn in stills | TubeTime; oscilloscope references |
| P31, P39 | P31 brighter, more blue, < 1 ms; P39 long (0.1 % level in whole seconds) | TubeTime; Compton, *Selecting phosphors for displays* (SID, 1989) |
| CRT tone response | γ 2.4 (extra exponent 1.091 over the sRGB-authored content) | ITU-R BT.1886 |
| Tri-X 400 | diffuse RMS granularity 17 at D 1.0, 48 µm aperture → σ ≈ 3.9 % brightness | Kodak F-4017 |
| Ektachrome E100 | RMS granularity 8 → σ ≈ 1.8 %; "moderately enhanced" saturation, neutral balance | Kodak E-4000 |
| CineStill 800T | Kodak Vision3 500T without rem-jet; 3200 K balance (gains R .51 · G .98 · B 2.62 for daylight-white content); σD blue ≈ .02, green ≈ .0075, red ≈ .006; red halation | Kodak H-1-5219; CineStill (Wikipedia) |
| QD-OLED | tones unchanged; triangular subpixels, green and red–blue offset ≈ ⅓ px vertically | panel layout (approximate, per model) |
| mini-LED | native IPS ≈ 1000:1 → ≈ 0.1 % black lift in a lit zone; zone ≈ 47 px (2,500 zones, 3024×1964) | manufacturer specs (verify per panel) |
| e-ink Carta | white L* 74, black L* 19 (≈ 17:1), 16 grey levels | MobileRead wiki (E Ink Carta specs); E Ink product pages |

Not grounded yet: P1 halation radius, Tri-X's panchromatic spectral weighting (photopic luminance used instead), QD-OLED fringe direction per panel.

## 9. Sources

- libretro docs, *CRT shaders*; Emulation General Wiki, *CRT-Royale*, *Shaders and filters*; GM Shaders, *Mini: CRT*; Wikipedia, *Shadow mask*.
- Ghostty `custom-shader` and community shader collections (GitHub); Ghostty-compatible shader support in other terminals.
- Electron documentation: *Offscreen Rendering*; *webContents* `paint` event and shared GPU textures.
- Winamp classic skin format (Just Solve the File Format Problem; Winamp Developer Wiki, *Creating Classic Skins*); Winamp Skin Museum; Skinamp; Wikipedia, *WindowBlinds*.
