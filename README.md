# 🌌 SkyFOV — Astrophotography FOV & Real Sky Map

<p align="center">
  <strong>Frame deep-sky objects. Calculate your field of view. Plan your next imaging session.</strong>
  <br />
  Explore the night sky using real astronomical survey imagery and your own camera equipment.
  <br /><br />
  <a href="https://sky-fov.vercel.app/">Live Demo</a> ·
  <a href="https://github.com/nakibifsan/SkyFOV/issues">Report a Bug</a> ·
  <a href="https://github.com/nakibifsan/SkyFOV">Source Code</a>
</p>

---

## Overview

**SkyFOV** is an interactive astrophotography planning application designed to help photographers visualize camera field of view (FOV), frame deep-sky objects, and plan imaging sessions.

Unlike conventional FOV calculators, SkyFOV overlays your actual camera and optical configuration onto real astronomical sky surveys, allowing you to see exactly what your imaging setup will capture.

It supports DSLRs, mirrorless cameras, dedicated astronomy cameras, smartphones, photographic lenses, and telescopes.

The application runs primarily on the client side, with no backend server or database required.

## ✨ Features

### 🔭 Real Astronomical Sky Map

Explore the night sky using real astronomical imagery powered by [Aladin Lite v3](https://aladin.cds.unistra.fr/AladinLite/).

Available sky surveys include:

- DSS2 Color
- 2MASS
- Pan-STARRS DR1
- Mellinger All-Sky Optical
- Finkbeiner H-Alpha

Additional capabilities:

- Interactive sky navigation and zooming.
- Adjustable camera FOV overlays.
- Custom Right Ascension (RA) and Declination (Dec).
- Adjustable Position Angle (PA).
- Equatorial (J2000) and Galactic coordinate grids.
- Constellation boundaries and labels.

### 📷 Camera & Equipment Database

Choose from an extensive equipment catalog or create your own profiles.

**Cameras**
- DSLR and mirrorless cameras.
- Medium-format cameras.
- Dedicated cooled astrophotography cameras.
- Canon, Nikon, Sony, Fujifilm, ZWO ASI, QHY, Player One, and more.

**Smartphones**
- Individual camera profiles for each lens.
- Ultrawide, main, and telephoto cameras.
- Multiple optical zoom configurations.
- iPhone, Samsung Galaxy, Google Pixel, Xiaomi Ultra, Vivo, OnePlus, and Sony Xperia.

**Optics**
- Prime and zoom camera lenses.
- Astronomical telescopes.
- Focal reducers and field flatteners.
- Barlow lenses and teleconverters.

### 🛠️ Custom Equipment

Create and save your own equipment profiles.

- Add custom cameras and smartphones.
- Add custom lenses and telescopes.
- Searchable equipment selectors.
- Brand and category filters.
- Local persistence using browser `localStorage`.

### 🧮 Astrophotography Calculations

Calculate essential imaging parameters automatically.

| Parameter | Description |
|---|---|
| Field of View | Horizontal and vertical FOV in degrees and arcminutes |
| Image Scale | Arcseconds per pixel |
| Sampling | Under-sampled, well-sampled, and over-sampled indicators |
| Exposure Limits | NPF Rule and 500 Rule |
| Framing Fit | Compare target angular size with camera FOV |
| Effective Focal Length | Accounts for optical accessories and configurations |

Image sampling indicators support seeing conditions between 1.5″ and 3.0″.

### 🌙 Night & Visibility Planner

Plan astrophotography sessions using astronomical calculations powered by [astronomy-engine](https://github.com/cosinekitty/astronomy).

- Target altitude and azimuth curves.
- Transit time and maximum altitude.
- Airmass calculations.
- Civil, Nautical, and Astronomical twilight windows.
- Moon phase and illumination percentage.
- Angular separation between the Moon and your selected target.

All ephemeris calculations run directly in the browser.

### 🌌 Deep-Sky Object Catalog

Search and frame deep-sky objects using the built-in catalog.

Includes:

- All 110 Messier objects.
- 109 Caldwell objects.
- Major NGC and IC objects.
- Sharpless (Sh2) catalog.
- Barnard (B) catalog.

Additional objects can be resolved through the [CDS Sesame](https://cds.unistra.fr/cgi-bin/Sesame) name-resolution service.

### 🎨 Interface & Usability

- Red-light night mode for dark-sky sessions.
- Responsive desktop and mobile layouts.
- Collapsible bottom-sheet interface for mobile devices.
- Side-by-side comparison of 2–3 imaging configurations.
- Shareable framing configurations through URL parameters.
- SEO metadata and Open Graph link previews.

Example framing URL:

```text
?target=M42&cam=zwo-asi2600mc&lens=redcat-51&pa=45
```

---

## 📱 Android Support

SkyFOV also includes an Android application build powered by [Capacitor](https://capacitorjs.com/).

The existing Android project is located in the `android/` directory.

### Build Android APK

On Windows, run:

```bash
npm install
npm run android:apk
```

This command automatically:

1. Builds the React application.
2. Generates Android application icons.
3. Synchronizes web assets with the Android project.
4. Builds the Android debug APK using Gradle.

The APK is generated inside the Android Gradle build output directory.

### Individual Android Commands

| Command | Purpose |
|---|---|
| `npm run android:icons` | Generate Android icons |
| `npm run android:sync` | Synchronize Capacitor assets |
| `npm run android:apk` | Build the Android debug APK |

**Requirements:** Android Studio, Android SDK, Java/Gradle-compatible environment, and Node.js.

---

## 🧰 Technology Stack

| Technology | Purpose |
|---|---|
| React 18 | Frontend framework |
| TypeScript | Application logic and type safety |
| Vite 6 | Development server and build tool |
| Tailwind CSS 4 | Styling |
| Radix UI | Accessible interface components |
| Lucide React | Icons |
| Aladin Lite v3 | Astronomical sky visualization |
| astronomy-engine | Astronomical calculations |
| Capacitor 7 | Android application support |
| localStorage | Local configuration persistence |

---

## 🚀 Getting Started

### Prerequisites

- [Node.js](https://nodejs.org/) (LTS recommended)
- npm
- A modern web browser

### Installation

Clone the repository:

```bash
git clone https://github.com/nakibifsan/SkyFOV.git
```

Navigate to the project directory:

```bash
cd SkyFOV
```

Install dependencies:

```bash
npm install
```

### Development Server

Start the local development server:

```bash
npm run dev
```

Open the local URL provided by Vite in your browser.

### Production Build

Build the application:

```bash
npm run build
```

The production build will be generated in the `dist/` directory.

Preview the production build:

```bash
npm run preview
```

### Run Tests

Execute the project's test suite:

```bash
npm test
```

---

## 🌐 Deployment

SkyFOV is a static frontend application and can be deployed to platforms such as:

- [Vercel](https://vercel.com/)
- [Cloudflare Pages](https://pages.cloudflare.com/)
- [Netlify](https://www.netlify.com/)

### Build Configuration

| Setting | Value |
|---|---|
| Framework | Vite |
| Build command | `npm run build` |
| Output directory | `dist` |
| Install command | `npm install` |

No backend server or database configuration is required.

---

## 📂 Project Structure

```text
SkyFOV/
├── android/                 # Capacitor Android project
├── dist/                    # Production build output
├── public/                  # Static assets and public data
├── scripts/                 # Utility and build scripts
├── src/                     # React application source
├── capacitor.config.ts      # Capacitor configuration
├── index.html               # Application entry HTML
├── package.json             # Dependencies and scripts
├── package-lock.json        # Dependency lockfile
├── tsconfig.json            # TypeScript configuration
├── vite.config.ts           # Vite configuration
└── vercel.json              # Vercel deployment configuration
```

---

## 🛰️ External Services & Data Sources

SkyFOV uses publicly available astronomical resources and open-source libraries.

| Resource | Purpose |
|---|---|
| [Aladin Lite](https://aladin.cds.unistra.fr/AladinLite/) | Interactive sky map |
| [CDS HiPS](https://aladin.cds.unistra.fr/hips/list) | Astronomical survey imagery |
| [CDS Sesame](https://cds.unistra.fr/cgi-bin/Sesame) | Deep-sky object name resolution |
| [astronomy-engine](https://github.com/cosinekitty/astronomy) | Astronomical calculations |

External survey imagery and online object resolution require an internet connection.

---

## 🤝 Contributing

Contributions, bug reports, and feature suggestions are welcome!

To contribute:

1. Fork the repository.
2. Create a feature branch.
3. Make your changes.
4. Test your changes locally.
5. Submit a pull request with a description of your improvements.

When adding equipment profiles, please use accurate specifications and maintain the existing data structure.

For bugs or suggestions, feel free to [open an issue](https://github.com/nakibifsan/SkyFOV/issues).

---

## 📜 License

Please refer to the repository's `LICENSE` file for licensing information.

---

## ⭐ Support the Project

If you find SkyFOV useful, consider giving the repository a star ⭐.

Contributions, feedback, and suggestions are always appreciated.

**Clear skies and happy imaging!** 🌌

<p align="center">
  <a href="https://sky-fov.vercel.app/">Explore SkyFOV</a>
  <br />
  Built for astrophotographers, by an astrophotographer.
</p>
