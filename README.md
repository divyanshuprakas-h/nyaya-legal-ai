# Lexi — Interactive Legal AI Voice Counsel & Document Analyzer

An interactive voice and text Legal AI platform designed like ChatGPT's talking model, specialized for legal consultation, contract clause examination, dispute resolution, and document analysis.

---

## 🌟 Key Features

1. **Opens Directly in Talking / Voice Mode**
   - Immersive ChatGPT-style reactive 3D canvas **Voice Orb** that dynamically ripples and vibrates in response to your real-time speech and microphone volume.
   - Fluid transitions across states: **Listening**, **Analyzing & Thinking**, and **Speaking Guidance**.

2. **Instant Seamless Toggle to Chat Mode**
   - Click **"Switch to Chat"** anytime to move into a full-featured text workspace with formatted legal counsel, copy tools, audio read-aloud buttons, and markdown styling.
   - Switch back to **"Voice Mode"** with one click without losing any context or uploaded documents.

3. **In-Conversation Document Upload & Extraction**
   - Upload **PDFs, Word documents (`.docx`), or plain text files** directly while speaking or in chat.
   - Automatic extraction and legal risk analysis detecting:
     - Unilateral **Indemnification & Liability** clauses
     - Post-employment **Non-Compete Restrictions**
     - **Governing Law & Distant Arbitration** forums
     - **Termination Without Cause / Immediate Lockout** clauses
     - **Liquidated Damages & Penalties**
   - You can speak naturally: *"Lexi, explain clause 4 of the agreement I just uploaded"* and receive an immediate spoken and written legal breakdown.

4. **Crystal-Clear Voice Synthesis**
   - Calibrated Speech Synthesis engine prioritizing natural/neural high-fidelity voices (Google US English, Samantha, Daniel, Karen, Victoria).
   - Adjustable pacing, pitch, and voice profile selector in the Settings menu.
   - Instant speech interruption: tap the orb, hit "Interrupt", or start speaking to immediately stop the AI.

5. **AI Engine Flexibility**
   - **Built-in Local Legal Reasoning Engine**: Runs out of the box with zero setup or API keys needed.
   - **Google Gemini API**: Supports `gemini-1.5-flash` for deep reasoning.
   - **OpenAI API**: Supports `gpt-4o-mini` / `gpt-4o`.
   - Keys can be entered directly in the UI Settings modal without restarting.

---

## 🚀 Getting Started

The platform is already running!

- **Frontend URL**: [http://localhost:5173](http://localhost:5173)
- **Backend API URL**: [http://localhost:5001](http://localhost:5001)

### To restart manually in the future:
```bash
# In the project directory:
npm run dev
```

---

## 📂 Sample Documents Included
Sample legal documents are available in the [`sample_docs/`](file:///Users/divyanshuprakash/Legal%20AI%20and%20Lawyer/sample_docs) folder:
- `sample_nda.txt`: Non-disclosure agreement containing aggressive non-compete and unilateral indemnity clauses.
- `residential_lease.txt`: Residential lease with harsh 48-hour default lockouts and unannounced entry provisions.
