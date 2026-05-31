# SmartScribe Roadmap

## Phase 1: Foundation (The Canvas)
- [x] Initialize Tauri desktop application with a React + TypeScript frontend.
- [x] Integrate `tldraw` to provide a robust, infinite canvas with native stylus/mouse support.
- [x] Implement local state management to save and load whiteboard sessions.

## Phase 2: The Observer (AI Integration)
- [ ] Integrate the Google Gemini API (targeting 1.5 Flash for speed, Pro for complex analysis).
- [ ] Implement a canvas snapshot mechanism: detect when the user pauses drawing, and export the active canvas area to an image.
- [ ] Build the bridge between the Tauri backend and the Gemini API to securely pass images and receive text responses.

## Phase 3: The Language Tutor MVP
- [ ] Design and test system prompts tailored for language instruction (e.g., "Act as a Japanese tutor. Review the user's handwritten Hiragana...").
- [ ] Render the AI's responses directly onto the `tldraw` canvas as distinct elements.
- [ ] Build an interactive loop: AI provides a handwritten prompt -> User answers -> AI corrects and guides.

## Phase 4: Expressive Responses (The Ghost Writer)
- [ ] Implement handwriting fonts (e.g., Caveat, Kalam) for the AI's text responses to maintain the "notebook" aesthetic.
- [ ] **Advanced:** Explore having the LLM generate SVG code to actively "draw" diagrams, corrections, or smiley faces on the user's board.

## Phase 5: Generalization & Expansion
- [ ] Add context switching (e.g., change the AI persona from "Language Tutor" to "Math Teacher" or "System Architect").
- [ ] Implement continuous conversation memory for long tutoring sessions.
