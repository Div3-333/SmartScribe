# Architecture Overview

SmartScribe is built as a lightweight desktop application to ensure low latency and direct access to system resources, utilizing web technologies for rapid UI development.

## Core Tech Stack
* **Application Shell:** **Tauri (Rust)**
  * Chosen over Electron for its drastically smaller bundle size and lower memory footprint. It securely handles API keys and network requests to the AI without exposing them to the frontend browser context.
* **Frontend:** **React + TypeScript**
  * Manages UI state, toolbars, and layout.
* **Whiteboard Engine:** **tldraw**
  * A powerful, open-source React library that provides an infinite canvas, rich drawing tools, shape management, and smooth zooming/panning out of the box.
* **AI Engine:** **Google Gemini API**
  * Gemini's multimodal vision capabilities are used to analyze images of the whiteboard.

## Data Flow (The "Live" Loop)
1. **User Input:** The user draws on the `tldraw` canvas using a mouse or stylus.
2. **Idle Detection:** A debounce function detects when the user has stopped drawing for a threshold (e.g., 2-3 seconds).
3. **Capture:** The frontend extracts the current view of the canvas as a Base64-encoded PNG.
4. **Transport:** The image data is passed to the Rust (Tauri) backend via IPC (Inter-Process Communication).
5. **AI Inference:** The backend attaches the user's system prompt (e.g., "Correct this sentence") and sends the payload to the Gemini API.
6. **Render:** The response text/SVG is passed back to the frontend and dynamically injected into the `tldraw` canvas as a new shape/text node.
